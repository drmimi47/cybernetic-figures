"""Heatmap workbench API (FastAPI). Run: `uv run ke serve` -> http://127.0.0.1:8000/docs

The workbench is for tuning layers one at a time. The server computes every layer for a
plan / body radius / layer-param combination and ships them as base64 float32 rasters.
Furniture is stripped from every plan it serves, so layers respond to walls, rooms and
openings only. Composition into a single heatmap (field/compose.py) is not exposed here;
`/api/populate` samples body placements from the layers' mean weighted by influence (seeds/, ADR 0010,
0026, 0045).
"""

from __future__ import annotations

import base64
import os
import threading
import time
from collections import OrderedDict
from dataclasses import asdict
from pathlib import Path

import numpy as np
from fastapi import FastAPI, HTTPException, Query
from pydantic import BaseModel, Field
from scipy import ndimage
from shapely.geometry import LineString, MultiPolygon, shape
from shapely.ops import unary_union

from . import SUBTITLE, TITLE
from .field.compose import ADULT_BODY_RADIUS, DEFAULT_RES, FieldEngine
from .field.layers import REGISTRY, load_layer_params
from .field.vision import ISOPTER, load_vision_params, look, occluders, outline
from .geometry import polygons_of
from .ingest import load_plan
from .model import Level, PlanModel, to_geojson
from .render import api as render_api
from .seeds import TOLERANCE, layer_influence, populate
from .sense import REGISTRY as MEASURES
from .sense import load_measure_params, report, standpoint
from .sense.walk import Body, furniture_of, load_walk_params, passable, route, walk
from .validate import validate, walkable_region

ROOT = Path(os.environ.get("KE_ROOT", Path.cwd())).resolve()
# the plans the workbench serves: the Swiss Dwellings subset (ADR 0065) and, of the synthetic fixtures, only the
# live demo's hospital ward (ADR 0130) and its revision (`hospital_ward_open`, ADR 0152); the others stay the
# tests' ground truth (`ke field` and the tests load them directly)
PLAN_DIRS = [
    ("swiss", "fixtures/swiss", "swiss_*.json"),
    ("synthetic", "fixtures/synthetic", "hospital_ward*.ifc"),
]
# m2: enclosed non-floor pockets smaller than this are gaps where wall pieces meet (filled for display);
# larger ones are real voids (shafts, ducts) and stay empty
SLIVER_AREA = 0.05
# m: finest grid a request may ask for, just below the 1" default (finer grids take minutes per plan)
MIN_RES = 0.02
# field engines (plan, grid resolution) kept in memory, least recently used dropped first
ENGINES_KEPT = 8
# walks along routes (/api/walk, ADR 0151) kept by their request, least recently used dropped first
WALKS_KEPT = 16

app = FastAPI(title=f"{TITLE} workbench API", description=SUBTITLE, version="0.2")
# the Render stage (ADR 0140): its cache and .env at the root, its provider from KE_RENDER_PROVIDER
render_api.configure(ROOT)
app.include_router(render_api.router)
_lock = threading.Lock()
# plan id -> (the plan without furniture, the furniture removed from its first level, how many removed)
_plans: dict[str, tuple[PlanModel, list[dict], int]] = {}
_engines: OrderedDict[tuple, FieldEngine] = OrderedDict()
_walks: OrderedDict[str, dict] = OrderedDict()


def _discover() -> dict[str, Path]:
    found = {}
    for group, rel, pattern in PLAN_DIRS:
        d = ROOT / rel
        if d.is_dir():
            for p in sorted(d.glob(pattern)):
                found[f"{group}/{p.stem}"] = p
    return found


def walkable_floor(level: Level) -> dict:
    """The floor the layers are computed on, as a GeoJSON MultiPolygon: spaces and the gaps of the
    doors that touch them (`validate.walkable_region`), minus walls. Display only (Display > walkable)."""
    walls = unary_union([shape(w.geometry) for w in level.walls])
    return to_geojson(MultiPolygon(polygons_of(walkable_region(level).difference(walls))))


def without_furniture(plan: PlanModel) -> tuple[PlanModel, int]:
    """Copy of the plan with every obstacle removed, and how many were removed."""
    out = plan.model_copy(deep=True)
    n = sum(len(lv.obstacles) for lv in out.levels)
    for lv in out.levels:
        lv.obstacles = []
    return out, n


def _plan(plan_id: str) -> tuple[PlanModel, list[dict], int]:
    if plan_id not in _plans:
        paths = _discover()
        if plan_id not in paths:
            raise HTTPException(404, f"unknown plan {plan_id!r}")
        full = load_plan(paths[plan_id])
        removed = [o.model_dump(mode="json") for o in full.levels[0].obstacles]
        plain, n = without_furniture(full)
        _plans[plan_id] = (plain, removed, n)
    return _plans[plan_id]


def _engine(plan_id: str, res: float) -> FieldEngine:
    key = (plan_id, round(res, 3))
    if key in _engines:
        _engines.move_to_end(key)
        return _engines[key]
    eng = FieldEngine(_plan(plan_id)[0], res=res, layer_params=load_layer_params())
    _engines[key] = eng
    while len(_engines) > ENGINES_KEPT:
        _engines.popitem(last=False)
    return eng


def _vision_ctx(plan_id: str):
    """The context sight across `plan_id` is cast in (/api/view, /api/reports). Sight reads the
    plan's geometry only, never its grid (field/vision.py), so any grid's context of the plan serves: the one
    last used, else a new one at the default grid. A large plan's layers are on a coarser grid (ADR 0130), and
    its 1" context would take seconds to build for nothing (ADR 0151)."""
    for key in reversed(_engines):
        if key[0] == plan_id:
            return _engine(plan_id, key[1]).ctx
    return _engine(plan_id, DEFAULT_RES).ctx


def _layer_params(overrides: dict) -> dict:
    """Layer params with a request's overrides; unknown or mistyped ones are a 422."""
    try:
        return load_layer_params(overrides=overrides)
    except (ValueError, TypeError) as e:
        raise HTTPException(422, str(e)) from e


def _b64(a: np.ndarray, dtype: str) -> str:
    return base64.b64encode(np.ascontiguousarray(a, dtype=dtype).tobytes()).decode()


def wall_fill(ctx) -> tuple[np.ndarray, np.ndarray]:
    """Display only: cells to paint with the nearest room floor's value, so the heatmap runs under the
    drawn walls instead of stopping at the cells whose centre is on the floor (on walls off the grid
    axes that left white stair steps between floor and wall). Filled: wall cells, room doors' openings, and
    enclosed pockets smaller than SLIVER_AREA (gaps where wall pieces meet), each only where it is
    nearer the room floor than the outside (exterior and real voids such as shafts). Partitions fill
    from both sides up to their centre line, exterior walls and entrance doors only on the inner half,
    so nothing shows past a wall's outer face. Returns (cells, source cells), flat indices; the layers
    themselves are unchanged."""
    g, floor = ctx.grid, ctx.room_floor
    if not floor.any():
        return np.zeros(0, np.int64), np.zeros(0, np.int64)
    doors = np.zeros(g.shape, bool)
    for d in ctx.doors:
        if d.id in ctx.room_door_ids:  # a door touching no room is ignored, not painted
            doors |= g.rasterize(shape(d.geometry))
    solid = (ctx.wall_r | doors) & ~floor
    rest = ~floor & ~solid
    lab, _ = ndimage.label(rest)
    sliver = rest & (np.bincount(lab.ravel())[lab] * g.res**2 < SLIVER_AREA)
    outside = rest & ~sliver
    d_floor, (iy, ix) = ndimage.distance_transform_edt(~floor, return_indices=True)
    d_out = ndimage.distance_transform_edt(~outside) if outside.any() else np.full(g.shape, np.inf)
    cells = np.flatnonzero((solid | sliver) & (d_floor <= d_out))
    return cells, (iy * g.shape[1] + ix).ravel()[cells]


def _stats(a: np.ndarray, region: np.ndarray) -> dict:
    v = a[region]
    if v.size == 0:
        return {"min": 0, "max": 0, "mean": 0, "nonzero": 0}
    return {"min": float(v.min()), "max": float(v.max()), "mean": float(v.mean()), "nonzero": float((v > 1e-3).mean())}


def floor_area(plan: PlanModel) -> float:
    """m2: the plan's spaces (overlaps counted once), summed over its levels."""
    return sum(unary_union([shape(s.geometry) for s in lv.spaces]).area for lv in plan.levels if lv.spaces)


# plan file -> (its mtime, its floor area): the plan list loads each file once
_areas: dict[Path, tuple[float, float]] = {}


def _area(path: Path) -> float:
    mtime = path.stat().st_mtime
    if path not in _areas or _areas[path][0] != mtime:
        _areas[path] = (mtime, floor_area(load_plan(path)))
    return _areas[path][1]


@app.get("/api/plans")
def plans():
    """Every plan with its floor area, smallest first (to pick out the large plans)."""
    with _lock:
        entries = [
            {
                "id": pid,
                "group": pid.split("/")[0],
                "name": pid.split("/", 1)[1],
                "file": str(p.relative_to(ROOT)),
                "area": round(_area(p), 1),
            }
            for pid, p in _discover().items()
        ]
    return sorted(entries, key=lambda e: (e["area"], e["id"]))


@app.get("/api/plans/{plan_id:path}")
def plan(plan_id: str):
    with _lock:
        pm, furniture, n_furniture = _plan(plan_id)
    return {
        "plan": pm.model_dump(mode="json", by_alias=True),
        "issues": [asdict(i) for i in validate(pm)],
        "furniture_ignored": n_furniture,
        # the first level's furniture, left out of the plan the layers read: listed in the Parse results only
        "furniture": furniture,
        "walkable": walkable_floor(pm.levels[0]),
    }


# m: what two drawings must differ by to count as changed (their coordinates are rounded alike); m2: smaller
# pieces of wall changed are where two walls meet differently, not a change
SAME = 1e-3
CHANGE_AREA = 0.01


def _same(a, b) -> bool:
    """Two furniture outlines the same, give or take SAME."""
    return a.symmetric_difference(b).area < SAME * max(a.length, b.length)


@app.get("/api/changes")
def changes(base: str = Query(...), revised: str = Query(...)):
    """What a revised drawing changes in a plan (ADR 0152), for the plan to show the change as it happens: the
    walls taken out (`walls_removed`, the base's wall area the revision no longer has) and put up
    (`walls_added`), as GeoJSON MultiPolygons (null: none), and the furniture each has that the other has not
    (`furniture_removed`, `furniture_added`: as /api/plans lists it)."""
    with _lock:
        (a, fa, _), (b, fb, _) = _plan(base), _plan(revised)

    def walls(pm: PlanModel):
        return unary_union([shape(w.geometry) for w in pm.levels[0].walls])

    def pieces(g) -> dict | None:
        kept = [p for p in polygons_of(g) if p.area >= CHANGE_AREA]
        return to_geojson(MultiPolygon(kept)) if kept else None

    wa, wb = walls(a), walls(b)

    def only(xs: list[dict], ys: list[dict]) -> list[dict]:
        other = [shape(y["geometry"]) for y in ys]
        return [x for x in xs if not any(_same(shape(x["geometry"]), o) for o in other)]

    return {
        "walls_removed": pieces(wa.difference(wb.buffer(SAME))),
        "walls_added": pieces(wb.difference(wa.buffer(SAME))),
        "furniture_removed": only(fa, fb),
        "furniture_added": only(fb, fa),
    }


@app.get("/api/meta")
def meta():
    params = load_layer_params()
    layers = []
    for name, ld in REGISTRY.items():
        sch = ld.schema()
        for p in sch["params"]:
            p["value"] = getattr(params[name], p["name"])
        layers.append(sch)
    return {"layers": layers, "body_radius": ADULT_BODY_RADIUS, "vision": _field(load_vision_params())}


# a plan on a grid, for a body: every grid request (/api/fits) has these, and the layer requests extend it
class FitsRequest(BaseModel):
    plan_id: str
    res: float = Field(DEFAULT_RES, ge=MIN_RES, le=0.5)
    body_radius: float = Field(ADULT_BODY_RADIUS, ge=0.0, le=1.0)


class LayersRequest(FitsRequest):
    layer_params: dict[str, dict[str, float]] = Field(default_factory=dict)


@app.post("/api/layers")
def layers(req: LayersRequest):
    t0 = time.perf_counter()
    params = _layer_params(req.layer_params)
    with _lock:
        eng = _engine(req.plan_id, req.res)
        eng.ctx.warnings.clear()
        out = {name: eng.layer(name, req.body_radius, params[name]) for name in REGISTRY}
        warnings = list(dict.fromkeys(eng.ctx.entrance_warnings + eng.ctx.warnings))
    g, domain = eng.grid, eng.ctx.room_floor
    fill, fill_from = wall_fill(eng.ctx)
    return {
        "grid": g.to_dict(),
        "body_radius": req.body_radius,
        "layer_params": {k: asdict(v) for k, v in params.items()},
        "domain": _b64(domain, "u1"),
        # display only: wall cells drawn with the value of floor cell `from` (heatmap meets the walls)
        "wall_fill": {"cells": _b64(fill, "<i4"), "from": _b64(fill_from, "<i4")},
        "entrances": [e.to_dict() for e in eng.ctx.entrances],
        "door_status": eng.ctx.door_status(req.body_radius),
        "layers": {k: _b64(v, "<f4") for k, v in out.items()},
        "stats": {k: _stats(v, domain) for k, v in out.items()},
        "warnings": warnings,
        "elapsed_s": round(time.perf_counter() - t0, 3),
    }


class LinesRequest(LayersRequest):
    layer: str
    # sampled lines (Path Activity's trips); ignored by layers that sample nothing
    count: int = Field(40, ge=0, le=500)
    seed: int = Field(0, ge=0)


@app.post("/api/lines")
def layer_lines(req: LinesRequest):
    """The geometry a layer's values are computed from, as polylines in plan metres (ADR 0052): Path
    Activity's trips along their routes, Exterior Visibility's sight rays. Display only."""
    if req.layer not in REGISTRY or REGISTRY[req.layer].lines is None:
        raise HTTPException(422, f"layer {req.layer!r} draws no lines")
    t0 = time.perf_counter()
    params = _layer_params(req.layer_params)
    with _lock:
        eng = _engine(req.plan_id, req.res)
        out = eng.lines(req.layer, req.body_radius, params[req.layer], req.count, req.seed)
    return {"layer": req.layer, "lines": out, "elapsed_s": round(time.perf_counter() - t0, 3)}


Vec3 = tuple[float, float, float]


class Viewer(BaseModel):
    id: int
    # plan metres, z above the level: the eyes, and the posed head's line of sight and top (ADR 0086, 0089)
    eye: Vec3
    forward: Vec3
    up: Vec3
    # where the figure's body stands (plan x, y), hiding what lies below and behind its eyes; None: no body
    body: tuple[float, float] | None = None


class ViewRequest(BaseModel):
    plan_id: str
    viewers: list[Viewer] = Field(..., max_length=200)


def _check_viewers(req: ViewRequest) -> None:
    for v in req.viewers:
        if np.linalg.norm(v.forward) < 1e-9 or np.linalg.norm(v.up) < 1e-9:
            raise HTTPException(422, f"viewer {v.id}: forward and up must not be zero")


def _field(p) -> dict:
    """The visual field's angles (degrees) and body (shares of the eye height): what the workbench's viewer
    draws the field from, by the plan's rules (ADR 0088, 0089)."""
    return {k: getattr(p, k) for k in (*ISOPTER, "torso", "shoulders", "neck")}


def _look(ctx, v: Viewer, p):
    """Viewer `v`'s field of view across `ctx`'s plan (field/vision.py)."""
    return look(occluders(ctx, v.eye[2]), v.eye, v.forward, v.up, p, v.body)


@app.post("/api/view")
def views(req: ViewRequest):
    """Each viewer's field of view from their posed head across the plan (field/vision.py, ADR 0089), as the
    plan draws it (Display > FOV): `outline`, the floor it sees, and `binocular`, the part both eyes see
    (polygons, plan metres); `gaze`, where the line of sight ends (x, y, z) and what ends it; `depth`, the
    vision z-buffer's near and far depths (m from the eyes, Display > Vision z-buffer)."""
    t0 = time.perf_counter()
    p = load_vision_params()
    _check_viewers(req)
    with _lock:
        ctx = _vision_ctx(req.plan_id)
        out = []
        for v in req.viewers:
            view = _look(ctx, v, p)
            out.append(
                {
                    "id": v.id,
                    "outline": outline(view.footprint),
                    "binocular": outline(view.binocular),
                    "gaze": [round(float(x), 3) for x in view.gaze],
                    "gaze_hit": view.gaze_hit.name.lower(),
                    "depth": [round(d, 3) for d in view.depth],
                }
            )
    return {"views": out, "elapsed_s": round(time.perf_counter() - t0, 3)}


@app.post("/api/reports")
def reports(req: ViewRequest):
    """The Sense step (ADR 0087, 0089): each viewer's report, every measure's reading of its field of view
    (as for /api/view) and the phrases they give, with the room its eyes are in. `measures` lists the
    measures' labels, units and summaries."""
    t0 = time.perf_counter()
    p = load_vision_params()
    params = load_measure_params()
    _check_viewers(req)
    with _lock:
        ctx = _vision_ctx(req.plan_id)
        out = [{"id": v.id, **report(_look(ctx, v, p), standpoint(ctx, v.eye), params)} for v in req.viewers]
    return {
        "measures": [m.schema() for m in MEASURES.values()],
        "reports": out,
        "elapsed_s": round(time.perf_counter() - t0, 3),
    }


@app.post("/api/fits")
def body_fits(req: FitsRequest):
    """Where the Move tool may put a body of `body_radius` (ADR 0064): Populate's own rule
    (`Context.floor_mask`), the cells where the body fits clear of walls and that a body of that size
    reaches from the entrance. uint8, [iy, ix], y up: 1 fits, 0 does not."""
    t0 = time.perf_counter()
    with _lock:
        eng = _engine(req.plan_id, req.res)
        fits = eng.ctx.floor_mask(req.body_radius)
    return {
        "grid": eng.grid.to_dict(),
        "body_radius": req.body_radius,
        "fits": _b64(fits, "u1"),
        "elapsed_s": round(time.perf_counter() - t0, 3),
    }


class PopulateRequest(LayersRequest):
    layer: str
    # layers averaged with `layer` (ADR 0018, 0026); the workbench sends every layer
    blend: list[str] = Field(default_factory=list)
    # 0-1 per layer (missing = the layer's default, ADR 0051): its weight in that mean, the influence sliders (ADR 0045)
    influence: dict[str, float] = Field(default_factory=dict)
    count: int = Field(10, ge=0, le=500)
    seed: int = Field(0, ge=0)
    # sampling weight = max(layer value, 0.05) ** tolerance (ADR 0016, 0021, 0047, 0051); 1.5 = default, 1 = proportional
    tolerance: float = Field(TOLERANCE, ge=0.0, le=8.0)


@app.post("/api/populate")
def populate_plan(req: PopulateRequest):
    """Place `count` non-overlapping bodies with probability proportional to max(value, 0.05) ** tolerance,
    value = one layer, or its mean with the `blend` layers weighted by `influence` (ADR 0010, 0016, 0018,
    0026, 0045): black floor is unlikely, never impossible.
    Same request -> same placements."""
    for name in [req.layer, *req.blend]:
        if name not in REGISTRY:
            raise HTTPException(422, f"unknown layer {name!r}; have {sorted(REGISTRY)}")
    blend = [b for b in dict.fromkeys(req.blend) if b != req.layer]
    for name, w in req.influence.items():
        if name not in [req.layer, *blend]:
            raise HTTPException(422, f"influence for {name!r}, which is not among the populated layers")
        if not 0 <= w <= 1:
            raise HTTPException(422, f"influence of {name!r} must be within 0-1, got {w}")
    t0 = time.perf_counter()
    params = _layer_params(req.layer_params)
    with _lock:
        eng = _engine(req.plan_id, req.res)
        eng.ctx.warnings.clear()
        result = populate(
            eng,
            req.layer,
            req.count,
            req.body_radius,
            seed=req.seed,
            params=params[req.layer],
            tolerance=req.tolerance,
            blend=blend,
            blend_params={b: params[b] for b in blend},
            influence=req.influence,
        )
    return {
        "layer": req.layer,
        "blend": blend,
        "influence": layer_influence([req.layer, *blend], req.influence),
        "body_radius": req.body_radius,
        "tolerance": req.tolerance,
        "requested": result.requested,
        "placements": [p.to_dict() for p in result.placements],
        "warnings": result.warnings,
        "elapsed_s": round(time.perf_counter() - t0, 3),
    }


class Walker(BaseModel):
    # where the walks start (plan m) and the walker's body radius (m)
    x: float
    y: float
    r: float = Field(ADULT_BODY_RADIUS, ge=0.05, le=1.0)


class Goal(BaseModel):
    name: str
    x: float
    y: float


class Standing(BaseModel):
    # another figure standing on the plan: its centre (m) and body radius
    x: float
    y: float
    r: float = Field(ADULT_BODY_RADIUS, ge=0.05, le=1.0)


class WalkRequest(BaseModel):
    plan_id: str
    res: float = Field(DEFAULT_RES, ge=MIN_RES, le=0.5)
    walker: Walker
    goals: list[Goal] = Field(..., min_length=1, max_length=8)
    # which goal's route is walked (an index into `goals`)
    walked: int = Field(0, ge=0)
    others: list[Standing] = Field(default_factory=list, max_length=50)


@app.post("/api/walk")
def walk_along(req: WalkRequest):
    """The ways a figure might walk (sense/walk.py, ADR 0151, 0152): the routes from the walker to each of the
    designer's goals (`routes`: polylines, plan m, and lengths; null where out of reach), round the drawing's
    furniture and the `others` standing there, and the walk along the `walked` one: its samples ([x, y,
    heading]) and how far along each is (`s`). The same request answers at once a second time (kept,
    WALKS_KEPT)."""
    if req.walked >= len(req.goals):
        raise HTTPException(422, f"walked {req.walked}: there are {len(req.goals)} goals")
    key = req.model_dump_json()
    with _lock:
        if key in _walks:
            _walks.move_to_end(key)
            return _walks[key]
    t0 = time.perf_counter()
    p = load_walk_params()
    w = req.walker
    with _lock:
        eng = _engine(req.plan_id, req.res)
        furniture = furniture_of(_plan(req.plan_id)[1])
        others = [Body(o.x, o.y, o.r) for o in req.others]
        free = passable(eng.ctx, w.r, furniture, others)
        lines = [route(eng.ctx, free, (w.x, w.y), (g.x, g.y), p) for g in req.goals]
    walked = lines[req.walked]
    out = {
        "routes": [
            {"name": g.name, "line": line, "length": None if line is None else round(LineString(line).length, 2)}
            for g, line in zip(req.goals, lines, strict=True)
        ],
        "walked": req.walked,
        "walk": None if walked is None else walk(LineString(walked), p),
        "params": asdict(p),
        "elapsed_s": round(time.perf_counter() - t0, 3),
    }
    with _lock:
        _walks[key] = out
        while len(_walks) > WALKS_KEPT:
            _walks.popitem(last=False)
    return out

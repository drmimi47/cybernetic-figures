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
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from scipy import ndimage
from shapely.geometry import shape

from .cli import load_plan
from .field.compose import ADULT_BODY_RADIUS, DEFAULT_RES, FieldEngine
from .field.layers import REGISTRY, load_layer_params
from .model import PlanModel
from .seeds import TOLERANCE, populate
from .validate import validate

ROOT = Path(os.environ.get("KE_ROOT", Path.cwd())).resolve()
PLAN_DIRS = [
    ("synthetic", "fixtures/synthetic", "*.ifc"),
    ("revit", "fixtures/revit", "*.ifc"),
    ("swiss", "fixtures/swiss", "swiss_*.json"),
]
# m2: enclosed non-floor pockets smaller than this are gaps where wall pieces meet (filled for display);
# larger ones are real voids (shafts, ducts) and stay empty
SLIVER_AREA = 0.05
# m: finest grid a request may ask for, just below the 1" default (finer grids take minutes per plan)
MIN_RES = 0.02

app = FastAPI(title="Kinematic Entourage workbench API", version="0.2")
_lock = threading.Lock()
_plans: dict[str, tuple[PlanModel, int]] = {}
_engines: OrderedDict[tuple, FieldEngine] = OrderedDict()


def _discover() -> dict[str, Path]:
    found = {}
    for group, rel, pattern in PLAN_DIRS:
        d = ROOT / rel
        if d.is_dir():
            for p in sorted(d.glob(pattern)):
                found[f"{group}/{p.stem}"] = p
    return found


def without_furniture(plan: PlanModel) -> tuple[PlanModel, int]:
    """Copy of the plan with every obstacle removed, and how many were removed."""
    out = plan.model_copy(deep=True)
    n = sum(len(lv.obstacles) for lv in out.levels)
    for lv in out.levels:
        lv.obstacles = []
    return out, n


def _plan(plan_id: str) -> tuple[PlanModel, int]:
    if plan_id not in _plans:
        paths = _discover()
        if plan_id not in paths:
            raise HTTPException(404, f"unknown plan {plan_id!r}")
        _plans[plan_id] = without_furniture(load_plan(paths[plan_id]))
    return _plans[plan_id]


def _engine(plan_id: str, res: float) -> FieldEngine:
    key = (plan_id, round(res, 3))
    if key in _engines:
        _engines.move_to_end(key)
        return _engines[key]
    eng = FieldEngine(_plan(plan_id)[0], res=res, layer_params=load_layer_params())
    _engines[key] = eng
    while len(_engines) > 8:
        _engines.popitem(last=False)
    return eng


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
    axes that left white stair steps between floor and wall). Filled: wall cells, door openings, and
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


@app.get("/api/plans")
def plans():
    return [
        {"id": pid, "group": pid.split("/")[0], "name": pid.split("/", 1)[1], "file": str(p.relative_to(ROOT))}
        for pid, p in _discover().items()
    ]


@app.get("/api/plans/{plan_id:path}")
def plan(plan_id: str):
    with _lock:
        pm, n_furniture = _plan(plan_id)
    return {
        "plan": pm.model_dump(mode="json", by_alias=True),
        "issues": [asdict(i) for i in validate(pm)],
        "furniture_ignored": n_furniture,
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
    return {"layers": layers, "body_radius": ADULT_BODY_RADIUS}


class LayersRequest(BaseModel):
    plan_id: str
    res: float = Field(DEFAULT_RES, ge=MIN_RES, le=0.5)
    body_radius: float = Field(ADULT_BODY_RADIUS, ge=0.0, le=1.0)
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


class PopulateRequest(BaseModel):
    plan_id: str
    layer: str
    # layers averaged with `layer` (ADR 0018, 0026); the workbench sends every layer
    blend: list[str] = Field(default_factory=list)
    # 0-1 per layer (missing = 1): its weight in that mean, the workbench's influence sliders (ADR 0045)
    influence: dict[str, float] = Field(default_factory=dict)
    res: float = Field(DEFAULT_RES, ge=MIN_RES, le=0.5)
    body_radius: float = Field(ADULT_BODY_RADIUS, ge=0.0, le=1.0)
    count: int = Field(10, ge=0, le=500)
    seed: int = Field(0, ge=0)
    # sampling weight = max(layer value, 0.05) ** tolerance (ADR 0016, 0021, 0047); 2 = default, 1 = proportional
    tolerance: float = Field(TOLERANCE, ge=0.0, le=8.0)
    layer_params: dict[str, dict[str, float]] = Field(default_factory=dict)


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
        "influence": {k: req.influence.get(k, 1.0) for k in [req.layer, *blend]},
        "body_radius": req.body_radius,
        "tolerance": req.tolerance,
        "requested": result.requested,
        "placements": [p.to_dict() for p in result.placements],
        "warnings": result.warnings,
        "elapsed_s": round(time.perf_counter() - t0, 3),
    }

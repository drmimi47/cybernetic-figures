"""Export the clinic the home page's story is told in: what v1 computes on it, and the cast the site stages on it.

The site has no server: every plan, field, trip, population, view and route it draws was computed by v1 and saved
here once. v1 runs in-process (its API's own functions, no server). Prepare the plans first (clinic_plan.py), then
from the repo root:

    python -m uv run python site/scripts/export_clinic.py

Writes site/public/data/:
- clinic.json:
  - plan, revised, change: the furnished clinic and its revision (clinic_plan.py), as compact geometry, and v1's
    change between them (/api/changes);
  - graph: the plan as read, as an access graph: each space a node, each door a link, each space's depth in doors
    from the main entrance (v1's entrances, field/entrances.py);
  - field: the grid of the layers below; trips: Path Activity's own trips (/api/lines, ADR 0052);
  - population: Populate's body centres (/api/populate, ADR 0010, 0045);
  - example: the nurse at the front desk, before and after the revision, her views (/api/view), and a patient's
    routes (/api/walk, ADR 0151, 0152), with the share of them each view takes in;
  - cast: the site's staging of the population (see `stage`): each body as Populate placed it, or moved by the
    least that keeps it clear of the drawing's furniture (v1 places bodies on the plan without its furniture),
    sat on a bench or laid on an exam table it was placed on; the benches' and tables' own occupants; walkers
    along v1's routes round the furniture and everyone standing (/api/walk), with the room each has to keep right;
    the problem chapter's cut-outs and the render chapter's floor spots.
- field.png, path_activity.png, exterior_visibility.png: the layers (ADR 0026, 0045), grey = value, alpha =
  floor, row 0 = the plan's top.
"""

from __future__ import annotations

import base64
import itertools
import json
import math
import os
import random
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polylabel, unary_union

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parents[1] / "public" / "data"
CLINIC = "clinic/clinic"
OPEN = "clinic/clinic_open"
PLANS = "data/external/clinic"
# the clinic's grid (web/src/gridRes.ts: 4" for a plan of 2,451 m2, ADR 0130)
RES = 0.1016
# m: body radii (half the shoulder width, or the aid's clear width): adult 19", elderly 18", wheelchair 30" (ADR 0035, 0043)
ADULT_R = 0.2413
ELDERLY_R = 0.2286
CHAIR_R = 0.381
EYE = 1.56
# Populate (ADR 0045, 0051): the workbench's default influences
INFLUENCE = {"path_activity": 1.0, "exterior_visibility": 0.75}
COUNT = 110
SEED = 11
# Path Activity's trips drawn (of the layer's own, ADR 0052)
TRIPS = 420
TRIP_SEED = 3
# m: two spaces meeting along this much edge with no wall on it are open to each other (the access graph)
OPEN_EDGE = 0.7
# a space drawn as its middle line in the access graph (`spine`): a corridor, or a space at least SPINE_SLENDER
# times its largest inscribed circle's area, of at least SPINE_AREA m2; its outline sampled every SPINE_STEP m, the
# middle line kept where it is at least SPINE_KEEP of the space's half-width from the outline
SPINE_AREA = 12.0
SPINE_SLENDER = 3.2
# ... or a hub: a space with this many links, at least 1.6 times its inscribed circle's area
SPINE_DEGREE = 6
SPINE_STEP = 0.2
SPINE_KEEP = 0.72
SPINE_CLOSE = 0.4
# IFC furniture the drawing leaves off: wall-hung items, above the floor (no one stands on or behind them)
WALL_HUNG = ("Upper Cabinet", "Grab Bars", "Mirror", "Towel Dispenser", "Fire Extinguisher")
# m: drawn heights for what the IFC models through both storeys (the stair's guard rails, the elevator car) or as a
# flight (the stair, drawn as its first treads, as a plan cuts it)
DRAWN_HEIGHT = {"railing": 1.1, "stair": 0.36}
TALLEST = 1.2
# the clinic's front doors, on its east side into Central Waiting (plan m)
MAIN_ENTRANCE = (0.32, 31.7)
# the most bodies v1's walk takes as standing in the way (server.py WalkRequest)
OTHERS_MAX = 50

# the nurse example (clinic_plan.py: the front desk, and the counter in the opening the revision makes): the nurse
# at the desk, facing Central Waiting, then at the counter; a patient at the east end of Central Waiting, by the main
# entrance, and the person with them; where the patient might go
NURSE_DESK = (-13.1, 27.02, math.pi / 2)
NURSE_COUNTER = (-13.0, 27.55, math.pi / 2)
PATIENT = (-2.0, 31.7)
VISITOR = (-2.55, 31.05)
GOALS = [
    {"name": "Pharmacy", "x": -10.2, "y": 42.6},
    {"name": "Blood draw", "x": -5.6, "y": 24.8},
    {"name": "Waiting area", "x": -30.0, "y": 32.0},
]
WALKED = 0

# the walkers: who goes where in a clinic's day, between named rooms (plan m); each walks there, waits, and walks
# back. `chair`: a wheelchair user (its route kept a chair's width clear). Each route keeps clear of the ones before
# it, so the chairs, which need the most room, come first
WALKS = [
    ("Entrance to the activity area, by chair", (-1.0, 31.6), (-25.5, 32.6), True),
    ("Waiting to the pharmacy, by chair", (-16.0, 30.2), (-10.6, 41.6), True),
    ("Entrance to pharmacy", (-0.9, 31.2), (-10.2, 42.4), False),
    ("Entrance to the activity area", (-0.9, 32.3), (-27.5, 30.6), False),
    ("Entrance to blood draw", (-1.2, 30.2), (-5.6, 24.9), False),
    ("Waiting to the lab", (-6.5, 29.6), (-2.6, 20.4), False),
    ("Waiting to immunizations", (-17.0, 33.6), (-21.3, 24.4), False),
    ("Activity area to weights and measures", (-30.5, 30.2), (-37.4, 26.4), False),
    ("Activity area to weights and measures, north", (-31.5, 33.4), (-37.4, 35.9), False),
    ("Weights and measures to an exam room", (-37.4, 26.2), (-33.2, 20.6), False),
    ("Weights and measures to an exam room, north", (-37.4, 36.1), (-30.8, 42.6), False),
    ("Provider cubicles to an exam room", (-46.3, 42.7), (-34.6, 42.7), False),
    ("Provider cubicles to an exam room, south", (-46.3, 20.6), (-29.2, 20.7), False),
    ("Team room to the provider cubicles", (-50.2, 32.6), (-46.0, 40.8), False),
    ("Team room to the provider cubicles, south", (-50.2, 30.8), (-46.0, 22.6), False),
    ("Pediatric waiting to weights and measures", (-31.6, 26.6), (-37.4, 26.8), False),
    ("North corridor", (-38.6, 40.0), (-24.6, 40.0), False),
    ("South corridor", (-38.6, 23.4), (-21.6, 23.4), False),
    ("Pharmacy to the offices", (-10.4, 42.2), (-3.2, 45.4), False),
    ("Entrance to patient admin", (-1.0, 32.9), (-5.0, 38.8), False),
    ("Lab to the specimen toilet", (-2.8, 20.6), (-1.6, 27.6), False),
]
# m: how far a walker keeps right of its route where the floor allows, and the clearance it keeps beyond its body
LANE = 0.32
LANE_CLEAR = 0.04
# m: the most a route's point is moved to clear a doorway's jamb (`nudge`)
JAMB = 0.16
# a bench's seats (m apart, at most); the lying body's root, from an exam table's middle toward its head end (m;
# the lie pose: head about 0.7 m from the waist, feet about 1.0 m)
SEAT = 0.62
HEAD_SHIFT = 0.1
# a counter within this of a body's edge (m) is one it stands at (the desk pose: hands on the top), at this gap
AT_COUNTER = 0.45
COUNTER_GAP = 0.17
COUNTER_CATS = ("counter", "sink", "reception")
# the benches and tables Populate left empty that the site fills, as shares
BENCH_FILL = 0.55
TABLE_FILL = 0.7
# the problem chapter's cut-outs: how many, in which part of the plan (m), and how far apart
CUTOUTS = 44
CUT_AREA = (-22.0, 17.5, 0.2, 47.0)
CUT_GAP = 1.6
# the render chapter's floor: around this point (Central Waiting's open middle)
RENDER_AT = (-6.0, 31.2)


def rnd(coords, nd: int = 3):
    if isinstance(coords, (int, float)):
        return round(float(coords), nd)
    return [rnd(c, nd) for c in coords]


def polys(geom: dict | None) -> list:
    """GeoJSON Polygon or MultiPolygon -> a list of polygons (each a list of rings), rounded."""
    if not geom:
        return []
    if geom["type"] == "Polygon":
        return [rnd(geom["coordinates"])]
    if geom["type"] == "MultiPolygon":
        return [rnd(p) for p in geom["coordinates"]]
    return []


def poly_of(p: list) -> Polygon:
    return Polygon(p[0], p[1:])


def drawn_height(f: dict) -> float:
    """The height the site draws a piece of furniture at (m): the IFC's, but DRAWN_HEIGHT's for a railing or stair,
    and at most TALLEST (the elevator car)."""
    h = DRAWN_HEIGHT.get(f["category"], f.get("height") or 0.9)
    return round(min(h, TALLEST), 3)


def compact_plan(resp: dict) -> dict:
    lv = resp["plan"]["levels"][0]
    walls = [p for w in lv["walls"] for p in polys(w["geometry"])]
    from shapely.geometry import shape

    allg = unary_union([shape(w["geometry"]) for w in lv["walls"]] + [shape(s["geometry"]) for s in lv["spaces"]])
    x0, y0, x1, y1 = allg.bounds
    return {
        "bounds": rnd([x0, y0, x1, y1]),
        "walls": walls,
        "doors": [
            {
                "poly": polys(o["geometry"])[0],
                "swing": polys(o.get("swing")),
                "width": o.get("width"),
                "exterior": bool(o.get("exterior")),
            }
            for o in lv["openings"]
            if o["kind"] == "door"
        ],
        "windows": [
            {"poly": polys(o["geometry"])[0], "sill": o.get("sill_height"), "head": o.get("head_height")}
            for o in lv["openings"]
            if o["kind"] == "window"
        ],
        "spaces": [
            {"id": s["id"], "name": s["name"], "type": s.get("space_type"), "poly": polys(s["geometry"])[0]}
            for s in lv["spaces"]
        ],
        "furniture": [
            {
                "category": f["category"],
                "name": f.get("name"),
                "poly": polys(f["geometry"])[0],
                "height": drawn_height(f),
            }
            for f in resp["furniture"]
            if not any(w in (f.get("name") or "") for w in WALL_HUNG)
        ],
        "walkable": polys(resp["walkable"]),
    }


def decode(b64: str, dtype: str, shape_: tuple[int, int] | None = None) -> np.ndarray:
    a = np.frombuffer(base64.b64decode(b64), dtype=dtype)
    return a.reshape(shape_) if shape_ else a


def save_layer(values: np.ndarray, floor: np.ndarray, path: Path) -> None:
    """Grey = value, alpha = floor; flipped so row 0 is the plan's top (the grid's y is up)."""
    v = np.clip(values, 0, 1)
    img = np.dstack([(v * 255).astype(np.uint8), (floor * 255).astype(np.uint8)])
    Image.fromarray(img[::-1], mode="LA").save(path, optimize=True)


def seen_share(lines: list, outline: list) -> float:
    area = unary_union([poly_of(p).buffer(0) for p in outline])
    tot = sum(LineString(r).length for r in lines)
    return sum(LineString(r).intersection(area).length for r in lines) / tot if tot else 0.0


# ---------------------------------------------------------------------------------------------------------------
# the plan as read: an access graph


def spine(g: Polygon) -> list[list[tuple[float, float]]]:
    """A long space's middle line (its medial axis): the Voronoi edges of points along its outline that lie at least
    SPINE_KEEP of its half-width inside it (which cuts off the branches into its corners), merged, the stubs shorter
    than its width dropped, simplified."""
    import shapely
    from shapely.geometry import MultiPoint
    from shapely.ops import linemerge

    # the outline without its notches (a column, a door's reveal): closed by SPINE_CLOSE
    g = g.buffer(SPINE_CLOSE, join_style=2).buffer(-SPINE_CLOSE, join_style=2).intersection(g.envelope)
    if g.geom_type != "Polygon":
        return []
    half = g.area / (g.length / 2) / 2  # a strip's half-width: area / half its perimeter, halved
    pts = []
    for ring in [g.exterior, *g.interiors]:
        n = max(12, int(ring.length / SPINE_STEP))
        pts += [ring.interpolate(ring.length * k / n) for k in range(n)]
    edges = shapely.voronoi_polygons(MultiPoint(pts), only_edges=True)
    bound = g.boundary
    keep = []
    for e in getattr(edges, "geoms", [edges]):
        if not g.contains(e):
            continue
        a, b = Point(e.coords[0]), Point(e.coords[-1])
        if min(bound.distance(a), bound.distance(b)) >= SPINE_KEEP * half:
            keep.append(e)
    if not keep:
        return []
    merged = linemerge(unary_union(keep))
    parts = [p for p in getattr(merged, "geoms", [merged]) if p.length >= 2 * half]
    return [rnd(list(p.simplify(0.15).coords), 2) for p in parts]


def access_graph(plan: dict, entrances: list[tuple[float, float]]) -> dict:
    """Each space a node (at its most interior point), each door a link between the two spaces it opens (the two it
    overlaps most, within 0.3 m), an exterior door a link to the outside, and two spaces meeting along an edge with
    no wall on it linked too; depth = spaces from the main entrance (the space it opens into is 1), by breadth-first
    search. (v1's room types are its classifier's, by name: it reads "CENTRAL MECH. RM." as an entrance, so the main
    entrance is named here, MAIN_ENTRANCE.) A long space (a corridor, a strip of waiting) is drawn as its middle
    line (`spine`): its node sits on it, and each of its links meets it at the point nearest the door (pa, pb: where
    a link meets its two spaces)."""
    shapes = [poly_of(s["poly"]).buffer(0) for s in plan["spaces"]]
    nodes = []
    for s, g in zip(plan["spaces"], shapes, strict=True):
        c = polylabel(g, 0.05) if g.geom_type == "Polygon" else g.representative_point()
        nodes.append(
            {
                "x": round(c.x, 2),
                "y": round(c.y, 2),
                "type": s["type"],
                "name": s["name"],
                "area": round(g.area, 1),
                "spine": [],
            }
        )
    links = []
    for d in plan["doors"]:
        dg = poly_of(d["poly"])
        reach = dg.buffer(0.3)
        hit = sorted(
            ((reach.intersection(g).area, i) for i, g in enumerate(shapes) if reach.intersects(g)), reverse=True
        )
        hit = [i for a, i in hit if a > 0.02][:2]
        c = dg.centroid
        if len(hit) == 2:
            links.append(
                {"a": hit[0], "b": hit[1], "x": round(c.x, 2), "y": round(c.y, 2), "exterior": False, "open": False}
            )
        elif len(hit) == 1 and d["exterior"]:
            links.append(
                {"a": hit[0], "b": -1, "x": round(c.x, 2), "y": round(c.y, 2), "exterior": True, "open": False}
            )
    # two spaces that meet along an edge no wall stands on (a room separation line, an open archway) are linked too
    from shapely.strtree import STRtree

    walls = unary_union([poly_of(p) for p in plan["walls"]]).buffer(0.03)
    tree = STRtree(shapes)
    seen_pairs = {(min(lk["a"], lk["b"]), max(lk["a"], lk["b"])) for lk in links if lk["b"] >= 0}
    for i, g in enumerate(shapes):
        for j in tree.query(g.buffer(0.1)):
            j = int(j)
            if j <= i or (i, j) in seen_pairs:
                continue
            band = g.buffer(0.08).intersection(shapes[j].buffer(0.08)).difference(walls)
            if band.is_empty or band.area / 0.16 < OPEN_EDGE:
                continue
            parts = getattr(band, "geoms", [band])
            c = max(parts, key=lambda q: q.area).representative_point()
            links.append({"a": i, "b": j, "x": round(c.x, 2), "y": round(c.y, 2), "exterior": False, "open": True})
            seen_pairs.add((i, j))
    ext = [lk for lk in links if lk["exterior"]]
    # the entrances v1 finds, matched to the exterior links (a double door is one entrance)
    ent: list[dict] = []
    for ex, ey in entrances:
        lk = min(ext, key=lambda q: math.hypot(q["x"] - ex, q["y"] - ey)) if ext else None
        if lk is not None and all(math.hypot(lk["x"] - o["x"], lk["y"] - o["y"]) > 1.5 for o in ent):
            ent.append(lk)
    main = min(ent, key=lambda lk: math.hypot(lk["x"] - MAIN_ENTRANCE[0], lk["y"] - MAIN_ENTRANCE[1])) if ent else None
    depth = [-1] * len(nodes)
    adj: dict[int, list[int]] = {i: [] for i in range(len(nodes))}
    for lk in links:
        if lk["b"] >= 0:
            adj[lk["a"]].append(lk["b"])
            adj[lk["b"]].append(lk["a"])
    if main is not None:
        depth[main["a"]] = 1
        q = deque([main["a"]])
        while q:
            i = q.popleft()
            for j in adj[i]:
                if depth[j] < 0:
                    depth[j] = depth[i] + 1
                    q.append(j)
    for n, dp in zip(nodes, depth, strict=True):
        n["depth"] = dp

    # the long spaces and the hubs, drawn as their middle lines
    degree = [len(adj[i]) + sum(1 for lk in ext if lk["a"] == i) for i in range(len(nodes))]
    spines: list[list] = []
    for i, (n, g) in enumerate(zip(nodes, shapes, strict=True)):
        sp: list = []
        if g.geom_type == "Polygon" and g.area >= SPINE_AREA:
            c = Point(n["x"], n["y"])
            slender = g.area / (math.pi * g.boundary.distance(c) ** 2)
            if n["type"] == "corridor" or slender >= SPINE_SLENDER or (degree[i] >= SPINE_DEGREE and slender >= 1.6):
                sp = spine(g)
        if sp:
            # the node on its middle line, nearest its most interior point
            c = Point(n["x"], n["y"])
            q = min((LineString(p).interpolate(LineString(p).project(c)) for p in sp), key=lambda q: q.distance(c))
            n["x"], n["y"] = round(q.x, 2), round(q.y, 2)
        n["spine"] = sp
        spines.append(sp)

    def attach(i: int, x: float, y: float) -> list[float]:
        """Where a link through (x, y) meets space i: its node, or the nearest point of its middle line."""
        if not spines[i]:
            return [nodes[i]["x"], nodes[i]["y"]]
        p = Point(x, y)
        line = min((LineString(q) for q in spines[i]), key=lambda q: q.distance(p))
        q = line.interpolate(line.project(p))
        return [round(q.x, 2), round(q.y, 2)]

    for lk in links:
        lk["pa"] = attach(lk["a"], lk["x"], lk["y"])
        lk["pb"] = attach(lk["b"], lk["x"], lk["y"]) if lk["b"] >= 0 else None
    return {
        "nodes": nodes,
        "links": links,
        "entrances": [{"x": lk["x"], "y": lk["y"], "main": lk is main} for lk in ent],
        "max_depth": max(depth),
    }


# ---------------------------------------------------------------------------------------------------------------
# the cast


class Floor:
    """The drawing's solids for the cast: walls (the base plan's, so the wall the revision removes stands), the ground
    off the floor, and the furniture of both drawings (a body stays clear of the desk and of the counter after it)."""

    def __init__(self, plan: dict, revised: dict):
        walls = unary_union([poly_of(p) for p in plan["walls"]])
        floor = unary_union([poly_of(p) for p in plan["walkable"]])
        x0, y0, x1, y1 = plan["bounds"]
        self.solid = unary_union([walls, box(x0 - 3, y0 - 3, x1 + 3, y1 + 3).difference(floor)])
        names = {(f["name"], tuple(map(tuple, f["poly"][0]))) for f in plan["furniture"]}
        extra = [f for f in revised["furniture"] if (f["name"], tuple(map(tuple, f["poly"][0]))) not in names]
        self.furn = plan["furniture"] + extra
        self.fshape = [poly_of(f["poly"]) for f in self.furn]
        self.bodies: list[tuple[float, float, float]] = []

    def clear(self, x: float, y: float, skip: set[int] = frozenset(), bodies: bool = True) -> float:
        """Distance from (x, y) to the nearest wall, edge of the floor, piece of furniture (but `skip`) or body edge."""
        p = Point(x, y)
        d = self.solid.distance(p)
        for i, g in enumerate(self.fshape):
            if i not in skip:
                d = min(d, g.distance(p))
        if bodies:
            for bx, by, br in self.bodies:
                d = min(d, math.hypot(bx - x, by - y) - br)
        return d

    def clear_line(self, a: tuple[float, float], b: tuple[float, float], bodies: bool = True) -> float:
        """The least distance from the segment a-b to the drawing (0 if it crosses it), and to the bodies' edges."""
        s = LineString([a, b]) if math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-9 else Point(a)
        d = self.solid.distance(s)
        for g in self.fshape:
            d = min(d, g.distance(s))
        if bodies:
            for bx, by, br in self.bodies:
                d = min(d, s.distance(Point(bx, by)) - br)
        return d

    def fits(self, x: float, y: float, r: float, skip: set[int] = frozenset()) -> bool:
        return self.clear(x, y, skip) >= r + 0.03

    def free_near(
        self, x: float, y: float, r: float, reach: float = 1.4, lines: list[tuple[LineString, float]] = ()
    ) -> tuple[float, float] | None:
        """The nearest point to (x, y) where a body of `r` fits, within `reach`, and at least `d` m from each of
        `lines` (a line and the distance to keep from it)."""
        for k in range(0, int(reach / 0.08) + 1):
            d = k * 0.08
            n = 1 if d == 0 else max(8, int(2 * math.pi * d / 0.08))
            for j in range(n):
                a = 2 * math.pi * j / n
                px, py = x + d * math.cos(a), y + d * math.sin(a)
                if self.fits(px, py, r) and all(ln.distance(Point(px, py)) >= keep for ln, keep in lines):
                    return px, py
        return None


def bench_seats(f: dict, g: Polygon, floor: Floor) -> list[dict]:
    """A bench's seats along its middle, each facing its open side (the side with more clear floor in front)."""
    ring = list(g.exterior.coords)
    (ax, ay), (bx, by), (cx_, cy_) = ring[0], ring[1], ring[2]
    e1, e2 = math.hypot(bx - ax, by - ay), math.hypot(cx_ - bx, cy_ - by)
    u = ((bx - ax) / e1, (by - ay) / e1) if e1 >= e2 else ((cx_ - bx) / e2, (cy_ - by) / e2)
    length = max(e1, e2)
    c = g.centroid
    nx, ny = -u[1], u[0]
    i = floor.fshape.index(g)
    ahead = lambda s: floor.clear(c.x + nx * s * 0.75, c.y + ny * s * 0.75, {i}, bodies=False)  # noqa: E731
    sign = 1 if ahead(1) >= ahead(-1) else -1
    n = max(1, int((length + 0.05) // SEAT))
    out = []
    for k in range(n):
        t = -length / 2 + length / (2 * n) + k * length / n
        out.append(
            {
                "x": c.x + u[0] * t - nx * sign * 0.04,
                "y": c.y + u[1] * t - ny * sign * 0.04,
                "h": math.atan2(ny * sign, nx * sign),
                "bench": i,
            }
        )
    return out


def table_head(f: dict, g: Polygon, floor: Floor) -> tuple[float, float, float, float, float, float]:
    """An exam table's lying spot: its middle shifted toward the head end (the end with less floor beyond it), the
    head direction, and the side a clinician stands (the long side with more clear floor)."""
    ring = list(g.exterior.coords)
    (ax, ay), (bx, by), (cx_, cy_) = ring[0], ring[1], ring[2]
    e1, e2 = math.hypot(bx - ax, by - ay), math.hypot(cx_ - bx, cy_ - by)
    u = ((bx - ax) / e1, (by - ay) / e1) if e1 >= e2 else ((cx_ - bx) / e2, (cy_ - by) / e2)
    length, width = max(e1, e2), min(e1, e2)
    c = g.centroid
    i = floor.fshape.index(g)

    def end(s: int) -> float:
        return floor.clear(c.x + u[0] * s * (length / 2 + 0.3), c.y + u[1] * s * (length / 2 + 0.3), {i}, bodies=False)

    s = 1 if end(1) <= end(-1) else -1
    hx, hy = u[0] * s, u[1] * s
    nx, ny = -u[1], u[0]

    def side(k: int) -> float:
        return floor.clear(c.x + nx * k * (width / 2 + 0.45), c.y + ny * k * (width / 2 + 0.45), {i}, bodies=False)

    k = 1 if side(1) >= side(-1) else -1
    return c.x + hx * HEAD_SHIFT, c.y + hy * HEAD_SHIFT, hx, hy, nx * k, ny * k


def stage(plan: dict, revised: dict, population: list[dict], example: dict) -> dict:
    floor = Floor(plan, revised)
    rnd_ = random.Random(17)
    furn = floor.furn
    benches = [i for i, f in enumerate(furn) if f["category"] == "bench"]
    tables = [i for i, f in enumerate(furn) if f["category"] == "bed"]
    counters = [i for i, f in enumerate(furn) if f["category"] in COUNTER_CATS and (f["height"] or 0) <= 1.1]
    seats = {i: bench_seats(furn[i], floor.fshape[i], floor) for i in benches}
    taken_seats: set[tuple[int, int]] = set()
    taken_tables: set[int] = set()

    # the example's people first: everyone else keeps clear of them
    nx_, ny_, _ = example["nurse"]["desk"]
    cx_, cy_, _ = example["nurse"]["counter"]
    floor.bodies += [(nx_, ny_, ADULT_R), (cx_, cy_, ADULT_R)]
    floor.bodies += [(*example["patient"], ELDERLY_R), (*example["visitor"], ADULT_R)]

    placed = []
    patients = []
    moved = 0
    for p in population:
        x, y = p["x"], p["y"]
        h = p.get("heading")
        dist = [g.distance(Point(x, y)) for g in floor.fshape]
        on = [i for i, d in enumerate(dist) if d < ADULT_R + 0.02]
        near_bench = [i for i in benches if dist[i] < 1.0]
        kind = "stand"
        spot = None
        # on a bench, or by one: sit on its nearest free seat
        for i in sorted(set(on + near_bench) & set(benches), key=lambda i: dist[i]):
            free = [(k, s) for k, s in enumerate(seats[i]) if (i, k) not in taken_seats]
            if free:
                k, s = min(free, key=lambda ks: math.hypot(ks[1]["x"] - x, ks[1]["y"] - y))
                taken_seats.add((i, k))
                kind, spot = "sit", (s["x"], s["y"], s["h"], i)
                break
        # on an exam table: lie on it
        if spot is None:
            for i in [i for i in on if i in tables and i not in taken_tables]:
                lx, ly, hx, hy, _, _ = table_head(furn[i], floor.fshape[i], floor)
                taken_tables.add(i)
                patients.append(
                    {
                        "x": round(lx, 3),
                        "y": round(ly, 3),
                        "hx": round(hx, 4),
                        "hy": round(hy, 4),
                        "table": i,
                        "placed": True,
                    }
                )
                kind, spot = "lie", (lx, ly, None, i)
                break
        if kind == "lie":
            placed.append(
                {"x": round(spot[0], 3), "y": round(spot[1], 3), "value": p["value"], "kind": "lie", "table": spot[3]}
            )
            continue
        if kind == "sit":
            placed.append(
                {
                    "x": round(spot[0], 3),
                    "y": round(spot[1], 3),
                    "h": round(spot[2], 4),
                    "value": p["value"],
                    "kind": "sit",
                    "bench": spot[3],
                }
            )
            floor.bodies.append((spot[0], spot[1], 0.22))
            continue
        # standing: moved by the least that clears furniture and the others
        if not floor.fits(x, y, ADULT_R):
            got = floor.free_near(x, y, ADULT_R)
            if got is None:
                print(f"  dropped a body at ({x:.2f}, {y:.2f}): no room within reach")
                continue
            x, y = got
            moved += 1
        # at a counter: stand at it, facing it, hands on its top
        cn = [(floor.fshape[i].distance(Point(x, y)), i) for i in counters]
        cn = [ci for ci in cn if ci[0] < ADULT_R + AT_COUNTER]
        if cn:
            _, i = min(cn)
            q = floor.fshape[i].exterior.interpolate(floor.fshape[i].exterior.project(Point(x, y)))
            d = math.hypot(x - q.x, y - q.y) or 1
            ux, uy = (x - q.x) / d, (y - q.y) / d
            tx, ty = q.x + ux * (ADULT_R + COUNTER_GAP), q.y + uy * (ADULT_R + COUNTER_GAP)
            if floor.clear(tx, ty, {i}) >= ADULT_R + 0.03 and floor.fshape[i].distance(Point(tx, ty)) >= ADULT_R + 0.1:
                x, y, h, kind = tx, ty, math.atan2(-uy, -ux), "counter"
        floor.bodies.append((x, y, ADULT_R))
        out = {
            "x": round(x, 3),
            "y": round(y, 3),
            "value": p["value"],
            "kind": kind,
            "clear": round(floor.clear(x, y, bodies=False), 3),
        }
        if h is not None:
            out["h"] = round(h, 4)
        placed.append(out)

    # the benches' and tables' own occupants, where Populate left them empty
    sitters = []
    for i in benches:
        for k, s in enumerate(seats[i]):
            if (i, k) in taken_seats or rnd_.random() > BENCH_FILL:
                continue
            if any(math.hypot(bx - s["x"], by - s["y"]) < br + 0.24 for bx, by, br in floor.bodies):
                continue
            taken_seats.add((i, k))
            floor.bodies.append((s["x"], s["y"], 0.22))
            sitters.append({"x": round(s["x"], 3), "y": round(s["y"], 3), "h": round(s["h"], 4), "bench": i})
    for i in tables:
        if i in taken_tables or rnd_.random() > TABLE_FILL:
            continue
        lx, ly, hx, hy, _, _ = table_head(furn[i], floor.fshape[i], floor)
        taken_tables.add(i)
        patients.append(
            {"x": round(lx, 3), "y": round(ly, 3), "hx": round(hx, 4), "hy": round(hy, 4), "table": i, "placed": False}
        )
    # a clinician beside each patient, on the table's open long side, toward the head, facing the table
    clinicians = []
    for pt in patients:
        i = pt["table"]
        _, _, hx, hy, sx, sy = table_head(furn[i], floor.fshape[i], floor)
        c = floor.fshape[i].centroid
        w = min(furn_dims(floor.fshape[i]))
        for along in (0.35, 0.0, 0.7, -0.3):
            x = c.x + sx * (w / 2 + ADULT_R + 0.2) + hx * along
            y = c.y + sy * (w / 2 + ADULT_R + 0.2) + hy * along
            if floor.fits(x, y, ADULT_R):
                floor.bodies.append((x, y, ADULT_R))
                clinicians.append({"x": round(x, 3), "y": round(y, 3), "h": round(math.atan2(-sy, -sx), 4), "table": i})
                break
    print(
        f"  cast: {len(placed)} placed ({moved} moved off furniture), {len(sitters)} sitters, {len(patients)} patients, {len(clinicians)} clinicians"
    )
    return {"floor": floor, "placed": placed, "sitters": sitters, "patients": patients, "clinicians": clinicians}


def furn_dims(g: Polygon) -> tuple[float, float]:
    ring = list(g.exterior.coords)
    (ax, ay), (bx, by), (cx_, cy_) = ring[0], ring[1], ring[2]
    return math.hypot(bx - ax, by - ay), math.hypot(cx_ - bx, cy_ - by)


def nudge(floor: Floor, x: float, y: float, r: float) -> tuple[float, float]:
    """(x, y), or the nearest point within JAMB of it clear of the drawing by r + 0.03 (the most clear one if none)."""
    if floor.clear(x, y, bodies=False) >= r + 0.03:
        return x, y
    best = (floor.clear(x, y, bodies=False), x, y)
    steps = int(JAMB / 0.02)
    cands = sorted(
        (
            (i * 0.02, j * 0.02)
            for i in range(-steps, steps + 1)
            for j in range(-steps, steps + 1)
            if 0 < math.hypot(i, j) * 0.02 <= JAMB
        ),
        key=lambda d: math.hypot(*d),
    )
    for dx, dy in cands:
        c = floor.clear(x + dx, y + dy, bodies=False)
        if c >= r + 0.03:
            return x + dx, y + dy
        if c > best[0]:
            best = (c, x + dx, y + dy)
    return best[1], best[2]


def resample(line: list, step: float) -> list[tuple[float, float]]:
    ls = LineString(line)
    n = max(1, math.ceil(ls.length / step))
    return [(p.x, p.y) for p in (ls.interpolate(ls.length * k / n) for k in range(n + 1))]


def lanes(floor: Floor, pts: list[tuple[float, float]], r: float) -> tuple[list[float], list[float]]:
    """How far right (and left) of the route's way a body of `r` can walk at each point, up to LANE, clear of
    walls, furniture and the bodies standing about; eased so a walker drifts, not jumps, between lanes."""
    right, left = [], []
    for k, (x, y) in enumerate(pts):
        a = pts[max(0, k - 1)]
        b = pts[min(len(pts) - 1, k + 1)]
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy) or 1
        nx, ny = dy / L, -dx / L  # to the right of the way
        for side, out in ((1, right), (-1, left)):
            got = 0.0
            for off in (LANE, 0.24, 0.16, 0.08):
                if floor.clear(x + nx * side * off, y + ny * side * off) >= r + LANE_CLEAR:
                    got = off
                    break
            out.append(got)
    # a lane is no wider than its neighbours allow within a metre (a walker takes a metre to drift over)
    span = 2
    ease = lambda v: [min(v[max(0, k - span) : k + span + 1]) for k in range(len(v))]  # noqa: E731
    right, left = ease(right), ease(left)
    # the site walks straight between the lane's points (WalkerSim): a stretch between two clear points that cuts a
    # corner narrows the lane at both its ends, one step at a time, until the whole lane is clear
    steps = (LANE, 0.24, 0.16, 0.08, 0.0)
    narrower = lambda v: max([s for s in steps if s < v - 1e-6], default=0.0)  # noqa: E731
    for side, lane in ((1, right), (-1, left)):
        for _ in range(len(steps)):
            at = [lane_point(pts, k, side * lane[k]) for k in range(len(pts))]
            bad = [
                k
                for k in range(len(pts) - 1)
                if (lane[k] or lane[k + 1]) and floor.clear_line(at[k], at[k + 1]) < r + LANE_CLEAR / 2
            ]
            if not bad:
                break
            for k in bad:
                lane[k] = narrower(lane[k])
                lane[k + 1] = narrower(lane[k + 1])
    return right, left


def lane_point(pts: list[tuple[float, float]], k: int, off: float) -> tuple[float, float]:
    """The route's point k moved `off` m right of its way (left if negative), as the site's WalkerSim places it."""
    a = pts[max(0, k - 1)]
    b = pts[min(len(pts) - 1, k + 1)]
    L = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
    return pts[k][0] + (b[1] - a[1]) / L * off, pts[k][1] - (b[0] - a[0]) / L * off


def clear_route(floor: Floor, pts: list[tuple[float, float]], r: float) -> list[tuple[float, float]]:
    """The route with a stretch that cuts the drawing between two clear points split at its middle, the new point
    nudged clear (down to 5 cm stretches)."""
    out = [pts[0]]
    for b in pts[1:]:
        stack = [(out[-1], b, 0)]
        while stack:
            a, c, depth = stack.pop()
            if depth >= 3 or floor.clear_line(a, c, bodies=False) >= r - 0.005:
                out.append(c)
                continue
            m = nudge(floor, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, r)
            # walk a-m first, then m-c
            stack.append((m, c, depth + 1))
            stack.append((a, m, depth + 1))
            # the stack pops a-m next; a is already in out
    return out


def cutouts(floor: Floor) -> list[dict]:
    r = random.Random(3)
    out: list[dict] = []
    x0, y0, x1, y1 = CUT_AREA
    guard = 0
    while len(out) < CUTOUTS and guard < 20000:
        guard += 1
        x, y = x0 + r.random() * (x1 - x0), y0 + r.random() * (y1 - y0)
        if floor.clear(x, y, bodies=False) < 0.34:
            continue
        if any(math.hypot(c["x"] - x, c["y"] - y) < CUT_GAP for c in out):
            continue
        out.append({"x": round(x, 3), "y": round(y, 3)})
    return out


def render_spots(floor: Floor, halves: list[float]) -> list[list[float]]:
    r = random.Random(21)
    cands = []
    for dx in np.arange(-7, 7.01, 0.5):
        for dy in np.arange(-4, 4.01, 0.5):
            x, y = RENDER_AT[0] + dx, RENDER_AT[1] + dy
            cands.append((math.hypot(dx * 0.7, dy), x, y))
    cands.sort()
    out: list[list[float]] = []
    for half in halves:
        for _, x, y in cands:
            if any(math.hypot(ox - x, oy - y) < 1.9 for ox, oy, _ in out):
                continue
            if floor.clear(x, y, bodies=False) < half + 0.12:
                continue
            out.append([round(x, 3), round(y, 3), round((r.random() - 0.5) * 2 * math.pi, 4)])
            break
    return out


# ---------------------------------------------------------------------------------------------------------------


def main() -> None:
    os.chdir(ROOT)
    sys.path.insert(0, str(ROOT / "backend" / "src"))
    from fastapi.encoders import jsonable_encoder

    import kinematic_entourage.server as srv

    entry = ("clinic", PLANS, "clinic*.json")
    if entry not in srv.PLAN_DIRS:
        srv.PLAN_DIRS.append(entry)
    enc = jsonable_encoder

    def viewer(x: float, y: float, heading: float) -> dict:
        return {
            "id": 1,
            "eye": [x, y, EYE],
            "forward": [math.cos(heading), math.sin(heading), 0.0],
            "up": [0.0, 0.0, 1.0],
            "body": [x, y],
        }

    def view(pid: str, v: dict) -> dict:
        out = enc(srv.views(srv.ViewRequest(plan_id=pid, viewers=[srv.Viewer(**v)])))["views"][0]
        return {"outline": rnd(out["outline"]), "binocular": rnd(out["binocular"]), "gaze": out["gaze"]}

    def walk(
        pid: str, start, goals: list[dict], r: float, others: list[tuple[float, float, float]], walked: int = 0
    ) -> dict:
        req = srv.WalkRequest(
            plan_id=pid,
            res=RES,
            walker=srv.Walker(x=start[0], y=start[1], r=r),
            goals=[srv.Goal(**g) for g in goals],
            walked=walked,
            others=[srv.Standing(x=x, y=y, r=rr) for x, y, rr in others],
        )
        return enc(srv.walk_along(req))

    print("plans ...")
    plan = compact_plan(enc(srv.plan(CLINIC)))
    revised = compact_plan(enc(srv.plan(OPEN)))
    ch = enc(srv.changes(CLINIC, OPEN))
    change = {
        "walls_removed": polys(ch["walls_removed"]),
        "walls_added": polys(ch["walls_added"]),
        "furniture_removed": [polys(f["geometry"])[0] for f in ch["furniture_removed"]],
        "furniture_added": [polys(f["geometry"])[0] for f in ch["furniture_added"]],
    }

    print("layers (a minute or two cold) ...")
    lay = enc(srv.layers(srv.LayersRequest(plan_id=CLINIC, res=RES)))
    g = lay["grid"]
    shp = (g["ny"], g["nx"])
    dom = decode(lay["domain"], "u1", shp).astype(bool)
    fill = decode(lay["wall_fill"]["cells"], "<i4")
    fill_from = decode(lay["wall_fill"]["from"], "<i4")
    shown = dom.copy().ravel()
    shown[fill] = True
    shown = shown.reshape(shp)
    vals = {}
    for name, b64 in lay["layers"].items():
        v = decode(b64, "<f4", shp).copy().ravel()
        v[fill] = v[fill_from]
        vals[name] = v.reshape(shp)
        save_layer(vals[name], shown, OUT / f"{name}.png")
    combined = sum(vals[k] * w for k, w in INFLUENCE.items()) / sum(INFLUENCE.values())
    save_layer(combined, shown, OUT / "field.png")

    print("entrances and the access graph ...")
    eng = srv._engine(CLINIC, RES)
    ents = []
    for e in eng.ctx.entrances:
        from shapely.geometry import shape

        c = shape(e.door.geometry).centroid
        ents.append((c.x, c.y))
    graph = access_graph(plan, ents)
    print(
        f"  {len(graph['nodes'])} spaces, {len(graph['links'])} links, {len(graph['entrances'])} entrances, depth up to {graph['max_depth']}"
    )

    print("trips ...")
    trips = enc(
        srv.layer_lines(srv.LinesRequest(plan_id=CLINIC, res=RES, layer="path_activity", count=TRIPS, seed=TRIP_SEED))
    )["lines"]
    trips = [rnd(list(LineString(t).simplify(0.06).coords), 2) for t in trips if len(t) > 1]
    print(f"  {len(trips)} trips")

    print("populate ...")
    pop = enc(
        srv.populate_plan(
            srv.PopulateRequest(
                plan_id=CLINIC,
                res=RES,
                layer="path_activity",
                blend=["exterior_visibility"],
                influence=INFLUENCE,
                count=COUNT,
                seed=SEED,
            )
        )
    )
    population = [{k: p[k] for k in ("x", "y", "value", "heading") if k in p} for p in pop["placements"]]

    print("the example's views and walks ...")
    others_desk = [(NURSE_DESK[0], NURSE_DESK[1], ADULT_R), (VISITOR[0], VISITOR[1], ADULT_R)]
    others_counter = [(NURSE_COUNTER[0], NURSE_COUNTER[1], ADULT_R), (VISITOR[0], VISITOR[1], ADULT_R)]
    v_desk = view(CLINIC, viewer(*NURSE_DESK))
    v_counter = view(OPEN, viewer(*NURSE_COUNTER))

    def walk_of(pid: str, others) -> dict:
        out = walk(pid, PATIENT, GOALS, ELDERLY_R, others, WALKED)
        return {
            "routes": [
                {"name": r_["name"], "line": rnd(r_["line"]) if r_["line"] else None, "length": r_["length"]}
                for r_ in out["routes"]
            ],
            "walk": {"samples": rnd(out["walk"]["samples"]), "s": rnd(out["walk"]["s"])} if out.get("walk") else None,
        }

    w_desk = walk_of(CLINIC, others_desk)
    w_counter = walk_of(OPEN, others_counter)
    lines_desk = [r_["line"] for r_ in w_desk["routes"] if r_["line"]]
    lines_counter = [r_["line"] for r_ in w_counter["routes"] if r_["line"]]
    # the share of the patient's routes (as drawn before the change) each view takes in, as the story draws them
    seen = {
        "desk": round(seen_share(lines_desk, v_desk["outline"]), 3),
        "counter": round(seen_share(lines_desk, v_counter["outline"]), 3),
    }
    seen_after = round(seen_share(lines_counter, v_counter["outline"]), 3)
    print(
        f"  routes seen: desk {seen['desk']:.1%}, counter {seen['counter']:.1%} (on the revised plan's own routes {seen_after:.1%})"
    )
    example = {
        "eye": EYE,
        "nurse": {"desk": list(NURSE_DESK), "counter": list(NURSE_COUNTER)},
        "patient": list(PATIENT),
        "visitor": list(VISITOR),
        "goals": GOALS,
        "views": {"desk": v_desk, "counter": v_counter},
        "walks": {"desk": w_desk, "counter": w_counter},
        "routes_seen": seen,
        "routes_seen_revised": seen_after,
    }

    print("the cast ...")
    cast = stage(plan, revised, population, example)
    floor: Floor = cast.pop("floor")
    walkers = []
    standing = list(floor.bodies)
    for name, start, goal, chair in WALKS:
        r = CHAIR_R if chair else ADULT_R
        # the walk's ends, where it waits: on free floor, clear of everyone standing and of the walks before it
        clear_of = [(LineString(w["pts"]), r + w["r"] + 0.1) for w in walkers]
        start = floor.free_near(*start, r + 0.06, reach=2.4, lines=clear_of)
        goal = floor.free_near(*goal, r + 0.06, reach=2.4, lines=clear_of)
        if start is None or goal is None:
            print(f"  no free end: {name}")
            continue
        others = standing
        # v1 takes at most OTHERS_MAX: the ones nearest the way, found by walking it once without them
        first = walk(CLINIC, start, [{"name": name, "x": goal[0], "y": goal[1]}], r, [])["routes"][0]["line"]
        if not first:
            print(f"  no route: {name}")
            continue
        way = LineString(first)
        about = others
        # it may swing wide of the first way, past bodies not among those given: give the ones nearest the new way,
        # until it passes clear of every body standing
        line = None
        for _ in range(4):
            near = sorted(about, key=lambda b: way.distance(Point(b[0], b[1])))[:OTHERS_MAX]
            out = walk(CLINIC, start, [{"name": name, "x": goal[0], "y": goal[1]}], r, near)
            line = out["routes"][0]["line"]
            if not line:
                break
            way = LineString(line)
            if min(way.distance(Point(bx, by)) - br for bx, by, br in about) >= r - 0.02:
                break
        else:
            line = None
        if not line:
            print(f"  no route round the others: {name}")
            continue
        pts = resample(line, 0.4)
        # v1 finds its routes on its grid (RES) and smooths them, so a route may cut a doorway's jamb by a few cm: a
        # point nearer the drawing than the body's radius moves by the least that clears it (at most JAMB m)
        pts = [nudge(floor, x, y, r) for x, y in pts]
        # an end it snapped into a doorway's jamb is drawn back to clear floor
        end_ok = lambda a, b, r=r: floor.clear_line(a, b, bodies=False) >= r - 0.005  # noqa: E731
        while len(pts) > 4 and not end_ok(pts[-2], pts[-1]):
            pts.pop()
        while len(pts) > 4 and not end_ok(pts[0], pts[1]):
            pts.pop(0)
        # and the walk between its points clear too (the site walks straight from one to the next)
        pts = clear_route(floor, pts, r)
        low_line = min(floor.clear_line(a, b, bodies=False) for a, b in itertools.pairwise(pts))
        if low_line < r - 0.012:
            print(f"  {name}: grazes the drawing by {low_line - r:+.3f} m; dropped")
            continue
        rr, ll = lanes(floor, pts, r)
        low = low_line
        low_b = min(math.hypot(bx - x, by - y) - br for x, y in pts for bx, by, br in standing)
        open_ = unary_union([poly_of(p) for p in change["furniture_added"]]) if change["furniture_added"] else None
        if open_ is not None and LineString(pts).distance(open_) < r + 0.05:
            print(f"  {name}: passes the revision's counter; dropped")
            continue
        length = round(LineString(pts).length, 2)
        walkers.append(
            {
                "name": name,
                "r": r,
                "chair": chair,
                "pts": rnd(pts, 3),
                "right": rnd(rr, 2),
                "left": rnd(ll, 2),
                "length": length,
            }
        )
        # where it waits, at either end, is taken: the next walks' ends keep clear of it, and their routes pass by it
        for x, y in (pts[0], pts[-1]):
            floor.bodies.append((x, y, r))
            standing.append((x, y, r))
        print(
            f"  {name}: {length:.1f} m, clear past the body by {low - r:+.2f} m of the drawing, {low_b - r:+.2f} m of the others"
        )

    # the renders' squares (site/src/story/stage.ts RENDERS: half the side, m)
    halves = [0.4943, 0.3996, 0.3826, 0.6621, 0.4674]
    data = {
        "source": "v1 workbench API (in-process), exported by site/scripts/export_clinic.py",
        "credit": 'BSI (2020) "Medical-Dental Test Files," buildingSMART International (CC BY 4.0)',
        "plan": plan,
        "revised": revised,
        "change": change,
        "graph": graph,
        "field": {"x0": g["x0"], "y0": g["y0"], "res": g["res"], "nx": g["nx"], "ny": g["ny"]},
        "trips": trips,
        "population": population,
        "example": example,
        "cast": {
            **cast,
            "walkers": walkers,
            "cutouts": cutouts(floor),
            "renders": render_spots(floor, halves),
        },
    }
    (OUT / "clinic.json").write_text(json.dumps(data, separators=(",", ":")))
    print(f"clinic.json: {(OUT / 'clinic.json').stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()

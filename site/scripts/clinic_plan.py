"""Prepare the clinic the home page's story is told in, as PlanModel JSON that v1 serves (export_v1_data.py).

The building is buildingSMART's Medical-Dental Clinic (`Clinic_Architectural.ifc`: IFC2x3 from Revit, CC BY 4.0,
credit: BSI (2020) "Medical-Dental Test Files," buildingSMART International), downloaded once into
data/external/clinic/ (gitignored) from
https://github.com/buildingsmart-community/Community-Sample-Test-Files (the same file is in the SoftwareX repository
ElsevierSoftwareX/SOFTX-D-24-00343, data/IFC data/).

1. Read: v1's own IFC reader, ground floor ("First Floor") only. v1 reads IFC2x3 since `ingest/ifc.py` `of_class`
   (on main); the floor as read is cached in `clinic_ifc.json`, so run this step once from the v1 worktree:
       cd ../cybernetic-figures-v1 && python -m uv run python ../cybernetic-figures/site/scripts/clinic_plan.py --read
2. Furnish: the model is the architect's: it holds built-in casework only (counters, base and wall cabinets, sinks,
   grab bars, mirrors). The loose furniture a clinic is used with is added here by fixed rules, in v1's categories
   and at the ward's sizes (synthetic/specs.py): waiting benches along the walled stretches of the waiting rooms,
   clear of doors and counters; an exam table (a `bed`, 0.6 m, the poses' bed height) along a wall of each exam
   room, as far from its door as it fits; a front desk in Reception, against the wall to Central Waiting.
3. Revise (the nurse example, as ADR 0152's ward): the wall between Reception and Central Waiting comes out, its
   floor joins Reception, and the desk becomes a counter in the opening.

Writes data/external/clinic/clinic.json (furnished) and clinic_open.json (revised); then run export_v1_data.py.

    python -m uv run python site/scripts/clinic_plan.py
"""

from __future__ import annotations

import argparse
import itertools
import json
import math
import re
from pathlib import Path

from shapely.geometry import Point, Polygon, box, mapping, shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[2]
DIR = ROOT / "data" / "external" / "clinic"
IFC = DIR / "Clinic_Architectural.ifc"
READ = DIR / "clinic_ifc.json"
OUT = DIR / "clinic.json"
OPEN = DIR / "clinic_open.json"

# m: a waiting bench of three seats (length, depth, seat height), the ward's; the gap between benches in a row
BENCH = (2.0, 0.5, 0.45)
BENCH_GAP = 0.45
# m: an exam table (length, width, top): a bed in v1's categories, at the poses' bed height (site/src/three/poses.ts)
TABLE = (1.9, 0.75, 0.6)
# m: clear floor kept beside an exam table, for the clinician
TABLE_SIDE = 0.9
# m: furniture stands this far off the wall it backs onto
WALL_OFF = 0.05
# m: kept clear round every door and opening, and round the built-in counters (where people stand to be served)
DOOR_CLEAR = 1.25
COUNTER_CLEAR = 1.1
# rooms by name: where people wait, and where they are examined
WAITING = re.compile(r"WAITING")
EXAM = re.compile(r"^(INTERACTION STATION|ISOLATION INTERACTION|PHYSICAL EXAM|TRMT ROOM|ECG TEST)")
# the nurse example (plan m): the east Reception's front desk, against its north wall; the wall between Reception
# and Central Waiting the revision takes out, and the counter it puts in the opening
FRONT_DESK = box(-14.6, 27.42, -11.6, 28.1)
# island rows placed by hand where a waiting room is too open for benches along its walls (plan m): a back-to-back
# pair of rows, each two benches, from x0 to x1 about y; in Central Waiting facing its counters, in the activity
# area's west end, clear of the team room's doors
ISLANDS = [(-14.4, -9.95, 31.72), (-46.4, -41.95, 31.72)]
FRONT_DESK_H = 1.05
OPENING = box(-14.93, 28.1, -10.98, 28.66)
COUNTER = box(-14.8, 27.95, -11.1, 28.52)


def read_ifc() -> None:
    from kinematic_entourage.ingest import load_plan

    plan = load_plan(IFC)
    ground = min((lv for lv in plan.levels if lv.walls), key=lambda lv: lv.elevation)
    plan.levels = [ground]
    plan.source.notes.append(
        f"Ground floor only: level {ground.name!r} kept of {len(plan.levels)} read; the upper floors are not used."
    )
    READ.write_text(plan.model_dump_json(by_alias=True), encoding="utf-8")
    print(
        f"{READ.name}: {len(ground.spaces)} spaces, {len(ground.openings)} openings, {len(ground.obstacles)} obstacles"
    )


def rect(c: tuple[float, float], u: tuple[float, float], length: float, width: float) -> Polygon:
    """A rectangle centred on `c`, `length` along unit `u` and `width` across it."""
    ux, uy = u
    nx, ny = -uy, ux
    hl, hw = length / 2, width / 2
    return Polygon(
        [
            (c[0] - ux * hl - nx * hw, c[1] - uy * hl - ny * hw),
            (c[0] + ux * hl - nx * hw, c[1] + uy * hl - ny * hw),
            (c[0] + ux * hl + nx * hw, c[1] + uy * hl + ny * hw),
            (c[0] - ux * hl + nx * hw, c[1] - uy * hl + ny * hw),
        ]
    )


def edges(room: Polygon):
    """The room's outline edges, each (a, b, unit along, unit into the room, length)."""
    ring = list(room.exterior.simplify(0.03).coords)
    for a, b in itertools.pairwise(ring):
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy)
        if L < 0.5:
            continue
        u = (dx / L, dy / L)
        n = (-u[1], u[0])
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        if not room.contains(Point(mid[0] + n[0] * 0.2, mid[1] + n[1] * 0.2)):
            n = (-n[0], -n[1])
        yield a, u, n, L


def intervals(flags: list[bool], step: float) -> list[tuple[float, float]]:
    out, start = [], None
    for i, f in enumerate([*flags, False]):
        if f and start is None:
            start = i
        elif not f and start is not None:
            out.append((start * step, (i - 1) * step))
            start = None
    return out


def obstacle(oid: str, category: str, name: str, poly: Polygon, height: float) -> dict:
    return {
        "id": oid,
        "category": category,
        "geometry": {"type": "Polygon", "coordinates": [[[round(x, 4), round(y, 4)] for x, y in poly.exterior.coords]]},
        "height": height,
        "name": name,
        "source_ids": [],
    }


def furnish(lv: dict) -> list[dict]:
    walls = unary_union([shape(w["geometry"]) for w in lv["walls"]])
    doors = [shape(o["geometry"]) for o in lv["openings"] if o["kind"] == "door"]
    counters = [shape(o["geometry"]) for o in lv["obstacles"] if o["category"] in ("counter", "sink")]
    fixed = [shape(o["geometry"]) for o in lv["obstacles"]]
    added: list[Polygon] = []
    out: list[dict] = []

    def clear(p: Polygon, room: Polygon, door_clear: float) -> bool:
        # what stands in the same room only: a counter behind the wall, in the room next door, is no matter
        inside = room.buffer(-0.02)
        return (
            room.buffer(-0.01).contains(p)
            and all(p.distance(d) >= door_clear for d in doors)
            and all(p.distance(c) >= COUNTER_CLEAR for c in counters if c.intersects(inside))
            and all(p.distance(f) >= 0.15 for f in fixed if f.intersects(inside))
            and all(p.distance(a) >= 0.4 for a in added)
            and not p.intersects(walls)
        )

    # waiting benches, along the stretches of each waiting room's walls clear of doors and counters
    for s in lv["spaces"]:
        if not WAITING.search(s["name"]):
            continue
        room = shape(s["geometry"])
        for a, u, n, L in edges(room):
            step = 0.1
            ts = [i * step for i in range(int(L / step) + 1)]

            def walled(t: float, a=a, u=u, n=n) -> bool:
                behind = Point(a[0] + u[0] * t - n[0] * 0.12, a[1] + u[1] * t - n[1] * 0.12)
                front = Point(a[0] + u[0] * t + n[0] * 0.3, a[1] + u[1] * t + n[1] * 0.3)
                return (
                    walls.distance(behind) < 0.05
                    and all(front.distance(d) >= DOOR_CLEAR for d in doors)
                    and not front.buffer(0.3).intersects(OPENING.buffer(1.4))
                )

            for t0, t1 in intervals([walled(t) for t in ts], step):
                span = t1 - t0
                k = int((span + BENCH_GAP) // (BENCH[0] + BENCH_GAP))
                if k < 1:
                    continue
                total = k * BENCH[0] + (k - 1) * BENCH_GAP
                s0 = t0 + (span - total) / 2
                for i in range(k):
                    mid = s0 + i * (BENCH[0] + BENCH_GAP) + BENCH[0] / 2
                    off = WALL_OFF + BENCH[1] / 2
                    c = (a[0] + u[0] * mid + n[0] * off, a[1] + u[1] * mid + n[1] * off)
                    p = rect(c, u, BENCH[0], BENCH[1])
                    if clear(p, room, DOOR_CLEAR):
                        added.append(p)
                        out.append(obstacle(f"bench-{len(out)}", "bench", "Waiting bench", p, BENCH[2]))

    for x0, x1, y in ISLANDS:
        k = 2
        span = x1 - x0
        length = (span - (k - 1) * BENCH_GAP) / k
        for i in range(k):
            cx = x0 + i * (length + BENCH_GAP) + length / 2
            for side in (-1, 1):
                p = rect((cx, y + side * (BENCH[1] / 2 + 0.03)), (1.0, 0.0), length, BENCH[1])
                added.append(p)
                out.append(obstacle(f"bench-{len(out)}", "bench", "Waiting bench", p, BENCH[2]))

    # an exam table in each exam room: its long side along a wall, a clinician's strip of floor beside it, as far
    # from the door as it fits
    for s in lv["spaces"]:
        if not EXAM.search(s["name"]):
            continue
        room = shape(s["geometry"])
        tables = 2 if room.area > 40 else 1
        for _ in range(tables):
            best = None
            for a, u, n, L in edges(room):
                if TABLE[0] + 0.2 > L:
                    continue
                for frac in (0.5, 0.3, 0.7):
                    mid = L * frac
                    off = WALL_OFF + TABLE[1] / 2
                    c = (a[0] + u[0] * mid + n[0] * off, a[1] + u[1] * mid + n[1] * off)
                    p = rect(c, u, TABLE[0], TABLE[1])
                    side_c = (
                        c[0] + n[0] * (TABLE[1] / 2 + TABLE_SIDE / 2),
                        c[1] + n[1] * (TABLE[1] / 2 + TABLE_SIDE / 2),
                    )
                    side = rect(side_c, u, TABLE[0], TABLE_SIDE)
                    if not clear(p, room, 0.9) or not room.contains(side) or side.intersects(walls):
                        continue
                    if any(side.intersects(f) for f in fixed) or any(side.intersects(q) for q in added):
                        continue
                    # the side strip keeps clear of the door's swing too
                    if any(side.distance(d) < 0.3 for d in doors):
                        continue
                    score = min((p.distance(d) for d in doors), default=9.0)
                    if best is None or score > best[0]:
                        best = (score, p)
            if best is None:
                break
            added.append(best[1])
            out.append(obstacle(f"table-{len(out)}", "bed", "Exam table", best[1], TABLE[2]))

    # the front desk of the nurse example
    added.append(FRONT_DESK)
    out.append(obstacle("front-desk", "reception", "Front desk", FRONT_DESK, FRONT_DESK_H))
    return out


def revise(plan: dict) -> dict:
    p = json.loads(json.dumps(plan))
    lv = p["levels"][0]
    walls = []
    for w in lv["walls"]:
        g = shape(w["geometry"])
        if not g.intersects(OPENING):
            walls.append(w)
            continue
        rest = g.difference(OPENING)
        for k, piece in enumerate(getattr(rest, "geoms", [rest])):
            if piece.area < 0.005:
                continue
            walls.append({**w, "id": f"{w['id']}-{k}", "geometry": mapping(piece)})
    lv["walls"] = walls
    # the floor where the wall stood joins Reception (sight and walking read non-floor as solid)
    rec = next(
        s for s in lv["spaces"] if s["name"] == "RECEPTION" and shape(s["geometry"]).contains(Point(-12.4, 26.0))
    )
    merged = unary_union([shape(rec["geometry"]), OPENING]).buffer(0)
    rec["geometry"] = mapping(merged)
    lv["obstacles"] = [o for o in lv["obstacles"] if o["id"] != "front-desk"]
    lv["obstacles"].append(obstacle("front-counter", "reception", "Front counter", COUNTER, FRONT_DESK_H))
    p["name"] = "clinic_open"
    p["source"]["notes"] = p["source"]["notes"] + [
        "Revised for the nurse example: the wall between Reception and Central Waiting taken out (its floor joined "
        "to Reception), the front desk replaced by a counter in the opening."
    ]
    return p


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--read", action="store_true", help="read the IFC again (needs v1's IFC2x3 fix)")
    args = ap.parse_args()
    if args.read or not READ.exists():
        read_ifc()
    plan = json.loads(READ.read_text(encoding="utf-8"))
    lv = plan["levels"][0]
    added = furnish(lv)
    lv["obstacles"] = lv["obstacles"] + added
    plan["name"] = "clinic"
    cats: dict[str, int] = {}
    for o in added:
        cats[o["name"]] = cats.get(o["name"], 0) + 1
    plan["source"]["notes"] = plan["source"]["notes"] + [
        "Furnished for the site (site/scripts/clinic_plan.py): the model holds built-in casework only; added by fixed "
        "rules: " + ", ".join(f"{v} {k.lower()}{'s' if v > 1 else ''}" for k, v in cats.items()) + "."
    ]
    OUT.write_text(json.dumps(plan), encoding="utf-8")
    OPEN.write_text(json.dumps(revise(plan)), encoding="utf-8")
    print(f"{OUT.name}: added {cats}; {OPEN.name}: revised")


if __name__ == "__main__":
    main()

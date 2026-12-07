"""Export what the walk-through section shows: the older person of the Perceive window sent to three stops in Central
Waiting, each route v1 walks it, and what it sees at each stop, as v1's walk (ADR 0151, 0152) and Sense step (ADR 0087, 0089)
give them.

The site has no server: v1 runs in-process here (its API's own functions, no server), on the clinic as
export_clinic.py exports it. Prepare the plans first (clinic_plan.py), then from the repo root:

    python -m uv run python site/scripts/export_walk.py

Writes site/public/data/walk.json:
- frame: the part of the plan the section shows (plan m), the Perceive window's;
- start: where the figure stands at first, and the way it faces;
- stops: in the order it is sent to them, each with the route there (/api/walk: the shortest walk where its body fits,
  round the drawing's furniture, kept `clearance` off walls and furniture, smoothed; its length, and the walk's samples
  every `step` m with the heading each faces), where it stops and the way it is turned to face there, its eyes (v1's
  viewer, from the posed head as export_perceptants.py casts it), its field of view (/api/view) and its readings and
  phrases (/api/reports), the reading the section shows for it (`lead`), and that reading as a short tag;
- measures: v1's measures (label, unit, summary), in its report's order.

Who and where (decided 2026-12-06): the older person of the Perceive window (export_perceptants.py PERCEPTANTS `wall`:
the same body, and the eyes of its `cane` pose). The section draws it without the cane (the author, 2026-12-06),
standing in the plain pose and walking the ordinary gait (site/src/walk/motion.ts WALK_POSE); the eyes here stay the
cane pose's, 1.477 m (in the plain pose the rig's eyes are 1.508 m up and 8 cm further back, the head level rather than
looking a little down), and so do v1's readings from them. The designer names where it goes and the way it faces there; the
figure chooses nothing, and nothing is said about why it goes (ADR 0015, 0006). It starts on the room's east side,
facing west, and is sent:
1. to a step in front of the front desk's wall, on the waiting room's side, turned to face the room (a little further
   from the wall than the Perceive window's spot for this body, 29.4, so its feet and prints are not hidden behind the
   wall in the drawing, which looks at it from the south);
2. to the mouth of the corridor south of the room, turned to face down it;
3. to the east end of the benches, turned to face the entrance.
Each route starts where the last one stopped. Nobody else stands in the room (`others` is empty).

Information lost: v1's routes avoid the drawing's furniture, but its sight does not see it (field/vision.py reads the
stripped plan: server._vision_ctx), so a bench never blocks a view here; the section draws the furniture all the same.
The walk is v1's shortest way at one pace; the site's gait lays its steps along it (site/src/walk/motion.ts), and
neither the steps nor the pace are v1's.

The tags are fixed templates, each stating its number (ADR 0089): Floor seen's the share of the room's floor its
phrase gives, Enclosure's and View out's the share of the view, View depth's the distance.
"""

from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parents[1] / "public" / "data"
CLINIC = "clinic/clinic"
PLANS = "data/external/clinic"
# the clinic's grid (export_clinic.py)
RES = 0.1016
# m: the older person's body radius (export_clinic.py ELDERLY_R: 18", ADR 0035)
ELDERLY_R = 0.2286
# the Perceive window's frame (export_perceptants.py FRAME)
FRAME = (-16.8, 26.5, -5.2, 32.9)

# the site's mannequin's eyes, elderly in its cane pose (kept though the section draws no cane), in the figure's
# frame (+z the way it faces, +x its left, +y up): export_perceptants.py EYES, checked against the rig by
# tests/perceive.test.ts
EYES = ((0.0, 1.477, 0.186), (0.0, -0.292, 0.956), (0.0, 0.956, 0.292))

# where it stands at first: x, y, heading (radians counter-clockwise from +x)
START = (-7.4, 31.2, math.pi)
# the stops, in the order it is sent to them: where, the way it is turned to face there, and the reading shown
STOPS = [
    {"id": "desk", "place": "in front of the front desk", "at": (-12.4, 29.95, math.pi / 2), "lead": "floor_seen"},
    {"id": "corridor", "place": "at the mouth of the corridor", "at": (-8.45, 28.45, -math.pi / 2), "lead": "enclosure"},
    {"id": "bench", "place": "at the end of the benches", "at": (-9.5, 31.72, 0.0), "lead": "view_out"},
]
# the rooms by the names the site gives them (export_perceptants.py ROOM_NAMES)
ROOM_NAMES = {"CENTRAL WAITING": "Central waiting", "RECEPTION": "Reception"}


def pct(v: float) -> str:
    """A share as a whole percentage, as v1's phrases and the workbench round it (half up)."""
    return "<1%" if 0 < v < 0.005 else f"{math.floor(v * 100 + 0.5)}%"


def tag(name: str, value: float, detail: dict) -> str:
    """The short tag a stop leaves: a fixed template per measure, stating its number."""
    if name == "floor_seen":
        return f"Sees {pct(float(detail['room_share']))} of the room's floor"
    if name == "enclosure":
        return f"Walls within {detail['near']:.1f} m: {pct(value)} of its view"
    if name == "view_out":
        return f"Sees outside: {pct(value)} of its view"
    if name == "view_depth":
        return f"Sees {math.floor(value * 10 + 0.5) / 10:.1f} m ahead"
    raise ValueError(name)


def rnd(v, nd: int = 3):
    if isinstance(v, (int, float)):
        return round(float(v), nd)
    return [rnd(c, nd) for c in v]


def to_plan(v, a: float) -> list[float]:
    """`v` in a figure's frame in the plan's (z up), the figure facing `a` (export_perceptants.py `to_plan`)."""
    return [v[2] * math.cos(a) - v[0] * math.sin(a), v[2] * math.sin(a) + v[0] * math.cos(a), v[1]]


def main() -> None:
    os.chdir(ROOT)
    sys.path.insert(0, str(ROOT / "backend" / "src"))
    from fastapi.encoders import jsonable_encoder as enc

    import kinematic_entourage.server as srv
    from kinematic_entourage.field.vision import outline
    from kinematic_entourage.sense import REGISTRY, Reading

    entry = ("clinic", PLANS, "clinic*.json")
    if entry not in srv.PLAN_DIRS:
        srv.PLAN_DIRS.append(entry)

    p = srv.load_vision_params()
    params = srv.load_measure_params()
    print("the clinic's context ...")
    srv._engine(CLINIC, RES)
    ctx = srv._vision_ctx(CLINIC)

    out = []
    here = START
    for n, spec in enumerate(STOPS, start=1):
        x, y, h = spec["at"]
        # the route there, from where it stands (/api/walk)
        req = srv.WalkRequest(
            plan_id=CLINIC,
            res=RES,
            walker=srv.Walker(x=here[0], y=here[1], r=ELDERLY_R),
            goals=[srv.Goal(name=spec["id"], x=x, y=y)],
            walked=0,
            others=[],
        )
        w = enc(srv.walk_along(req))
        route = w["routes"][0]
        if route["line"] is None or w["walk"] is None:
            raise SystemExit(f"{spec['id']}: no route from {here[:2]}")
        # what it sees there, turned the way the designer set (/api/view, /api/reports)
        e, f, u = EYES
        le = to_plan(e, h)
        eye, forward, up = [x + le[0], y + le[1], le[2]], to_plan(f, h), to_plan(u, h)
        viewer = srv.Viewer(id=n, eye=eye, forward=forward, up=up, body=(x, y))
        view = srv._look(ctx, viewer, p)
        at = srv.standpoint(ctx, viewer.eye)
        rep = srv.report(view, at, params)
        room = at.room.name if at.room else None
        shown = ROOM_NAMES.get(room or "", (room or "").capitalize()) or None
        remarks = []
        for r in rep["readings"]:
            name = r["measure"]
            reading = Reading(r["value"], dict(r["detail"]))
            if name == "floor_seen" and reading.detail.get("room"):
                reading.detail["room"] = shown
                r["detail"] = reading.detail
            text = REGISTRY[name].phrase(reading, params[name])
            if text:
                remarks.append({"measure": name, "text": text})
        lead = next(r for r in rep["readings"] if r["measure"] == spec["lead"])
        if not any(rm["measure"] == spec["lead"] for rm in remarks):
            raise SystemExit(f"{spec['id']}: no remark on {spec['lead']}")
        out.append(
            {
                "id": spec["id"],
                "n": n,
                "place": spec["place"],
                "x": x,
                "y": y,
                "h": round(h, 4),
                "route": {
                    "from": rnd(list(here[:2])),
                    "line": rnd(route["line"]),
                    "length": route["length"],
                    "samples": rnd(w["walk"]["samples"], 4),
                    "s": rnd(w["walk"]["s"]),
                },
                "eye": rnd(eye),
                "forward": rnd(forward, 4),
                "up": rnd(up, 4),
                "room": shown,
                "eye_height": rep["eye_height"],
                "view": {
                    "outline": outline(view.footprint),
                    "binocular": outline(view.binocular),
                    "gaze": [round(float(v), 3) for v in view.gaze],
                    "gaze_hit": view.gaze_hit.name.lower(),
                },
                "readings": [{k: r[k] for k in ("measure", "label", "unit", "value", "detail")} for r in rep["readings"]],
                "remarks": remarks,
                "lead": spec["lead"],
                "tag": tag(spec["lead"], float(lead["value"]), dict(lead["detail"])),
            }
        )
        print(f"  {n} {spec['id']}: route {route['length']} m ({shown}, eyes {rep['eye_height']:.2f} m)")
        for rm in remarks:
            print(f"    {'>' if rm['measure'] == spec['lead'] else ' '} {rm['text']}")
        print(f"    tag: {out[-1]['tag']}")
        here = spec["at"]

    data = {
        "source": "v1 workbench API (in-process): /api/walk, /api/view and /api/reports; exported by site/scripts/export_walk.py",
        "plan": CLINIC,
        "frame": list(FRAME),
        "body": {"type": "elderly", "pose": "cane", "r": ELDERLY_R},
        "start": {"x": START[0], "y": START[1], "h": round(START[2], 4)},
        "walk_params": w["params"],
        "measures": [m.schema() for m in REGISTRY.values()],
        "stops": out,
    }
    path = OUT / "walk.json"
    path.write_text(json.dumps(data, separators=(",", ":")))
    print(f"{path.name}: {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()

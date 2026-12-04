"""Export what the Plugins section's Perceive window shows: five perceptants in and by Central Waiting, each with its
field of view and its Umwelt report, as v1's Sense step gives them (ADR 0087, 0089).

The site has no server: v1 runs in-process here (its API's own functions, no server), on the clinic as
export_clinic.py exports it. Prepare the plans first (clinic_plan.py), then from the repo root:

    python -m uv run python site/scripts/export_perceptants.py

Writes site/public/data/perceptants.json:
- frame: the part of the plan the window shows (plan m);
- measures: v1's measures (label, unit, summary), in its report's order;
- perceptants: each one's body (type, pose, where it stands and faces), its eyes (v1's viewer: eyes, line of sight,
  head's top), its field of view (/api/view: the floor it sees, the part both eyes see, where its line of sight
  ends), its readings (with v1's `detail`: what the line of sight meets, the room and the share of it seen...) and
  phrases (/api/reports), the remark the log leads with (`lead`), and, for each phrase, the
  geometry behind its number (`marks`, display only, as a layer's `lines` are, ADR 0052): the line of sight for View
  depth; the bearings that reach outside for View out; the bearings that meet a wall within `near`, and where, for
  Enclosure; its room's floor and the part of it seen for Floor seen.

Who they are (decided 2026-12-03): five bodies of five types, placed for this window so that each one's view says
something about the plan that the plan alone does not, and something different from the other four, facing four
different ways. Eye height changes sight only where a sill, a low wall or an obstacle lies between the eyes' heights
(field/vision.py), and here there is little of that: Central Waiting has no windows and no obstacles, and its only
walls lower than an eye are the pharmacy's two counters (0.89 m), which only the crouched child's eyes are under, out
of its field. So what sets the five apart is where each one is, which way it faces and how far its head is bowed,
more than its eye height. The nurse is the story's nurse example (so her view is the
one the story draws); the other four are not the story's cast (until 2026-12-03 all seven were: site/src/story/
cast.ts), each tried against the others by this script's own readings before it was kept. `lead` names the reading
each one was kept for. `place` and `who` say where it is and how it is posed, never what it is doing.

The eyes: the nurse's are the story's nurse example's (export_clinic.py: 1.56 m over the body, looking level, ADR
0152). Everyone else's are their posed head's, as v1 casts a posed mannequin's view (web/src/sense/gaze.ts
`eyeFrame`): the eyes, line of sight and head's top of the site's mannequin (site/src/three/rig.ts `eyeWorld` and the
head's axes) in its pose, in the figure's own frame (+z the way it faces, +x its left, +y up), turned to its heading
and set on where it stands. tests/perceive.test.ts checks these against the rig, and each body's clearance of the
walls and the furniture.

The phrases are v1's (sense/measures/*.py `phrase`); Floor seen's names the room as the site writes it ("Central
waiting", not the model's "CENTRAL WAITING"), the one change, made by giving v1's phrase the name.
"""

from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path

import numpy as np
from shapely.geometry import Polygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parents[1] / "public" / "data"
CLINIC = "clinic/clinic"
PLANS = "data/external/clinic"
# the clinic's grid (export_clinic.py): sight reads the plan's geometry, never its grid (server._vision_ctx)
RES = 0.1016
# the nurse example's eyes (export_clinic.py EYE, ADR 0152)
EYE = 1.56
# the part of the plan the window shows: Central Waiting from the lift and the front desk to the benches
FRAME = (-16.8, 26.5, -5.2, 32.9)
# m: marks' outlines simplified to this (display only)
SIMPLIFY = 0.01

# The site's mannequin's eyes in a pose, in the figure's frame (+z the way it faces, +x its left, +y up): the eyes'
# point, the line of sight and the head's top (site/src/three/rig.ts `eyeWorld`, the head joint's +z and +y), per
# body type and pose. tests/perceive.test.ts checks each against the rig.
EYES = {
    # on the lay figure (2026-12-03): its head 1/7.09 of its stature, the eyes about 3 cm lower and 5 cm further ahead
    # of the neck than on the body before it
    ("elderly", "cane"): ((0.0, 1.477, 0.186), (0.0, -0.292, 0.956), (0.0, 0.956, 0.292)),
    # the crouch as deep on a child's legs as on an adult's (poses.ts `crouch`)
    ("child", "play"): ((0.0, 0.695, 0.379), (0.0, -0.788, 0.616), (0.0, 0.616, 0.788)),
    ("wheelchair", "wheel"): ((0.0, 1.244, 0.127), (0.0, -0.122, 0.993), (0.0, 0.993, 0.122)),
    ("teen", "behind"): ((0.013, 1.512, 0.078), (0.139, 0.017, 0.990), (0.002, 1.0, -0.018)),
}

# The perceptants, in the log's order, each kept for what its view says (its `lead`, the reading the log leads with):
# - the nurse behind the front desk faces its wall 1.1 m away and sees 6.3 m2 of floor, none of it the waiting room;
# - an older person with a cane 2.5 m from her, on the room side of that wall, sees most of the waiting room's floor;
# - a child crouched in the waiting room, at the mouth of the corridor and facing down it, has walls within 2 m over
#   most of its view and sees almost none of the room it is in (a corner by the lift said the same, but the lift's
#   wall hides a crouched body there from this window's camera);
# - a wheelchair user by the benches faces the entrance, the room's one view out, and it is a few percent of the view;
# - a teenager at the room's east end faces west across it, and the view runs on past it into the next waiting area.
# `cast`: the nurse is the story's nurse example; the others are placed for this window (None). `h`: the way it
# faces (radians counter-clockwise from +x; the teenager's head turns 8 degrees to its left, its pose's, so its line
# of sight runs due west). `who` names it for a screen reader, `place` in the log.
PERCEPTANTS = [
    {
        "id": "nurse",
        "cast": "example",
        "type": "adult",
        "pose": "desk",
        "role": "Nurse",
        "place": "behind the front desk",
        "who": "the nurse behind the front desk",
        "at": (-13.1, 27.02, math.pi / 2),
        "lead": "view_depth",
    },
    {
        "id": "wall",
        "cast": None,
        "type": "elderly",
        "pose": "cane",
        "place": "across the wall from the desk",
        "who": "the older person with a cane across the wall from the desk",
        "at": (-12.4, 29.4, math.pi / 2),
        "lead": "floor_seen",
    },
    {
        "id": "corridor",
        "cast": None,
        "type": "child",
        "pose": "play",
        "place": "crouched by the corridor",
        "who": "the child crouched at the mouth of the corridor",
        "at": (-8.45, 28.75, -math.pi / 2),
        "lead": "enclosure",
    },
    {
        "id": "entrance",
        "cast": None,
        "type": "wheelchair",
        "pose": "wheel",
        "place": "facing the entrance",
        "who": "the wheelchair user by the benches, facing the entrance",
        "at": (-9.1, 31.6, 0.0),
        "lead": "view_out",
    },
    {
        "id": "across",
        "cast": None,
        "type": "teen",
        "pose": "behind",
        "place": "facing across the room",
        "who": "the teenager standing, facing across the room",
        "at": (-5.6, 30.7, math.radians(172)),
        "lead": "view_depth",
    },
]

TYPE_LABEL = {
    "adult": "Adult",
    "elderly": "Elderly",
    "teen": "Teenager",
    "child": "Child",
    "wheelchair": "Wheelchair user",
}
# the rooms by the names the site gives them (site/src/story/stage.ts ROOM_NAMES)
ROOM_NAMES = {"CENTRAL WAITING": "Central waiting", "RECEPTION": "Reception"}


def rnd(v, nd: int = 3):
    if isinstance(v, (int, float, np.floating)):
        return round(float(v), nd)
    return [rnd(c, nd) for c in v]


def to_plan(v, a: float) -> list[float]:
    """`v` in a figure's frame (+z the way it faces, +x its left, +y up) in the plan's (z up), the figure facing `a`
    (radians, counter-clockwise from +x): web/src/sense/gaze.ts `toPlan`."""
    return [v[2] * math.cos(a) - v[0] * math.sin(a), v[2] * math.sin(a) + v[0] * math.cos(a), v[1]]


def rings(g) -> list:
    """A polygon or multipolygon as a list of polygons, each a list of rings (plan m, mm)."""
    from kinematic_entourage.field.vision import outline

    return outline(g)


def fan(view, mask: np.ndarray, dist: np.ndarray) -> list:
    """The bearings in `mask` (of the counted ones, every `step`) as the wedge of floor each stands for, out from
    where sight starts to where it ends along that bearing, merged: the share a measure counts, drawn."""
    from shapely import make_valid

    i = np.flatnonzero(mask)
    if not len(i):
        return []
    half = math.radians(0.25)  # half the bearing step (sense.yaml vision.step, 0.5 deg)
    o = view.origin
    wedges = []
    for k in i:
        th = float(view.bearing[k])
        d = float(dist[k])
        a = (o[0] + d * math.cos(th - half), o[1] + d * math.sin(th - half))
        b = (o[0] + d * math.cos(th + half), o[1] + d * math.sin(th + half))
        wedges.append(Polygon([tuple(o), a, b]))
    merged = make_valid(unary_union(wedges)).buffer(0.002).buffer(-0.002)
    return rings(merged.simplify(SIMPLIFY))


def hits(view, mask: np.ndarray, dist: np.ndarray) -> list:
    """Where the bearings in `mask` end, as runs of points along what they meet (consecutive bearings joined)."""
    ev = np.flatnonzero(view.even)
    sel = mask[ev]
    if not sel.any():
        return []
    # start the circle at a bearing not in the mask, so no run is cut in two
    start = int(np.flatnonzero(~sel)[0]) if (~sel).any() else 0
    order = np.roll(np.arange(len(ev)), -start)
    runs, cur = [], []
    for j in order:
        if sel[j]:
            k = ev[j]
            th = float(view.bearing[k])
            cur.append([view.origin[0] + dist[k] * math.cos(th), view.origin[1] + dist[k] * math.sin(th)])
        elif cur:
            runs.append(cur)
            cur = []
    if cur:
        runs.append(cur)
    return [rnd(r) for r in runs if len(r) > 1]


def marks(name: str, view, at, params) -> dict:
    """The geometry behind a measure's number (display only): what the phrase's number counts."""
    from kinematic_entourage.field.vision import Hit

    m = view.counted
    hit, dist = view.ends()
    if name == "view_depth":
        return {"lines": [rnd([list(view.origin), list(view.gaze[:2])])], "points": [rnd(list(view.gaze[:2]))]}
    if name == "view_out":
        out = m & (hit == Hit.OUT)
        return {"polys": fan(view, out, dist)}
    if name == "enclosure":
        # the bearings meeting a wall within `near`, where they meet it, and how near `near` is
        close = m & (hit == Hit.WALL) & (dist <= params.near)
        return {
            "polys": fan(view, close, dist),
            "lines": hits(view, close, dist),
            "circles": [rnd([view.origin[0], view.origin[1], params.near])],
        }
    if name == "floor_seen":
        room = at.room_floor
        if room.is_empty:
            return {"polys": rings(view.footprint)}
        seen = view.footprint.intersection(room)
        return {
            "polys": rings(seen.simplify(SIMPLIFY)),
            "lines": [ring for poly in rings(room.simplify(SIMPLIFY)) for ring in [[*r, r[0]] for r in poly]],
        }
    return {}


def main() -> None:
    os.chdir(ROOT)
    sys.path.insert(0, str(ROOT / "backend" / "src"))
    import kinematic_entourage.server as srv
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
    for n, spec in enumerate(PERCEPTANTS, start=1):
        x, y, h = spec["at"]
        if spec["cast"] == "example":
            eye, forward, up = [x, y, EYE], [math.cos(h), math.sin(h), 0.0], [0.0, 0.0, 1.0]
        else:
            e, f, u = EYES[(spec["type"], spec["pose"])]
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
                remarks.append({"measure": name, "text": text, "marks": marks(name, view, at, params[name])})
        if not any(rm["measure"] == spec["lead"] for rm in remarks):
            raise SystemExit(f"{spec['id']}: no remark on {spec['lead']} to lead with")
        out.append(
            {
                "id": spec["id"],
                "n": n,
                "cast": spec["cast"],
                "type": spec["type"],
                "label": spec.get("role") or TYPE_LABEL[spec["type"]],
                "pose": spec["pose"],
                "place": spec["place"],
                "who": spec["who"],
                "x": x,
                "y": y,
                "h": round(h, 4),
                "eye": rnd(eye),
                "forward": rnd(forward, 4),
                "up": rnd(up, 4),
                "room": shown,
                "eye_height": rep["eye_height"],
                "view": {
                    "outline": rings(view.footprint),
                    "binocular": rings(view.binocular),
                    "gaze": [round(float(v), 3) for v in view.gaze],
                    "gaze_hit": view.gaze_hit.name.lower(),
                },
                "readings": [
                    {k: r[k] for k in ("measure", "label", "unit", "value", "detail")} for r in rep["readings"]
                ],
                "remarks": remarks,
                "lead": spec["lead"],
            }
        )
        print(f"  {n} {spec['id']} ({shown}, eyes {rep['eye_height']:.2f} m)")
        for rm in remarks:
            print(f"    {'>' if rm['measure'] == spec['lead'] else ' '} {rm['text']}")

    data = {
        "source": "v1 workbench API (in-process): /api/view and /api/reports; exported by site/scripts/export_perceptants.py",
        "plan": CLINIC,
        "frame": list(FRAME),
        "measures": [m.schema() for m in REGISTRY.values()],
        "perceptants": out,
    }
    path = OUT / "perceptants.json"
    path.write_text(json.dumps(data, separators=(",", ":")))
    print(f"{path.name}: {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()

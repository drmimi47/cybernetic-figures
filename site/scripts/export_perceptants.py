"""Export what the Plugins section's Perceive window shows: five perceptants in and by Central Waiting, each with its
sightlines (what it takes in: a door, a seat, a counter, the desk, a wall, another perceptant), its field of view and
its Umwelt report, as v1's Sense step gives them (ADR 0087, 0089).

The site has no server: v1 runs in-process here (its API's own functions, no server), on the clinic as
export_clinic.py exports it. Prepare the plans first (clinic_plan.py), then from the repo root:

    python -m uv run python site/scripts/export_perceptants.py

Writes site/public/data/perceptants.json:
- frame: the part of the plan the window shows (plan m);
- measures: v1's measures (label, unit, summary), in its report's order;
- perceptants: each one's body (type, pose, where it stands and faces), its eyes (v1's viewer: eyes, line of sight,
  head's top), its field of view (/api/view: the floor it sees, the part both eyes see, where its line of sight
  ends), its readings (with v1's `detail`: what the line of sight meets, the room and the share of it seen...) and
  phrases (/api/reports), the remark it leads with (`lead`), and, for each phrase, the
  geometry behind its number (`marks`, display only, as a layer's `lines` are, ADR 0052): the line of sight for View
  depth; the bearings that reach outside for View out; the bearings that meet a wall within `near`, and where, for
  Enclosure; its room's floor and the part of it seen for Floor seen;
- and its sightlines (`sights`, 2026-12-08: the window draws these, no longer its field filled in): four to six, each
  to a real thing of the plan or another perceptant's eyes, kept only if v1's own view from those eyes reaches it (in
  its field, nothing stopping the view short of it) and no wall of the plan lies across it; each with where it lands
  (plan m, z up), how far, and how far off the line of sight; a door's (and the front entrance's) also its opening
  width (`w`, m: v1's PlanModel `Opening.width`, the gap in the wall, not a clear width; 2026-12-09, for the feed's
  Accessibility lens). The feed's messages (site/src/perceive/reports.ts) say only what these and the readings give;
- and its `checks` (2026-12-08, for the feed's check line): how far the front entrance, the front desk and the nearest
  bench are from the eyes, each by the sightlines' own test, or null where it is not in sight.

Who they are (decided 2026-12-03, placed again 2026-12-08 for the sightlines): five bodies of five types, placed for
this window so that each one's sightlines say something about the plan and cross the others', facing at least three
different ways (see PERCEPTANTS). Eye height changes sight only where a sill, a low wall or an obstacle lies between the eyes' heights
(field/vision.py), and here there is little of that: Central Waiting has no windows and no obstacles, and its only
walls lower than an eye are the pharmacy's two counters (0.89 m), which only the crouched child's eyes are under, out
of its field. So what sets the five apart is where each one is, which way it faces and how far its head is bowed,
more than its eye height. The nurse is the story's nurse example (so her view is the
one the story draws); the other four are not the story's cast (until 2026-12-03 all seven were: site/src/story/
cast.ts). `lead` names the reading each one's remarks lead with. `place` and `who` say where it is and how it is posed, never what it is doing.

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
# the part of the plan the window shows: the east of Central Waiting, from the front desk to the front entrance
FRAME = (-15.6, 26.4, 0.6, 35.1)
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

# The perceptants, in the feed's order, placed (2026-12-08, the author's ask for sightlines) so that each one's
# sightlines say something about the plan, run to different things, and cross between them; the feed opens on the
# child's, which cross the whole room, and ends on the nurse's blind spot (until then the nurse came first):
# - a child crouched by the benches, its eyes 0.69 m up, sees over them: the older person, the wheelchair user, the
#   teenager and, 11 m off, the front entrance;
# - a wheelchair user mid-room faces the front entrance, with the teenager to its right;
# - a teenager by the east wall faces back across the room: the benches, the wheelchair user and the child, but not
#   the nurse, behind her wall;
# - an older person with a cane at the desk's end, in the opening between reception and the waiting room, sees the
#   nurse and, through the opening, the waiting room: the child, a bench, the pharmacy's counter;
# - the nurse behind the front desk faces its wall 1.1 m away: the waiting room is out of her sight, and the one person
#   she sees is the older person at the desk's end.
# `cast`: the nurse is the story's nurse example; the others are placed for this window (None). `at`: x, y and the way
# it faces (radians counter-clockwise from +x; the teenager's head turns 8 degrees to its left, its pose's). `who`
# names it for a screen reader, `place` in the feed. `sees`: what its sightlines run to, in the order they are drawn
# (`sight`): ("door", i) and ("furniture", i) by their index in the clinic's plan (export_clinic.py), ("figure", id)
# another perceptant's face, ("wall", deg) where its sight meets a wall that many degrees off its line of sight
# (to its left +). Each must be in its field and in sight, by v1's own view: the export stops if one is not.
PERCEPTANTS = [
    {
        "id": "benches",
        "cast": None,
        "type": "child",
        "pose": "play",
        "place": "crouched by the benches",
        "who": "the child crouched by the benches",
        "at": (-11.0, 30.3, math.radians(8)),
        "lead": "enclosure",
        "sees": [("furniture", 81), ("figure", "desk"), ("figure", "entrance"), ("figure", "across"), ("door", 148)],
    },
    {
        "id": "entrance",
        "cast": None,
        "type": "wheelchair",
        "pose": "wheel",
        "place": "facing the entrance",
        "who": "the wheelchair user in the middle of the room, facing the entrance",
        "at": (-6.3, 31.9, 0.0),
        "lead": "view_out",
        "sees": [("door", 148), ("figure", "across"), ("door", 5), ("furniture", 70), ("door", 69)],
    },
    {
        "id": "across",
        "cast": None,
        "type": "teen",
        "pose": "behind",
        "place": "facing across the room",
        "who": "the teenager by the east wall, facing across the room",
        "at": (-3.0, 30.6, math.radians(165)),
        "lead": "view_depth",
        "sees": [("figure", "entrance"), ("door", 5), ("furniture", 80), ("figure", "benches"), ("furniture", 9)],
    },
    {
        "id": "desk",
        "cast": None,
        "type": "elderly",
        "pose": "cane",
        "place": "at the desk's end",
        "who": "the older person with a cane at the end of the front desk",
        "at": (-10.2, 27.75, math.radians(110)),
        "lead": "floor_seen",
        "sees": [("figure", "nurse"), ("furniture", 99), ("figure", "benches"), ("furniture", 80), ("furniture", 9)],
    },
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
        "sees": [("furniture", 99), ("wall", 0), ("figure", "desk"), ("door", 66), ("wall", 80)],
    },
]

# a sightline's end: m over the floor at a door's middle, and the most a wall's is (under the plan's cut, 1.35 m,
# where the drawing's walls stop), and how far under the eyes a face's is
DOOR_Z = 1.0
WALL_Z = 1.2
FACE = 0.08
# m: how far short of what it runs to the view along that bearing may stop (a door or a wall is what stops it)
REACH = {"door": 0.3, "wall": 0.05}
# deg: the farthest off the line of sight a sightline may run (v1's field reaches 100 deg to either side)
SIDE = 100
# what the feed and the tags call each thing (furniture by its category)
FURNITURE = {"bench": "bench", "counter": "counter", "reception": "desk"}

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


class Sight:
    """The tests a sightline passes, from `view`'s eyes over `plan`: in its field (no more than SIDE off its line of
    sight, where the field reaches the plan), in sight (nothing stops the view along that bearing short of it, `REACH`)
    and no wall of the plan across it (a thin wall v1's view passes, as in front of the pharmacy's counter, would
    still read as seen through on the drawing)."""

    def __init__(self, view, plan) -> None:
        from shapely.ops import unary_union

        self.view = view
        self.o = view.origin
        # the plan's walls as the site draws them
        self.walls = unary_union([Polygon(w[0], w[1:]) for w in plan["walls"]])
        f = view.forward
        self.head = math.atan2(f[1], f[0]) if math.hypot(f[0], f[1]) > 1e-6 else math.atan2(view.up[1], view.up[0])

    def crosses(self, x: float, y: float, short: float) -> bool:
        from shapely.geometry import LineString

        o = self.o
        d = math.hypot(x - o[0], y - o[1])
        if d <= short + 0.3:
            return False
        k = (d - short) / d
        return LineString([(o[0], o[1]), (o[0] + (x - o[0]) * k, o[1] + (y - o[1]) * k)]).intersects(self.walls)

    def bearing(self, th: float) -> int:
        return int(np.argmin(np.abs(((self.view.bearing - th + math.pi) % (2 * math.pi)) - math.pi)))

    def test(self, x: float, y: float, kind: str) -> tuple[float, float, str | None]:
        """How far (m) and how far off the line of sight (deg, to the left +) a point is, and why it is not in sight
        ("field": out of its field; "view": the view stops short of it), or None."""
        o, view = self.o, self.view
        d = math.hypot(x - o[0], y - o[1])
        th = math.atan2(y - o[1], x - o[0])
        off = math.degrees(((th - self.head + math.pi) % (2 * math.pi)) - math.pi)
        k = self.bearing(th)
        if abs(off) > SIDE or not view.reach[k] > 0:
            return d, off, "field"
        if view.wall[k] < d - REACH.get(kind, 0.05):
            return d, off, "view"
        return d, off, None

    def seen(self, x: float, y: float, kind: str) -> float | None:
        """m from the eyes to a point it sees (in its field, in sight, no wall across), else None."""
        d, _, why = self.test(x, y, kind)
        if why or self.crosses(x, y, {"wall": 0.12, "door": 0.4, "entrance": 0.4}.get(kind, 0.05)):
            return None
        return d


# The plan's things the feed's check line asks after (site/src/perceive/reports.ts `flagOf`), by their index in the
# clinic's plan: the front entrance (the exterior door into Central Waiting) and the front desk; and the seats (every
# bench), the nearest one in sight
FRONT_ENTRANCE = 148
FRONT_DESK = 99
# m: a piece of furniture is looked for along its outline every this far (and at its middle)
ALONG = 0.1


def checks(sight: Sight, plan) -> dict:
    """How far (m, to 0.01) the front entrance, the front desk and the nearest bench are from the eyes, each by the
    sightlines' own test (`Sight.seen`), or None where it is not in sight: a door at its middle, a piece of furniture
    at the nearest point of its outline (or its middle) that is."""

    def furniture(i: int) -> float | None:
        poly = Polygon(plan["furniture"][i]["poly"][0])
        ring = poly.exterior
        pts = [poly.centroid] + [ring.interpolate(t) for t in np.arange(0.0, ring.length, ALONG)]
        ds = [d for q in pts if (d := sight.seen(q.x, q.y, "furniture")) is not None]
        return min(ds) if ds else None

    door = Polygon(plan["doors"][FRONT_ENTRANCE]["poly"][0]).centroid
    benches = [d for i, f in enumerate(plan["furniture"]) if f["category"] == "bench" and (d := furniture(i)) is not None]
    r = lambda d: None if d is None else round(d, 2)  # noqa: E731
    return {
        "entrance": r(sight.seen(door.x, door.y, "entrance")),
        "desk": r(furniture(FRONT_DESK)),
        "seat": r(min(benches) if benches else None),
    }


def sights(spec, view, eye, people, plan) -> list:
    """Where `spec`'s sightlines run (its `sees`), each checked against v1's own view (`Sight`): in its field and in
    sight. Each: what it is (`kind`, `label`, `of`: the plan's index or the perceptant's id), its end (`at`, plan m, z
    up), how far it is across the plan from the eyes (`d`, m) and how far off the line of sight it runs (`off`, deg,
    to the left +); a door's its opening width too (`w`, m, the plan's `width`)."""
    from shapely.geometry import Point
    from shapely.ops import nearest_points

    sight = Sight(view, plan)
    o = view.origin
    head = sight.head
    crosses = sight.crosses
    bearing = sight.bearing

    def check(x: float, y: float, kind: str, what) -> tuple[float, float]:
        d, off, why = sight.test(x, y, kind)
        if why == "field":
            raise SystemExit(f"{spec['id']}: {what} is out of its field ({off:.0f} deg off)")
        if why == "view":
            k = bearing(math.atan2(y - o[1], x - o[0]))
            raise SystemExit(f"{spec['id']}: {what} is out of sight ({view.wall[k]:.2f} m < {d:.2f} m)")
        return d, off

    out = []
    for kind, ref in spec["sees"]:
        w = None
        if kind == "wall":
            th = head + math.radians(ref)
            k = bearing(th)
            d = float(view.wall[k])
            x, y, z, label, of = (
                o[0] + d * math.cos(th),
                o[1] + d * math.sin(th),
                min(WALL_Z, eye[2] - 0.1),
                "wall",
                None,
            )
        elif kind == "door":
            door = Polygon(plan["doors"][ref]["poly"][0])
            c = door.centroid
            x, y, z = c.x, c.y, DOOR_Z
            label = "front entrance" if plan["doors"][ref].get("exterior") else "door"
            kind, of = ("entrance" if plan["doors"][ref].get("exterior") else "door"), ref
            w = plan["doors"][ref].get("width")
        elif kind == "furniture":
            item = plan["furniture"][ref]
            poly = Polygon(item["poly"][0])
            label = FURNITURE[item["category"]]
            # its top's middle, or (a counter in the wall's line) the point of it nearest the eyes
            c = poly.centroid
            try:
                check(c.x, c.y, "furniture", label)
                if crosses(c.x, c.y, 0.05):
                    raise SystemExit
                x, y = c.x, c.y
            except SystemExit:
                q = nearest_points(poly, Point(o))[0]
                x, y = q.x, q.y
            z, kind, of = float(item["height"]), {"bench": "seat"}.get(item["category"], item["category"]), ref
        elif kind == "figure":
            other = people[ref]
            x, y, z = other["eye"][0], other["eye"][1], other["eye"][2] - FACE
            label, of = other["label"].lower(), ref
        else:
            raise SystemExit(f"{spec['id']}: no sightline kind {kind}")
        d, off = check(x, y, "wall" if kind == "wall" else ("door" if kind in ("door", "entrance") else kind), label)
        if crosses(x, y, {"wall": 0.12, "door": 0.4, "entrance": 0.4}.get(kind, 0.05)):
            raise SystemExit(f"{spec['id']}: its sightline to {label} crosses a wall")
        line = {"kind": kind, "label": label, "of": of, "at": rnd([x, y, z]), "d": round(d, 2), "off": round(off, 1)}
        if w is not None:
            line["w"] = round(float(w), 3)
        out.append(line)
    return out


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

    plan = json.loads((OUT / "clinic.json").read_text())["plan"]
    # everyone's eyes first: a sightline may run to another's face
    people = {}
    for spec in PERCEPTANTS:
        x, y, h = spec["at"]
        if spec["cast"] == "example":
            eye, forward, up = [x, y, EYE], [math.cos(h), math.sin(h), 0.0], [0.0, 0.0, 1.0]
        else:
            e, f, u = EYES[(spec["type"], spec["pose"])]
            le = to_plan(e, h)
            eye, forward, up = [x + le[0], y + le[1], le[2]], to_plan(f, h), to_plan(u, h)
        people[spec["id"]] = {
            "eye": eye,
            "forward": forward,
            "up": up,
            "label": spec.get("role") or TYPE_LABEL[spec["type"]],
        }

    out = []
    for n, spec in enumerate(PERCEPTANTS, start=1):
        x, y, h = spec["at"]
        eye, forward, up = (people[spec["id"]][k] for k in ("eye", "forward", "up"))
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
                "sights": sights(spec, view, eye, people, plan),
                "checks": checks(Sight(view, plan), plan),
            }
        )
        print(f"  {n} {spec['id']} ({shown}, eyes {rep['eye_height']:.2f} m) {out[-1]['checks']}")
        for rm in remarks:
            print(f"    {'>' if rm['measure'] == spec['lead'] else ' '} {rm['text']}")
        for sl in out[-1]["sights"]:
            print(f"    -> {sl['label']} {sl['d']:.2f} m, {sl['off']:+.0f} deg")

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

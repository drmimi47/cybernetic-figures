"""Export what the demo window shows (site/src/demo/, the Demo section): v1's live-demo flat (web/src/demo/script.ts
DEMO_PLAN, a Swiss Dwellings flat in Zurich), its layers, three briefs placed on it, and what each figure sees, by v1's
Sense step.

The site has no server: v1 runs in-process here (its API's own functions, no server), and v1's own TypeScript runs
under Node for the brief reader and the mannequins' eyes (v1_demo.mjs). Export the household first
(export_household.py, household.json: the flat's plan, the demo's brief, where its author placed each member and the
render v1 made of each), then from the repo root:

    python -m uv run python site/scripts/export_demo.py

The briefs, in the rail's order:
- the household's, v1's live demo's own ("A family flat in Zurich on a Sunday afternoon: ..."): its five members where
  the demo's author placed them (HOUSEHOLD_AT, ADR 0119, as household.json has them), each read and posed as v1's
  brief reader reads it, each drawn by v1's Render stage (household.json `render`);
- two more briefs v1's reader reads in full, each populated on the same flat as v1's workbench runs Automatic Populate
  (web/src/App.tsx `autoPopulate`, ADR 0117): one body a person, sampled by every layer's mean weighted by the
  workbench's default influences (Path Activity 100%, Exterior Visibility 75%, ADR 0045, 0051) at the default tolerance
  (1.5) and the default body, or a wheelchair's (30" clear width, ADR 0043) for everyone if anyone uses one, with Path
  Activity's doors passed sideways turned off then, as v1 does; the workbench's default seed (0); placement i is the
  brief's person i. These have no renders.
The activity words reach the pose only, never where anyone is placed.

What each figure sees:
- its eyes are its posed mannequin's (v1_demo.mjs, v1's `figureEyes`), turned to its heading (the household's, or
  Populate's, or v1's fixed one where it gives none: web/src/move.ts `facingOf`) and set on its spot (web/src/sense/
  gaze.ts `eyeFrame`); v1's Sense step reads its view (/api/view, /api/reports: View depth, View out, Enclosure, Floor
  seen). A wheelchair user's eyes are the Perceive window's seated ones (export_perceptants.py EYES): v1 draws a
  wheelchair user standing (no seated pose), the site seated;
- its sightlines (as the Perceive window's, export_perceptants.py `Sight`, chosen here by rule, not by hand): to the
  people, doors and the kitchen counters its view reaches, each kept only if v1's own view from its eyes reaches it and
  no wall of the plan lies across the line; the nearest PEOPLE people, DOORS doors and THINGS counters (these within
  REACH_M, and not a door or counter it stands at, nearer than NEAR_M), at most SIGHTS in all, nearest first; a figure
  with fewer than WALL_UNDER of them also has the wall its line of sight meets; how many people are in its sight by the
  same test, however far (`in_view`);
- its one check: how far the nearer of the flat's two entrance doors in its sight is, by the same test, or None where
  neither is. The flat has no front desk and no benches, so the clinic's other two checks (export_perceptants.py
  `checks`) are not asked.

The sample plans (2026-12-09, the demo's new face: the Compose panel offers them, no upload): three more Swiss
Dwellings flats of other shapes (SAMPLES: a wide one, a narrow one, a small one), each exported as the Zurich flat is,
with one run: the live demo's brief populated on it by v1's Automatic Populate as above (seed 0, the default
body) at the influences the demo window opens its sliders at (DEMO_INFLUENCE: Path Activity 90%, Exterior Visibility
25%, so what stands on it matches the sliders; the run keeps them as `influence`); its entrance doors are its exterior doors (one or more). Each writes demo/<key>.json,
demo/<key>_field.json and demo/<key>_<layer>.png under site/public/data/, and demo/plans.json lists all four plans (the
Zurich flat first, at its own files) with each one's name, floor area (its rooms' floors less the walls, outdoor spaces
left out), shape, size as the window turns it, and its outline for the picker's thumbnail. `--samples` exports only
those (the Zurich flat's files stay as they are). Deterministic: run twice, the same bytes.

Writes site/public/data/demo.json and the flat's two layer images (demo_path_activity.png, demo_exterior_visibility.png:
grey = value, alpha = floor, row 0 the plan's top, as export_clinic.py writes the clinic's):
- plan_id, plan (household.json's), field (the layers' grid, plan m), layers (name, label, summary, influence, image);
- entrances: the plan's doors that are the flat's entrance doors (its two exterior doors, ENTRANCE_DOOR in the data);
- runs: per brief, its id, chip and words, what v1's reader read (`summary`, `notes`), how it was placed (`placed`:
  "household" or "populate"), the seed and body radius where Populate placed it, and its people in the brief's order:
  where each stands and faces (plan m; radians counter-clockwise from +x), the layers' mean there, its type (the
  site's: child, teen, adult, elderly, wheelchair), v1's type, pose and aid, its height (m), the phrase it was read
  from, its render's key (the household's only), and what it sees (`sense`).
"""

from __future__ import annotations

import itertools
import json
import math
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "public" / "data"
HELPER = HERE / "v1_demo.mjs"
# the workbench's default seed (web/src/App.tsx `seed`)
SEED = 0
# the workbench's default influences (ADR 0045, 0051): the Zurich flat's runs and every plan's `layers[].influence`
INFLUENCE = {"path_activity": 1.0, "exterior_visibility": 0.75}
# the influences the demo window opens its sliders at (site/src/demo/live.ts DEFAULT_INFLUENCE, the author's,
# 2026-12-09): the sample plans' one run is placed at them, so what stands on a sample matches its sliders
DEMO_INFLUENCE = {"path_activity": 0.9, "exterior_visibility": 0.25}
# m: a wheelchair's clear width, halved (web/src/userTypes.ts AID_RADIUS: 30")
AID_RADIUS = 30 * 0.0254 / 2

# The briefs, in the rail's order: an id, the chip's words, and the brief (the household's from household.json). Each
# names its people so v1's reader reads them (web/src/brief.ts); its activity words give poses only.
BRIEFS = [
    {"id": "sunday", "chip": "Sunday afternoon", "brief": None, "placed": "household"},
    {
        "id": "dinner",
        "chip": "Friday dinner",
        "brief": "Dinner on a Friday evening: six adults talking, two children playing and a grandparent reading.",
        "placed": "populate",
    },
    {
        "id": "visit",
        "chip": "Saturday visit",
        "brief": "A Saturday visit: two parents talking, a teenager reading, a child playing and a grandparent in a "
        "wheelchair.",
        "placed": "populate",
    },
]

# The sample plans the Compose panel offers beside the Zurich flat, in its order (picked 2026-12-09 from v1's Swiss
# Dwellings subset, fixtures/swiss/, for shapes unlike the Zurich flat's near-square, each reading as a home: rooms,
# a kitchen and a living room): a key (its files), the plan, and its name on the picker.
ZURICH = {"key": "zurich", "plan_id": "swiss/swiss_8af7d4bf82", "name": "Family flat", "place": "Zurich"}
SAMPLES = [
    # 16.0 x 10.2 m as turned: three bedrooms, a living-dining room, two balconies, the rooms' corners rounded
    {"key": "wide", "plan_id": "swiss/swiss_00eb01f465", "name": "Three-bedroom flat", "place": None},
    # 7.7 x 15.8 m: two rooms at one end, the living-dining room and its balcony at the other
    {"key": "narrow", "plan_id": "swiss/swiss_241b0741f6", "name": "Narrow flat", "place": None},
    # 9.0 x 8.7 m: one bedroom, a living room open to the dining place and the kitchen
    {"key": "compact", "plan_id": "swiss/swiss_4325cb2849", "name": "One-bedroom flat", "place": None},
]
# the run each sample opens on: the live demo's brief (household.json's), placed by Populate
SAMPLE_RUN = {"id": "brief", "chip": "Populate", "brief": None, "placed": "populate"}
# spaces left out of a flat's floor area on the picker (outdoor)
OUTDOOR = {"Balcony", "Loggia", "Terrace", "Wintergarten"}
# the picker's word for a shape, by the turned plan's width over height
SHAPES = [(0.8, "portrait"), (1.25, "square"), (math.inf, "wide")]

# v1's types as the site names its bodies (site/src/three/body.ts); an aid makes a wheelchair user
SITE_TYPE = {"child": "child", "teenager": "teen", "adult": "adult", "elderly": "elderly"}
# the flat's rooms as the readouts name them (v1's names otherwise)
ROOM_NAMES = {"Living Dining": "Living-dining room", "Living Room": "Living room"}

# sightlines (see the docstring): how many of each, in all, how far (m), and a wall under this many
PEOPLE = 3
DOORS = 2
THINGS = 2
SIGHTS = 6
REACH_M = 14.0
# m: a door or a counter nearer than this is the one the figure stands at, not a sight
NEAR_M = 0.6
WALL_UNDER = 3
# the furniture a sightline may run to, by its category, and what it is called
SIGHTED = {"counter": "kitchen counter"}


def rnd(v, nd: int = 3):
    if isinstance(v, (int, float)):
        return round(float(v), nd)
    return [rnd(c, nd) for c in v]


def v1_read(briefs: list[str]) -> dict:
    node = shutil.which("node")
    if not node:
        raise SystemExit("node is needed to run v1's brief reader and mannequin (v1_demo.mjs)")
    out = subprocess.run(
        [node, str(HELPER), str(ROOT / "web"), json.dumps(briefs)], capture_output=True, text=True, check=False
    )
    if out.returncode:
        raise SystemExit(f"v1_demo.mjs failed:\n{out.stderr}")
    return json.loads(out.stdout)


def facing_of(p: dict) -> float:
    """web/src/move.ts `facingOf`: Populate's heading, or a direction fixed by where the seed stands."""
    if p.get("heading") is not None:
        return float(p["heading"])
    s = math.sin(p["x"] * 12.9898 + p["y"] * 78.233) * 43758.5453
    return (s - math.floor(s)) * 2 * math.pi


def turned_box(walls: list) -> tuple[float, float, float, float, float]:
    """The plan's turn on the window (site/src/data.ts `mainAngle`, negated: its main walls across and up the screen)
    and the walls' outer corners' box in that turned frame (u0, v0, u1, v1)."""
    sx = sy = 0.0
    for wall in walls:
        for ring in wall:
            for (x0, y0), (x1, y1) in itertools.pairwise(ring):
                ln = math.hypot(x1 - x0, y1 - y0)
                a = math.atan2(y1 - y0, x1 - x0) * 4
                sx += math.cos(a) * ln
                sy += math.sin(a) * ln
    rot = -math.atan2(sy, sx) / 4
    c, s = math.cos(rot), math.sin(rot)
    us = [x * c - y * s for w in walls for x, y in w[0]]
    vs = [x * s + y * c for w in walls for x, y in w[0]]
    return rot, min(us), min(vs), max(us), max(vs)


def outline_of(plan: dict, size: float = 100.0) -> str:
    """The plan's walls as one SVG path for the picker's thumbnail: turned as the window turns it, fitted into a
    `size` box keeping its proportions (y down), to 0.1."""
    rot, u0, v0, u1, v1 = turned_box(plan["walls"])
    c, s = math.cos(rot), math.sin(rot)
    k = size / max(u1 - u0, v1 - v0)
    out = []
    for wall in plan["walls"]:
        for ring in wall:
            pts = [((x * c - y * s - u0) * k, (v1 - (x * s + y * c)) * k) for x, y in ring]
            out.append("M" + "L".join(f"{round(px, 1):g} {round(py, 1):g}" for px, py in pts) + "Z")
    return "".join(out)


def main() -> None:
    os.chdir(ROOT)
    sys.path.insert(0, str(ROOT / "backend" / "src"))
    sys.path.insert(0, str(HERE))
    import kinematic_entourage.server as srv

    samples_only = "--samples" in sys.argv[1:]
    household = json.loads((OUT / "household.json").read_text(encoding="utf-8"))
    if household["plan_id"] != ZURICH["plan_id"]:
        raise SystemExit(f"household.json's flat is {household['plan_id']}, not {ZURICH['plan_id']}")
    BRIEFS[0]["brief"] = household["brief"]
    SAMPLE_RUN["brief"] = household["brief"]

    print("v1's brief reader and mannequins (node) ...")
    v1 = v1_read([b["brief"] for b in BRIEFS])

    # the household as v1's reader reads the demo's brief: the same people, in the same order, as household.json
    read0 = v1["read"][0]["people"]
    mine = [(p["type"], p["pose"], p["phrase"]) for p in household["people"]]
    if [(p["type"], p["pose"], p["phrase"]) for p in read0] != mine or any(p["aid"] for p in read0):
        raise SystemExit("v1's reader no longer reads the demo's brief as household.json's people: export it again")
    for p, h in zip(read0, household["people"], strict=True):
        if abs(p["height"] - h["height"]) > 1e-6:
            raise SystemExit(f"row {h['row']}: height {h['height']} is not v1's {p['height']}")

    plans = []
    if not samples_only:
        data = export_plan(
            srv, v1, household, ZURICH["plan_id"], household["plan"], BRIEFS, v1["read"], "", 2, INFLUENCE
        )
        plans.append(listed(ZURICH, data, "/data/demo.json", "/data/demo_field.json"))
    else:
        data = json.loads((OUT / "demo.json").read_text(encoding="utf-8"))
        plans.append(listed(ZURICH, data, "/data/demo.json", "/data/demo_field.json"))
    (OUT / "demo").mkdir(exist_ok=True)
    from export_v1_data import compact_plan
    from fastapi.encoders import jsonable_encoder

    for spec in SAMPLES:
        plan = compact_plan(jsonable_encoder(srv.plan(spec["plan_id"])))
        # the live demo's brief is v1's first read (BRIEFS[0]); the sample's one run is it, populated
        data = export_plan(
            srv,
            v1,
            household,
            spec["plan_id"],
            plan,
            [SAMPLE_RUN],
            v1["read"][:1],
            f"demo/{spec['key']}",
            1,
            DEMO_INFLUENCE,
        )
        plans.append(listed(spec, data, f"/data/demo/{spec['key']}.json", f"/data/demo/{spec['key']}_field.json"))
    index = {
        "source": "Swiss Dwellings v3.0.0 (Archilyse AG, CC BY 4.0) through v1's fixtures/swiss/; exported by "
        "site/scripts/export_demo.py",
        "plans": plans,
    }
    path = OUT / "demo" / "plans.json"
    path.write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8", newline="\n")
    print(f"{path.relative_to(OUT)}: {len(plans)} plans")


def listed(spec: dict, data: dict, src: str, field: str) -> dict:
    """A plan as the picker lists it: its name, floor area, shape and size as turned, its outline, and its files."""
    _, u0, v0, u1, v1 = turned_box(data["plan"]["walls"])
    w, h = u1 - u0, v1 - v0
    names = [s["name"] for s in data["plan"]["spaces"]]
    area = sum(r["area"] for r, n in zip(data["rooms"], names, strict=True) if n not in OUTDOOR)
    return {
        "key": spec["key"],
        "plan_id": spec["plan_id"],
        "name": spec["name"],
        "place": spec["place"],
        "area": round(area),
        "rooms": sum(1 for n in names if n not in OUTDOOR | {"Corridor", "Bathroom", "Storeroom"}),
        "shape": next(word for limit, word in SHAPES if w / h < limit),
        "w": round(w, 2),
        "h": round(h, 2),
        "outline": outline_of(data["plan"]),
        "src": src,
        "field": field,
    }


def export_plan(
    srv,
    v1: dict,
    household: dict,
    plan_id: str,
    plan: dict,
    specs: list,
    reads: list,
    stem: str,
    doors: int,
    influence: dict,
) -> dict:
    """One plan's demo.json and demo_field.json and its two layer images, `stem` naming its files under OUT ("" for
    the Zurich flat's own: demo.json, demo_field.json, demo_<layer>.png; "demo/<key>" for a sample's: demo/<key>.json,
    demo/<key>_field.json, demo/<key>_<layer>.png). Populate places its runs, and reads each figure's `value`, at
    `influence` (INFLUENCE for the Zurich flat, DEMO_INFLUENCE for a sample). Returns what it wrote to the .json."""
    import export_perceptants as ep
    import numpy as np
    from export_clinic import decode, save_layer
    from fastapi.encoders import jsonable_encoder as enc
    from shapely.geometry import Point, Polygon, shape
    from shapely.ops import nearest_points

    from kinematic_entourage.field.compose import ADULT_BODY_RADIUS, DEFAULT_RES
    from kinematic_entourage.field.layers import REGISTRY as LAYERS

    def file_of(what: str) -> str:
        return f"demo_{what}" if not stem else f"{stem}_{what}"

    print(f"{plan_id}: the layers ...")
    res = DEFAULT_RES
    lay = enc(srv.layers(srv.LayersRequest(plan_id=plan_id, res=res)))
    g = lay["grid"]
    shp = (g["ny"], g["nx"])
    dom = decode(lay["domain"], "u1", shp).astype(bool)
    fill = decode(lay["wall_fill"]["cells"], "<i4")
    fill_from = decode(lay["wall_fill"]["from"], "<i4")
    shown = dom.copy().ravel()
    shown[fill] = True
    shown = shown.reshape(shp)
    vals = {}
    for name in INFLUENCE:
        v = decode(lay["layers"][name], "<f4", shp).copy().ravel()
        v[fill] = v[fill_from]
        vals[name] = v.reshape(shp)
        save_layer(vals[name], shown, OUT / f"{file_of(name)}.png")
    mean = sum(vals[k] * w for k, w in influence.items()) / sum(influence.values())

    def value_at(x: float, y: float) -> float:
        i = min(max(int((x - g["x0"]) / g["res"]), 0), g["nx"] - 1)
        j = min(max(int((y - g["y0"]) / g["res"]), 0), g["ny"] - 1)
        return float(np.clip(mean[j, i], 0, 1))

    vp = srv.load_vision_params()
    mp = srv.load_measure_params()
    print("the view context ...")
    srv._engine(plan_id, res)
    ctx = srv._vision_ctx(plan_id)

    # the flat's entrance doors: its exterior doors (Swiss Dwellings' ENTRANCE_DOOR; the Zurich flat's two, both off
    # the corridor)
    ENTRANCES = [i for i, d in enumerate(plan["doors"]) if d.get("exterior")]
    if (len(ENTRANCES) != doors) if not stem else (len(ENTRANCES) < doors):
        raise SystemExit(f"{plan_id}: expected its entrance doors, found {ENTRANCES}")
    print(f"entrance doors: {ENTRANCES}")
    doors = [(i, Polygon(d["poly"][0]).centroid) for i, d in enumerate(plan["doors"])]
    furn = [(i, f, Polygon(f["poly"][0])) for i, f in enumerate(plan["furniture"]) if f["category"] in SIGHTED]

    layer_names = list(INFLUENCE)
    runs = []
    for spec, read in zip(specs, reads, strict=True):
        people = read["people"]
        aid = any(p["aid"] for p in people)
        radius = max(ADULT_BODY_RADIUS, AID_RADIUS) if aid else ADULT_BODY_RADIUS
        t0 = time.perf_counter()
        if spec["placed"] == "household":
            placed = [{"x": h["x"], "y": h["y"], "heading": h["heading"]} for h in household["people"]]
            renders = [h["render"] for h in household["people"]]
        else:
            params = {"path_activity": {"sideways": 0.0}} if aid else {}
            pop = enc(
                srv.populate_plan(
                    srv.PopulateRequest(
                        plan_id=plan_id,
                        res=res,
                        layer=layer_names[0],
                        blend=layer_names[1:],
                        influence=influence,
                        count=len(people),
                        seed=SEED,
                        body_radius=radius,
                        layer_params=params,
                    )
                )
            )
            placed = pop["placements"]
            renders = [None] * len(placed)
        print(
            f"{spec['id']}: read {read['summary']}; placed {len(placed)} of {len(people)} ({time.perf_counter() - t0:.1f} s)"
        )
        if len(placed) != len(people):
            raise SystemExit(
                f"{spec['id']}: Populate placed {len(placed)} of {len(people)}; the brief must fit the flat"
            )

        # everyone's eyes first: a sightline may run to another's face
        figs = []
        for i, p in enumerate(placed):
            who = people[i]
            site = "wheelchair" if who["aid"] else SITE_TYPE[who["type"]]
            h = facing_of(p)
            if site == "wheelchair":
                e, f, u = ep.EYES[("wheelchair", "wheel")]
            else:
                k = v1["eyes"][f"{who['type']}|{who['pose']}|0"]
                e, f, u = k["at"], k["gaze"], k["up"]
            le = ep.to_plan(e, h)
            figs.append(
                {
                    "p": p,
                    "who": who,
                    "site": site,
                    "h": h,
                    "eye": [p["x"] + le[0], p["y"] + le[1], le[2]],
                    "forward": ep.to_plan(f, h),
                    "up": ep.to_plan(u, h),
                }
            )

        out_people = []
        t0 = time.perf_counter()
        for i, fg in enumerate(figs):
            p, who = fg["p"], fg["who"]
            viewer = srv.Viewer(id=i, eye=fg["eye"], forward=fg["forward"], up=fg["up"], body=(p["x"], p["y"]))
            view = srv._look(ctx, viewer, vp)
            at = srv.standpoint(ctx, viewer.eye)
            rep = srv.report(view, at, mp)
            room = at.room.name if at.room else None
            shown_room = ROOM_NAMES.get(room or "", room) or None
            readings = []
            for r in rep["readings"]:
                detail = dict(r["detail"])
                if r["measure"] == "floor_seen" and detail.get("room"):
                    detail["room"] = ROOM_NAMES.get(detail["room"], detail["room"])
                detail = {k: (rnd(v, 4) if isinstance(v, float) else v) for k, v in detail.items()}
                readings.append(
                    {**{k: r[k] for k in ("measure", "label", "unit")}, "value": rnd(r["value"], 4), "detail": detail}
                )

            sight = ep.Sight(view, plan)
            ox, oy = view.origin[0], view.origin[1]
            near = lambda x, y: math.hypot(x - ox, y - oy) <= REACH_M  # noqa: E731, B023 (used in this figure's pass only)

            def line(kind: str, label: str, of, x: float, y: float, z: float, test: str):
                d = sight.seen(x, y, test)  # noqa: B023 (this figure's, called in its pass only)
                if d is None:
                    return None
                _, off, _ = sight.test(x, y, test)  # noqa: B023
                return {
                    "kind": kind,
                    "label": label,
                    "of": of,
                    "at": rnd([x, y, z]),
                    "d": round(d, 2),
                    "off": round(off, 1),
                }

            # everyone in sight, however far (`in_view`); the nearest PEOPLE get a sightline
            seen_people = []
            for j, other in enumerate(figs):
                if j == i:
                    continue
                label = "wheelchair user" if other["site"] == "wheelchair" else ep.TYPE_LABEL[other["site"]].lower()
                s = line("figure", label, j, other["eye"][0], other["eye"][1], other["eye"][2] - ep.FACE, "figure")
                if s:
                    seen_people.append(s)
            seen_doors = []
            for j, c in doors:
                if not near(c.x, c.y):
                    continue
                kind, label = ("entrance", "entrance door") if j in ENTRANCES else ("door", "door")
                s = line(kind, label, j, c.x, c.y, ep.DOOR_Z, "door")
                if s and s["d"] >= NEAR_M:
                    seen_doors.append(s)
            seen_things = []
            for j, f, poly in furn:
                c = poly.centroid
                if not near(c.x, c.y) and poly.distance(Point(ox, oy)) > REACH_M:
                    continue
                label = SIGHTED[f["category"]]
                s = line(f["category"], label, j, c.x, c.y, float(f["height"]), "furniture")
                if not s:
                    # a counter along a wall: the point of it nearest the eyes (export_perceptants.py `sights`)
                    q = nearest_points(poly, Point(ox, oy))[0]
                    s = line(f["category"], label, j, q.x, q.y, float(f["height"]), "furniture")
                if s and s["d"] >= NEAR_M:
                    seen_things.append(s)
            by_d = lambda xs: sorted(xs, key=lambda t: t["d"])  # noqa: E731
            sights = by_d(by_d(seen_people)[:PEOPLE] + by_d(seen_doors)[:DOORS] + by_d(seen_things)[:THINGS])[:SIGHTS]
            if len(sights) < WALL_UNDER:
                k = sight.bearing(sight.head)
                d = float(view.wall[k])
                if math.isfinite(d) and d < REACH_M:
                    x, y = ox + d * math.cos(sight.head), oy + d * math.sin(sight.head)
                    z = min(ep.WALL_Z, fg["eye"][2] - 0.1)
                    sights.append(
                        {
                            "kind": "wall",
                            "label": "wall",
                            "of": None,
                            "at": rnd([x, y, z]),
                            "d": round(d, 2),
                            "off": 0.0,
                        }
                    )
            ds = [Polygon(plan["doors"][j]["poly"][0]).centroid for j in ENTRANCES]
            ds = [d for c in ds if (d := sight.seen(c.x, c.y, "entrance")) is not None]
            entrance = min(ds) if ds else None

            out_people.append(
                {
                    "x": rnd(p["x"]),
                    "y": rnd(p["y"]),
                    "h": round(fg["h"], 4),
                    "value": rnd(value_at(p["x"], p["y"]), 4),
                    "type": fg["site"],
                    "v1": {"type": who["type"], "pose": who["pose"], "aid": who["aid"]},
                    "height": rnd(who["height"]),
                    "phrase": who["phrase"],
                    **({"render": renders[i]} if renders[i] else {}),
                    "sense": {
                        "eye": rnd(fg["eye"]),
                        "forward": rnd(fg["forward"], 4),
                        "up": rnd(fg["up"], 4),
                        "eye_height": rep["eye_height"],
                        "room": shown_room,
                        "readings": readings,
                        "sights": sights,
                        "in_view": len(seen_people),
                        "checks": {"entrance": None if entrance is None else round(entrance, 2)},
                    },
                }
            )
        print(f"  sensed {len(out_people)} ({time.perf_counter() - t0:.1f} s)")
        runs.append(
            {
                "id": spec["id"],
                "chip": spec["chip"],
                "brief": spec["brief"],
                "summary": read["summary"],
                "notes": read["notes"],
                "read": len(people),
                "placed": spec["placed"],
                **(
                    {"seed": SEED, "body_radius": round(radius, 4), "influence": influence}
                    if spec["placed"] == "populate"
                    else {}
                ),
                "people": out_people,
            }
        )

    data = {
        "source": "v1 workbench API (in-process): /api/layers, /api/populate, /api/view and /api/reports, with v1's "
        "brief reader and mannequins under Node (v1_demo.mjs) and the live demo's household (household.json); "
        "exported by site/scripts/export_demo.py",
        "plan_id": plan_id,
        "plan": plan,
        "entrances": ENTRANCES,
        "layers": [
            {
                "name": n,
                "label": LAYERS[n].label,
                "summary": LAYERS[n].summary,
                "influence": INFLUENCE[n],
                "src": f"/data/{file_of(n)}.png",
            }
            for n in layer_names
        ],
        "field": {"x0": g["x0"], "y0": g["y0"], "res": g["res"], "nx": g["nx"], "ny": g["ny"]},
        "runs": runs,
        # what the window works out in the browser (site/src/demo/): each type's eyes in each pose (v1's posed
        # mannequin's, in its own frame: +z the way it faces, +x its left, +y up; a wheelchair user's the Perceive
        # window's seated ones), each type's height, and each room's floor (its area less its walls, m2), the plan's
        # spaces in order
        "eyes": {
            **{
                f"{k['type']}|{k['pose']}": {"at": k["at"], "gaze": k["gaze"], "up": k["up"]}
                for k in v1["eyes"].values()
                if not k["aid"]
            },
            "wheelchair": dict(
                zip(("at", "gaze", "up"), (list(v) for v in ep.EYES[("wheelchair", "wheel")]), strict=True)
            ),
        },
        "heights": v1["heights"],
        # the renders v1 made of the household (household.json), each with what it shows (v1's type and pose) and half
        # its square's side (m, the body at its middle, its front up the image): the style switch lays one of its
        # type's on every figure
        "drawings": [
            {"key": h["render"], "type": h["type"], "pose": h["pose"], "half": rnd(h["half"], 4)}
            for h in household["people"]
        ],
        "rooms": [
            {"name": ROOM_NAMES.get(s.name or "", s.name) or s.space_type.value, "area": rnd(float(f.area), 4)}
            for s, f in ((s, shape(s.geometry).difference(ctx.walls_geom)) for s in ctx.level.spaces)
        ],
    }
    path = OUT / f"{stem or 'demo'}.json"
    path.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8", newline="\n")
    print(f"{path.name}: {path.stat().st_size // 1024} KB")
    export_field(srv, plan_id, res, ctx, vp, mp, OUT / f"{file_of('field')}.json")
    return data


# --- demo_field.json: what the window needs to populate, move figures and read their view in the browser -------------
# Populate's arrays are v1's own, sampled every STRIDE cells of its grid (the cell at the middle of each block of
# STRIDE x STRIDE): a body centre is drawn from these points only (a 4" lattice, v1's grid is 1").
STRIDE = 4
# m: the bodies a figure can be dragged at (v1's userTypes.ts `radiusOf`: half the shoulder width, child, teenager,
# elderly, adult; and a wheelchair's 30" clear width, AID_RADIUS), smallest first
FIT_RADII = [12 * 0.0254 / 2, 16 * 0.0254 / 2, 18 * 0.0254 / 2, 19 * 0.0254 / 2, AID_RADIUS]
# m: the cells the floor seen is counted on (site/src/demo/sight.ts)
SIGHT_RES = 0.05
# m: the eye heights the occluders are worked out between (v1's vision.py `occluders` changes only where the eyes pass
# a wall's or an opening's height); the eyes of any figure the window shows lie within these
EYE_RANGE = (0.05, 2.35)


def b64(a) -> str:
    import base64

    return base64.b64encode(memoryview(a).cast("B")).decode("ascii")


def rle(values) -> str:
    """A flat uint8 array as runs (value uint8, then how many, uint16 little-endian), base64: masks and classes along
    rows are long runs."""
    import numpy as np

    v = np.asarray(values, dtype=np.uint8).ravel()
    out = bytearray()
    i = 0
    n = len(v)
    while i < n:
        j = i + 1
        while j < n and v[j] == v[i] and j - i < 65535:
            j += 1
        out += bytes([int(v[i])]) + (j - i).to_bytes(2, "little")
        i = j
    return b64(bytes(out))


def rings_of(geom) -> list:
    from kinematic_entourage.geometry import polygons_of

    return [
        [[[round(float(x), 4), round(float(y), 4)] for x, y in r.coords] for r in (p.exterior, *p.interiors)]
        for p in polygons_of(geom)
    ]


def export_field(srv, plan_id: str, res: float, ctx, vp, mp, path: Path) -> None:
    from dataclasses import asdict

    import numpy as np
    import shapely
    from shapely.geometry import shape

    from kinematic_entourage.field import vision
    from kinematic_entourage.field.compose import ADULT_BODY_RADIUS

    eng = srv._engine(plan_id, res)
    grid = eng.grid
    X, Y = grid.centers()
    o = STRIDE // 2
    sub = (slice(o, None, STRIDE), slice(o, None, STRIDE))
    sx, sy = X[sub], Y[sub]

    # Populate (ADR 0117): each layer's values, the floor a body fits on and can reach (Context.floor_mask) and
    # Exterior Visibility's facing, at the default body and at a wheelchair's (Path Activity's doors passed sideways
    # turned off then, as v1 does)
    populate = {
        "x0": round(float(sx[0, 0]), 6),
        "y0": round(float(sy[0, 0]), 6),
        "res": round(STRIDE * grid.res, 6),
        "nx": int(sx.shape[1]),
        "ny": int(sx.shape[0]),
        "bodies": [],
    }
    # the floor as runs (1 where a body fits and can reach), then, for its points only in row order, each layer's value
    # (0..255) and the facing's direction (0: none there; 1..255: (b - 1) / 255 of a turn ccw from +x)
    for radius, overrides in ((ADULT_BODY_RADIUS, {}), (AID_RADIUS, {"path_activity": {"sideways": 0.0}})):
        prm = srv._layer_params(overrides)
        floor = eng.ctx.floor_mask(radius)[sub]
        body = {"radius": round(radius, 4), "floor": rle(floor.astype(np.uint8))}
        for name in INFLUENCE:
            v = np.asarray(eng.layer(name, radius, prm[name]), dtype=np.float64)[sub]
            v = np.where(np.isfinite(v) & (v > 0), v, 0.0)
            body[name] = b64(np.round(np.clip(v[floor], 0, 1) * 255).astype(np.uint8).tobytes())
        face = eng.facing("exterior_visibility", radius, prm["exterior_visibility"])[sub][floor]
        conf = np.hypot(face[:, 0], face[:, 1])
        turn = (np.arctan2(face[:, 1], face[:, 0]) % (2 * math.pi)) / (2 * math.pi)
        f = np.where(conf > 1e-6, 1 + np.round(turn * 255) % 255, 0).astype(np.uint8)
        body["facing"] = b64(f.tobytes())
        populate["bodies"].append(body)

    # where each body fits, clear of walls (Context.local_floor_mask, v1's own grid): how many of FIT_RADII fit at
    # each cell, as runs
    level = np.zeros(grid.shape, np.uint8)
    for r in FIT_RADII:
        level += eng.ctx.local_floor_mask(r).astype(np.uint8)
    fits = {
        "x0": grid.x0,
        "y0": grid.y0,
        "res": grid.res,
        "nx": grid.nx,
        "ny": grid.ny,
        "radii": [round(r, 4) for r in FIT_RADII],
        "levels": rle(level),
    }

    # sight (field/vision.py): what stops it for eyes between each two heights at which it changes, and the floor the
    # floor seen is counted on
    lv = ctx.level
    cuts = sorted(
        {w.height for w in lv.walls if w.height is not None}
        | {h for op in lv.openings for h in (op.sill_height, op.head_height) if h}
        | {ob.height for ob, _ in ctx.obstacles if ob.height is not None}
    )
    cuts = [c for c in cuts if EYE_RANGE[0] < c < EYE_RANGE[1]]
    edges = [EYE_RANGE[0], *cuts, EYE_RANGE[1]]
    inside0 = vision.occluders(ctx, 1.0).inside
    bx0, by0, bx1, by1 = inside0.bounds
    rnx = int(np.ceil((bx1 - bx0) / SIGHT_RES))
    rny = int(np.ceil((by1 - by0) / SIGHT_RES))
    cx = bx0 + (np.arange(rnx) + 0.5) * SIGHT_RES
    cy = by0 + (np.arange(rny) + 0.5) * SIGHT_RES
    CX, CY = np.meshgrid(cx, cy)
    px, py = CX.ravel(), CY.ravel()
    room = np.zeros(px.size, np.uint8)
    for k, s in enumerate(lv.spaces):
        f = shape(s.geometry).difference(ctx.walls_geom)
        room[(room == 0) & shapely.contains_xy(f, px, py)] = k + 1
    bands, rasters = [], []
    for lo, hi in zip(edges[:-1], edges[1:], strict=True):
        occ = vision.occluders(ctx, (lo + hi) / 2)
        countable = shapely.contains_xy(occ.inside, px, py) & ~shapely.contains_xy(occ.solid, px, py)
        if not occ.walls.is_empty:
            countable &= ~shapely.contains_xy(occ.walls, px, py)
        raster = rle(room | (countable.astype(np.uint8) << 7))
        if raster not in rasters:
            rasters.append(raster)
        bands.append(
            {
                "lo": round(lo, 4),
                "hi": round(hi, 4),
                "seg": [round(float(v), 5) for v in occ.seg.ravel()],
                "kind": [int(k) for k in occ.kind],
                "size": round(float(occ.size), 4),
                "solid": rings_of(occ.solid),
                "exits": [{"kind": kind, "id": oid, "rings": rings_of(geom)} for kind, oid, geom in occ.exits],
                "railings": rings_of(occ.railings),
                "low": [{"rings": rings_of(geom), "top": round(float(top), 4)} for geom, top in occ.low],
                "raster": rasters.index(raster),
            }
        )
    sight = {
        "grid": {"x0": bx0, "y0": by0, "res": SIGHT_RES, "nx": rnx, "ny": rny},
        "rasters": rasters,
        "bands": bands,
        "vision": asdict(vp),
        "measures": {k: asdict(v) for k, v in mp.items()},
    }
    data = {
        "source": "v1 in-process (site/scripts/export_demo.py): Populate's layers, floor and facing at its two bodies "
        "(ADR 0117), where each body fits (Context.local_floor_mask) and what stops sight across the plan "
        "(field/vision.py occluders) for the window's browser-side Populate, moves and Perceive",
        "plan_id": plan_id,
        "populate": populate,
        "fits": fits,
        "sight": sight,
    }
    path.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8", newline="\n")
    print(f"{path.name}: {path.stat().st_size // 1024} KB ({len(bands)} eye bands, {len(rasters)} floor rasters)")


if __name__ == "__main__":
    main()

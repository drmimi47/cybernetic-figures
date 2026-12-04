"""Write site/public/data/park.json: the opening's second drawing, M-A, the Bend, a riverfront (park.py: a drawn
proposal, no source), populated by v1's own Populate and its figures posed by hand near the camera and by a fixed rule
per area far from it.

    python -m uv run python site/scripts/export_park.py

1. The riverfront drawn (park.py) and written as two v1 PlanModels: the whole riverfront, and the road bridge's deck
   alone (its two pavements and the crossings at its heads: a selection, as a designer would select an area).
2. v1's Populate on each, in process: Path Activity blended with Exterior Visibility (influence 100% and 75%), adult
   bodies, seed 11. The riverfront: 520 bodies, the field at 0.4 m and Exterior Visibility sampled lighter than
   layers.yaml has it (its view sources 0.5 m apart, 360 rays each, for 0.1 m and 720), so it runs in about four
   minutes over 760 x 480 m. The bridge's deck: 18 bodies, the field at 0.15 m and layers.yaml as it stands, as the
   workbench populates by default. The bridge's 18 take the place of the riverfront's few on its deck (the selection
   populated again). Each placement keeps v1's position, value and heading.
3. Each figure's body, pose and turn: by hand for every figure the camera's start and end frames see and every figure
   on the bridge (park_cast.py CAST, BRIDGE), by its area's fixed rule for the rest (park_cast.py RULES). The park's
   own poses (park_poses.py) solved for each body that takes them (pose_solve.mjs, offline: the site only reads the
   result). Every heading changed from v1's is `turned`.
4. The props some poses hold (a fishing rod and its line, a camera, a bike), drawn from the solved hands.
5. The drawing's geometry for the site to draw, cut to the sheet (m, to the cm).

Writes nothing but park.json; v1's code is imported, never changed.
"""

from __future__ import annotations

import json
import math
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import nearest_points
from shapely.prepared import prep

HERE = Path(__file__).resolve().parent
SITE = HERE.parent
OUT = SITE / "public" / "data" / "park.json"
sys.path.insert(0, str(HERE))

import park  # noqa: E402
from park_cast import BRIDGE, CAST, HAND, LYING, RULES, rule  # noqa: E402
from park_poses import NEW, figure_input  # noqa: E402

BRIEF = "Populate this riverfront for a warm evening after work."
SEED = 11
INFLUENCE = {"path_activity": 1.0, "exterior_visibility": 0.75}
RUNS = {
    "riverfront": {
        "count": 520,
        "res": 0.4,
        "overrides": {"exterior_visibility": {"sample_spacing": 0.5, "rays": 360}},
    },
    "bridge": {"count": 18, "res": 0.15, "overrides": {}},
}
SHARED = {"stand", "walk", "talk", "phone", "behind", "play", "reach", "cane", "wheel", "chart"}
# m: how far from the ground a contact the pose rests on may end up
CONTACT_TOL = 0.03
# m: a rod's length from the rear hand, and its butt behind it
ROD, BUTT = 3.6, 0.3


def populate(pm: dict, run: str) -> list[dict]:
    from kinematic_entourage.field.compose import ADULT_BODY_RADIUS, FieldEngine
    from kinematic_entourage.field.layers import load_layer_params
    from kinematic_entourage.model import PlanModel
    from kinematic_entourage.seeds.populate import populate as v1_populate

    cfg = RUNS[run]
    plan = PlanModel.model_validate(pm)
    params = load_layer_params(overrides=cfg["overrides"])
    eng = FieldEngine(plan, res=cfg["res"], layer_params=params)
    r = v1_populate(
        eng,
        "path_activity",
        cfg["count"],
        ADULT_BODY_RADIUS,
        seed=SEED,
        params=params["path_activity"],
        blend=["exterior_visibility"],
        blend_params={"exterior_visibility": params["exterior_visibility"]},
        influence=INFLUENCE,
    )
    if len(r.placements) != cfg["count"]:
        raise SystemExit(f"{run}: v1 placed {len(r.placements)} of {cfg['count']}: {r.warnings}")
    return [p.to_dict() for p in r.placements]


def solve(figs: list[dict]) -> list[dict]:
    with tempfile.TemporaryDirectory() as tmp:
        f = Path(tmp) / "figures.json"
        f.write_text(json.dumps(figs), encoding="utf-8")
        run = subprocess.run(
            ["node", str(HERE / "pose_solve.mjs"), str(f)], capture_output=True, text=True, check=True, cwd=SITE
        )
    return json.loads(run.stdout)


def rests(pose: str, e: dict) -> dict:
    """What a solved pose rests on, and how far each contact ended up from it (m)."""
    r: dict[str, float] = {}
    if pose in ("lawnSit", "lawnKnees", "lieBack", "lieFront"):
        r["pelvis"] = e["miny:pelvis"][1]
    if pose in ("lawnSit", "lawnKnees", "lieBack"):
        r["soles"] = min(e["heelR"][1], e["toeR"][1])
    if pose == "lieBack":
        r["chest"] = e["miny:chest"][1]
    if pose == "lieFront":
        r["thighs"] = min(e["miny:thighL"][1], e["miny:thighR"][1])
        r["forearms"] = min(e["miny:forearmL"][1], e["miny:forearmR"][1])
    if pose in ("fish", "photo", "point"):
        r["soles"] = max(abs(e[k][1]) for k in ("heelL", "toeL", "heelR", "toeR"))
    if pose == "bikeWalk":
        r["soles"] = max(abs(e["heelL"][1]), abs(e["toeR"][1]))
    # nothing below the ground
    r["lowest"] = min(v[1] for k, v in e.items() if k.startswith("miny:") or k[:4] in ("heel", "toe", "ball"))
    return r


def check(what: str, r: dict) -> dict:
    bad = {k: v for k, v in r.items() if abs(v) > CONTACT_TOL}
    if bad:
        raise SystemExit(f"{what}: contacts off what they rest on {bad}")
    return {k: round(v, 4) for k, v in r.items()}


def props_of(pose: str, e: dict) -> list[float]:
    """The prop a pose holds, as line segments in the figure's own frame, from its solved hands."""
    segs: list[tuple] = []
    if pose == "fish":
        hr, hl = e["handR"], e["handL"]
        u = [b - a for a, b in zip(hr, hl, strict=True)]
        n = math.sqrt(sum(c * c for c in u))
        u = [c / n for c in u]
        butt = [hr[k] - u[k] * BUTT for k in range(3)]
        tip = [hr[k] + u[k] * ROD for k in range(3)]
        segs += [(butt, tip), (tip, [tip[0], park.WATER_Y, tip[2]])]
    elif pose == "photo":
        c = [(a + b) / 2 for a, b in zip(e["handL"], e["handR"], strict=True)]
        c[2] += 0.03
        hx, hy, hz = 0.065, 0.04, 0.025
        corners = [
            (c[0] + sx * hx, c[1] + sy * hy, c[2] + sz * hz) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)
        ]
        for i, a in enumerate(corners):
            for j, b in enumerate(corners):
                if j > i and sum(1 for k in range(3) if a[k] != b[k]) == 1:
                    segs.append((a, b))
    elif pose == "bikeWalk":
        g = e["handR"]
        bx = g[0] - 0.24
        fz = g[2] + 0.16
        F, R = (bx, 0.34, fz), (bx, 0.34, fz - 1.04)
        BB, S = (bx, 0.29, fz - 0.6), (bx, 0.92, fz - 0.8)
        Hb, Ht = (bx, 0.72, fz - 0.08), (bx, g[1] - 0.04, g[2] + 0.02)
        segs += [(R, BB), (R, S), (BB, S), (BB, Hb), (S, (bx, 0.86, fz - 0.12)), (Hb, F), (Hb, Ht)]
        segs += [(Ht, (bx, g[1], g[2])), ((bx + 0.24, g[1], g[2]), (bx - 0.24, g[1], g[2]))]
        segs += [((bx, 0.95, S[2] - 0.1), (bx, 0.95, S[2] + 0.13)), (S, (bx, 0.95, S[2]))]
        segs += [((bx, BB[1] + 0.17, BB[2] - 0.05), (bx, BB[1] - 0.17, BB[2] + 0.05))]
        for cz in (F[2], R[2]):
            n = 24
            for k in range(n):
                a, b = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
                segs.append(
                    (
                        (bx, 0.34 + 0.34 * math.sin(a), cz + 0.34 * math.cos(a)),
                        (bx, 0.34 + 0.34 * math.sin(b), cz + 0.34 * math.cos(b)),
                    )
                )
    return [round(v, 3) for a, b in segs for v in (*a, *b)]


def rings(g, tol=0.01) -> list:
    """A polygon (or the polygons of a multipolygon) as rings of [x, y] at 1 cm, the exterior first."""
    if g.is_empty:
        return []
    if isinstance(g, MultiPolygon):
        return [r for p in g.geoms for r in rings(p, tol)]
    if not isinstance(g, Polygon):
        return [r for p in getattr(g, "geoms", []) for r in rings(p, tol)]
    g = g.simplify(tol)
    if g.is_empty:
        return []
    return [[[[round(x, 2), round(y, 2)] for x, y in r.coords] for r in [g.exterior, *g.interiors]]]


def polys(gs, tol=0.01) -> list:
    return [r for g in gs for r in rings(g, tol)]


def lines(ls, tol=0.01) -> list:
    return [[[round(x, 2), round(y, 2)] for x, y in ln.simplify(tol).coords] for ln in ls if ln.length > 0.2]


def drawing(D: dict) -> dict:
    """The drawing's layers, each cut to the sheet."""
    ext = D["block"]

    def P(key, tol=0.05):
        return polys([g.intersection(ext) for g in D[key]], tol)

    def L(key, tol=0.05):
        return lines([ln for g in D[key] for ln in park.lines_of(g.intersection(ext))], tol)

    return {
        "block": rings(ext)[0],
        "ground": polys(park.parts(ext.difference(D["river"])), 0.05),
        "water": polys(park.parts(D["river"]), 0.05),
        "waterY": park.WATER_Y,
        "structures": P("structures", 0.02),
        "streets": P("streets"),
        "crosswalks": polys(D["crosswalks"]),
        "crossdirs": [round(a, 1) for a in D["crossdirs"]],
        "centre": L("centre"),
        "buildings": P("buildings"),
        "context": P("context"),
        "yards": P("yards"),
        "paths": P("paths", 0.03),
        "paving": P("paving", 0.03),
        "lawns": P("lawns"),
        "beds": P("beds"),
        "marsh": P("marsh"),
        "sand": P("sand"),
        "playground": P("playground", 0.03),
        "decks": P("decks", 0.02),
        "pool": P("pool", 0.02),
        "steps": L("steps"),
        "planks": L("planks", 0.02),
        "rails": L("rails", 0.01),
        "railH": park.RAIL_H,
        "benches": polys(D["benches"]),
        "tables": [[round(t.centroid.x, 2), round(t.centroid.y, 2), 0.45] for t in D["tables"]],
        "play": polys(D["play"]),
        "trees": [[round(x, 2), round(y, 2), round(r, 2)] for x, y, r in D["trees"]],
    }


def main() -> None:
    D, riverfront, bridge = park.design()
    plans = {"riverfront": riverfront, "bridge": bridge}
    for key, (body, pose, _turn) in [*CAST.items(), *BRIDGE.items()]:
        if pose not in SHARED and pose not in NEW:
            raise SystemExit(f"figure {key}: unknown pose {pose!r}")
        if body == "wheelchair" and pose not in ("walk", "wheel"):
            raise SystemExit(f"figure {key}: a wheelchair user is seated in its chair ({pose!r})")

    placed = {}
    for run, plan in plans.items():
        print(f"v1 Populate on the {run} ...")
        placed[run] = populate(park.plan_model(f"M-A {run}", plan), run)
    on_deck = prep(bridge["area"].buffer(0.05))
    dropped = [i for i, p in enumerate(placed["riverfront"]) if on_deck.contains(Point(p["x"], p["y"]))]
    print(f"  the bridge's {len(placed['bridge'])} take the place of the riverfront's {len(dropped)} on its deck")
    if sorted(BRIDGE) != list(range(RUNS["bridge"]["count"])):
        raise SystemExit("park_cast.py BRIDGE must pose every figure v1 placed on the bridge")

    # every figure, its space, and who poses it
    spaces = [(n, prep(g.buffer(0.05))) for n, g in riverfront["spaces"]]
    people = []
    for run in ("riverfront", "bridge"):
        for i, p in enumerate(placed[run]):
            if run == "riverfront" and i in dropped:
                continue
            pt = Point(p["x"], p["y"])
            space = next((n for n, g in spaces if g.contains(pt)), None)
            if space is None:
                raise SystemExit(f"{run} {i}: in no space at ({p['x']:.1f}, {p['y']:.1f})")
            hand = (CAST if run == "riverfront" else BRIDGE).get(i)
            seen = any(x0 <= p["x"] <= x1 and y0 <= p["y"] <= y1 for x0, x1, y0, y1 in HAND.values())
            if seen and hand is None:
                raise SystemExit(
                    f"{run} {i} ({p['x']:.1f}, {p['y']:.1f}, {space}): the camera sees it; pose it by hand"
                )
            people.append({"run": run, "i": i, "p": p, "space": space, "hand": hand})
    extra = set(CAST) - {q["i"] for q in people if q["run"] == "riverfront"}
    if extra:
        raise SystemExit(f"park_cast.py CAST poses figures v1 did not leave on the riverfront: {sorted(extra)}")
    for q in people:
        if q["space"] not in RULES and q["hand"] is None:
            raise SystemExit(f"{q['run']} {q['i']}: no rule for {q['space']}")
    cast = rule(people, dict(riverfront["spaces"]))

    # headings
    at = {f"{'r' if q['run'] == 'riverfront' else 'b'}{q['i']}": (q["p"]["x"], q["p"]["y"]) for q in people}
    rails = [LineString(r) for r in D["rails"]]
    river = D["river"]
    for q, (body, pose, turn) in zip(people, cast, strict=True):
        p = q["p"]
        v1 = math.degrees(p["heading"]) if p.get("heading") is not None else None
        q["rail"] = None
        if turn is None:
            h = v1
        elif turn == "rail" or turn == "water":
            pt = Point(p["x"], p["y"])
            if turn == "rail":
                rl = min(rails, key=lambda r: r.distance(pt))
                q["rail"] = rl.distance(pt)
                c = rl.interpolate(rl.project(pt))
            else:
                c = nearest_points(river, pt)[0]
            h = math.degrees(math.atan2(c.y - p["y"], c.x - p["x"]))
        elif isinstance(turn, tuple) and turn[0] == "face":
            tx, ty = at[turn[1]] if isinstance(turn[1], str) else turn[1]
            h = math.degrees(math.atan2(ty - p["y"], tx - p["x"]))
            if pose in LYING:
                h += 180
        else:
            h = float(turn)
        h = (h + 180) % 360 - 180
        q.update(body=body, pose=pose, h=h, v1=v1, turned=v1 is None or abs((h - v1 + 180) % 360 - 180) > 0.5)

    # the park's own poses on each body that takes one
    print("solving the park's own poses ...")
    wanted = sorted({(q["pose"], q["body"]) for q in people if q["pose"] in NEW})
    solved = solve([figure_input(pose, body) for pose, body in wanted])
    poses: dict[str, dict] = {}
    contacts: dict[str, dict] = {}
    props: dict[str, dict] = {}
    effs: dict[tuple, dict] = {}
    for (pose, body), s in zip(wanted, solved, strict=True):
        poses.setdefault(pose, {})[body] = s["spec"]
        contacts.setdefault(pose, {})[body] = check(f"{pose} on a {body}", rests(pose, s["effs"]))
        effs[(pose, body)] = s["effs"]
        pr = props_of(pose, s["effs"])
        if pr:
            props.setdefault(pose, {})[body] = pr
        print(f"  {pose:9s} {body:10s} cost {s['cost']:.1e}")
    # a rod held out over the railing clears it, its tip over the water
    for q in people:
        if q["pose"] != "fish":
            continue
        if q["rail"] is None:
            raise SystemExit(f"{q['run']} {q['i']}: an angler faces the railing")
        e = effs[("fish", q["body"])]
        hr, hl = e["handR"], e["handL"]
        k = (q["rail"] - hr[2]) / (hl[2] - hr[2])
        y = hr[1] + (hl[1] - hr[1]) * k
        tip = hr[2] + (hl[2] - hr[2]) / math.dist(hr, hl) * ROD
        if y < park.RAIL_H + 0.1 or tip < q["rail"] + 0.5:
            raise SystemExit(
                f"{q['run']} {q['i']}: its rod does not clear the railing ({y:.2f} m at it, tip {tip:.2f} m)"
            )

    figures = []
    for n, q in enumerate(people):
        p = q["p"]
        f = {
            "id": n,
            "run": q["run"],
            "i": q["i"],
            "space": q["space"],
            "x": round(p["x"], 3),
            "y": round(p["y"], 3),
            "value": round(p["value"], 3),
            "v1": None if q["v1"] is None else round(q["v1"], 1),
            "h": round(q["h"], 1),
            "turned": q["turned"],
            "body": q["body"],
            "pose": q["pose"],
            "by": "hand" if q["hand"] is not None else "rule",
        }
        if q["pose"] == "walk":
            # where in its stride a walker is held: spread so neighbours are not in step
            f["phase"] = round((n * 0.618034) % 1, 2)
        figures.append(f)

    doc = {
        "name": "M-A",
        "title": "The Bend, a riverfront",
        "note": park.NOTE,
        "brief": BRIEF,
        "populate": {
            run: {
                "layer": "path_activity",
                "blend": ["exterior_visibility"],
                "influence": INFLUENCE,
                "count": cfg["count"],
                "seed": SEED,
                "res": cfg["res"],
                "overrides": cfg["overrides"],
            }
            for run, cfg in RUNS.items()
        },
        "extent": list(D["extent"]),
        "drawing": drawing(D),
        "poses": poses,
        "contacts": contacts,
        "props": props,
        "figures": figures,
    }
    OUT.write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8")
    print(
        f"{OUT.name}: {OUT.stat().st_size / 1024:.0f} KB, {len(figures)} figures "
        f"({sum(f['by'] == 'hand' for f in figures)} by hand), {sum(f['turned'] for f in figures)} turned"
    )
    print("  poses: " + ", ".join(f"{k} {v}" for k, v in Counter(f["pose"] for f in figures).most_common()))
    print("  bodies: " + ", ".join(f"{k} {v}" for k, v in Counter(f["body"] for f in figures).most_common()))


if __name__ == "__main__":
    main()

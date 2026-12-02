"""Export what the v2 site's sections draw from the v1 workbench's API, as static files in site/public/data/ (the
story's clinic is exported by export_clinic.py).

The site has no server: every plan, field, population, view and route it shows was computed by v1 and saved here
once. Start a v1 API first (`python -m uv run python -m kinematic_entourage.cli dev`, port 8000), then from the
repo root:

    python -m uv run python site/scripts/export_v1_data.py [--api http://localhost:8000]

Writes:
- access.json: an apartment where a wheelchair reaches less of the floor than a walking adult, with both reachable
  floors (`/api/fits`, Populate's own rule).
- household.json: the Swiss flat the Render stage's household stands in (the live demo's plan), where each of the
  five stands and faces, and the render each one was drawn as (image-archive/renders/; ADR 0119, 0143, 0144).
"""

from __future__ import annotations

import argparse
import base64
import json
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from shapely.geometry import shape
from shapely.ops import unary_union

OUT = Path(__file__).resolve().parents[1] / "public" / "data"
# m: body radii (half the shoulder width, or the aid's clear width): adult 19", wheelchair 30" (ADR 0035, 0043)
ADULT_R = 0.2413
CHAIR_R = 0.381
# share of the adult's floor a wheelchair must reach for its plan to be the access example (see export_access)
MIN_REACHED = 0.3
# the household the renders were made for (web/src/demo/script.ts: DEMO_PLAN, BRIEF, HOUSEHOLD_AT, placed by hand by
# the demo's author, ADR 0119), in the brief's order: plan m, heading radians counter-clockwise from +x, and the
# render each one was last drawn as (perceptants 1, 2 and 4 drawn again, 3 and 5 kept: ADR 0143, 0144)
HOUSEHOLD_PLAN = "swiss/swiss_8af7d4bf82"
HOUSEHOLD = [
    ("one cooking", "adult", -5.806, 10.057, -1.771, "0e5eeee01bb481a2996b3956"),
    ("one talking on the phone", "adult", -3.836, 19.906, -1.967, "9ed233111508a742e5fc4057"),
    ("a teenager heading to their room", "teenager", -7.748, 13.47, 2.858, "2848aa8099db37c5c6381a06"),
    ("a young child playing", "child", -4.872, 13.712, 0.22, "248d60ed0d3a28af8c8cd1ef"),
    ("a grandparent reading", "elderly", -9.088, 14.917, -0.868, "7fc6bfc7decff707989fd3ac"),
]
RENDERS = Path(__file__).resolve().parents[2] / "image-archive" / "renders"


def call(api: str, path: str, body: dict | None = None, timeout: float = 300) -> dict:
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(api + path, data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read())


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


def compact_plan(resp: dict) -> dict:
    lv = resp["plan"]["levels"][0]
    walls = [p for w in lv["walls"] for p in polys(w["geometry"])]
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
                "height": f.get("height"),
            }
            for f in resp["furniture"]
        ],
        "walkable": polys(resp["walkable"]),
    }


def decode(b64: str, dtype: str, shape_: tuple[int, int] | None = None) -> np.ndarray:
    a = np.frombuffer(base64.b64decode(b64), dtype=dtype)
    return a.reshape(shape_) if shape_ else a


def export_access(api: str) -> None:
    """Find the Swiss apartment where a wheelchair reaches the least of what a walking adult reaches."""
    print("access: comparing reachable floor on the Swiss plans ...")
    best = None
    for entry in call(api, "/api/plans"):
        if entry["group"] != "swiss" or entry["area"] > 120:
            continue
        pid = entry["id"]
        try:
            a = call(api, "/api/fits", {"plan_id": pid, "body_radius": ADULT_R}, timeout=300)
            c = call(api, "/api/fits", {"plan_id": pid, "body_radius": CHAIR_R}, timeout=300)
        except Exception as e:
            print("  skip", pid, e)
            continue
        g = a["grid"]
        shp = (g["ny"], g["nx"])
        fa = decode(a["fits"], "u1", shp).astype(bool)
        fc = decode(c["fits"], "u1", shp).astype(bool)
        if fa.sum() == 0:
            continue
        lost = 1 - fc.sum() / fa.sum()
        print(f"  {pid}: {entry['area']} m2, wheelchair reaches {100 * (1 - lost):.0f}% of the adult's floor")
        # a chair stopped at the front door (it reaches almost nothing) says less than rooms out of reach
        if 1 - lost < MIN_REACHED:
            continue
        if best is None or lost > best[0]:
            best = (lost, pid, g, fa, fc)
    if best is None:
        return
    lost, pid, g, fa, fc = best
    plan = compact_plan(call(api, f"/api/plans/{pid}"))
    shp = (g["ny"], g["nx"])
    img = np.zeros((*shp, 2), np.uint8)
    img[..., 0] = np.where(fc, 255, np.where(fa, 128, 0))
    img[..., 1] = np.where(fa, 255, 0)
    Image.fromarray(img[::-1], mode="LA").save(OUT / "access.png", optimize=True)
    data = {
        "plan_id": pid,
        "plan": plan,
        "grid": {"x0": g["x0"], "y0": g["y0"], "res": g["res"], "nx": g["nx"], "ny": g["ny"]},
        "radius": {"adult": ADULT_R, "wheelchair": CHAIR_R},
        "reached": {"adult": 1.0, "wheelchair": round(1 - lost, 3)},
        "note": "access.png: grey 255 = both reach, 128 = only the walking adult, alpha = the adult's reachable floor",
    }
    (OUT / "access.json").write_text(json.dumps(data, separators=(",", ":")))
    print(f"access.json: {pid}, wheelchair reaches {100 * (1 - lost):.0f}% of the adult's floor")


def export_household(api: str) -> None:
    """The flat the household's renders were made for, and the five as the plan draws them: each render's square
    (`half`, m, from its settings) centred on where the figure stands, its top toward the way it faces
    (web/src/components/PeopleLayer.tsx)."""
    print("household ...")
    plan = compact_plan(call(api, f"/api/plans/{HOUSEHOLD_PLAN}"))
    people = []
    for phrase, type_, x, y, heading, key in HOUSEHOLD:
        settings = json.loads((RENDERS / f"{key}.json").read_text(encoding="utf-8"))
        assert settings["type"] == type_, (key, settings["type"], type_)
        people.append(
            {
                "phrase": phrase,
                "type": type_,
                "x": x,
                "y": y,
                "heading": heading,
                "render": key,
                "half": round(settings["half"], 4),
            }
        )
    data = {
        "source": "v1 workbench API and web/src/demo/script.ts, exported by site/scripts/export_v1_data.py",
        "plan_id": HOUSEHOLD_PLAN,
        "plan": plan,
        "people": people,
    }
    (OUT / "household.json").write_text(json.dumps(data, separators=(",", ":")))
    print(
        f"household.json: {HOUSEHOLD_PLAN}, {len(people)} people, {(OUT / 'household.json').stat().st_size // 1024} KB"
    )


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--api", default="http://localhost:8000")
    ap.add_argument("--only", choices=["access", "household"], default=None)
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if args.only in (None, "access"):
        export_access(args.api)
    if args.only in (None, "household"):
        export_household(args.api)


if __name__ == "__main__":
    main()

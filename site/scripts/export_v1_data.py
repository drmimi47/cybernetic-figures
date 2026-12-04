"""Export what the v2 site's sections draw from the v1 workbench's API, as static files in site/public/data/ (the
story's clinic is exported by export_clinic.py).

The site has no server: every plan, field, population, view and route it shows was computed by v1 and saved here
once. Start a v1 API first (`python -m uv run python -m kinematic_entourage.cli dev`, port 8000), then from the
repo root:

    python -m uv run python site/scripts/export_v1_data.py [--api http://localhost:8000]

Writes:
- access.json: an apartment where a wheelchair reaches less of the floor than a walking adult, with both reachable
  floors (`/api/fits`, Populate's own rule).

household.json (the live demo's flat and household, with their renders) is export_household.py's, which runs v1
in-process and uses `compact_plan` from here.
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


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--api", default="http://localhost:8000")
    args = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    export_access(args.api)


if __name__ == "__main__":
    main()

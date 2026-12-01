"""Workbench API: plans without furniture; every layer shipped separately."""

from __future__ import annotations

import base64
import math

import numpy as np
import pytest
from fastapi.testclient import TestClient
from shapely.geometry import Point, Polygon, shape
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union

from kinematic_entourage import server
from kinematic_entourage.seeds import TOLERANCE

from .conftest import ROOT

# the plan folders the workbench serves, before the `client` fixture adds the synthetic ones
SERVED = list(server.PLAN_DIRS)


@pytest.fixture(scope="module")
def client():
    """The API with every synthetic fixture served too (the workbench serves the Swiss plans and the demo's
    hospital only, ADR 0065, 0130): the tests check it against their ground truth."""
    server.ROOT = ROOT
    served = server.PLAN_DIRS
    server.PLAN_DIRS = [*served, ("synthetic", "fixtures/synthetic", "*.ifc")]
    yield TestClient(server.app)
    server.PLAN_DIRS = served


def _f32(s, g):
    return np.frombuffer(base64.b64decode(s), "<f4").reshape(g["ny"], g["nx"])


def test_lists_fixture_plans(client):
    ids = {p["id"] for p in client.get("/api/plans").json()}
    assert "synthetic/apartment" in ids and any(i.startswith("swiss/") for i in ids)


def test_plans_come_smallest_floor_area_first(client):
    plans = client.get("/api/plans").json()
    areas = [p["area"] for p in plans]
    assert all(a > 0 for a in areas) and areas == sorted(areas)


def test_workbench_serves_swiss_plans_and_the_demo_hospital(monkeypatch):
    """ADR 0065, 0130, 0152: the workbench's plans are the Swiss Dwellings subset and, of the synthetic plans,
    only the live demo's hospital ward and its revision."""
    monkeypatch.setattr(server, "PLAN_DIRS", SERVED)
    ids = list(server._discover())
    synthetic = [i for i in ids if not i.startswith("swiss/swiss_")]
    assert len(ids) > 1 and synthetic == ["synthetic/hospital_ward", "synthetic/hospital_ward_open"]


def test_changes_between_the_ward_and_its_revision(client):
    """ADR 0152: the revision takes out the wall between Cross corridor 1 and Nurse station B (x 40.4, north of
    the core's dividing wall at y 15; the Day room's side stays) and makes the station's straight desk an L."""
    ward = "synthetic/hospital_ward"
    r = client.get("/api/changes", params={"base": ward, "revised": f"{ward}_open"}).json()
    gone = shape(r["walls_removed"])
    assert r["walls_added"] is None
    x0, y0, x1, y1 = gone.bounds
    assert (
        (x0, x1) == pytest.approx((40.3, 40.5), abs=0.01) and 15.0 < y0 < 15.2 and y1 == pytest.approx(21.7, abs=0.01)
    )
    [old], [new] = r["furniture_removed"], r["furniture_added"]
    assert old["name"] == new["name"] == "Nurse station desk"
    assert shape(new["geometry"]).area == pytest.approx(4.0 * 0.7 + 0.7 * (20.35 - 16.5), abs=1e-3)
    assert shape(new["geometry"]).contains(shape(old["geometry"]).buffer(-0.01))
    same = client.get("/api/changes", params={"base": ward, "revised": ward}).json()
    assert same == {"walls_removed": None, "walls_added": None, "furniture_removed": [], "furniture_added": []}


def test_meta_exposes_layers(client):
    m = client.get("/api/meta").json()
    assert {layer["name"] for layer in m["layers"]} == {"path_activity", "exterior_visibility"}
    assert {layer["name"] for layer in m["layers"] if layer["has_facing"]} == {"exterior_visibility"}
    assert {layer["name"]: layer["influence"] for layer in m["layers"]} == {
        "path_activity": 1.0,
        "exterior_visibility": 0.75,
    }
    assert {layer["name"]: layer["lines"] for layer in m["layers"]} == {
        "path_activity": {"label": "Show Path Activity", "count": 40},
        "exterior_visibility": {"label": "Show Exterior Visibility", "count": 0},
    }
    assert all("value" in p for layer in m["layers"] for p in layer["params"])
    assert not any("role" in layer for layer in m["layers"])  # every layer is treated alike (ADR 0026)
    assert m["body_radius"] > 0


def test_workbench_plans_have_no_furniture(client):
    r = client.get("/api/plans/synthetic/apartment").json()
    assert r["furniture_ignored"] > 0
    assert all(not lv["obstacles"] for lv in r["plan"]["levels"])
    # listed for the Parse results, apart from the plan
    assert len(r["furniture"]) == r["furniture_ignored"]


def test_plan_ships_its_walkable_floor(client):
    """Display > walkable: rooms and the gaps of the doors that touch them, minus walls; a door touching
    no room (door-2 here, below the plan's south-east room) is left out."""
    from shapely.geometry import shape

    r = client.get("/api/plans/swiss/swiss_fb524e2ebf").json()
    walk = shape(r["walkable"])
    assert r["walkable"]["type"] == "MultiPolygon" and walk.area > 20
    doors = {o["id"]: shape(o["geometry"]) for o in r["plan"]["levels"][0]["openings"] if o["kind"] == "door"}
    assert not walk.intersects(doors["door-2"])
    assert walk.intersects(doors["door-4"])  # the entrance
    assert any("door door-2 touches no space: ignored" in i["message"] for i in r["issues"])


def test_layers_match_engine_without_furniture(client):
    """Every layer ships separately and equals the engine computed on the furniture-free plan."""
    from kinematic_entourage.field.compose import DEFAULT_RES, FieldEngine
    from kinematic_entourage.field.layers import REGISTRY

    r = client.post("/api/layers", json={"plan_id": "synthetic/apartment", "body_radius": 0.3}).json()
    g = r["grid"]
    assert g["res"] == DEFAULT_RES == 0.0254  # 1" grid by default (ADR 0017)
    assert set(r["layers"]) == set(REGISTRY)
    eng = FieldEngine(server._plan("synthetic/apartment")[0], res=DEFAULT_RES)
    assert not eng.ctx.obst_r.any()
    for name in ("path_activity", "exterior_visibility"):
        assert np.allclose(_f32(r["layers"][name], g), eng.layer(name, 0.3), atol=1e-6), name


def test_layer_param_override_roundtrip(client):
    body = {"plan_id": "synthetic/apartment", "layer_params": {"path_activity": {"spread": 0.2, "room_spread": 0.3}}}
    r = client.post("/api/layers", json=body).json()
    assert r["layer_params"]["path_activity"]["spread"] == 0.2
    bad = client.post("/api/layers", json={**body, "layer_params": {"path_activity": {"bogus": 1}}})
    assert bad.status_code == 422


def test_wall_fill_reaches_the_wall_centre_and_never_the_outside():
    """Two rooms (0-2 m and 2.1-4 m) split by a 0.1 m partition, inside 0.2 m exterior walls: the drawn
    heatmap fills the partition from both sides and only the inner half of the exterior wall."""
    from shapely.geometry import box

    from kinematic_entourage.field.compose import FieldEngine
    from kinematic_entourage.model import Level, PlanModel, SourceInfo, Space, Wall, to_geojson

    outer = box(-0.2, -0.2, 4.2, 2.2).difference(box(0, 0, 4, 2))
    lv = Level(
        id="0",
        spaces=[
            Space(id="a", geometry=to_geojson(box(0, 0, 2, 2))),
            Space(id="b", geometry=to_geojson(box(2.1, 0, 4, 2))),
        ],
        walls=[Wall(id="o", geometry=to_geojson(outer)), Wall(id="p", geometry=to_geojson(box(2, 0, 2.1, 2)))],
    )
    eng = FieldEngine(PlanModel(name="fill", source=SourceInfo(kind="synthetic"), levels=[lv]), res=0.02)
    cells, src = server.wall_fill(eng.ctx)
    ctx, g = eng.ctx, eng.grid
    assert not ctx.room_floor.ravel()[cells].any() and ctx.room_floor.ravel()[src].all()
    X, Y = (a.ravel() for a in g.centers())
    x, y, sx = X[cells], Y[cells], X[src]
    part = (x > 2.0) & (x < 2.1) & (y > 0.1) & (y < 1.9)
    assert part.sum() >= 4 * 80  # the partition's cells are filled
    side = part & (np.abs(x - 2.05) > g.res / 2)  # off the centre line, where both rooms are equally near
    assert ((x[side] < 2.05) == (sx[side] < 2.05)).all()  # each half from its own room
    ext = ~part & ((x < 0) | (x > 4) | (y < 0) | (y > 2))
    depth = np.maximum.reduce([-x[ext], x[ext] - 4, -y[ext], y[ext] - 2])
    assert ext.any() and depth.max() <= 0.1 + g.res  # exterior walls: inner half only


def test_api_lines(client):
    """The geometry behind a layer's values (ADR 0052): Path Activity's trips, Exterior Visibility's rays."""
    req = {"plan_id": "synthetic/apartment", "layer": "path_activity", "count": 5, "seed": 2}
    r = client.post("/api/lines", json=req).json()
    assert r["layer"] == "path_activity" and 0 < len(r["lines"]) <= 5 and all(len(x) >= 2 for x in r["lines"])
    assert client.post("/api/lines", json=req).json()["lines"] == r["lines"]
    rays = client.post("/api/lines", json={**req, "layer": "exterior_visibility"}).json()["lines"]
    assert rays and all(len(x) == 2 for x in rays)
    assert client.post("/api/lines", json={**req, "layer": "nope"}).status_code == 422


def _polygons(parts) -> BaseGeometry:
    """A view's polygons as sent: each part's outline, then its holes."""
    return unary_union([Polygon(rings[0], rings[1:]) for rings in parts])


def test_api_view(client):
    """Display > FOV and Sense (ADR 0086, 0089): each viewer's field of view where it lands on the plan, as
    plan polygons with holes (the floor it sees); the binocular part inside the whole; level, the floor is
    seen from 0.58 m ahead; looking down without a body, round the feet, and with one, not under its chest;
    zero vectors are a 422."""
    eye, level, down = [2.0, 2.5, 1.6], [0.0, 1.0, 0.0], [0.0, 0.5, -0.866]
    req = {
        "plan_id": "synthetic/single_room",
        "viewers": [
            {"id": 0, "eye": eye, "forward": level, "up": [0, 0, 1]},
            {"id": 7, "eye": eye, "forward": down, "up": [0, 0.866, 0.5]},
        ],
    }
    r = client.post("/api/view", json=req).json()
    # the field the viewer draws by the plan's rules comes with /api/meta (ADR 0088)
    assert client.get("/api/meta").json()["vision"] == {
        "temporal": 100.0,
        "up_temporal": 75.0,
        "up": 60.0,
        "up_nasal": 55.0,
        "nasal": 60.0,
        "down_nasal": 60.0,
        "down": 75.0,
        "down_temporal": 85.0,
        "torso": 0.095,
        "shoulders": 0.84,
        "neck": 0.035,
    }
    a, b = r["views"]
    assert (a["id"], b["id"]) == (0, 7)
    whole, both = _polygons(a["outline"]), _polygons(a["binocular"])
    assert whole.is_valid and both.area < whole.area and whole.buffer(2e-3).contains(both)  # each drawn to 1 mm
    assert a["gaze_hit"] == "out" and a["gaze"][1] > 5  # through the north window, at eye height
    near, far = a["depth"]  # the vision z-buffer's: the floor seen nearest and farthest, from the eyes
    assert 1.6 < near < far < 5
    assert b["gaze_hit"] == "floor" and abs(b["gaze"][1] - (2.5 + 1.6 / math.tan(math.radians(60)))) < 1e-3
    # level, the floor is seen from where the lowest sight line (75° down) meets it; looking down (no body),
    # round the feet
    start = 1.6 / math.tan(math.radians(75))
    assert whole.contains(Point(2, 2.5 + start + 0.02)) and not whole.contains(Point(2, 2.5 + start - 0.02))
    assert _polygons(b["outline"]).contains(Point(eye[:2]))
    # with its body, the floor under its chest and behind it is hidden
    bodied = {**req, "viewers": [{"id": 8, "eye": eye, "forward": down, "up": [0, 0.866, 0.5], "body": [2.0, 2.43]}]}
    c = _polygons(client.post("/api/view", json=bodied).json()["views"][0]["outline"])
    assert not c.contains(Point(eye[:2])) and not c.contains(Point(2.0, 2.0)) and c.area > 1
    bad = {**req, "viewers": [{"id": 0, "eye": eye, "forward": [0, 0, 0], "up": [0, 0, 1]}]}
    assert client.post("/api/view", json=bad).status_code == 422
    assert client.post("/api/view", json={"plan_id": "synthetic/single_room"}).status_code == 422


def test_api_reports(client):
    """The Sense step (ADR 0087, 0089): a report per viewer, every measure's reading and phrase, and its room."""
    req = {
        "plan_id": "synthetic/single_room",
        "viewers": [
            {"id": 3, "eye": [2.0, 3.5, 1.6], "forward": [0, 1, 0], "up": [0, 0, 1]},
            {"id": 4, "eye": [3.6, 2.5, 1.6], "forward": [1, 0, 0], "up": [0, 0, 1]},
        ],
    }
    r = client.post("/api/reports", json=req).json()
    names = [m["name"] for m in r["measures"]]
    assert names == ["view_depth", "view_out", "enclosure", "floor_seen"]
    a, b = r["reports"]
    assert (a["id"], b["id"]) == (3, 4) and a["room"]["name"] == "Room"
    assert [x["measure"] for x in a["readings"]] == names and len(a["phrases"]) == 4
    assert a["phrases"][0]["text"].startswith("Looks outside") and b["phrases"][0]["text"].startswith("Faces a wall")
    bad = {**req, "viewers": [{"id": 0, "eye": [2, 2, 1.6], "forward": [0, 1, 0], "up": [0, 0, 0]}]}
    assert client.post("/api/reports", json=bad).status_code == 422


def test_api_fits(client):
    """The Move tool's floor (ADR 0064): Populate's body centres; a wider body fits in fewer places, and
    every placement Populate makes is on it."""
    req = {"plan_id": "synthetic/apartment", "body_radius": 0.25}
    r = client.post("/api/fits", json=req).json()
    g = r["grid"]
    fits = np.frombuffer(base64.b64decode(r["fits"]), "u1").reshape(g["ny"], g["nx"])
    assert set(np.unique(fits)) == {0, 1}
    wide = client.post("/api/fits", json={**req, "body_radius": 0.5}).json()
    wide_fits = np.frombuffer(base64.b64decode(wide["fits"]), "u1").reshape(g["ny"], g["nx"])
    assert 0 < wide_fits.sum() < fits.sum() and not (wide_fits & ~fits).any()
    pop = {"plan_id": "synthetic/apartment", "layer": "path_activity", "count": 8, "body_radius": 0.25}
    for p in client.post("/api/populate", json=pop).json()["placements"]:
        ix, iy = int((p["x"] - g["x0"]) // g["res"]), int((p["y"] - g["y0"]) // g["res"])
        assert fits[iy, ix] == 1
    assert client.post("/api/fits", json={**req, "body_radius": -1}).status_code == 422


def test_api_populate(client):
    req = {"plan_id": "synthetic/apartment", "layer": "path_activity", "count": 8, "seed": 1}
    r = client.post("/api/populate", json=req).json()
    assert len(r["placements"]) == 8 and r["requested"] == 8 and r["layer"] == "path_activity"
    assert set(r["placements"][0]) == {"x", "y", "value"}
    assert "activity" not in str(r).replace("path_activity", "") and "mix" not in r
    assert client.post("/api/populate", json=req).json()["placements"] == r["placements"]
    assert client.post("/api/populate", json={**req, "layer": "nope"}).status_code == 422
    assert r["tolerance"] == TOLERANCE
    assert client.post("/api/populate", json={**req, "tolerance": 1.0}).json()["placements"] != r["placements"]
    assert client.post("/api/populate", json={**req, "tolerance": -1}).status_code == 422


def test_api_populate_blend(client):
    req = {"plan_id": "synthetic/apartment", "layer": "path_activity", "count": 8, "seed": 1}
    one = client.post("/api/populate", json=req).json()
    assert one["blend"] == []
    r = client.post(
        "/api/populate", json={**req, "blend": ["exterior_visibility", "path_activity", "exterior_visibility"]}
    ).json()
    assert r["layer"] == "path_activity" and r["blend"] == ["exterior_visibility"]
    assert r["influence"] == {"path_activity": 1.0, "exterior_visibility": 0.75}  # the defaults (ADR 0051)
    assert r["placements"] != one["placements"]
    assert client.post("/api/populate", json={**req, "blend": ["nope"]}).status_code == 422
    # influence (ADR 0045): echoed per layer, 0 drops a layer's say, out of range or unknown = 422
    w = client.post(
        "/api/populate", json={**req, "blend": ["exterior_visibility"], "influence": {"exterior_visibility": 0}}
    ).json()
    assert w["influence"] == {"path_activity": 1.0, "exterior_visibility": 0.0}
    assert [(p["x"], p["y"]) for p in w["placements"]] == [(p["x"], p["y"]) for p in one["placements"]]
    assert client.post("/api/populate", json={**req, "influence": {"path_activity": 1.5}}).status_code == 422
    assert client.post("/api/populate", json={**req, "influence": {"exterior_visibility": 0.5}}).status_code == 422

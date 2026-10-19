"""Workbench API: plans without furniture; every layer shipped separately."""

from __future__ import annotations

import base64

import numpy as np
import pytest
from fastapi.testclient import TestClient

from .conftest import ROOT


@pytest.fixture(scope="module")
def client():
    import kinematic_entourage.server as server

    server.ROOT = ROOT
    return TestClient(server.app)


def _f32(s, g):
    return np.frombuffer(base64.b64decode(s), "<f4").reshape(g["ny"], g["nx"])


def test_lists_fixture_plans(client):
    ids = {p["id"] for p in client.get("/api/plans").json()}
    assert "synthetic/apartment" in ids and any(i.startswith("swiss/") for i in ids)


def test_meta_exposes_layers(client):
    m = client.get("/api/meta").json()
    names = {l["name"] for l in m["layers"]}
    assert {"clearance", "circulation", "outlook", "turning"} == names
    assert {l["name"] for l in m["layers"] if l["has_facing"]} == {"outlook"}
    assert all("value" in p for l in m["layers"] for p in l["params"])
    assert not any("role" in l for l in m["layers"])  # every layer is treated alike (ADR 0026)
    assert m["body_radius"] > 0


def test_workbench_plans_have_no_furniture(client):
    r = client.get("/api/plans/synthetic/apartment").json()
    assert r["furniture_ignored"] > 0
    assert all(not lv["obstacles"] for lv in r["plan"]["levels"])


def test_layers_match_engine_without_furniture(client):
    """Every layer ships separately and equals the engine computed on the furniture-free plan."""
    import kinematic_entourage.server as server
    from kinematic_entourage.field.compose import DEFAULT_RES, FieldEngine
    from kinematic_entourage.field.layers import REGISTRY

    r = client.post("/api/layers", json={"plan_id": "synthetic/apartment", "body_radius": 0.3}).json()
    g = r["grid"]
    assert g["res"] == DEFAULT_RES == 0.0254  # 1" grid by default (ADR 0017)
    assert set(r["layers"]) == set(REGISTRY)
    eng = FieldEngine(server._plan("synthetic/apartment")[0], res=DEFAULT_RES)
    assert not eng.ctx.obst_r.any()
    for name in ("clearance", "outlook", "turning"):
        assert np.allclose(_f32(r["layers"][name], g), eng.layer(name, 0.3, ""), atol=1e-6), name


def test_layer_param_override_roundtrip(client):
    body = {"plan_id": "synthetic/apartment", "layer_params": {"turning": {"start_diameter": 1.0, "full_diameter": 1.6}}}
    r = client.post("/api/layers", json=body).json()
    assert r["layer_params"]["turning"]["start_diameter"] == 1.0
    bad = client.post("/api/layers", json={**body, "layer_params": {"turning": {"bogus": 1}}})
    assert bad.status_code == 422


def test_wall_fill_reaches_the_wall_centre_and_never_the_outside(client):
    """Two rooms (0-2 m and 2.1-4 m) split by a 0.1 m partition, inside 0.2 m exterior walls: the drawn
    heatmap fills the partition from both sides and only the inner half of the exterior wall."""
    from shapely.geometry import box

    from kinematic_entourage.field.compose import FieldEngine
    from kinematic_entourage.model import Level, PlanModel, SourceInfo, Space, Wall, to_geojson
    from kinematic_entourage.server import wall_fill

    outer = box(-0.2, -0.2, 4.2, 2.2).difference(box(0, 0, 4, 2))
    lv = Level(id="0", spaces=[Space(id="a", geometry=to_geojson(box(0, 0, 2, 2))),
                               Space(id="b", geometry=to_geojson(box(2.1, 0, 4, 2)))],
               walls=[Wall(id="o", geometry=to_geojson(outer)), Wall(id="p", geometry=to_geojson(box(2, 0, 2.1, 2)))])
    eng = FieldEngine(PlanModel(name="fill", source=SourceInfo(kind="synthetic"), levels=[lv]), res=0.02)
    cells, src = wall_fill(eng.ctx)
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

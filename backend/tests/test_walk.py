"""The ways a figure might walk (ADR 0151, 0152, sense/walk.py): routes to the designer's goals and the walk along
one, on synthetic plans whose geometry is known.

corridor: 12 x 1.6 m clear (inner faces y 0.1 / 1.7), a door at each end.
l_room: an L of 0.2 m walls, the south wing x 0-8, y 0-4 and the west wing x 0-4, y 4-8.
"""

from __future__ import annotations

import dataclasses
import math
from importlib import resources

import numpy as np
import pytest
import yaml
from shapely.geometry import LineString, Point

from kinematic_entourage.field.compose import FieldEngine
from kinematic_entourage.field.vision import load_vision_params, look, occluders
from kinematic_entourage.sense.walk import Body, WalkParams, load_walk_params, passable, route, walk

V = load_vision_params()
P = load_walk_params()
RES = 0.05


def test_walk_yaml_matches_params():
    raw = yaml.safe_load(resources.files("kinematic_entourage.field").joinpath("walk.yaml").read_text())
    assert raw == {f.name: f.default for f in dataclasses.fields(WalkParams)}, "walk.yaml must restate WalkParams"
    for f in dataclasses.fields(WalkParams):
        assert f.metadata["label"] and f.metadata["desc"], f"{f.name} needs a plain label and a description"


@pytest.fixture(scope="module")
def corridor(synth_plans):
    return FieldEngine(synth_plans["corridor"], res=RES).ctx


def test_route_keeps_clear_of_walls_and_figures(corridor):
    free = passable(corridor, 0.25, [], [])
    line = LineString(route(corridor, free, (1.0, 0.9), (11.0, 0.9), P))
    assert line.length == pytest.approx(10.0, abs=0.2)
    assert all(0.1 + 0.25 <= y <= 1.7 - 0.25 for _, y in line.coords)  # its body clear of the walls
    # a figure standing in the middle: the route goes round it, the two bodies apart
    other = Body(6.0, 0.9, 0.25)
    free = passable(corridor, 0.25, [], [other])
    line = LineString(route(corridor, free, (1.0, 0.9), (11.0, 0.9), P))
    assert line.distance(Point(6.0, 0.9)) >= 0.5 - RES
    # a goal out of reach has no route
    assert route(corridor, free, (1.0, 0.9), (30.0, 0.9), P) is None


@pytest.fixture(scope="module")
def ell(synth_plans):
    return FieldEngine(synth_plans["l_room"], res=RES).ctx


def test_walk_samples_the_route_facing_ahead(ell):
    """Round the L's inner corner from the south wing into the west wing: samples every `step` along the route,
    from its start to its end, each facing the route ahead (west along the south wing, north up the west)."""
    line = LineString(route(ell, passable(ell, 0.25, [], []), (7.0, 2.0), (2.0, 7.0), P))
    w = walk(line, P)
    assert len(w["samples"]) == len(w["s"]) and w["s"][0] == 0 and w["s"][-1] == pytest.approx(line.length, abs=1e-3)
    assert np.all(np.diff(w["s"]) <= P.step + 1e-9)
    assert w["samples"][0][:2] == pytest.approx([7.0, 2.0], abs=1e-3)
    assert w["samples"][-1][:2] == pytest.approx([2.0, 7.0], abs=1e-3)
    assert abs(abs(w["samples"][1][2]) - math.pi) < 0.6  # setting out west
    assert abs(w["samples"][-2][2] - math.pi / 2) < 0.6  # arriving north


def test_api_walk(monkeypatch):
    from fastapi.testclient import TestClient

    from kinematic_entourage import server

    from .conftest import ROOT

    monkeypatch.setattr(server, "ROOT", ROOT)
    monkeypatch.setattr(server, "PLAN_DIRS", [*server.PLAN_DIRS, ("synthetic", "fixtures/synthetic", "*.ifc")])
    client = TestClient(server.app)
    req = {
        "plan_id": "synthetic/l_room",
        "res": 0.05,
        "walker": {"x": 7.0, "y": 2.0, "r": 0.25},
        "goals": [{"name": "West wing", "x": 2.0, "y": 7.0}, {"name": "Nowhere", "x": 40.0, "y": 40.0}],
        "walked": 0,
        "others": [{"x": 3.2, "y": 5.0, "r": 0.25}],
    }
    r = client.post("/api/walk", json=req)
    assert r.status_code == 200
    body = r.json()
    assert [x["name"] for x in body["routes"]] == ["West wing", "Nowhere"]
    assert body["routes"][1]["line"] is None and body["routes"][0]["length"] > 5
    assert body["walk"]["samples"] and set(body["walk"]) == {"samples", "s"}
    # round the figure standing in the west wing
    assert LineString(body["routes"][0]["line"]).distance(Point(3.2, 5.0)) >= 0.5 - 0.05
    assert client.post("/api/walk", json=req).json() == body  # kept: answered again at once
    assert client.post("/api/walk", json={**req, "walked": 5}).status_code == 422


def test_vision_reads_the_same_on_any_grid(synth_plans):
    """Sight reads the plan's geometry, never its grid: the API may cast it in whichever grid's context the plan
    has (server `_vision_ctx`, ADR 0151)."""
    eye, fwd, up = (2.0, 1.0, 1.6), (0.0, 1.0, -0.2), (0.0, 0.2, 1.0)
    a, b = (FieldEngine(synth_plans["single_room"], res=r).ctx for r in (0.0254, 0.1016))
    va, vb = (look(occluders(c, 1.6), eye, fwd, up, V, (2.0, 1.0)) for c in (a, b))
    assert va.footprint.symmetric_difference(vb.footprint).area < 1e-9

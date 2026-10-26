"""Ingestion: synthetic IFC must round-trip to the ground truth defined by the specs."""

from __future__ import annotations

import math

import pytest
from shapely.geometry import shape

from kinematic_entourage.model import PlanModel
from kinematic_entourage.synthetic.specs import ALL_SPECS, derived_rooms
from kinematic_entourage.validate import validate, walkable_region

from .conftest import swiss_files


@pytest.mark.parametrize("name", list(ALL_SPECS))
def test_space_areas_match_spec(synth_plans, name):
    plan = synth_plans[name]
    expected = derived_rooms(ALL_SPECS[name])
    got = {s.name: shape(s.geometry) for s in plan.levels[0].spaces}
    assert set(got) == set(expected)
    for room, poly in expected.items():
        assert abs(got[room].area / poly.area - 1) < 0.01, room


@pytest.mark.parametrize("name", list(ALL_SPECS))
def test_openings_and_obstacles_match_spec(synth_plans, name):
    spec, lv = ALL_SPECS[name], synth_plans[name].levels[0]
    doors = [o for o in lv.openings if o.kind == "door"]
    assert len(doors) == sum(o.kind == "door" for o in spec.openings)
    assert sorted(round(d.width, 2) for d in doors) == sorted(
        round(o.width, 2) for o in spec.openings if o.kind == "door"
    )
    assert sum(d.exterior for d in doors) == sum(o.exterior for o in spec.openings if o.kind == "door")
    assert len(lv.obstacles) == len(spec.furniture)
    assert sorted(o.category.value for o in lv.obstacles) == sorted(f.category for f in spec.furniture)


@pytest.mark.parametrize("name", list(ALL_SPECS))
def test_walls_leave_door_gaps_open(synth_plans, name):
    lv = synth_plans[name].levels[0]
    walls = [shape(w.geometry) for w in lv.walls]
    for d in (o for o in lv.openings if o.kind == "door"):
        gap = shape(d.geometry)
        blocked = sum(w.intersection(gap).area for w in walls)
        assert blocked < 0.05 * gap.area, d.id


@pytest.mark.parametrize("name", list(ALL_SPECS))
def test_validation_has_no_errors_and_plan_is_connected(synth_plans, name):
    plan = synth_plans[name]
    assert not [i for i in validate(plan) if i.severity == "error"]
    walk = walkable_region(plan.levels[0])
    assert walk.geom_type == "Polygon", "rooms should be connected through door gaps"


@pytest.mark.parametrize("name", list(ALL_SPECS))
def test_texts_match_spec(synth_plans, name):
    """Text notes: content, character height, and the box's first corner at the spec's anchor, along its angle."""
    spec, lv = ALL_SPECS[name], synth_plans[name].levels[0]
    assert [t.text for t in lv.texts] == [t.text for t in spec.texts]
    for got, want in zip(lv.texts, spec.texts, strict=True):
        ring = shape(got.geometry).exterior.coords
        assert got.height == pytest.approx(want.height)
        assert ring[0] == pytest.approx(want.at, abs=1e-3)
        (x0, y0), (x1, y1) = ring[0], ring[1]
        assert math.degrees(math.atan2(y1 - y0, x1 - x0)) == pytest.approx(want.angle, abs=0.1)


def test_json_roundtrip_is_lossless(synth_plans):
    plan = synth_plans["apartment"]
    again = PlanModel.model_validate_json(plan.to_json())
    assert again.content_hash() == plan.content_hash()


@pytest.mark.parametrize("path", swiss_files(), ids=lambda p: p.stem)
def test_swiss_fixtures_load_and_validate(path):
    plan = PlanModel.load(path)
    lv = plan.levels[0]
    assert lv.spaces and lv.walls
    assert any(o.kind == "door" and o.exterior for o in lv.openings), "entrance door expected"
    assert not [i for i in validate(plan) if i.severity == "error"]

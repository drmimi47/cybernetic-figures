"""Doorway clearance: doorways always clear, door swings only where the plan records them (ADR 0014)."""

from __future__ import annotations

import math

import numpy as np
import pytest
from shapely.geometry import Point, box, shape

from kinematic_entourage.field.compose import ADULT_BODY_RADIUS, FieldEngine
from kinematic_entourage.field.layers import load_layer_params
from kinematic_entourage.model import Level, Opening, PlanModel, SourceInfo, Space, Wall, to_geojson

from .conftest import swiss_files

R = ADULT_BODY_RADIUS
T = 0.2  # wall thickness
P = load_layer_params()["threshold"]


def _plan(swing=None) -> PlanModel:
    """Room A (x 0-3) and room B (x 3.2-6), y 0-3, split by a wall at x 3-3.2.

    A 0.9 m door in A's south wall (x 2.0-2.9, entrance) sits next to the split wall; B has no door.
    A neighbouring unit's door (touching no room) lies outside the north wall of A.
    """
    walls = (box(-T, -T, 6 + T, 3 + T).difference(box(0, 0, 6, 3)).union(box(3, 0, 3.2, 3)))
    door = box(2.0, -T, 2.9, 0)
    walls = walls.difference(door)
    lv = Level(id="0",
               spaces=[Space(id="a", geometry=to_geojson(box(0, 0, 3, 3))),
                       Space(id="b", geometry=to_geojson(box(3.2, 0, 6, 3)))],
               walls=[Wall(id="w", geometry=to_geojson(walls))],
               openings=[Opening(id="d", kind="door", geometry=to_geojson(door), width=0.9,
                                 swing=to_geojson(swing) if swing is not None else None),
                         Opening(id="far", kind="door", geometry=to_geojson(box(1.0, 3.6, 1.9, 3.8)), width=0.9)])
    return PlanModel(name="threshold", source=SourceInfo(kind="synthetic"), levels=[lv])


def _quarter(hinge, r, closed, opened):
    t = np.linspace(0, math.pi / 2, 17)
    return [hinge] + [(hinge[0] + r * (math.cos(a) * closed[0] + math.sin(a) * opened[0]),
                       hinge[1] + r * (math.cos(a) * closed[1] + math.sin(a) * opened[1])) for a in t]


# the door opening into room A, hinged at its west jamb (x 2.0), leaf closed toward x 2.9
LEFT = shape({"type": "Polygon", "coordinates": [_quarter((2.0, 0.0), 0.9, (1, 0), (0, 1)) + [(2.0, 0.0)]]})


def _layer(plan, **over):
    eng = FieldEngine(plan, res=0.05)
    p = load_layer_params(overrides={"threshold": over} if over else None)["threshold"]
    return eng, eng.layer("threshold", R, "", p)


@pytest.fixture(scope="module")
def plain():
    return _layer(_plan())


@pytest.fixture(scope="module")
def swung():
    return _layer(_plan(LEFT))


def test_polarity_white_is_clear_of_doors(plain):
    eng, v = plain
    g = eng.grid
    assert v[g.index(2.45, -0.1)] == 0  # in the doorway
    assert v[g.index(0.8, 2.2)] == 1  # far corner of the room


def test_without_a_recorded_swing_only_the_doorway_is_kept_clear(plain):
    """Body overlapping the gap -> 0; beyond body radius + fade in front of the door -> 1."""
    eng, v = plain
    g = eng.grid
    assert v[g.index(2.45, R - 0.05)] == 0
    assert v[g.index(2.45, R + P.fade + 0.05)] == 1
    assert v[g.index(2.2, 0.75)] == 1  # where the old symmetric semicircle (ADR 0007) was black


def test_recorded_swing_is_grey_on_its_own_side_only(swung):
    eng, v = swung
    g = eng.grid
    inside = v[g.index(2.3, 0.75)]  # in the quarter disc, beyond the doorway's reach
    assert inside == pytest.approx(P.swing_value)
    assert v[g.index(1.2, 1.2)] == 1  # in front of the other jamb's side, outside the disc and its fade
    assert v[g.index(2.45, -0.1)] == 0  # the doorway stays black


def test_swing_value_one_ignores_swings():
    _, a = _layer(_plan(LEFT), swing_value=1.0)
    _, b = _layer(_plan())
    assert np.array_equal(a, b)


def test_zones_stop_at_walls():
    """A recorded swing drawn across the wall into room B does not reach B."""
    eng, v = _layer(_plan(box(2.0, 0.0, 3.9, 0.9)))
    assert (v[eng.grid.rasterize(box(3.2, 0, 6, 3)) & eng.ctx.free] == 1).all()


def test_doors_touching_no_room_have_no_zone(plain):
    eng, v = plain
    assert eng.ctx.door_status(R).get("far") == "no room"
    near_far_door = eng.grid.rasterize(box(0.8, 2.4, 2.1, 3.0)) & eng.ctx.free
    assert (v[near_far_door] == 1).all()


def test_values_in_range_and_zero_off_floor(swung):
    eng, v = swung
    assert v.dtype == np.float32 and v.min() >= 0 and v.max() <= 1
    assert (v[~eng.ctx.room_floor] == 0).all()


# --- swing from IFC ---------------------------------------------------------------------------

def _doors(plan):
    return {o.id: o for o in plan.levels[0].openings if o.kind == "door"}


def test_ifc_swing_opens_to_the_placement_side_with_the_stated_hinge(synth_plans):
    """view_flat: study door (LEFT) and bath door (RIGHT) both open east into their rooms. Looking east,
    left is north, so the LEFT door's quarter disc sits north of the gap centre and the RIGHT one's south."""
    plan = synth_plans["view_flat"]
    rooms = {s.name: shape(s.geometry) for s in plan.levels[0].spaces}
    doors = _doors(plan)
    study = next(o for o in doors.values() if rooms["Study"].distance(shape(o.geometry)) < 0.01)
    bath = next(o for o in doors.values() if rooms["Bath"].distance(shape(o.geometry)) < 0.01)
    for door, room, op, north in ((study, "Study", "SINGLE_SWING_LEFT", True), (bath, "Bath", "SINGLE_SWING_RIGHT", False)):
        sw, gap = shape(door.swing), shape(door.geometry).centroid
        assert door.operation == op
        assert sw.area == pytest.approx(math.pi * door.width**2 / 4, rel=0.02)
        assert rooms[room].contains(sw.centroid)
        assert (sw.centroid.y > gap.y) == north


def test_ifc_sliding_and_double_doors(synth_plans):
    doors = list(_doors(synth_plans["apartment"]).values())
    sliding = next(o for o in doors if o.operation == "SLIDING_TO_LEFT")
    double = next(o for o in doors if o.operation == "DOUBLE_DOOR_SINGLE_SWING")
    assert sliding.swing is None
    sw = shape(double.swing)
    assert sw.area == pytest.approx(2 * math.pi * (double.width / 2) ** 2 / 4, rel=0.02)
    assert not sw.contains(Point(shape(double.geometry).centroid))


def test_swiss_doors_have_no_recorded_swing():
    plan = PlanModel.load(swiss_files()[0])
    assert all(o.swing is None and o.operation is None for o in plan.levels[0].openings)


def test_layer_on_ifc_plan_greys_only_the_recorded_swing(synth_plans):
    plan = synth_plans["view_flat"]
    eng = FieldEngine(plan, res=0.05)
    v = eng.layer("threshold", R, "")
    bath_door = next(o for o in plan.levels[0].openings if o.operation == "SINGLE_SWING_RIGHT")
    # hinge at the south jamb (6.05, 1.1), leaf 0.8 m: (6.7, 1.25) is in the swing, 0.65 m past the doorway
    assert shape(bath_door.swing).contains(Point(6.7, 1.25))
    assert v[eng.grid.index(6.7, 1.25)] == pytest.approx(P.swing_value)
    assert v[eng.grid.index(5.2, 1.5)] == 1  # living-room side of the same door, beyond the doorway

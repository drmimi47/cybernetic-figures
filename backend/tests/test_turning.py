"""Turning space: covered by a fitting circle or a T-shaped turn, brightest where the chair can
turn on the spot (ADR 0008)."""

from __future__ import annotations

import numpy as np
from shapely.geometry import box
from shapely.ops import unary_union

from kinematic_entourage.field.compose import ADULT_BODY_RADIUS, FieldEngine
from kinematic_entourage.field.layers import load_layer_params
from kinematic_entourage.field.layers.turning import diameter_value
from kinematic_entourage.model import Level, PlanModel, SourceInfo, Space, Wall, to_geojson

T = 0.2
P = load_layer_params()["turning"]


def _turning(floor) -> tuple[FieldEngine, np.ndarray]:
    walls = floor.buffer(T, join_style="mitre").difference(floor)
    lv = Level(id="0", spaces=[Space(id="s", geometry=to_geojson(floor))], walls=[Wall(id="w", geometry=to_geojson(walls))])
    eng = FieldEngine(PlanModel(name="t", source=SourceInfo(kind="synthetic"), levels=[lv]), res=0.05)
    return eng, eng.layer("turning", ADULT_BODY_RADIUS, "", P)


def test_diameter_scale():
    assert diameter_value(P.start_diameter, P) == 0
    assert np.isclose(diameter_value(P.full_diameter, P), P.minimum_value)
    assert diameter_value(P.comfort_diameter, P) == 1
    assert 0 < diameter_value((P.start_diameter + P.full_diameter) / 2, P) < P.minimum_value


def test_corridor_at_the_legal_minimum_passes_across_its_width():
    """5'-0" corridor (plus one cell for the grid): the whole width is inside a turning circle,
    the centre line (turn on the spot) at the minimum value, the edges after a shift."""
    eng, v = _turning(box(0, 0, 6, 1.524 + 0.05))
    g = eng.grid
    across = np.array([v[g.index(3.0, y)] for y in np.arange(0.05, 1.55, 0.1)])
    assert across.min() >= P.minimum_value * P.reposition_value - 0.03, across
    assert np.isclose(v[g.index(3.0, 0.787)], P.minimum_value, atol=0.03)
    assert across.argmax() in (6, 7, 8)  # brightest in the middle


def test_wide_corridor_is_white_down_its_middle():
    eng, v = _turning(box(0, 0, 6, 2.2))
    assert v[eng.grid.index(3.0, 1.1)] >= 0.99


def test_narrow_corridor_has_no_turning_space():
    eng, v = _turning(box(0, 0, 6, 1.1))
    assert v[eng.ctx.free].max() == 0


def test_t_junction_allows_a_t_turn_only():
    """Two 3'-2" passages meeting in a T: a T-shaped turn fits at the junction, no circle does."""
    w = 0.97
    eng, v = _turning(unary_union([box(0, 3, 6, 3 + w), box(3 - w / 2, 0, 3 + w / 2, 3 + w)]))
    g = eng.grid
    assert np.isclose(v[eng.ctx.free].max(), P.t_turn_value, atol=0.02)
    assert P.t_turn_value * P.reposition_value - 0.03 <= v[g.index(3.0, 3 + w / 2)] <= P.t_turn_value + 1e-6
    assert v[g.index(0.6, 3 + w / 2)] == 0  # far along the passage


def test_small_room_gets_partial_credit():
    """4'-7" square room: a circle between 4'-0" and 5'-0" fits, and a T at about 90% size, whose
    crossbar ends reach the corners; the corners stay darker than the middle."""
    eng, v = _turning(box(0, 0, 1.4, 1.4))
    centre, corner = v[eng.grid.index(0.7, 0.7)], v[eng.grid.index(0.05, 0.05)]
    assert 0.15 < centre < P.minimum_value
    assert corner < centre and corner < 0.5 * P.t_turn_value


def test_corners_are_darker_than_the_middle_of_a_room():
    eng, v = _turning(box(0, 0, 4, 3))
    g = eng.grid
    assert v[g.index(2, 1.5)] >= 0.99
    assert v[g.index(0.1, 0.1)] < v[g.index(2, 0.1)] < v[g.index(2, 1.5)]


def test_rotated_plan_finds_the_t_turn():
    """The same T junction rotated 30 degrees: the T is tried along the plan's wall angle."""
    from shapely import affinity

    w = 0.97
    floor = affinity.rotate(unary_union([box(0, 3, 6, 3 + w), box(3 - w / 2, 0, 3 + w / 2, 3 + w)]), 30, origin=(3, 3))
    eng, v = _turning(floor)
    assert np.isclose(v[eng.ctx.free].max(), P.t_turn_value, atol=0.03)


def test_independent_of_body_radius_and_computed_once():
    eng, v = _turning(box(0, 0, 3, 2))
    again = eng.layer("turning", 0.4, "", P)
    assert again is v  # cached on the context across body radii: the radius does not enter

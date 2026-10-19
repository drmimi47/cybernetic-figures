"""Turning space: covered by a fitting circle or a T-shaped turn, brightest where the chair can
turn on the spot (ADR 0008); doorways and narrow passages take the value of the turning space
they lead to (ADR 0030)."""

from __future__ import annotations

import numpy as np
from shapely.geometry import box
from shapely.ops import unary_union

from kinematic_entourage.field.compose import ADULT_BODY_RADIUS, FieldEngine
from kinematic_entourage.field.layers import load_layer_params
from kinematic_entourage.field.layers.turning import diameter_value
from kinematic_entourage.model import Level, Opening, PlanModel, SourceInfo, Space, Wall, to_geojson

T = 0.2
P = load_layer_params()["turning"]


def _turning(floor, doors=()) -> tuple[FieldEngine, np.ndarray]:
    """Floor (one space per polygon) walled round; with `doors`, the floor's bounding box is walled
    solid between the rooms and the doors are gaps cut through it."""
    rooms = list(getattr(floor, "geoms", [floor]))
    outer = floor.envelope if doors else floor
    walls = outer.buffer(T, join_style="mitre").difference(unary_union([floor, *doors]))
    lv = Level(id="0", spaces=[Space(id=f"s{i}", geometry=to_geojson(r)) for i, r in enumerate(rooms)],
               walls=[Wall(id="w", geometry=to_geojson(walls))],
               openings=[Opening(id=f"d{i}", kind="door", geometry=to_geojson(d), width=0.8) for i, d in enumerate(doors)])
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


def test_doorway_reads_like_the_floor_beside_it():
    """Two rooms through a 0.8 m door gap, narrower than pass_width: every chair fits a standard door,
    so the gap is not a black neck but takes the rooms' value, less the short roll to turn beyond it."""
    door = box(3, 1.1, 3.2, 1.9)
    eng, v = _turning(unary_union([box(0, 0, 3, 3), box(3.2, 0, 6.2, 3)]), [door])
    g = eng.grid
    gap = g.rasterize(door) & eng.ctx.free
    beside = v[g.index(2.9, 1.5)]  # room floor against the wall, at the door
    assert v[gap].min() >= P.reposition_value * 0.85, v[gap].min()
    assert v[g.index(3.1, 1.5)] >= beside - 0.1


def test_narrow_passage_darkens_with_the_roll_to_a_turning_space():
    """Two rooms joined by a 3 m passage 1.0 m wide (passes, too narrow to turn): the value falls from
    each end toward the middle, at the repositioning rate per metre rolled, and never reaches black."""
    eng, v = _turning(unary_union([box(0, 0, 3, 3), box(3, 1, 6, 2), box(6, 0, 9, 3)]))
    g = eng.grid
    along = np.array([v[g.index(x, 1.5)] for x in (3.2, 3.8, 4.5)])
    assert along[0] > along[1] > along[2] > 0.1, along
    rate = (1 - P.reposition_value) / (P.full_diameter / 2)
    assert np.isclose(along[1] - along[2], rate * 0.7, atol=0.05)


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

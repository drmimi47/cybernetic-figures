"""Entrance detection, the open apron in front of it, and clearance across the doorway."""

from __future__ import annotations

import numpy as np
import pytest
from shapely.geometry import Point, box, shape

from kinematic_entourage.cli import load_plan
from kinematic_entourage.field.compose import ADULT_BODY_RADIUS, FieldEngine
from kinematic_entourage.field.entrances import find_entrances
from kinematic_entourage.field.layers import load_layer_params
from kinematic_entourage.model import Level, Opening, PlanModel, SourceInfo, Space, Wall, to_geojson
from kinematic_entourage.server import without_furniture
from kinematic_entourage.synthetic.specs import ALL_SPECS
from kinematic_entourage.validate import walkable_region

from .conftest import swiss_files


def _clearance(eng: FieldEngine, radius: float = ADULT_BODY_RADIUS) -> np.ndarray:
    return eng.layer("clearance", radius, "", load_layer_params()["clearance"])


def _room(hall_outside: bool = False) -> Level:
    """4 x 3 m room, 0.2 m walls, a 0.9 m door in the south wall (x 1.5 to 2.4)."""
    walls = box(-0.2, -0.2, 4.2, 3.2).difference(box(0, 0, 4, 3)).difference(box(1.5, -0.2, 2.4, 0))
    spaces = [Space(id="room", geometry=to_geojson(box(0, 0, 4, 3)))]
    if hall_outside:
        spaces.append(Space(id="hall", geometry=to_geojson(box(0, -2.2, 4, -0.2))))
    return Level(id="0", spaces=spaces, walls=[Wall(id="w", geometry=to_geojson(walls))],
                 openings=[Opening(id="d", kind="door", geometry=to_geojson(box(1.5, -0.2, 2.4, 0)), width=0.9)])


def test_body_radius_is_half_a_19_inch_shoulder_width():
    # 19" (1'-7") shoulder width, middle of the adult male 18-20" range (ADR 0019) -> 9 1/2" radius
    assert ADULT_BODY_RADIUS == pytest.approx(19 * 0.0254 / 2, abs=0.0005)


@pytest.mark.parametrize("name", list(ALL_SPECS))
def test_every_synthetic_plan_has_an_entrance(synth_plans, name):
    entrances, warnings = find_entrances(synth_plans[name].levels[0])
    assert entrances and not warnings
    assert not any(e.inferred for e in entrances)


def test_every_swiss_plan_has_a_one_sided_entrance():
    for f in swiss_files():
        entrances, warnings = find_entrances(load_plan(f).levels[0])
        assert entrances and not warnings, (f.stem, warnings)


def test_flagged_doors_touching_no_space_are_not_entrances():
    """Swiss flags ENTRANCE_DOOR on stair-hall doors of other units; only the one into the unit counts."""
    lv = load_plan(next(f for f in swiss_files() if f.stem == "swiss_8656a49430")).levels[0]
    assert [e.door.id for e in find_entrances(lv)[0]] == ["door-8"]


def test_unflagged_door_onto_undrawn_ground_is_an_entrance(synth_plans):
    lv = synth_plans["clinic_waiting"].levels[0]
    assert {e.door.id for e in find_entrances(lv)[0]} == {o.id for o in lv.openings if o.kind == "door"}


def test_outward_points_away_from_the_floor(synth_plans):
    for plan in synth_plans.values():
        lv = plan.levels[0]
        spaces = [shape(s.geometry) for s in lv.spaces]
        for e in find_entrances(lv)[0]:
            c = shape(e.door.geometry).centroid
            out = Point(c.x + e.outward[0] * 0.5, c.y + e.outward[1] * 0.5)
            inn = Point(c.x - e.outward[0] * 0.5, c.y - e.outward[1] * 0.5)
            assert not any(s.contains(out) for s in spaces)
            assert any(s.contains(inn) for s in spaces)


def test_level_without_a_one_sided_door_still_gets_an_inferred_entrance():
    entrances, warnings = find_entrances(_room(hall_outside=True))
    assert [e.door.id for e in entrances] == ["d"] and entrances[0].inferred and warnings


def test_clearance_stays_open_across_the_entrance():
    """The undrawn ground beyond the door is open: the doorway is limited by its jambs only."""
    plan = PlanModel(name="room", source=SourceInfo(kind="synthetic"), levels=[_room()])
    eng = FieldEngine(plan, res=0.05)
    cl, g = _clearance(eng), eng.grid
    r, sat = ADULT_BODY_RADIUS, load_layer_params()["clearance"].saturation
    assert eng.ctx.apron_r.any()
    # door centre, outer half of the gap: the nearest obstacles are the jambs 0.45 m away
    expected = (0.45 - g.res - r) / sat
    assert cl[g.index(1.95, -0.15)] >= expected - 1e-3 > 0
    # in front of the door the doorway reads as open: brighter than the mirrored spot by the solid north wall
    assert cl[g.index(1.95, 0.6)] > cl[g.index(1.95, 2.4)] + 0.1
    # the entrance is reachable: the floor mask starts in the doorway
    assert eng.ctx.floor_mask(r)[g.index(1.95, -0.1)]



def test_doorway_has_a_smaller_margin_than_walls():
    """Interior 0.9 m door between room and hall: white along its centre line, though the same
    distance from a plain wall is grey; touching a jamb is still black."""
    plan = PlanModel(name="room", source=SourceInfo(kind="synthetic"), levels=[_room(hall_outside=True)])
    eng = FieldEngine(plan, res=0.05)
    cl, g = _clearance(eng), eng.grid
    assert cl[g.index(1.95, -0.1)] >= 0.99  # door centre, 0.45 m from each jamb
    assert cl[g.index(0.9, 0.45)] < 0.5  # 0.45 m from the south wall, away from the door
    assert cl[g.index(1.55, -0.1)] == 0  # the body would overlap the jamb


def test_entrance_gap_is_open_on_every_swiss_plan():
    for f in swiss_files():
        plan, _ = without_furniture(load_plan(f))
        eng = FieldEngine(plan, res=0.05)
        cl = _clearance(eng)
        for e in eng.ctx.entrances:
            gap = eng.grid.rasterize(shape(e.door.geometry)) & eng.ctx.free
            assert cl[gap].max() > 0, (f.stem, e.door.id)


def test_hairline_gaps_between_spaces_are_closed():
    """Two rooms whose polygons miss each other by 2 cm (no wall between) form one walkable region."""
    lv = Level(id="0", spaces=[Space(id="a", geometry=to_geojson(box(0, 0, 3, 3))),
                               Space(id="b", geometry=to_geojson(box(3.02, 0, 6, 3)))])
    walk = walkable_region(lv)
    assert walk.geom_type == "Polygon"
    assert walk.area == pytest.approx(3 * 3 + 2.98 * 3 + 0.02 * 3, abs=0.01)

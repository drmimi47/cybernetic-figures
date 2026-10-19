"""Circulation as room-to-room trips (ADR 0006)."""

from __future__ import annotations

import numpy as np
import pytest
from shapely.geometry import box, shape

from kinematic_entourage.cli import load_plan
from kinematic_entourage.field.compose import ADULT_BODY_RADIUS, FieldEngine
from kinematic_entourage.field.layers import load_layer_params
from kinematic_entourage.field.layers.circulation import trip_rooms
from kinematic_entourage.model import Level, Opening, PlanModel, SourceInfo, Space, Wall, to_geojson
from kinematic_entourage.server import without_furniture

from .conftest import swiss_files


def _share(eng: FieldEngine, radius: float = ADULT_BODY_RADIUS, **override) -> np.ndarray:
    """Raw share of trips through a 3'-0" gate (saturation 1 = no clipping below 100%)."""
    params = load_layer_params(overrides={"circulation": {"saturation": 1.0, **override}})["circulation"]
    return eng.layer("circulation", radius, "", params)


def _ring() -> PlanModel:
    """Hall looping round a central block; entrance bottom centre, a room top centre.

    The left and right routes from the entrance to the room are equally short.
    """
    t = 0.2
    walls = (box(-t, -t, 6 + t, 7 + t).difference(box(0, 0, 6, 7))
             .union(box(1.2, 1.2, 4.8, 4.2)).union(box(0, 5.2, 6, 5.2 + t)))
    ent, door = box(2.55, -t, 3.45, 0), box(2.55, 5.2, 3.45, 5.2 + t)
    walls = walls.difference(ent).difference(door)
    lv = Level(id="0",
               spaces=[Space(id="hall", geometry=to_geojson(box(0, 0, 6, 5.2).difference(box(1.2, 1.2, 4.8, 4.2)))),
                       Space(id="room", geometry=to_geojson(box(0, 5.2 + t, 6, 7)))],
               walls=[Wall(id="w", geometry=to_geojson(walls))],
               openings=[Opening(id="ent", kind="door", geometry=to_geojson(ent), width=0.9),
                         Opening(id="door", kind="door", geometry=to_geojson(door), width=0.9)])
    return PlanModel(name="ring", source=SourceInfo(kind="synthetic"), levels=[lv])


def test_equally_short_routes_share_the_traffic():
    eng = FieldEngine(_ring(), res=0.05)
    v, g = _share(eng), eng.grid
    left, right = v[g.index(0.6, 2.7)], v[g.index(5.4, 2.7)]
    assert left > 0.1 and right > 0.1
    assert left == pytest.approx(right, rel=0.1)



def test_no_dark_band_along_walls():
    """The hall's left side (x 0-1.2): the floor against the wall carries the lane's traffic, as the
    walker's body covers it, though the body centre stays one radius off the wall."""
    eng = FieldEngine(_ring(), res=0.05)
    v, g = _share(eng), eng.grid
    at_wall, centre = v[g.index(0.03, 2.7)], v[g.index(0.6, 2.7)]
    assert not eng.ctx.floor_mask(ADULT_BODY_RADIUS)[g.index(0.03, 2.7)]
    assert 0.5 * centre < at_wall <= centre
    assert (v[eng.ctx.free] > 0).all()


def _bare(synth_plans, name: str, res: float = 0.05) -> FieldEngine:
    """Engine on a synthetic plan with its furniture removed, as the workbench serves it."""
    return FieldEngine(without_furniture(synth_plans[name])[0], res=res)


def test_dead_end_room_fades_with_depth(synth_plans):
    """Apartment bedroom 2 (x 0-4, y 0-4.2, door on its east wall at y 3.4): bright at the door, dim deep inside."""
    eng = _bare(synth_plans, "apartment")
    v, g = _share(eng), eng.grid
    near, mid, far = v[g.index(3.4, 3.4)], v[g.index(2.0, 2.0)], v[g.index(0.6, 0.6)]
    assert near > mid > far > 0


def test_every_room_receives_traffic():
    """No room is left black (the old door-to-door model left 197 of the Swiss rooms > 80% black)."""
    for f in swiss_files()[::10]:
        plan, _ = without_furniture(load_plan(f))
        eng = FieldEngine(plan, res=0.05)
        v = _share(eng)
        room = trip_rooms(eng.ctx, eng.ctx.floor_mask(ADULT_BODY_RADIUS), 0.25)
        for k in range(room.max() + 1):
            assert (v[room == k] >= 0.02).mean() > 0.2, (f.stem, k)


def test_share_does_not_depend_on_grid_resolution(synth_plans):
    fine, coarse = _bare(synth_plans, "apartment"), _bare(synth_plans, "apartment", res=0.1)
    a, b = _share(fine), _share(coarse)
    assert a.max() == pytest.approx(b.max(), rel=0.15)
    assert 0.1 < a.max() < 1.0


def test_saturation_sets_the_white_point(synth_plans):
    eng = _bare(synth_plans, "apartment")
    raw = _share(eng)
    clipped = eng.layer("circulation", ADULT_BODY_RADIUS, "",
                        load_layer_params(overrides={"circulation": {"saturation": 0.2}})["circulation"])
    np.testing.assert_allclose(clipped, np.clip(raw / 0.2, 0, 1), atol=1e-5)


def test_outside_weight_zero_removes_entrance_traffic(synth_plans):
    eng = _bare(synth_plans, "apartment")
    c = shape(eng.ctx.entrances[0].door.geometry).centroid
    cell = eng.ctx.nearest_cell(eng.ctx.floor_mask(ADULT_BODY_RADIUS), c.x, c.y)
    with_outside, without = _share(eng)[cell], _share(eng, entrance_weight=0.0)[cell]
    assert with_outside > 2 * without


def test_door_status_explains_unused_doors():
    lv_plan, _ = without_furniture(load_plan(next(f for f in swiss_files() if f.stem == "swiss_8656a49430")))
    eng = FieldEngine(lv_plan, res=0.05)
    status = eng.ctx.door_status(ADULT_BODY_RADIUS)
    assert status.get("door-5") == "no room"
    assert "door-8" not in status  # the entrance is usable
    # a body wider than every door fits through none of those that touch rooms
    big = eng.ctx.door_status(0.6)
    assert {k for k, v in big.items() if v == "too narrow"}

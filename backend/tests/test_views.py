"""View layers (ADR 0013): outlook (view out) and arrival (entrance view), from geometry and heights.

view_flat: living room 6 x 6 m with a 2 m south window (x 2-4) and a free-standing half wall
(y = 3, x 0.15-2.2, 1.1 m high); study (x 6-10, y 3-6) lit only through a 1.2 m interior window;
windowless bath (x 6-10, y 0-3); balcony (x 3-6, y 6-7.6) behind 1.0 m railings, reached by a door;
entrance in the west wall at y = 5.
"""

from __future__ import annotations

import math

import numpy as np
import pytest
from shapely.geometry import box, shape

from kinematic_entourage.field import sight
from kinematic_entourage.field.compose import ADULT_BODY_RADIUS, FieldEngine
from kinematic_entourage.field.layers import REGISTRY, load_layer_params
from kinematic_entourage.model import PlanModel
from kinematic_entourage.seeds import populate

from .conftest import swiss_files

R = ADULT_BODY_RADIUS
RES = 0.05
P = load_layer_params()
EYE, EDGE = P["outlook"].eye_height, P["outlook"].open_edge


def _eng(plan: PlanModel) -> FieldEngine:
    return FieldEngine(plan, res=RES)


@pytest.fixture(scope="module")
def flat(synth_plans) -> PlanModel:
    return synth_plans["view_flat"]


@pytest.fixture(scope="module")
def eng(flat) -> FieldEngine:
    return _eng(flat)


def _region(eng, x0, y0, x1, y1):
    return eng.grid.rasterize(box(x0, y0, x1, y1)) & eng.ctx.free


def _at(eng, a, x, y):
    return a[eng.grid.index(x, y)]


def _edited(flat: PlanModel, fn) -> PlanModel:
    plan = flat.model_copy(deep=True)
    fn(plan.levels[0])
    return plan


def test_exterior_is_replaced_by_two_view_layers():
    assert "exterior" not in REGISTRY
    assert REGISTRY["outlook"].label == "View out" and REGISTRY["arrival"].label == "Entrance sightline"
    assert REGISTRY["outlook"].facing is not None and REGISTRY["arrival"].facing is not None


def test_windowless_room_behind_a_closed_door_sees_nothing(flat, eng):
    bath = _region(eng, 6.2, 0.2, 9.8, 2.8)
    assert eng.layer("outlook", R, "")[bath].max() == 0
    opened = load_layer_params(overrides={"outlook": {"doors_open": 1.0}})["outlook"]
    assert eng.layer("outlook", R, "", opened)[bath].max() > 0  # through its open door to the window


def test_interior_window_lends_a_view(flat, eng):
    study = _region(eng, 6.2, 3.2, 9.8, 5.8)
    assert eng.layer("outlook", R, "")[study].max() > 0.2
    assert len(sight.exterior_windows(eng.ctx, EYE)) == 1  # the interior window is not a source

    def raise_sill(lv):
        for o in lv.openings:
            if o.kind == "window" and shape(o.geometry).centroid.x > 5.5:
                o.sill_height = 1.8  # above eye height: no view through it
    assert _eng(_edited(flat, raise_sill)).layer("outlook", R, "")[study].max() == 0


def test_half_wall_does_not_block_the_view(flat, eng):
    """Behind the 1.1 m half wall the south window is still in sight; a full-height wall hides it."""
    half = float(_at(eng, eng.layer("outlook", R, ""), 1.0, 4.2))

    def full_height(lv):
        for w in lv.walls:
            if w.height is not None and w.height < 1.5 and shape(w.geometry).centroid.y < 5:
                w.height = None
    full = float(_at(_eng(_edited(flat, full_height)), _eng(_edited(flat, full_height)).layer("outlook", R, ""), 1.0, 4.2))
    assert half > full + 0.1


def test_railed_balcony_is_open_air_from_geometry(flat, eng):
    air = sight.open_air(eng.ctx, EYE, EDGE)
    balcony = _region(eng, 3.2, 6.3, 5.8, 7.4)
    living = _region(eng, 0.3, 0.3, 5.8, 5.8)
    assert air[balcony].all() and not air[living].any()
    assert eng.layer("outlook", R, "")[balcony].min() > 0.9
    door = next(o for o in flat.levels[0].openings if o.kind == "door" and shape(o.geometry).centroid.y > 5.8)
    assert door.id in sight.glazed_doors(eng.ctx, EYE, EDGE)

    def walls_not_railings(lv):
        for w in lv.walls:
            if w.height is not None and w.height < 1.5 and shape(w.geometry).centroid.y > 5.9:
                w.height = None
    closed = _eng(_edited(flat, walls_not_railings))
    assert not sight.open_air(closed.ctx, EYE, EDGE)[balcony].any()
    assert closed.layer("outlook", R, "")[balcony].max() == 0


def test_more_window_never_less_view(flat, eng):
    def widen(lv):
        for o in lv.openings:
            if o.kind == "window" and shape(o.geometry).centroid.y < 0.5:
                o.geometry = {"type": "Polygon", "coordinates": [[[1.5, -0.15], [4.5, -0.15], [4.5, 0.15], [1.5, 0.15], [1.5, -0.15]]]}
                o.width = 3.0
    wide = _eng(_edited(flat, widen)).layer("outlook", R, "")
    base = eng.layer("outlook", R, "")
    # each source segment is visible or not from its midpoint, so a few cells at shadow edges can move
    # by a step either way; nowhere does a wider window cost real view
    lower = wide < base - 1e-5
    assert lower.mean() < 0.005 and (base - wide).max() < 0.1 and wide.sum() > base.sum()


def test_facing_points_at_the_view_and_the_entrance(eng):
    fo = _at(eng, eng.facing("outlook", R, ""), 3.0, 1.0)
    assert fo[1] < 0 and abs(fo[0]) < abs(fo[1]) * 0.3  # south, toward the window
    fa = _at(eng, eng.facing("arrival", R, ""), 3.0, 5.0)
    assert fa[0] < 0 and abs(fa[1]) < abs(fa[0]) * 0.3  # west, toward the entrance
    for name in ("outlook", "arrival"):
        f = eng.facing(name, R, "")
        assert np.hypot(f[..., 0], f[..., 1]).max() <= 1 + 1e-5
        assert not f[~eng.ctx.free].any()


def test_arrival_uses_detected_entrances_not_flags(flat, eng):
    a = eng.layer("arrival", R, "")
    assert _at(eng, a, 0.6, 5.0) > 0.9 and a[_region(eng, 6.2, 0.2, 9.8, 2.8)].max() == 0

    def flip_flags(lv):
        for o in lv.openings:
            o.exterior = not o.exterior
    other = _eng(_edited(flat, flip_flags))
    for name in ("outlook", "arrival"):
        assert np.array_equal(other.layer(name, R, ""), eng.layer(name, R, "")), name


def test_populate_returns_headings_from_facing_layers(eng):
    res = populate(eng, "outlook", 6, R, seed=3)
    assert res.placements and all(p.heading is not None and 0 < p.facing_confidence <= 1 for p in res.placements)
    assert all(-math.pi <= p.heading <= math.pi for p in res.placements)
    assert all(p.heading is None for p in populate(eng, "clearance", 4, R, seed=3).placements)


@pytest.mark.parametrize("path", swiss_files()[::10])
def test_swiss_balconies_are_found_and_windowless_rooms_stay_dark(path):
    """Room types are used here only as ground truth: every balcony / loggia is open air, no other room is,
    and windowless baths and storage rooms read (almost) 0."""
    from kinematic_entourage.server import without_furniture
    plan = without_furniture(PlanModel.load(path))[0]
    e = _eng(plan)
    air, o = sight.open_air(e.ctx, EYE, EDGE), e.layer("outlook", R, "")
    ext = sight.exterior_windows(e.ctx, EYE)
    for sp in plan.levels[0].spaces:
        g = shape(sp.geometry)
        m = e.grid.rasterize(g) & e.ctx.free
        if m.sum() < 20:
            continue
        assert (air[m].mean() > 0.5) == (sp.space_type.value == "outdoor"), (path.name, sp.id, sp.space_type)
        if sp.space_type.value in ("bath", "storage") and not any(g.distance(shape(w.geometry)) < 0.05 for w in ext):
            assert o[m].mean() < 0.05, (path.name, sp.id)


def test_heights_survive_ingestion(flat):
    """IFC: wall tops and opening sill/head come from the geometry; Swiss: from the dataset's columns."""
    lv = flat.levels[0]
    assert sorted({w.height for w in lv.walls}) == [1.0, 1.1, 2.7]
    win = [o for o in lv.openings if o.kind == "window"]
    assert all(o.sill_height == pytest.approx(0.9, abs=0.01) and o.head_height == pytest.approx(2.1, abs=0.01) for o in win)
    sw = PlanModel.load(swiss_files()[0]).levels[0]
    assert {w.height for w in sw.walls if w.source_ids == ["RAILING"]} <= {1.0}
    assert all(o.sill_height is not None for o in sw.openings)

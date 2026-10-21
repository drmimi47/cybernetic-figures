"""Exterior Visibility (ADR 0013): the exterior_visibility layer, from geometry and heights.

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
from kinematic_entourage.server import without_furniture

from .conftest import swiss_files

R = ADULT_BODY_RADIUS
RES = 0.05
# the measurements themselves: base 0, before the lift onto base-1 (ADR 0021; tested in test_layers.py)
MEASURE = {"exterior_visibility": {"base": 0.0}}
P = load_layer_params(overrides=MEASURE)
EYE, EDGE = P["exterior_visibility"].eye_height, P["exterior_visibility"].open_edge


def _eng(plan: PlanModel) -> FieldEngine:
    return FieldEngine(plan, res=RES, layer_params=P)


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


def test_exterior_is_replaced_by_exterior_visibility():
    assert "exterior" not in REGISTRY
    assert (
        REGISTRY["exterior_visibility"].label == "Exterior Visibility"
        and REGISTRY["exterior_visibility"].facing is not None
    )
    assert {"arrival", "visibility", "sun"}.isdisjoint(REGISTRY)  # retired (ADR 0024, 0026)


def test_doorways_never_stop_the_view(flat, eng):
    """ADR 0027: sight carries on through every door gap. The windowless bath sees the living room's
    window through its doorway, but only along the line through the gap; walls still stop it."""
    o = eng.layer("exterior_visibility", R)
    bath = _region(eng, 6.2, 0.2, 9.8, 2.8)
    assert o[bath].max() > 0 and (o[bath] == 0).any()
    assert "doors_open" not in REGISTRY["exterior_visibility"].params.__dataclass_fields__


def test_the_entrance_counts_for_exterior_visibility(flat, eng):
    """ADR 0029: the open entrance is a sight source like a window, so the floor inside it reads bright
    and faces out through it (west); the outside beyond it is still not see-through."""
    see = sight.sight_mask(eng.ctx, EYE, EDGE, frozenset(sight.door_cells(eng.ctx)))
    beyond = eng.grid.rasterize(box(-1.0, 4.4, -0.25, 5.6)) & sight.outside(eng.ctx)  # outside the entrance
    assert beyond.any() and not see[beyond].any()
    src = sight.exterior_visibility_sources(eng.ctx, EYE, P["exterior_visibility"].sample_spacing, EDGE)
    assert ((np.abs(src.q[:, 0]) < 0.2) & (src.q[:, 1] > 4.5) & (src.q[:, 1] < 5.5)).any()
    o = eng.layer("exterior_visibility", R)
    assert _at(eng, o, 0.6, 5.0) > 0.9
    f = _at(eng, eng.facing("exterior_visibility", R), 0.6, 5.0)
    assert f[0] < 0 and abs(f[1]) < abs(f[0])


def test_interior_window_lends_a_view(flat, eng):
    study = _region(eng, 6.2, 3.2, 9.8, 5.8)
    assert eng.layer("exterior_visibility", R)[study].max() > 0.2
    assert len(sight.exterior_windows(eng.ctx, EYE)) == 1  # the interior window is not a source

    def raise_sill(lv):
        for o in lv.openings:
            if o.kind == "window" and shape(o.geometry).centroid.x > 5.5:
                o.sill_height = 1.8  # above eye height: no view through it

    high = _eng(_edited(flat, raise_sill)).layer("exterior_visibility", R)[study]
    # only the view through the doorway is left (ADR 0027): less, and none away from the door's line
    assert high.mean() < 0.5 * eng.layer("exterior_visibility", R)[study].mean() and (high == 0).any()


def test_half_wall_does_not_block_the_view(flat, eng):
    """Behind the 1.1 m half wall the south window is still in sight; a full-height wall hides it."""
    half = float(_at(eng, eng.layer("exterior_visibility", R), 1.0, 4.2))

    def full_height(lv):
        for w in lv.walls:
            if w.height is not None and w.height < 1.5 and shape(w.geometry).centroid.y < 5:
                w.height = None

    full_eng = _eng(_edited(flat, full_height))
    full = float(_at(full_eng, full_eng.layer("exterior_visibility", R), 1.0, 4.2))
    assert half > full + 0.1


def test_railed_balcony_is_open_air_from_geometry(flat, eng):
    air = sight.open_air(eng.ctx, EYE, EDGE)
    balcony = _region(eng, 3.2, 6.3, 5.8, 7.4)
    living = _region(eng, 0.3, 0.3, 5.8, 5.8)
    assert air[balcony].all() and not air[living].any()
    assert eng.layer("exterior_visibility", R)[balcony].min() > 0.9
    door = next(o for o in flat.levels[0].openings if o.kind == "door" and shape(o.geometry).centroid.y > 5.8)
    assert door.id in sight.glazed_doors(eng.ctx, EYE, EDGE)

    def walls_not_railings(lv):
        for w in lv.walls:
            if w.height is not None and w.height < 1.5 and shape(w.geometry).centroid.y > 5.9:
                w.height = None

    closed = _eng(_edited(flat, walls_not_railings))
    assert not sight.open_air(closed.ctx, EYE, EDGE)[balcony].any()
    # walled in, it sees out only back through its doorway to the living room's window (ADR 0027)
    walled = closed.layer("exterior_visibility", R)[balcony]
    assert walled.mean() < 0.3 and (walled == 0).any()


def test_more_window_never_less_view(flat, eng):
    def widen(lv):
        for o in lv.openings:
            if o.kind == "window" and shape(o.geometry).centroid.y < 0.5:
                o.geometry = {
                    "type": "Polygon",
                    "coordinates": [[[1.5, -0.15], [4.5, -0.15], [4.5, 0.15], [1.5, 0.15], [1.5, -0.15]]],
                }
                o.width = 3.0

    wide = _eng(_edited(flat, widen)).layer("exterior_visibility", R)
    base = eng.layer("exterior_visibility", R)
    # each source segment is visible or not from its midpoint, so a few cells at shadow edges can move
    # by a step either way; nowhere does a wider window cost real view
    lower = wide < base - 1e-5
    assert lower.mean() < 0.005 and (base - wide).max() < 0.1 and wide.sum() > base.sum()


def test_facing_points_at_the_view(eng):
    fo = _at(eng, eng.facing("exterior_visibility", R), 3.0, 1.0)
    assert fo[1] < 0 and abs(fo[0]) < abs(fo[1]) * 0.3  # south, toward the window
    f = eng.facing("exterior_visibility", R)
    assert np.hypot(f[..., 0], f[..., 1]).max() <= 1 + 1e-5
    assert not f[~eng.ctx.free].any()


def test_exterior_visibility_ignores_exterior_flags(flat, eng):
    def flip_flags(lv):
        for o in lv.openings:
            o.exterior = not o.exterior

    other = _eng(_edited(flat, flip_flags))
    assert np.array_equal(other.layer("exterior_visibility", R), eng.layer("exterior_visibility", R))


def test_populate_returns_headings_from_facing_layers(eng):
    seen = [
        p for p in populate(eng, "exterior_visibility", 6, R, seed=3).placements if p.value > 0
    ]  # no view: no heading
    assert seen and all(p.heading is not None and 0 < p.facing_confidence <= 1 for p in seen)
    assert all(-math.pi <= p.heading <= math.pi for p in seen)
    assert all(p.heading is None for p in populate(eng, "path_activity", 4, R, seed=3).placements)


@pytest.mark.parametrize("path", swiss_files()[::10])
def test_swiss_balconies_are_found_from_geometry(path):
    """Room types are used here only as ground truth: every balcony / loggia is open air, no other room is."""
    plan = without_furniture(PlanModel.load(path))[0]
    e = _eng(plan)
    air = sight.open_air(e.ctx, EYE, EDGE)
    for sp in plan.levels[0].spaces:
        g = shape(sp.geometry)
        m = e.grid.rasterize(g) & e.ctx.free
        if m.sum() < 20:
            continue
        assert (air[m].mean() > 0.5) == (sp.space_type.value == "outdoor"), (path.name, sp.id, sp.space_type)


def test_sight_lines_are_the_layers_rays(eng):
    """Lines (ADR 0052): each ray starts at one of the layer's sources (thinned apart) and crosses see-through
    cells up to where the layer's ray march stops."""
    from kinematic_entourage.field.layers.exterior_visibility import SOURCE_GAP

    g, p = eng.grid, eng.layer_params["exterior_visibility"]
    rays = eng.lines("exterior_visibility", R)
    assert rays and all(len(r) == 2 for r in rays) and rays == eng.lines("exterior_visibility", R)
    src = sight.exterior_visibility_sources(eng.ctx, p.eye_height, p.sample_spacing, p.open_edge).q
    see = sight.sight_mask(eng.ctx, p.eye_height, p.open_edge, frozenset(sight.door_cells(eng.ctx)))
    starts = np.unique(np.array([r[0] for r in rays]), axis=0)
    assert all(np.hypot(*(src - s).T).min() < 1e-3 for s in starts)
    gaps = np.hypot(*(starts[:, None] - starts[None]).transpose(2, 0, 1))
    assert gaps[~np.eye(len(starts), dtype=bool)].min() >= SOURCE_GAP - 1e-3
    clear, stopped = [], []
    for (x0, y0), (x1, y1) in rays:
        r = math.hypot(x1 - x0, y1 - y0)
        for d in np.arange(g.res / 2, r - g.res, g.res / 2):  # the march's own steps
            clear.append(see[g.index(x0 + (x1 - x0) * d / r, y0 + (y1 - y0) * d / r)])
        stopped.append(not see[g.index(x1, y1)])
    assert np.mean(clear) > 0.99 and np.mean(stopped) > 0.95


def test_heights_survive_ingestion(flat):
    """IFC: wall tops and opening sill/head come from the geometry; Swiss: from the dataset's columns."""
    lv = flat.levels[0]
    assert sorted({w.height for w in lv.walls}) == [1.0, 1.1, 2.7]
    win = [o for o in lv.openings if o.kind == "window"]
    assert all(
        o.sill_height == pytest.approx(0.9, abs=0.01) and o.head_height == pytest.approx(2.1, abs=0.01) for o in win
    )
    sw = PlanModel.load(swiss_files()[0]).levels[0]
    assert {w.height for w in sw.walls if w.source_ids == ["RAILING"]} <= {1.0}
    assert all(o.sill_height is not None for o in sw.openings)

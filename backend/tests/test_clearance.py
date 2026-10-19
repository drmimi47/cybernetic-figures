"""Clearance: hard limit at the walls, then a ramp whose width shrinks with the space on offer (ADR 0011, 0012)."""

from __future__ import annotations

import numpy as np
import pytest
from shapely.geometry import box
from shapely.ops import unary_union

from kinematic_entourage.field.compose import ADULT_BODY_RADIUS, FieldEngine
from kinematic_entourage.field.layers import load_layer_params
from kinematic_entourage.field.layers.clearance import best_reachable
from kinematic_entourage.model import Level, PlanModel, SourceInfo, Space, Wall, to_geojson

R = ADULT_BODY_RADIUS
T = 0.2
P = load_layer_params()["clearance"]
ABSOLUTE = load_layer_params(overrides={"clearance": {"context": 0.0}})["clearance"]


def _engine(*rooms) -> FieldEngine:
    """Closed rooms (no doors), each walled; rooms may share walls."""
    floor = unary_union(rooms)
    walls = floor.buffer(T, join_style="mitre").difference(floor)
    for a in rooms:  # a wall between touching rooms
        for b in rooms:
            if a is not b and a.distance(b) < T + 1e-6:
                walls = walls.union(a.buffer(T, join_style="mitre").intersection(b.buffer(T, join_style="mitre")).difference(a).difference(b))
    lv = Level(id="0", spaces=[Space(id=f"s{i}", geometry=to_geojson(r)) for i, r in enumerate(rooms)],
               walls=[Wall(id="w", geometry=to_geojson(walls))])
    return FieldEngine(PlanModel(name="t", source=SourceInfo(kind="synthetic"), levels=[lv]), res=0.05)


def _both(eng):
    return eng.layer("clearance", R, "", P), eng.layer("clearance", R, "", ABSOLUTE)


def _at(eng, v, x, y):
    return float(v[eng.grid.index(x, y)])


@pytest.fixture(scope="module")
def rooms():
    """A 6 x 5 m living room and, behind a shared wall, a 1.5 x 2.4 m bath (closed off: no door)."""
    return _engine(box(0, 0, 6, 5), box(6.2, 0, 7.7, 2.4))


def test_large_room_keeps_the_absolute_preference(rooms):
    new, old = _both(rooms)
    for x in (0.3, 0.5, 0.7, 3.0):
        assert _at(rooms, new, x, 2.5) == pytest.approx(_at(rooms, old, x, 2.5), abs=1e-6)
    assert _at(rooms, new, 0.535, 2.5) == pytest.approx(0.5, abs=0.06)  # half value 2'-1" from the wall


def test_small_room_is_clear_much_closer_to_its_walls(rooms):
    """Bath 1.5 m wide: best gap ~0.5 m, so the margin is ~0.26 m instead of 0.6 m."""
    new, old = _both(rooms)
    centre = _at(rooms, new, 6.95, 1.2)
    assert centre == 1.0 and _at(rooms, old, 6.95, 1.2) < 0.9
    x = 6.2 + 0.4  # 0.4 m from the bath's west wall: gap ~0.16 m
    assert _at(rooms, new, x, 1.2) > 0.55 > _at(rooms, old, x, 1.2) + 0.2


def test_the_hard_limit_is_unchanged_at_every_wall(rooms):
    new, old = _both(rooms)
    touching = rooms.ctx.free & (rooms.ctx.edt_free <= R)
    assert touching.any() and (new[touching] == 0).all() and (old[touching] == 0).all()


def test_relative_margin_never_darkens(rooms):
    new, old = _both(rooms)
    assert (new >= old - 1e-6).all()


def test_context_does_not_look_through_walls(rooms):
    """The bath shares a wall with the big room, but its best reachable gap is its own."""
    best = best_reachable(rooms.ctx.edt_free - R, rooms.ctx.free, P.context, rooms.grid.res)
    assert best[rooms.grid.index(6.3, 1.2)] == pytest.approx(0.75 - 0.025 - R, abs=0.03)
    assert best[rooms.grid.index(5.9, 1.2)] > 1.0  # living room side of the same wall


def test_corners_of_a_large_room_are_not_relaxed(rooms):
    new, old = _both(rooms)
    for x, y in ((0.35, 0.35), (0.45, 0.3), (5.6, 4.6)):
        assert _at(rooms, new, x, y) == pytest.approx(_at(rooms, old, x, y), abs=1e-6)


def test_narrow_passages_stay_distinct():
    """Corridors: 1.2 m reads clear at its centre, 0.8 m only partly; a 0.45 m slot fits no body."""
    eng = _engine(box(0, 0, 8, 1.2), box(0, 1.4, 8, 2.2), box(0, 2.4, 8, 2.85))
    v = eng.layer("clearance", R, "", P)
    wide, narrow = _at(eng, v, 4, 0.6), _at(eng, v, 4, 1.8)
    assert wide == 1.0
    assert 0.3 < narrow < 0.7  # best gap ~0.16 m < tight_gap 0.3 m
    assert v[eng.grid.rasterize(box(0, 2.4, 8, 2.85)) & eng.ctx.free].max() == 0
    # the edges of a passage are still dark
    assert _at(eng, v, 4, 0.05) == 0 and _at(eng, v, 4, 0.3) < wide


def test_value_rises_monotonically_away_from_a_wall(rooms):
    new, _ = _both(rooms)
    line = [_at(rooms, new, 6.2 + x, 1.2) for x in np.arange(0.025, 0.75, 0.05)]
    assert all(b >= a - 1e-6 for a, b in zip(line, line[1:]))


def test_invalid_regions_are_zero(rooms):
    new, _ = _both(rooms)
    assert new.dtype == np.float32 and new.min() >= 0 and new.max() <= 1
    assert (new[~rooms.ctx.free] == 0).all()
    assert (new[rooms.ctx.wall_r] == 0).all()


def test_context_zero_is_the_absolute_model(rooms):
    _, old = _both(rooms)
    gap = rooms.ctx.edt_free - R
    expected = np.clip(gap / P.saturation, 0, 1) * rooms.ctx.free  # no doors in this plan
    assert np.allclose(old, expected, atol=1e-6)


def test_fitting_is_the_only_hard_limit(rooms):
    """0 exactly where the body does not fit (Populate's mask); every cell with a gap is > 0."""
    new, _ = _both(rooms)
    fits = rooms.ctx.local_floor_mask(R)
    assert (new[~fits] == 0).all()
    assert (new[fits & (rooms.ctx.edt_free - R > 1e-3)] > 0).all()


def _width(target):
    return P.saturation * (target / P.saturation) ** P.sharpness


def test_small_room_ramps_from_black_to_white_over_a_short_width(rooms):
    """Bath: black at the hard limit, then a ramp ~5" wide (not a jump); the living room's ramp is 2'-0"."""
    new, old = _both(rooms)
    target = P.relative * (0.75 - 0.025 - R)
    w = _width(target)
    assert 0.08 < w < target  # shorter than ADR 0011's ramp (w = target), longer than a couple of cells
    gaps, vals = [], []
    for x in np.arange(6.2 + R, 6.2 + R + w + 0.1, 0.05):
        c = rooms.grid.index(x, 1.2)
        gaps.append(float(rooms.ctx.edt_free[c]) - R)
        vals.append(float(new[c]))
    first = next(i for i, gp in enumerate(gaps) if gp > 0)
    assert vals[first] < 0.5  # continuous from black, no jump to grey or white
    for gp, v in zip(gaps, vals):
        assert v == pytest.approx(min(max(gp, 0) / w, 1.0), abs=1e-4)
    assert vals[-1] == 1.0
    # the same gap in the living room is much darker
    gp = gaps[first + 1]
    living = _at(rooms, new, R + 0.025 + gp, 2.5)
    assert living == pytest.approx(gp / P.saturation, abs=1e-4) and living < vals[first + 1] - 0.2


def test_sharpness_one_is_adr_0011(rooms):
    """sharpness = 1: ramp width = target (ADR 0011). Larger sharpness never darkens a cell."""
    p1 = load_layer_params(overrides={"clearance": {"sharpness": 1.0}})["clearance"]
    v1 = rooms.layer("clearance", R, "", p1)
    gap = rooms.ctx.edt_free - R
    best = best_reachable(gap, rooms.ctx.free, P.context, rooms.grid.res)
    target = np.minimum(P.saturation, P.relative * np.maximum(best, 0))
    expected = np.clip(gap / np.maximum(target, 1e-9), 0, 1) * np.clip(best / P.tight_gap, 0, 1) * rooms.ctx.local_floor_mask(R)
    assert np.allclose(v1, expected, atol=1e-5)
    new, _ = _both(rooms)
    assert (new >= v1 - 1e-6).all()


def test_large_rooms_ignore_sharpness(rooms):
    sharp = load_layer_params(overrides={"clearance": {"sharpness": 3.0}})["clearance"]
    v3, (new, old) = rooms.layer("clearance", R, "", sharp), _both(rooms)
    living = rooms.grid.rasterize(box(1.4, 1.4, 4.6, 3.6))
    assert np.allclose(v3[living], old[living], atol=1e-6) and np.allclose(new[living], old[living], atol=1e-6)


def test_same_gap_never_darker_in_a_smaller_space():
    """Rooms 1.2, 1.5, 2.5, 6 m wide (all above tight_gap): at the same gap from a wall the smaller room
    reads at least as light."""
    widths = (1.2, 1.5, 2.5, 6.0)
    xs = np.cumsum([0, *[w + T for w in widths[:-1]]])
    eng = _engine(*[box(x, 0, x + w, 6) for x, w in zip(xs, widths)])
    v = eng.layer("clearance", R, "", P)
    for d in (0.28, 0.33, 0.43):
        vals = [_at(eng, v, x + d, 3.0) for x in xs]
        assert all(a >= b - 1e-6 for a, b in zip(vals, vals[1:])), (d, vals)
        assert vals[0] > vals[-1] + 0.2


def test_a_closet_is_usable_but_reads_tight():
    """0.9 x 0.9 m closet: every cell where the body fits is > 0, none reads fully clear (tight_gap)."""
    eng = _engine(box(0, 0, 0.9, 0.9))
    v = eng.layer("clearance", R, "", P)
    fits = eng.ctx.local_floor_mask(R) & (eng.ctx.edt_free - R > 1e-3)
    assert fits.any() and v[fits].min() > 0 and v.max() < 0.8

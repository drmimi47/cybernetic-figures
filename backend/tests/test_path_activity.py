"""Path Activity as room-to-room trips (ADR 0006)."""

from __future__ import annotations

import numpy as np
import pytest
from shapely.geometry import box, shape

from kinematic_entourage.field.compose import ADULT_BODY_RADIUS, FieldEngine
from kinematic_entourage.field.layers import load_layer_params
from kinematic_entourage.field.layers.path_activity import SOFT, downhill, soft_white, trip_rooms, trips
from kinematic_entourage.ingest import load_plan
from kinematic_entourage.model import Level, Opening, PlanModel, SourceInfo, Space, Wall, to_geojson
from kinematic_entourage.server import without_furniture

from .conftest import swiss_files


def _share(eng: FieldEngine, radius: float = ADULT_BODY_RADIUS, **override) -> np.ndarray:
    """Raw share of trips through a 3'-0" gate: the soft white point inverted (ADR 0033), at base 0 (no lift, ADR 0021)."""
    params = load_layer_params(overrides={"path_activity": {"saturation": 1.0, "base": 0.0, **override}})[
        "path_activity"
    ]
    v = eng.layer("path_activity", radius, params).astype(float)
    return -np.log1p(-np.minimum(v, 1 - 1e-7)) / SOFT


def _ring() -> PlanModel:
    """Hall looping round a central block; entrance bottom centre, a room top centre.

    The left and right routes from the entrance to the room are equally short.
    """
    t = 0.2
    walls = (
        box(-t, -t, 6 + t, 7 + t)
        .difference(box(0, 0, 6, 7))
        .union(box(1.2, 1.2, 4.8, 4.2))
        .union(box(0, 5.2, 6, 5.2 + t))
    )
    ent, door = box(2.55, -t, 3.45, 0), box(2.55, 5.2, 3.45, 5.2 + t)
    walls = walls.difference(ent).difference(door)
    lv = Level(
        id="0",
        spaces=[
            Space(id="hall", geometry=to_geojson(box(0, 0, 6, 5.2).difference(box(1.2, 1.2, 4.8, 4.2)))),
            Space(id="room", geometry=to_geojson(box(0, 5.2 + t, 6, 7))),
        ],
        walls=[Wall(id="w", geometry=to_geojson(walls))],
        openings=[
            Opening(id="ent", kind="door", geometry=to_geojson(ent), width=0.9),
            Opening(id="door", kind="door", geometry=to_geojson(door), width=0.9),
        ],
    )
    return PlanModel(name="ring", source=SourceInfo(kind="synthetic"), levels=[lv])


def test_equally_short_routes_share_the_traffic():
    eng = FieldEngine(_ring(), res=0.05)
    v, g = _share(eng), eng.grid
    left, right = v[g.index(0.6, 2.7)], v[g.index(5.4, 2.7)]
    assert left > 0.1 and right > 0.1
    assert left == pytest.approx(right, rel=0.1)


def _side_doors() -> PlanModel:
    """Two small rooms below a big one, each opening into it near a bottom corner: trips between
    the small rooms cross the big room from one door to the other."""
    t = 0.2
    a, b, big = box(0, 0, 1.5, 1.5), box(3.5, 0, 5, 1.5), box(0, 1.5 + t, 5, 6.7)
    da, db = box(0.3, 1.5, 1.2, 1.5 + t), box(3.8, 1.5, 4.7, 1.5 + t)
    walls = box(-t, -t, 5 + t, 6.7 + t).difference(a).difference(b).difference(big).difference(da).difference(db)
    lv = Level(
        id="0",
        spaces=[Space(id=k, geometry=to_geojson(r)) for k, r in (("a", a), ("b", b), ("big", big))],
        walls=[Wall(id="w", geometry=to_geojson(walls))],
        openings=[Opening(id=k, kind="door", geometry=to_geojson(d), width=0.9) for k, d in (("da", da), ("db", db))],
    )
    return PlanModel(name="side_doors", source=SourceInfo(kind="synthetic"), levels=[lv])


def test_routes_through_a_room_bow_toward_its_middle():
    """Door to door along one wall of a room: with room_centering, traffic leaves the shortest route
    along the wall for the room's middle (ADR 0031). The room's own trips fan to both doors as well,
    so this checks where the share moves, across the room halfway between the doors."""
    ys = np.arange(1.75, 6.7, 0.05)

    def column(k):
        eng = FieldEngine(_side_doors(), res=0.05)
        v = _share(eng, room_centering=k)
        return np.array([v[eng.grid.index(2.5, y)] for y in ys])

    flat, bowed = column(0.0), column(load_layer_params()["path_activity"].room_centering)
    middle = (ys > 3.2) & (ys < 5.2)  # the room's middle third, depth-wise
    assert bowed[middle].sum() > 1.5 * flat[middle].sum()
    assert (bowed * ys).sum() / bowed.sum() > (flat * ys).sum() / flat.sum() + 0.15


def test_lanes_balloon_into_a_room_without_fading():
    """In the big room crossed between two doors: with room_spread the traffic covers more of the
    room's open floor (1 m or more from its walls), at no loss of brightness there (the gate widens
    with the lane, ADR 0032)."""

    def big_room(k):
        eng = FieldEngine(_side_doors(), res=0.05)
        v = _share(eng, room_spread=k)
        return v[eng.grid.rasterize(box(0, 1.7, 5, 6.7)) & (eng.ctx.edt_free >= 1.0)]

    narrow, wide = big_room(0.0), big_room(load_layer_params()["path_activity"].room_spread)
    assert (wide >= 0.1).sum() > 1.3 * (narrow >= 0.1).sum(), ((wide >= 0.1).sum(), (narrow >= 0.1).sum())
    assert wide.max() >= 0.9 * narrow.max()


def test_routes_run_to_the_walls():
    """The hall's left side (x 0-1.2): values run continuously from the lane to the wall, with no seam
    where the body-fit floor (one body radius off the wall) ends (ADR 0020)."""
    eng = FieldEngine(_ring(), res=0.05)
    v, g = _share(eng), eng.grid
    row = np.array([v[g.index(x, 2.7)] for x in np.arange(0.025, 1.2, g.res)])
    assert not eng.ctx.floor_mask(ADULT_BODY_RADIUS)[g.index(0.03, 2.7)]
    assert 0.3 * row.max() < row[0] < row.max()
    assert np.abs(np.diff(row)).max() < 0.1 * row.max()
    assert (v[eng.ctx.free] > 0).all()


def test_no_diagonal_step_through_a_thin_wall():
    """Floor meeting corner to corner across a one-cell wall: no trip mass crosses the corner."""
    inf = np.inf
    c = np.array([[5.0, inf], [inf, 0.0]])
    cells, *_ = downhill(c, 1.0)
    assert 0 not in cells  # cell (0, 0) has no way down
    c = np.array([[5.0, 3.0], [inf, 0.0]])  # one side open: the diagonal is a real step
    cells, r1, r2, _ = downhill(c, 1.0)
    assert 0 in cells and 3 in np.concatenate([r1, r2])[np.concatenate([cells, cells]) == 0]


def _bare(synth_plans, name: str, res: float = 0.05) -> FieldEngine:
    """Engine on a synthetic plan with its furniture removed, as the workbench serves it."""
    return FieldEngine(without_furniture(synth_plans[name])[0], res=res)


MM = (-0.001, 0.0, 0.001)


def test_drawn_trips_follow_the_layers_routes(synth_plans):
    """Lines (ADR 0052): sampled trips traced down the layer's own cost fields run on its walk floor, from a
    room to another room or the entrance, over brighter floor than the average; same seed, same trips."""
    eng = _bare(synth_plans, "apartment")
    g, R = eng.grid, ADULT_BODY_RADIUS
    drawn = eng.lines("path_activity", R, count=30, seed=7)
    assert 0 < len(drawn) <= 30 and all(len(line) >= 2 for line in drawn)
    assert drawn == eng.lines("path_activity", R, count=30, seed=7)
    assert drawn != eng.lines("path_activity", R, count=30, seed=8)
    t = trips(eng.ctx, R, eng.layer_params["path_activity"])
    v = eng.layer("path_activity", R)
    on = []
    for line in drawn:
        cells = [g.index(x, y) for x, y in line]
        # on the walk floor, give or take the millimetre the coordinates are rounded to
        assert all(any(t.passable[g.index(x + dx, y + dy)] for dx in MM for dy in MM) for x, y in line)
        assert t.room[cells[0]] >= 0
        assert t.room[cells[-1]] >= 0 or t.ent[cells[-1]]
        on += [v[c] for c in cells]
    assert np.mean(on) > 1.5 * v[t.passable].mean()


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
    soft = eng.layer(
        "path_activity",
        ADULT_BODY_RADIUS,
        load_layer_params(overrides={"path_activity": {"saturation": 0.2, "base": 0.0}})["path_activity"],
    )
    np.testing.assert_allclose(soft, soft_white(raw, 0.2), atol=1e-4)
    assert np.isclose(soft_white(np.array(0.2), 0.2), 0.95) and soft_white(np.array(0.0), 0.2) == 0


def test_rooms_off_a_busy_hall_are_not_cut_off_at_their_doors():
    """ADR 0033, swiss_3eee32c3ec: the hall carries far more than the white point, each side room's door
    only that room's trips. Under the linear clip the doors read 0.32-0.63 below a flat white hall (a
    step at every jamb); with the soft white point they read light."""
    from .conftest import SWISS_DIR

    eng = FieldEngine(without_furniture(load_plan(SWISS_DIR / "swiss_3eee32c3ec.json"))[0], res=0.0508)
    v = eng.layer("path_activity", ADULT_BODY_RADIUS, load_layer_params()["path_activity"])
    for d in eng.ctx.doors:
        if d.id in ("door-4", "door-6", "door-13", "door-14", "door-17"):  # the side rooms' doors on the hall
            assert v[eng.grid.rasterize(shape(d.geometry))].mean() >= 0.55, d.id


def test_entrance_share_zero_removes_entrance_traffic(synth_plans):
    eng = _bare(synth_plans, "apartment")
    c = shape(eng.ctx.entrances[0].door.geometry).centroid
    cell = eng.ctx.nearest_cell(eng.ctx.floor_mask(ADULT_BODY_RADIUS), c.x, c.y)
    with_outside, without = _share(eng)[cell], _share(eng, entrance_share=0.0)[cell]
    assert with_outside > 2 * without


@pytest.mark.parametrize("n", [1, 2, 3, 9, 15, 60])
@pytest.mark.parametrize("share", [0.25, 0.5, 0.9])
def test_outside_trips_are_a_fixed_share_of_all_trips(n, share):
    """ADR 0046: the outside's share of trips no longer shrinks as rooms are added (it was 2w / (n - 1 + 2w)
    for "the outside = w rooms": 80% on 3 rooms, 36% on 15, 12% on 60). One room: every trip is outside."""
    from kinematic_entourage.field.layers.path_activity import outside_per_room

    pairs, out = n * (n - 1) / 2, n * outside_per_room(n, share)
    assert out / (pairs + out) == pytest.approx(share if n > 1 else 1.0)
    assert outside_per_room(n, 0.0) == 0.0
    if n == 9:  # 50% is the old 4 rooms on a 9-room plan
        assert outside_per_room(n, 0.5) == pytest.approx(4.0)


@pytest.mark.parametrize("name", ["apartment", "view_flat"])
def test_trips_to_the_outside_walk_through_the_entrance(synth_plans, name):
    """ADR 0028: those trips end on the gap's outer face, so the doorway carries them all and reads at
    least as bright as the floor just inside it (no step at the threshold)."""
    from scipy import ndimage

    from kinematic_entourage.field.layers.path_activity import entrance_cells, walk_floor

    eng = _bare(synth_plans, name)
    share = _share(eng)
    passable = walk_floor(eng.ctx, ADULT_BODY_RADIUS)
    face = entrance_cells(eng.ctx, passable)
    gap = eng.grid.rasterize(shape(eng.ctx.entrances[0].door.geometry)) & passable
    assert face.any() and (gap & ~face).any()  # the face is part of the gap, not all of it
    inside = ndimage.binary_dilation(gap, iterations=int(0.3 / eng.grid.res)) & passable & ~gap
    assert share[gap].mean() >= 0.9 * share[inside].mean()


def test_door_status_explains_unused_doors():
    lv_plan, _ = without_furniture(load_plan(next(f for f in swiss_files() if f.stem == "swiss_8656a49430")))
    eng = FieldEngine(lv_plan, res=0.05)
    status = eng.ctx.door_status(ADULT_BODY_RADIUS)
    assert status.get("door-5") == "no room"
    assert "door-8" not in status  # the entrance is usable
    # a body wider than every door fits through none of those that touch rooms
    big = eng.ctx.door_status(0.6)
    assert {k for k, v in big.items() if v == "too narrow"}


def test_narrow_doors_are_passed_sideways():
    """ADR 0062: swiss_5fd3777ee3's kitchen has one door, 42 cm wide: narrower than an adult across the
    shoulders (48 cm), wider than one turned sideways (0.65 of that). Walked through sideways, the kitchen
    exchanges trips like any room; with `sideways` 0 the door is closed and the kitchen black."""
    plan, _ = without_furniture(load_plan(next(f for f in swiss_files() if f.stem == "swiss_5fd3777ee3")))
    eng = FieldEngine(plan, res=0.05)
    ctx = eng.ctx
    kitchen = eng.grid.rasterize(shape(next(s for s in ctx.level.spaces if s.name == "Kitchen").geometry))

    def layer(**override):
        return eng.layer(
            "path_activity",
            ADULT_BODY_RADIUS,
            load_layer_params(overrides={"path_activity": override})["path_activity"],
        )

    assert layer(sideways=0.0)[kitchen].max() == 0
    assert layer()[kitchen].mean() > 0.3
    assert [d.id for d in ctx.sideways_doors(ADULT_BODY_RADIUS, 0.65)] == ["door-2"]
    assert ctx.door_status(ADULT_BODY_RADIUS).get("door-2") == "too narrow"
    assert "door-2" not in ctx.door_status(ADULT_BODY_RADIUS, 0.65)
    # the kitchen's floor is reachable sideways, and only then
    assert not (ctx.floor_mask(ADULT_BODY_RADIUS) & kitchen).any()
    assert (ctx.floor_mask(ADULT_BODY_RADIUS, 0.65) & kitchen).any()
    # too narrow even sideways for a body much wider (0.65 x 0.8 m > 42 cm)
    assert ctx.door_status(0.4, 0.65).get("door-2") == "too narrow"

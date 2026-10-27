"""Placement seeds: N bodies sampled in proportion to one heatmap layer (ADR 0010)."""

from __future__ import annotations

import dataclasses
from importlib import resources
from itertools import combinations

import numpy as np
import pytest
from shapely.geometry import box

from kinematic_entourage import seeds
from kinematic_entourage.field.compose import ADULT_BODY_RADIUS, FieldEngine
from kinematic_entourage.field.grid import Grid
from kinematic_entourage.field.layers import REGISTRY, load_layer_params
from kinematic_entourage.ingest import load_plan
from kinematic_entourage.model import Level, Opening, PlanModel, SourceInfo, Space, Wall, to_geojson
from kinematic_entourage.seeds import (
    FLOOR_VALUE,
    TOLERANCE,
    Placement,
    layer_influence,
    place,
    placement_field,
    populate,
    sampling_weights,
)
from kinematic_entourage.server import without_furniture

from .conftest import swiss_files

R = ADULT_BODY_RADIUS
G = Grid(0.0, 0.0, 0.1, 40, 20)  # 4 x 2 m


def _halves(left: float, right: float) -> np.ndarray:
    w = np.zeros(G.shape)
    w[:, :20], w[:, 20:] = left, right
    return w


@pytest.fixture(scope="module")
def engine():
    return FieldEngine(without_furniture(load_plan(swiss_files()[0]))[0], res=0.05)


# --- probabilistic weighting -------------------------------------------------
def test_single_draw_probability_is_proportional_to_weight():
    """Left half weight 1, right half 0.25 (equal areas): P(left) = 1 / 1.25 = 0.8."""
    w = _halves(1.0, 0.25)
    left = sum(place(w, G, 1, 0.0, seed=s)[0][0].x < 2.0 for s in range(2000))
    assert abs(left / 2000 - 0.8) < 0.03  # binomial sd 0.009


def test_many_draws_follow_the_weights():
    w = _halves(1.0, 0.25)
    pts, warnings = place(w, G, 200, 0.0, seed=1)
    frac = np.mean([p.x < 2.0 for p in pts])
    assert not warnings and 0.72 < frac < 0.86


def test_zero_weight_cells_are_never_chosen():
    w = _halves(1.0, 0.0)
    pts, _ = place(w, G, 300, 0.0, seed=2)
    assert len(pts) == 300 and all(p.x < 2.0 for p in pts)


def test_scaling_the_field_does_not_change_the_placements():
    w = _halves(1.0, 0.25)

    def xy(pts):
        return [(p.x, p.y) for p in pts]

    assert xy(place(w, G, 20, 0.3, seed=3)[0]) == xy(place(w * 7, G, 20, 0.3, seed=3)[0])


def test_tolerance_favours_bright_floor():
    """Left 1, right 0.5 (equal areas): P(left) = 1 / 1.5 at tolerance 1, 1 / 1.25 = 0.8 at tolerance 2."""
    w = _halves(1.0, 0.5)
    for tolerance, expect in ((1.0, 2 / 3), (2.0, 0.8)):
        left = sum(place(sampling_weights(w, w > 0, tolerance), G, 1, 0.0, seed=s)[0][0].x < 2.0 for s in range(2000))
        assert abs(left / 2000 - expect) < 0.03, tolerance


def test_black_floor_is_unlikely_but_possible():
    """Black body-fit floor counts as FLOOR_VALUE grey; only floor no body fits on is impossible."""
    w = _halves(1.0, 0.0)
    floor = np.ones(G.shape, bool)
    floor[:5] = False
    for tolerance in (0.0, 1.0, TOLERANCE, 4.0):
        s = sampling_weights(w, floor, tolerance)
        assert (s[~floor] == 0).all() and (s[floor] > 0).all()
        assert np.allclose(s[floor & (w == 0)], FLOOR_VALUE**tolerance)
    right = sum(place(sampling_weights(w, floor, 1.0), G, 1, 0.0, seed=s)[0][0].x >= 2.0 for s in range(4000))
    assert 140 < right < 245  # tolerance 1: expected 4000 * 0.05 / 1.05 = 190
    right = sum(place(sampling_weights(w, floor), G, 1, 0.0, seed=s)[0][0].x >= 2.0 for s in range(4000))
    # default tolerance 1.5 (ADR 0051): expected 4000 * 0.0112 / 1.0112 = 44, rare but possible
    assert 20 < right < 70
    with pytest.raises(ValueError):
        sampling_weights(w, floor, -1.0)
    with pytest.raises(ValueError):
        sampling_weights(w, floor, TOLERANCE, 0.0)


def test_a_layer_at_zero_everywhere_still_populates(engine, monkeypatch):
    monkeypatch.setattr(engine, "layer", lambda *a, **k: np.zeros(engine.grid.shape, np.float32))
    res = populate(engine, "path_activity", 10, R, seed=0)
    fits = engine.ctx.floor_mask(R)
    assert len(res.placements) == 10 and all(fits[engine.grid.index(p.x, p.y)] and p.value == 0 for p in res.placements)


def test_populate_reports_the_layer_value_not_the_weight(engine):
    v, _ = placement_field(engine, "path_activity", R)
    for p in populate(engine, "path_activity", 10, R, seed=0).placements:
        assert p.value == pytest.approx(float(v[engine.grid.index(p.x, p.y)]))


def test_tolerance_keeps_people_on_brighter_path_activity(engine):
    """Tolerance 1 is proportional; the default 1.5 (ADR 0051) and higher keep people on brighter floor
    (path_activity's dark tail is where it matters most, ADR 0016)."""

    def placed(tolerance):
        return np.array(
            [
                p.value
                for s in range(40)
                for p in populate(engine, "path_activity", 10, R, seed=s, tolerance=tolerance).placements
            ]
        )

    linear, default, strict = placed(1.0), placed(TOLERANCE), placed(3.0)
    assert TOLERANCE == 1.5
    assert default.mean() > linear.mean() and strict.mean() > linear.mean() + 0.05, (
        linear.mean(),
        default.mean(),
        strict.mean(),
    )


# --- spatial validity ----------------------------------------------------------
def test_placements_are_on_reachable_floor_and_never_on_walls(engine):
    res = populate(engine, "path_activity", 30, R, seed=4)
    floor = engine.ctx.floor_mask(R)
    assert len(res.placements) == 30
    for p in res.placements:
        cell = engine.grid.index(p.x, p.y)
        assert floor[cell] and not engine.ctx.wall_r[cell] and p.value > 0


def test_bodies_do_not_overlap(engine):
    pts = populate(engine, "path_activity", 40, R, seed=5).placements
    for a, b in combinations(pts, 2):
        assert np.hypot(a.x - b.x, a.y - b.y) >= 2 * R - 1e-9


def test_no_duplicate_cells_with_zero_radius():
    pts, _ = place(_halves(1.0, 1.0), G, 800, 0.0, seed=6)
    assert len({(p.x, p.y) for p in pts}) == 800 == G.nx * G.ny


def test_placement_field_is_the_layer_on_the_body_floor(engine):
    w, warnings = placement_field(engine, "exterior_visibility", R, load_layer_params()["exterior_visibility"])
    layer = engine.layer("exterior_visibility", R, load_layer_params()["exterior_visibility"])
    floor = engine.ctx.floor_mask(R)
    assert not warnings
    assert np.array_equal(w[floor], layer[floor].astype(np.float64)) and (w[~floor] == 0).all()


# --- requested counts and infeasible inputs ----------------------------------
def test_exactly_n_when_feasible(engine):
    for n in (0, 1, 12, 50):
        assert len(populate(engine, "path_activity", n, R, seed=7).placements) == n


def test_more_than_the_valid_cells_is_reported():
    pts, warnings = place(_halves(1.0, 0.0), G, 500, 0.0, seed=8)
    assert len(pts) == 400 and any("only 400 valid cells" in w for w in warnings)


def test_a_full_room_places_fewer_and_says_so():
    walls = box(-0.2, -0.2, 2.2, 2.2).difference(box(0, 0, 2, 2)).difference(box(0.6, -0.2, 1.5, 0))
    lv = Level(
        id="0",
        spaces=[Space(id="r", geometry=to_geojson(box(0, 0, 2, 2)))],
        walls=[Wall(id="w", geometry=to_geojson(walls))],
        openings=[Opening(id="d", kind="door", geometry=to_geojson(box(0.6, -0.2, 1.5, 0)), width=0.9)],
    )
    eng = FieldEngine(PlanModel(name="tiny", source=SourceInfo(kind="synthetic"), levels=[lv]), res=0.05)
    res = populate(eng, "path_activity", 40, R, seed=0)
    assert 0 < len(res.placements) < 40 and any("only" in w and "fit without overlap" in w for w in res.warnings)


def test_empty_field_places_nobody():
    pts, warnings = place(np.zeros(G.shape), G, 5, 0.0, seed=0)
    assert pts == [] and warnings


def test_invalid_values_are_rejected_or_sanitised(engine, monkeypatch):
    w = _halves(1.0, 1.0)
    w[0, 0] = np.nan
    with pytest.raises(ValueError):
        place(w, G, 3, 0.0)
    with pytest.raises(ValueError):
        place(-_halves(1.0, 1.0), G, 3, 0.0)
    with pytest.raises(ValueError):
        place(_halves(1.0, 1.0), G, -1, 0.0)
    layer = engine.layer("exterior_visibility", R, load_layer_params()["exterior_visibility"]).copy()
    floor_cells = np.argwhere(engine.ctx.floor_mask(R))[:5]
    for iy, ix in floor_cells[:3]:
        layer[iy, ix] = np.nan
    for iy, ix in floor_cells[3:]:
        layer[iy, ix] = -1.0
    monkeypatch.setattr(engine, "layer", lambda *a, **k: layer)
    w, warnings = placement_field(engine, "exterior_visibility", R)
    assert np.isfinite(w).all() and (w >= 0).all()
    assert any("non-finite" in m for m in warnings) and any("negative" in m for m in warnings)


def test_unknown_layer_is_an_error(engine):
    with pytest.raises(ValueError):
        populate(engine, "no_such_layer", 3, R)


# --- reproducibility -------------------------------------------------------------
def test_same_seed_same_placements_other_seed_differs(engine):
    a = populate(engine, "path_activity", 15, R, seed=9).placements
    assert a == populate(engine, "path_activity", 15, R, seed=9).placements
    assert a != populate(engine, "path_activity", 15, R, seed=10).placements


# --- obsolete activity classifications are gone ----------------------------------
def test_no_activity_classification_remains():
    # a placement is a position, the layer value there, and a heading if the layer has a facing field (ADR 0013)
    assert {f.name for f in dataclasses.fields(Placement)} == {"x", "y", "value", "heading", "facing_confidence"}
    assert not hasattr(seeds, "load_occupancy")
    assert not resources.files("kinematic_entourage.seeds").joinpath("occupancy.yaml").is_file()


# --- several layers averaged (ADR 0018, 0026, 0045) -----------------------------------------------
def test_blended_placement_field_is_the_mean_on_the_body_floor(engine):
    a, _ = placement_field(engine, "exterior_visibility", R)
    b, _ = placement_field(engine, "path_activity", R)
    equal = {"path_activity": 1, "exterior_visibility": 1}
    ab, _ = placement_field(
        engine, "exterior_visibility", R, blend=["path_activity", "exterior_visibility"], influence=equal
    )  # repeats ignored
    assert np.allclose(ab, (a + b) / 2)  # floor mask is 0/1, so (a·m + b·m) / 2 = mean(a, b)·m
    with pytest.raises(ValueError):
        placement_field(engine, "exterior_visibility", R, blend=["no_such_layer"])


def test_blended_populate_reports_the_blended_value_and_keeps_the_first_layers_heading(engine):
    v, _ = placement_field(engine, "exterior_visibility", R, blend=["path_activity"])
    pts = populate(engine, "exterior_visibility", 10, R, seed=3, blend=["path_activity"]).placements
    assert pts
    for p in pts:
        assert p.value == pytest.approx(v[engine.grid.index(p.x, p.y)])
    assert pts != populate(engine, "exterior_visibility", 10, R, seed=3).placements
    if engine.facing("exterior_visibility", R) is not None:
        assert any(p.heading is not None for p in pts)


# --- every layer: Populate draws by the same rule from what the layer shows ---------------------
@pytest.mark.parametrize("layer", sorted(REGISTRY))
def test_each_layer_populates_by_its_values(engine, layer):
    """Small N (bodies rarely crowd): no off-floor or overlapping placements, and the mean
    placed value matches sampling by max(v, FLOOR_VALUE) ** TOLERANCE on the body-fit floor."""
    w, _ = placement_field(engine, layer, R)
    fits = engine.ctx.floor_mask(R)
    s = sampling_weights(w, fits)
    expected = float((w * s).sum() / s.sum())
    vals = []
    for s in range(30):
        pts = populate(engine, layer, 6, R, seed=s).placements
        for p in pts:
            iy, ix = engine.grid.index(p.x, p.y)
            assert fits[iy, ix]
            vals.append(p.value)
        for a, b in combinations(pts, 2):
            assert np.hypot(a.x - b.x, a.y - b.y) >= 2 * R - 1e-6
    assert abs(np.mean(vals) / expected - 1) < 0.1, (np.mean(vals), expected)
    if engine.facing(layer, R) is None:  # only Exterior Visibility gives headings
        assert all(p.heading is None for p in pts)
    else:  # facing where the layer sees something; on its base floor (no view, entrance hidden) none
        base = getattr(engine.layer_params[layer], "base", 0.0)
        assert all(p.heading is not None for p in pts if p.value > base + 1e-6)


def test_blended_populate_samples_the_mean_of_the_shown_layers(engine):
    """With layers blended, Populate samples their plain mean (ADR 0026), not their product."""
    from kinematic_entourage.field.compose import combine

    names = ("path_activity", "exterior_visibility")
    v, _ = placement_field(engine, "path_activity", R, blend=list(names[1:]), influence=dict.fromkeys(names, 1.0))
    want = combine({k: engine.layer(k, R) for k in names}) * engine.ctx.floor_mask(R)
    np.testing.assert_allclose(
        want, np.mean([engine.layer(k, R) for k in names], 0) * engine.ctx.floor_mask(R), atol=1e-6
    )
    np.testing.assert_allclose(v, want, atol=1e-6)


def test_influence_weights_the_mean_and_picks_the_heading_layer(engine):
    """Influence sliders (ADR 0045): the field is the influence-weighted mean; headings come from the most
    influential layer with a facing field, none once its influence is 0."""
    raw = {k: engine.layer(k, R) for k in ("path_activity", "exterior_visibility")}
    v, _ = placement_field(engine, "path_activity", R, blend=["exterior_visibility"], influence={"path_activity": 0.25})
    np.testing.assert_allclose(  # Exterior Visibility at its default 0.75 (ADR 0051)
        v, (0.25 * raw["path_activity"] + 0.75 * raw["exterior_visibility"]) * engine.ctx.floor_mask(R), atol=1e-6
    )
    if engine.facing("exterior_visibility", R) is None:
        return
    pts = populate(engine, "path_activity", 10, R, seed=3, blend=["exterior_visibility"]).placements
    assert any(p.heading is not None for p in pts)
    pts = populate(
        engine, "path_activity", 10, R, seed=3, blend=["exterior_visibility"], influence={"exterior_visibility": 0}
    ).placements
    assert all(p.heading is None for p in pts)


def test_exterior_visibility_defaults_to_three_quarter_influence(engine):
    """A layer left out of `influence` has its default (ADR 0051): Path Activity 1, Exterior Visibility 0.75."""
    assert {k: ld.influence for k, ld in REGISTRY.items()} == {"path_activity": 1.0, "exterior_visibility": 0.75}
    assert layer_influence(["path_activity", "exterior_visibility"], {"path_activity": 0.5}) == {
        "path_activity": 0.5,
        "exterior_visibility": 0.75,
    }
    raw = {k: engine.layer(k, R) for k in ("path_activity", "exterior_visibility")}
    v, _ = placement_field(engine, "path_activity", R, blend=["exterior_visibility"])
    np.testing.assert_allclose(
        v, (raw["path_activity"] + 0.75 * raw["exterior_visibility"]) / 1.75 * engine.ctx.floor_mask(R), atol=1e-6
    )

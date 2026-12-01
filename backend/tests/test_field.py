"""Field invariants and analytic expectations on controlled fixtures."""

from __future__ import annotations

import numpy as np
import pytest
from shapely import affinity
from shapely.geometry import shape
from shapely.ops import unary_union

from kinematic_entourage.field.compose import FieldEngine, Profile
from kinematic_entourage.model import SEAT_CATEGORIES, PlanModel, to_geojson
from kinematic_entourage.synthetic.specs import ALL_SPECS, derived_rooms

from .conftest import swiss_files

# m2: a synthetic plan with more floor than this (the demo's hospital ward, ADR 0130) is checked on a 0.25 m grid
# instead of 0.1 m: the invariants hold at any resolution, and at 0.1 m its profiles took ~50 s
LARGE_PLAN = 1000.0

# Composition probes: no activity profiles ship (ADR 0015), so these exercise the machinery a profile
# can use (weights, a gate, a wider body, seat placement). They are test fixtures, not activities.
PROBES = {
    "gated": Profile(
        name="gated", weights={"exterior_visibility": 0.4, "path_activity": 0.15}, gate=["exterior_visibility"]
    ),
    "views": Profile(
        name="views", weights={"path_activity": 0.3, "exterior_visibility": 0.5}, gate=["exterior_visibility"]
    ),
    "wide": Profile(
        name="wide",
        body_radius=0.40,
        weights={"path_activity": 0.6, "exterior_visibility": 0.6},
        gate=["exterior_visibility"],
    ),
    "seat": Profile(name="seat", placement="seat", body_radius=0.0),
}


def test_no_activity_profiles_ship(profiles):
    assert set(profiles) == {"baseline_path_activity", "baseline_uniform"}


@pytest.mark.parametrize("name", list(ALL_SPECS))
def test_invariants_all_profiles(engine_for, profiles, name):
    large = sum(r.area for r in derived_rooms(ALL_SPECS[name]).values()) > LARGE_PLAN
    eng = engine_for(name, 0.25 if large else 0.1)
    for p in [*profiles.values(), *PROBES.values()]:
        r = eng.compute(p)
        s = r.suitability
        assert s.dtype == np.float32 and np.isfinite(s).all()
        assert s.min() >= 0 and s.max() <= 1 + 1e-6
        assert (s[~r.mask] == 0).all(), f"{p.name}: mass outside mask"
        if p.placement == "floor":
            assert not (r.mask & eng.ctx.obst_r).any(), f"{p.name}: mask overlaps obstacles"
            assert not (r.mask & eng.ctx.wall_r).any(), f"{p.name}: mask overlaps walls"
            # every masked cell keeps at least body_radius from obstacles
            assert (eng.ctx.edt_free[r.mask] >= p.body_radius - 1e-6).all()
        for k, v in r.layers.items():
            assert v.shape == eng.grid.shape and np.isfinite(v).all() and v.min() >= 0 and v.max() <= 1 + 1e-6, k


def test_deterministic(synth_plans):
    plan = synth_plans["apartment"]
    a = FieldEngine(plan, res=0.1).compute(PROBES["views"])
    b = FieldEngine(PlanModel.model_validate_json(plan.to_json()), res=0.1).compute(PROBES["views"])
    assert a.digest() == b.digest()


def test_corridor_path_activity_peaks_on_centre_line(engine_for, profiles):
    eng = engine_for("corridor")
    circ = eng.compute(profiles["baseline_path_activity"]).suitability
    g = eng.grid
    _, ys = g.centers()
    centre_y = 0.9
    # cross sections away from the doors
    for x in np.arange(2.0, 10.01, 1.0):
        ix = int((x - g.x0) / g.res)
        col = circ[:, ix]
        # the centre line is at the peak (a saturated corridor may be white across its width)
        on_centre = np.abs(ys[:, ix] - centre_y) <= 0.15 + 1e-9
        assert col[on_centre].max() >= col.max() - 1e-6, (x, ys[int(np.argmax(col)), ix])


def test_seat_placement_mass_is_on_seats(engine_for):
    eng = engine_for("furnished_room")
    r = eng.compute(PROBES["seat"])
    lv = eng.level
    seats = eng.grid.rasterize(unary_union([shape(o.geometry) for o in lv.obstacles if o.category in SEAT_CATEGORIES]))
    assert r.suitability.sum() > 0
    assert r.suitability[~seats].sum() == 0


def test_wider_body_mask_is_subset_of_adult_mask(engine_for):
    eng = engine_for("clinic_waiting")
    wc = eng.compute(PROBES["wide"]).mask
    st = eng.compute(PROBES["gated"]).mask
    assert wc.sum() < st.sum()
    assert not (wc & ~st).any()


def test_masks_require_reachability_from_a_door(engine_for):
    """Apartment: the kitchen table blocks a 0.40 m body radius (0.46 m gap) entering via the kitchen door."""
    eng = engine_for("apartment")
    rooms = {s.name: eng.grid.rasterize(shape(s.geometry)) for s in eng.level.spaces}
    wc = eng.compute(PROBES["wide"]).mask
    assert (wc & rooms["Kitchen"]).any()
    assert not (wc & rooms["Living Room"]).any() and not (wc & rooms["Bedroom 1"]).any()
    st = eng.compute(PROBES["gated"]).mask
    assert all((st & m).any() for m in rooms.values()), "an adult body reaches every room"
    assert eng.ctx.local_floor_mask(0.4).sum() > wc.sum()


def test_gate_zeroes_suitability_where_the_gate_layer_is_zero(engine_for):
    eng = engine_for("clinic_waiting")
    r = eng.compute(PROBES["views"])
    assert (r.suitability[r.layers["exterior_visibility"] == 0] == 0).all()
    assert r.suitability.max() == 1.0


def _rotate_plan(plan: PlanModel, deg: float) -> PlanModel:
    data = plan.model_copy(deep=True)
    lv = data.levels[0]
    for coll in (lv.spaces, lv.walls, lv.openings, lv.obstacles):
        for el in coll:
            el.geometry = to_geojson(affinity.rotate(shape(el.geometry), deg, origin=(0, 0)), ndigits=6)
    return data


@pytest.mark.parametrize("profile", ["baseline_path_activity", "gated", "views"])
def test_rotation_stability(synth_plans, profiles, profile):
    """Rotating the plan by 30 deg should rotate the field (up to rasterisation effects)."""
    plan = synth_plans["apartment"]
    prof = profiles.get(profile) or PROBES[profile]
    # 0.05 m (about the workbench's 2"): door gaps are only a few cells deep, so coarser grids
    # measure rasterisation rather than the field
    a = FieldEngine(plan, res=0.05).compute(prof)
    rot = _rotate_plan(plan, 30)
    b = FieldEngine(rot, res=0.05).compute(prof)
    # sample b at rotated positions of a's masked cells
    X, Y = a.grid.centers()
    sel = a.mask
    t = np.deg2rad(30)
    xr = X[sel] * np.cos(t) - Y[sel] * np.sin(t)
    yr = X[sel] * np.sin(t) + Y[sel] * np.cos(t)
    ix = np.clip(((xr - b.grid.x0) / b.grid.res).astype(int), 0, b.grid.nx - 1)
    iy = np.clip(((yr - b.grid.y0) / b.grid.res).astype(int), 0, b.grid.ny - 1)
    va, vb = a.suitability[sel], b.suitability[iy, ix]
    both = b.mask[iy, ix]
    corr = np.corrcoef(va[both], vb[both])[0, 1]
    assert corr > 0.9, corr


def test_resolution_stability(synth_plans):
    plan = synth_plans["apartment"]
    # 2" (0.05 m, the workbench grid before ADR 0017) vs twice as coarse; at 0.2 m door gaps fall
    # below a cell
    fine = FieldEngine(plan, res=0.05).compute(PROBES["gated"])
    coarse = FieldEngine(plan, res=0.1).compute(PROBES["gated"])
    X, Y = coarse.grid.centers()
    sel = coarse.mask
    ix = ((X[sel] - fine.grid.x0) / fine.grid.res).astype(int)
    iy = ((Y[sel] - fine.grid.y0) / fine.grid.res).astype(int)
    vf = fine.suitability[iy, ix]
    ok = fine.mask[iy, ix]
    corr = np.corrcoef(coarse.suitability[sel][ok], vf[ok])[0, 1]
    assert corr > 0.85, corr


def test_one_inch_grid_agrees_with_two_inch(synth_plans):
    """The default 1" grid (ADR 0017) refines the 2" one: every layer, sampled at the 2" cell
    centres on floor both grids share, differs by a few hundredths on average."""
    from kinematic_entourage.field.compose import ADULT_BODY_RADIUS, DEFAULT_RES
    from kinematic_entourage.field.layers import REGISTRY

    plan = synth_plans["apartment"]
    fine, coarse = FieldEngine(plan, res=DEFAULT_RES), FieldEngine(plan, res=0.05)
    X, Y = coarse.grid.centers()
    ix = ((X - fine.grid.x0) / fine.grid.res).astype(int).clip(0, fine.grid.nx - 1)
    iy = ((Y - fine.grid.y0) / fine.grid.res).astype(int).clip(0, fine.grid.ny - 1)
    both = coarse.ctx.room_floor & fine.ctx.room_floor[iy, ix]
    for name in REGISTRY:
        a = coarse.layer(name, ADULT_BODY_RADIUS)[both]
        b = fine.layer(name, ADULT_BODY_RADIUS)[iy, ix][both]
        assert np.abs(a - b).mean() < 0.03, name


@pytest.mark.parametrize("path", swiss_files(limit=12), ids=lambda p: p.stem)
def test_swiss_fields_satisfy_invariants(path, profiles):
    eng = FieldEngine(PlanModel.load(path), res=0.1)
    for p in (profiles["baseline_path_activity"], PROBES["gated"], PROBES["seat"]):
        r = eng.compute(p)
        assert np.isfinite(r.suitability).all()
        assert (r.suitability[~r.mask] == 0).all()
    assert eng.compute(profiles["baseline_path_activity"]).suitability.max() > 0


def test_breakdown_reports_weighted_layers(engine_for):
    eng = engine_for("furnished_room")
    p = PROBES["gated"]
    r = eng.compute(p)
    b = r.breakdown(3.0, 2.0)
    assert set(b["layers"]) == set(p.weights) | set(p.gate)
    assert b["layers"]["exterior_visibility"]["gate"]
    assert 0 <= b["suitability"] <= 1


def test_thin_walls_survive_coarse_grids(engine_for):
    """Apartment: the 0.15 m bedroom|hall wall at x = 4 falls between 0.2 m cell centres."""
    eng = engine_for("apartment", res=0.2)
    iy, ix = eng.grid.index(4.0, 3.0)
    assert eng.ctx.wall_r[iy, ix - 1 : ix + 2].any()
    assert eng.ctx.edt_free[eng.grid.index(5.0, 4.0)] < 1.5, "hall width is bounded by the wall"


def test_combine_averages_every_layer_alike():
    """ADR 0026: a selection is the plain mean of its layers; no layer vetoes a spot."""
    from kinematic_entourage.field.compose import combine

    a, b, c = np.array([[1.0, 0.0]]), np.array([[0.0, 0.0]]), np.array([[0.5, 1.0]])
    np.testing.assert_allclose(combine({"path_activity": a, "exterior_visibility": b}), [[0.5, 0.0]])
    np.testing.assert_allclose(combine({"path_activity": a, "exterior_visibility": c}), [[0.75, 0.5]])
    np.testing.assert_allclose(combine({"exterior_visibility": c}), c)
    # influence weights the mean (ADR 0045): only the ratio matters; all 0 = no layer guides
    np.testing.assert_allclose(
        combine({"path_activity": a, "exterior_visibility": c}, {"exterior_visibility": 0.5}),
        [[(1 + 0.25) / 1.5, 1 / 3]],
        rtol=1e-6,
    )
    np.testing.assert_allclose(
        combine({"path_activity": a, "exterior_visibility": c}, {"path_activity": 0.2, "exterior_visibility": 0.2}),
        [[0.75, 0.5]],
    )
    np.testing.assert_allclose(combine({"path_activity": a, "exterior_visibility": c}, {"exterior_visibility": 0}), a)
    np.testing.assert_allclose(
        combine({"path_activity": a, "exterior_visibility": c}, {"path_activity": 0, "exterior_visibility": 0}),
        [[1, 1]],
    )
    with pytest.raises(ValueError):
        combine({"exterior_visibility": c}, {"exterior_visibility": -1})


def test_a_door_touching_no_room_is_ignored():
    """A door drawn away from every room (a neighbouring unit's door, or one outside the plan) is not
    walkable floor: no layer, route or display fill covers it, and validation says it is ignored. The
    grid still covers it, so the workbench can draw it (hatched)."""
    from shapely.geometry import box

    from kinematic_entourage.field.compose import ADULT_BODY_RADIUS
    from kinematic_entourage.model import Level, Opening, SourceInfo, Space
    from kinematic_entourage.server import walkable_floor, wall_fill
    from kinematic_entourage.validate import room_doors, validate, walkable_region

    used, stray = box(4, 1, 4.2, 1.9), box(5, 1, 5.2, 1.9)  # one on the room's edge, one 0.8 m away
    lv = Level(
        id="0",
        spaces=[Space(id="r", name="Room", geometry=to_geojson(box(0, 0, 4, 3)))],
        openings=[
            Opening(id="used", kind="door", geometry=to_geojson(used), width=0.9),
            Opening(id="stray", kind="door", geometry=to_geojson(stray), width=0.9),
        ],
    )
    plan = PlanModel(name="stray-door", source=SourceInfo(kind="synthetic"), levels=[lv])
    assert [o.id for o in room_doors(lv)] == ["used"]
    walk = walkable_region(lv)
    assert walk.contains(used.centroid) and not walk.intersects(stray)
    assert shape(walkable_floor(lv)).area == pytest.approx(12 + used.area, rel=1e-3)
    assert any("door stray touches no space: ignored" in str(i) for i in validate(plan))

    eng = FieldEngine(plan, res=0.05)
    cells = eng.grid.rasterize(stray)
    assert cells.any()  # on the canvas
    assert not (eng.ctx.room_floor & cells).any()
    assert eng.ctx.door_status(ADULT_BODY_RADIUS) == {"stray": "no room"}
    assert not np.isin(np.flatnonzero(cells), wall_fill(eng.ctx)[0]).any()
    for name in ("path_activity", "exterior_visibility"):
        assert not eng.layer(name, ADULT_BODY_RADIUS)[cells].any()

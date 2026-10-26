"""Each layer is a separate, documented, tunable unit."""

from __future__ import annotations

import dataclasses
from importlib import resources

import numpy as np
import pytest
import yaml

from kinematic_entourage.field.layers import REGISTRY, load_layer_params


def test_every_layer_is_documented():
    for name, ld in REGISTRY.items():
        assert ld.name == name and ld.label and ld.summary and ld.rationale
        assert len(ld.summary) <= 110, f"{name}: the workbench description should be one short sentence"
        for f in dataclasses.fields(ld.params):
            assert f.metadata.get("desc"), f"{name}.{f.name} lacks a description"
            label = f.metadata.get("label")
            assert label and "_" not in label and len(label) <= 30, f"{name}.{f.name} needs a plain label"


def test_layers_yaml_matches_registry():
    raw = yaml.safe_load(resources.files("kinematic_entourage.field").joinpath("layers.yaml").read_text())
    assert set(raw) == set(REGISTRY), "layers.yaml must have one block per registered layer"
    for name, block in raw.items():
        fields = {f.name for f in dataclasses.fields(REGISTRY[name].params)}
        assert set(block or {}) == fields, f"{name}: yaml keys {set(block or {})} != params {fields}"


def test_yaml_values_equal_documented_defaults():
    """layers.yaml currently restates the defaults; edits there are the tuning surface."""
    params = load_layer_params()
    for name, ld in REGISTRY.items():
        assert params[name] == ld.params(), name


def test_unknown_param_is_rejected():
    with pytest.raises(ValueError):
        load_layer_params(overrides={"path_activity": {"nope": 1}})


@pytest.mark.parametrize(
    "layer, override",
    [
        ("path_activity", {"spread": 0.1}),
        ("exterior_visibility", {"angle_high": 40.0}),
        ("exterior_visibility", {"angle_minimum": 10.0}),
    ],
)
def test_param_override_changes_only_that_layer(engine_for, profiles, layer, override):
    eng = engine_for("clinic_waiting")
    prof = profiles["baseline_uniform"]
    base = eng.compute(prof, all_layers=True)
    params = load_layer_params(overrides={layer: override})
    tuned = eng.compute(prof, layer_params=params, all_layers=True)
    for name in REGISTRY:
        same = np.array_equal(base.layers[name], tuned.layers[name])
        assert same == (name != layer), f"{name} {'unchanged' if same else 'changed'} when tuning {layer}"


@pytest.mark.parametrize("name", list(REGISTRY))
def test_each_layer_in_unit_range_on_its_own(engine_for, name):
    eng = engine_for("apartment")
    a = eng.layer(name, 0.25)
    assert a.dtype == np.float32 and a.shape == eng.grid.shape
    assert np.isfinite(a).all() and a.min() >= 0 and a.max() <= 1 + 1e-6


@pytest.mark.parametrize("name", ["path_activity", "exterior_visibility"])
def test_reason_layers_lift_no_reason_to_base(engine_for, name):
    """ADR 0021: a reason layer maps its measurement m onto base + (1 - base) * m on its floor, so floor
    with no reason reads `base` grey; walls stay 0 (default base 0 since reasons are averaged, ADR 0023, 0026)."""
    eng = engine_for("apartment")
    raw = eng.layer(name, 0.25, load_layer_params(overrides={name: {"base": 0.0}})[name])
    base = 0.5
    lifted = eng.layer(name, 0.25, load_layer_params(overrides={name: {"base": base}})[name])
    on = lifted > 0
    np.testing.assert_allclose(lifted[on], base + (1 - base) * raw[on], atol=1e-6)
    assert not lifted[~eng.ctx.free].any() and lifted[on].min() >= base - 1e-6

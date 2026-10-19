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
        for f in dataclasses.fields(ld.params):
            assert f.metadata.get("desc"), f"{name}.{f.name} lacks a description"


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
        assert params[name] == ld.default_params(), name


def test_unknown_param_is_rejected():
    with pytest.raises(ValueError):
        load_layer_params(overrides={"turning": {"nope": 1}})


@pytest.mark.parametrize(
    "layer, override",
    [
        ("clearance", {"saturation": 1.5}),
        ("circulation", {"spread": 0.1}),
        ("outlook", {"angle_high": 40.0}),
        ("outlook", {"angle_minimum": 10.0}),
        ("arrival", {"far_value": 0.0}),
        ("threshold", {"fade": 0.6}),
        ("turning", {"t_turn_value": 0.3}),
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
    a = eng.layer(name, 0.25, "")
    assert a.dtype == np.float32 and a.shape == eng.grid.shape
    assert np.isfinite(a).all() and a.min() >= 0 and a.max() <= 1 + 1e-6

"""Tunables shared by layers (`field/layers/`), the visual field (`field/vision.py`) and the Sense step's
measures (`sense/measures/`): how a parameter is declared, how overrides are applied to its dataclass, and
how the yaml files beside this module are read."""

from __future__ import annotations

import dataclasses
from importlib import resources
from pathlib import Path

import yaml


def param(
    default: float | int,
    desc: str,
    unit: str = "",
    lo: float | None = None,
    hi: float | None = None,
    step: float | None = None,
    *,
    label: str,
    advanced: bool = False,
):
    """Declare a tunable parameter with UI metadata: `label` is the plain name the workbench shows
    (it should need no description; `desc` is the hover text and the developer's note), `advanced`
    tucks it under the layer's Advanced section. Unit "share" is a 0-1 fraction shown as a percentage."""
    metadata = {"desc": desc, "label": label, "advanced": advanced, "unit": unit, "min": lo, "max": hi, "step": step}
    return dataclasses.field(default=default, metadata=metadata)


def make_params(params: type, overrides: dict | None, what: str):
    """`params`' defaults with `overrides` applied, each cast to its default's type; an unknown name is an
    error naming `what` (e.g. "layer path_activity")."""
    base = params()
    if not overrides:
        return base
    fields = dataclasses.fields(params)
    unknown = set(overrides) - {f.name for f in fields}
    if unknown:
        raise ValueError(f"{what}: unknown params {sorted(unknown)}; have {sorted(f.name for f in fields)}")
    typed = {f.name: type(f.default)(overrides[f.name]) for f in fields if f.name in overrides}
    return dataclasses.replace(base, **typed)


def read_yaml(name: str, path: str | Path | None = None) -> dict:
    """The yaml file `path`, or this package's `name` (layers.yaml, profiles.yaml, sense.yaml), parsed."""
    source = Path(path) if path else resources.files(__package__).joinpath(name)
    return yaml.safe_load(source.read_text(encoding="utf-8")) or {}

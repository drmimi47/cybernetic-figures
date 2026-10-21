"""Shared machinery for suitability layers.

A layer is one module in this package that exports `LAYER = LayerDef(...)`:

    Params   frozen dataclass of tunables; every field documented with `param(...)`
    compute  (ctx, radius, params) -> float32 array in [0, 1] on ctx.grid
    facing   optional (ctx, radius, params) -> float32 (ny, nx, 2): the direction a figure placed
             from this layer would face; vector length = confidence in [0, 1], 0 = no opinion
    lines    optional (ctx, radius, params, count, seed) -> polylines [[(x, y), ...], ...] in plan metres:
             the geometry the layer's values are computed from (its routes, its sight lines), for the
             workbench to draw over the heatmap (ADR 0052); display only, never a value

Defaults live in the dataclass; `field/layers.yaml` overrides them, and the web
workbench / API can override them per request. Nothing tunable is hard-coded in
`compute`.
"""

from __future__ import annotations

import dataclasses
from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

import numpy as np

if TYPE_CHECKING:
    from ..context import Context

LayerFn = Callable[["Context", float, Any], np.ndarray]
LinesFn = Callable[["Context", float, Any, int, int], list[list[tuple[float, float]]]]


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
    """Declare a tunable layer parameter with UI metadata: `label` is the plain name the workbench shows
    (it should need no description; `desc` is the hover text and the developer's note), `advanced`
    tucks it under the layer's Advanced section. Unit "share" is a 0-1 fraction shown as a percentage."""
    metadata = {"desc": desc, "label": label, "advanced": advanced, "unit": unit, "min": lo, "max": hi, "step": step}
    return dataclasses.field(default=default, metadata=metadata)


@dataclass(frozen=True)
class LayerDef:
    name: str
    label: str
    summary: str
    """What the layer shows, in one short plain sentence (the workbench's description)."""
    rationale: str
    """Why it matters for placing figures, with sources where applicable."""
    params: type
    compute: LayerFn
    facing: LayerFn | None = None
    influence: float = 1.0
    """Default influence (0-1): the layer's weight in Populate's mean and its opacity in the workbench
    until its slider is moved (ADR 0045, 0051)."""
    lines: LinesFn | None = None
    lines_label: str = ""
    """The workbench's name for the drawn lines (its toggle)."""
    lines_count: int = 0
    """How many to draw by default when the number is the viewer's choice (sampled trips); 0 = fixed."""

    def make_params(self, overrides: dict | None = None):
        base = self.params()
        if not overrides:
            return base
        fields = dataclasses.fields(self.params)
        unknown = set(overrides) - {f.name for f in fields}
        if unknown:
            raise ValueError(
                f"layer {self.name}: unknown params {sorted(unknown)}; have {sorted(f.name for f in fields)}"
            )
        typed = {f.name: type(f.default)(overrides[f.name]) for f in fields if f.name in overrides}
        return dataclasses.replace(base, **typed)

    def schema(self) -> dict:
        return {
            "name": self.name,
            "label": self.label,
            "summary": self.summary,
            "rationale": self.rationale,
            "has_facing": self.facing is not None,
            "influence": self.influence,
            "lines": None if self.lines is None else {"label": self.lines_label, "count": self.lines_count},
            "params": [
                {"name": f.name, "default": f.default, "type": type(f.default).__name__, **f.metadata}
                for f in dataclasses.fields(self.params)
            ],
        }


def ramp(x: np.ndarray, lo: float, hi: float) -> np.ndarray:
    """0 below lo, 1 above hi, linear in between."""
    if hi <= lo:
        return (x >= lo).astype(np.float32)
    return np.clip((x - lo) / (hi - lo), 0.0, 1.0)


def lift(v: np.ndarray, base: float, where: np.ndarray) -> np.ndarray:
    """Map a layer's measured 0-1 onto base-1 on `where` (0 elsewhere): with base > 0, floor with no reason
    reads `base` grey instead of black (ADR 0021; default 0 since layers are averaged, ADR 0023, 0026)."""
    return np.where(where, base + (1.0 - base) * v, 0.0).astype(np.float32)

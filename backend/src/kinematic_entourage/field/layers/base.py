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

from ..config import make_params, param

if TYPE_CHECKING:
    from ..context import Context

LayerFn = Callable[["Context", float, Any], np.ndarray]
LinesFn = Callable[["Context", float, Any, int, int], list[list[tuple[float, float]]]]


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
        return make_params(self.params, overrides, f"layer {self.name}")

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


__all__ = ["LayerDef", "LayerFn", "LinesFn", "lift", "param", "ramp"]

"""Shared machinery for suitability layers.

A layer is one module in this package that exports `LAYER = LayerDef(...)`:

    Params   frozen dataclass of tunables; every field documented with `param(...)`
    compute  (ctx, radius, activity, params) -> float32 array in [0, 1] on ctx.grid
    facing   optional (ctx, radius, activity, params) -> float32 (ny, nx, 2): the direction a figure
             placed from this layer would face; vector length = confidence in [0, 1], 0 = no opinion

Defaults live in the dataclass; `field/layers.yaml` overrides them, and the web
workbench / API can override them per request. Nothing tunable is hard-coded in
`compute`.
"""

from __future__ import annotations

import dataclasses
import math
from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

import numpy as np

if TYPE_CHECKING:
    from ..context import Context
    from ..grid import Grid


def param(default: float | int, desc: str, unit: str = "", lo: float | None = None, hi: float | None = None,
          step: float | None = None, *, label: str, advanced: bool = False):
    """Declare a tunable layer parameter with UI metadata: `label` is the plain name the workbench shows
    (it should need no description; `desc` is the hover text and the developer's note), `advanced`
    tucks it under the layer's Advanced section. Unit "share" is a 0-1 fraction shown as a percentage."""
    return dataclasses.field(default=default, metadata={"desc": desc, "label": label, "advanced": advanced,
                                                        "unit": unit, "min": lo, "max": hi, "step": step})


@dataclass(frozen=True)
class LayerDef:
    name: str
    label: str
    summary: str
    """What the layer shows, in one short plain sentence (the workbench's description)."""
    rationale: str
    """Why it matters for placing figures, with sources where applicable."""
    params: type
    compute: Callable[["Context", float, str, Any], np.ndarray]
    uses_activity: bool = False
    facing: Callable[["Context", float, str, Any], np.ndarray] | None = None

    def default_params(self):
        return self.params()

    def make_params(self, overrides: dict | None = None):
        base = self.params()
        if not overrides:
            return base
        names = {f.name for f in dataclasses.fields(self.params)}
        unknown = set(overrides) - names
        if unknown:
            raise ValueError(f"layer {self.name}: unknown params {sorted(unknown)}; have {sorted(names)}")
        typed = {}
        for f in dataclasses.fields(self.params):
            if f.name in overrides:
                typed[f.name] = type(f.default)(overrides[f.name])
        return dataclasses.replace(base, **typed)

    def schema(self) -> dict:
        return {
            "name": self.name,
            "label": self.label,
            "summary": self.summary,
            "rationale": self.rationale,
            "uses_activity": self.uses_activity,
            "has_facing": self.facing is not None,
            "params": [
                {"name": f.name, "default": f.default, "type": type(f.default).__name__, **f.metadata}
                for f in dataclasses.fields(self.params)
            ],
        }


@dataclass(frozen=True)
class NoParams:
    pass


# ---------------------------------------------------------------------------
# numeric helpers shared by layers
# ---------------------------------------------------------------------------


def ramp(x: np.ndarray, lo: float, hi: float) -> np.ndarray:
    """0 below lo, 1 above hi, linear in between."""
    if hi <= lo:
        return (x >= lo).astype(np.float32)
    return np.clip((x - lo) / (hi - lo), 0.0, 1.0)


def lift(v: np.ndarray, base: float, where: np.ndarray) -> np.ndarray:
    """Map a reason layer's measured 0-1 onto base-1 on `where` (0 elsewhere): with base > 0, no reason
    there reads `base` grey instead of black (ADR 0021; default 0 since shown layers are averaged, ADR 0023, 0026)."""
    return np.where(where, base + (1.0 - base) * v, 0.0).astype(np.float32)


def normalize(a: np.ndarray, within: np.ndarray | None = None) -> np.ndarray:
    """Scale so the maximum (inside `within`, if given) is 1."""
    ref = a[within] if within is not None and within.any() else a
    m = float(ref.max()) if ref.size else 0.0
    return (a / m).astype(np.float32) if m > 0 else np.zeros_like(a, dtype=np.float32)


def march_rays(see: np.ndarray, g: "Grid", oy: np.ndarray, ox: np.ndarray, n_rays: int, max_dist: float) -> np.ndarray:
    """Distance to the first non-`see` cell along n_rays directions from each origin.

    Origins are fractional cell indices. Returns (N, n_rays) distances in metres (max_dist if a
    ray never hits). Rays are dropped as soon as they hit, so cost follows what is actually seen.
    """
    ang = (np.arange(n_rays) + 0.5) * 2 * np.pi / n_rays
    step = g.res * 0.5
    n_steps = int(np.ceil(max_dist / step))
    n = len(oy)
    dist = np.full(n * n_rays, float(max_dist))
    idx = np.arange(n * n_rays)
    py, px = np.repeat(np.asarray(oy, float), n_rays), np.repeat(np.asarray(ox, float), n_rays)
    dy, dx = np.tile(np.sin(ang) * step / g.res, n), np.tile(np.cos(ang) * step / g.res, n)
    for k in range(1, n_steps + 1):
        iy, ix = np.floor(py + dy * k + 0.5).astype(int), np.floor(px + dx * k + 0.5).astype(int)
        inside = (iy >= 0) & (iy < g.ny) & (ix >= 0) & (ix < g.nx)
        ok = np.zeros(idx.size, bool)
        ok[inside] = see[iy[inside], ix[inside]]
        if not ok.all():
            dist[idx[~ok]] = k * step
            idx, py, px, dy, dx = idx[ok], py[ok], px[ok], dy[ok], dx[ok]
            if not idx.size:
                break
    return dist.reshape(n, n_rays)


def grid_diagonal(g: "Grid") -> float:
    return math.hypot(g.nx, g.ny) * g.res

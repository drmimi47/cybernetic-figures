"""Place N people where one heatmap layer, or several averaged, is high (ADR 0010, 0018, 0026).

No activities are inferred: a placement is a body centre, nothing more. Three parts, kept apart:

- `placement_field(engine, layer, radius, params, blend, blend_params, influence)`: the values. One
  layer's raster (float32 in [0, 1], absolute per-layer scale), or with `blend` that layer and the
  blended ones averaged, weighted by `influence` (`compose.combine`; a layer left out has its default
  `LayerDef.influence`, ADR 0026, 0045, 0051; the workbench sends every layer with its influence slider), on the floor a body of `radius` fits on
  and can reach (`Context.floor_mask`); walls, obstacles and unreachable rooms are 0.
- `sampling_weights(values, floor, tolerance, floor_value)`: P(cell) is proportional to
  max(value, FLOOR_VALUE) ** tolerance on that floor, 0 elsewhere (ADR 0016). No layer rules a spot
  out: black counts as FLOOR_VALUE grey, so it is rare but possible (later rigs may stand against
  walls or anywhere a layer reads 0). Tolerance 1 is proportional to the value; the default 1.5 favours
  the brighter floor (ADR 0051; 2 in ADR 0047, 1 since ADR 0021, and 2 before that, ADR 0016), higher keeps
  people on the brightest floor.
- `place(weights, grid, n, min_dist, seed)`: the sampler. Weighted random sequential
  placement of hard discs: each body centre is drawn from the cells still free with
  probability proportional to the weight, then every cell closer than `min_dist` to it is
  removed. Power weights are scale-invariant, so the layer's own meaning is preserved
  and no re-normalisation is needed.

Each draw is exact for that conditional distribution: a cell is proposed from the cumulative
weights (binary search) and accepted only if still free (rejection sampling); after a run of
rejections the cumulative weights are rebuilt over the free cells only.

Sequential placement can jam before n even when a denser arrangement exists (random sequential
adsorption of discs jams near 55% coverage, hexagonal packing reaches 91%), so a short run is
retried with independent streams derived from the seed and the best run is kept; whatever is
still missing is reported, never silently dropped.

Facing: from the most influential layer that publishes a facing field (`LayerDef.facing`, e.g. exterior_visibility
toward the view; on a tie the first), each placement carries its heading and the field's confidence there.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field, replace

import numpy as np

from ..field.compose import FieldEngine, combine
from ..field.grid import Grid
from ..field.layers import REGISTRY

# independent runs tried when sequential placement jams short of n
ATTEMPTS = 5
# consecutive rejected proposals before the cumulative weights are rebuilt over free cells
REBUILD_AFTER = 32
# sampling weight = max(layer value, FLOOR_VALUE) ** TOLERANCE (ADR 0016, 0021, 0047, 0051):
# TOLERANCE 1 = proportional, 1.5 (default) favours brighter floor, higher = brightest floor only; FLOOR_VALUE =
# the grey a black spot counts as, so at the defaults black is about 1/89 as likely as white and mid grey 1/2.8
TOLERANCE = 1.5
FLOOR_VALUE = 0.05


@dataclass(frozen=True)
class Placement:
    x: float
    y: float
    value: float
    """The placement field's value at the body centre (the combined value when layers are blended; not
    the sampling weight)."""
    heading: float | None = None
    """Facing direction, radians counter-clockwise from +x (None if the layer has no facing field
    or no opinion at this cell)."""
    facing_confidence: float = 0.0

    def to_dict(self) -> dict:
        d = {"x": round(self.x, 4), "y": round(self.y, 4), "value": round(self.value, 4)}
        if self.heading is not None:
            d["heading"] = round(self.heading, 4)
            d["facing_confidence"] = round(self.facing_confidence, 4)
        return d


@dataclass
class PlacementResult:
    placements: list[Placement]
    requested: int
    warnings: list[str] = field(default_factory=list)


def placement_field(
    engine: FieldEngine,
    layer: str,
    radius: float,
    params=None,
    blend: Sequence[str] = (),
    blend_params: Mapping | None = None,
    influence: Mapping[str, float] | None = None,
) -> tuple[np.ndarray, list[str]]:
    """One layer's values, or it and the `blend` layers averaged, weighted by `influence` (0-1 per layer,
    missing = the layer's default, `layer_influence`; `compose.combine`, ADR 0026, 0045), on the floor where a body of `radius` fits and is
    reachable, 0 elsewhere. `blend_params` maps a blended layer to its params.

    Non-finite and negative values are treated as 0, each with a warning.
    """
    params_of = {**(blend_params or {}), layer: params}
    values, warnings = {}, []
    for name in _layer_names(layer, blend):
        values[name], more = _layer_values(engine, name, radius, params_of.get(name))
        warnings += more
    return combine(values, layer_influence(list(values), influence)) * engine.ctx.floor_mask(radius), warnings


def layer_influence(names: Sequence[str], influence: Mapping[str, float] | None = None) -> dict[str, float]:
    """Each layer's influence: the given one, else the layer's default (`LayerDef.influence`, ADR 0051)."""
    return {k: float((influence or {}).get(k, REGISTRY[k].influence)) for k in names}


def _layer_names(layer: str, blend: Sequence[str]) -> list[str]:
    """`layer`, then the blended layers in order, each once."""
    return list(dict.fromkeys([layer, *blend]))


def _layer_values(engine: FieldEngine, layer: str, radius: float, params) -> tuple[np.ndarray, list[str]]:
    """A layer's raster with non-finite and negative cells set to 0 (each reported)."""
    if layer not in REGISTRY:
        raise ValueError(f"unknown layer {layer!r}; have {sorted(REGISTRY)}")
    raw = np.asarray(engine.layer(layer, radius, params), dtype=np.float64)
    warnings = []
    bad = ~np.isfinite(raw)
    if bad.any():
        warnings.append(f"{layer}: {int(bad.sum())} non-finite cells treated as 0")
    neg = np.isfinite(raw) & (raw < 0)
    if neg.any():
        warnings.append(f"{layer}: {int(neg.sum())} negative cells treated as 0")
    return np.where(bad | neg, 0.0, raw), warnings


def sampling_weights(
    values: np.ndarray, floor: np.ndarray, tolerance: float = TOLERANCE, floor_value: float = FLOOR_VALUE
) -> np.ndarray:
    """max(value, floor_value) ** tolerance on `floor` (where a body fits), 0 elsewhere: every spot a body
    fits on stays possible, black included (tolerance 0 = every spot equally)."""
    if tolerance < 0:
        raise ValueError("tolerance must be >= 0")
    if not 0 < floor_value <= 1:
        raise ValueError("floor_value must be in (0, 1]")
    v = np.asarray(values, dtype=np.float64)
    return np.where(floor, np.maximum(v, floor_value) ** tolerance, 0.0)


def disc_stencil(min_dist: float, res: float) -> np.ndarray:
    """Cells (relative to a centre cell) closer than min_dist; always the centre itself."""
    k = int(np.ceil(min_dist / res))
    dy, dx = np.mgrid[-k : k + 1, -k : k + 1]
    st = np.hypot(dy, dx) * res < min_dist - 1e-9
    st[k, k] = True
    return st


def _run(w: np.ndarray, n: int, stencil: np.ndarray, rng: np.random.Generator) -> list[int]:
    """One weighted random sequential placement; returns flat cell indices (may be < n)."""
    ny, nx = w.shape
    k = stencil.shape[0] // 2
    flat = w.ravel()
    free2 = w > 0
    free = free2.ravel()  # a view: clearing free2 clears free
    cdf = np.cumsum(flat)
    out: list[int] = []
    misses = 0
    while len(out) < n:
        total = cdf[-1]
        if total <= 0:
            break
        i = min(int(np.searchsorted(cdf, rng.random() * total, side="right")), flat.size - 1)
        if not free[i]:
            misses += 1
            if misses >= REBUILD_AFTER:
                cdf = np.cumsum(flat * free)
                misses = 0
            continue
        out.append(i)
        misses = 0
        iy, ix = divmod(i, nx)
        y0, y1, x0, x1 = max(iy - k, 0), min(iy + k + 1, ny), max(ix - k, 0), min(ix + k + 1, nx)
        free2[y0:y1, x0:x1] &= ~stencil[y0 - iy + k : y1 - iy + k, x0 - ix + k : x1 - ix + k]
    return out


def place(
    weights: np.ndarray, grid: Grid, n: int, min_dist: float, seed: int | None = None, values: np.ndarray | None = None
) -> tuple[list[Placement], list[str]]:
    """Up to n body centres drawn with probability proportional to `weights` (>= 0, 0 = invalid),
    no two closer than `min_dist`. Deterministic for a given seed. Each placement reports
    `values` at its cell (default: the weight)."""
    if n < 0:
        raise ValueError("n must be >= 0")
    w = np.asarray(weights, dtype=np.float64)
    if w.shape != grid.shape:
        raise ValueError(f"weights shape {w.shape} != grid {grid.shape}")
    if not np.isfinite(w).all() or (w < 0).any():
        raise ValueError("weights must be finite and >= 0 (use placement_field to sanitise a layer)")
    if n == 0:
        return [], []
    valid = int((w > 0).sum())
    if valid == 0:
        return [], ["the placement field is 0 on all valid floor; nothing to place"]
    warnings = []
    if n > valid:
        warnings.append(f"{n} requested but only {valid} valid cells exist")
    stencil = disc_stencil(min_dist, grid.res)
    best: list[int] = []
    for stream in np.random.SeedSequence(seed).spawn(ATTEMPTS):
        cells = _run(w, n, stencil, np.random.default_rng(stream))
        if len(cells) > len(best):
            best = cells
        if len(best) >= n:
            break
    if len(best) < n:
        warnings.append(
            f"only {len(best)} of {n} fit without overlap (best of {ATTEMPTS} random sequential "
            f"runs at {min_dist:.3f} m spacing; a denser arrangement may exist)"
        )
    X, Y = grid.centers()
    val = w if values is None else np.asarray(values)
    pts = [Placement(float(X.flat[i]), float(Y.flat[i]), float(val.flat[i])) for i in best]
    return pts, warnings


def populate(
    engine: FieldEngine,
    layer: str,
    n: int,
    radius: float,
    *,
    seed: int | None = None,
    params=None,
    tolerance: float = TOLERANCE,
    blend: Sequence[str] = (),
    blend_params: Mapping | None = None,
    influence: Mapping[str, float] | None = None,
) -> PlacementResult:
    """Place up to n non-overlapping bodies of `radius` from one layer, or from its mean with the
    `blend` layers weighted by `influence` (bodies may touch, not overlap), with probability proportional
    to max(value, FLOOR_VALUE) ** `tolerance`. Headings come from the facing field of the most
    influential layer that has one (none from a layer at influence 0)."""
    if radius < 0:
        raise ValueError("radius must be >= 0")
    v, warnings = placement_field(engine, layer, radius, params, blend, blend_params, influence)
    w = sampling_weights(v, engine.ctx.floor_mask(radius), tolerance)
    pts, more = place(w, engine.grid, n, 2 * radius, seed, values=v)
    names = _layer_names(layer, blend)
    face = _facing(engine, radius, names, {**(blend_params or {}), layer: params}, layer_influence(names, influence))
    if face is not None:
        pts = [with_heading(pt, face, engine.grid) for pt in pts]
    return PlacementResult(pts, n, warnings + more)


def _facing(engine: FieldEngine, radius: float, names: list[str], params_of: Mapping, influence: Mapping[str, float]):
    """The facing field of the most influential layer that has one (on a tie the first), or None."""
    for name in sorted(names, key=lambda k: -influence[k]):  # stable: ties keep their order
        if influence[name] <= 0:
            return None
        face = engine.facing(name, radius, params_of.get(name))
        if face is not None:
            return face
    return None


def with_heading(pt: Placement, face: np.ndarray, grid: Grid) -> Placement:
    """The placement with the facing field's direction and confidence at its cell."""
    fx, fy = (float(v) for v in face[grid.index(pt.x, pt.y)])
    conf = math.hypot(fx, fy)
    if conf <= 1e-6:
        return pt
    return replace(pt, heading=math.atan2(fy, fx), facing_confidence=min(conf, 1.0))

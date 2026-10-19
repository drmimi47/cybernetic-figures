"""Entrance sightline: where a person sees someone come in (ADR 0013).

Sources are the entrances found from geometry (`ctx.entrances`, field/entrances.py: doors with
plan floor on one side and nothing drawn on the other), not the source's exterior flags. For each
cell and entrance, the value is the share of the entrance's width in clear sight, each visible
piece discounted by its distance:

    1 up to `near`, falling linearly to `far_value` at `far` and beyond

with near / far from Hall's proxemic distances (1966): within social distance (up to 12 ft,
3.66 m) an arrival can be greeted; at the end of public distance's close phase (25 ft, 7.62 m)
they are only seen. The best entrance counts. Sight is at eye height (field/sight.py);
interior doors are closed for sight unless `doors_open` > 0.

Facing: toward the visible part of that entrance, with length = value.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from shapely.geometry import shape

from ...geometry import centre_line
from .. import sight
from .base import LayerDef, param, ramp


@dataclass(frozen=True)
class Params:
    eye_height: float = param(1.55, "Eye height of the sight lines: walls and obstacles at or above it block the view of the entrance (adult 50th percentile)", "m", 0.8, 2.0, 0.05)
    doors_open: float = param(0.0, "Share of interior doors standing open for sight (0 = all closed)", "", 0.0, 1.0, 0.05)
    open_edge: float = param(0.47, "Shortest stretch of plan edge open to the outside that makes floor open-air (one shoulder breadth, 2 x 9 1/4\"); shorter slits are drawing gaps", "m", 0.05, 3.0, 0.01)
    near: float = param(3.66, "Distance up to which a visible entrance counts fully (Hall 1966: end of social distance, 12 ft)", "m", 0.0, 20.0, 0.1)
    far: float = param(7.62, "Distance at which the value reaches far_value (Hall 1966: end of public distance close phase, 25 ft)", "m", 0.5, 40.0, 0.1)
    far_value: float = param(0.25, "Share of the value kept at and beyond `far`", "", 0.0, 1.0, 0.05)
    sample_spacing: float = param(0.1, "Length of the pieces each entrance is split into", "m", 0.02, 0.5, 0.01)
    rays: int = param(720, "Sight rays cast from each piece", "", 90, 2880, 90)


def _one(ctx, p: Params, open_doors: frozenset) -> tuple[np.ndarray, np.ndarray]:
    g = ctx.grid
    entrances = frozenset(e.door.id for e in ctx.entrances)
    see = sight.sight_mask(ctx, p.eye_height, p.open_edge, open_doors | entrances)
    best = np.zeros(g.shape)
    best_vec = np.zeros(g.shape + (2,))
    for e in ctx.entrances:
        cl = centre_line(shape(e.door.geometry))
        if cl is None:
            continue
        a, b, q = sight._segments(cl[0], p.sample_spacing)
        w = np.hypot(*(b - a).T)
        val = np.zeros(g.shape)
        vec = np.zeros(g.shape + (2,))
        for j, (sl, vis, dy, dx, r) in enumerate(sight.visibility(ctx, see, q, int(p.rays))):
            c = vis * w[j] * (1.0 - (1.0 - p.far_value) * ramp(r, p.near, p.far))
            rr = np.maximum(r, 1e-9)
            val[sl] += c
            vec[sl + (0,)] -= c * dx / rr
            vec[sl + (1,)] -= c * dy / rr
        val /= max(w.sum(), 1e-9)
        vec /= max(w.sum(), 1e-9)
        better = val > best
        best = np.where(better, val, best)
        best_vec = np.where(better[..., None], vec, best_vec)
    return best, best_vec


def measure(ctx, p: Params) -> tuple[np.ndarray, np.ndarray]:
    """(value, facing); cached on the context."""
    def build():
        entrances = {e.door.id for e in ctx.entrances}
        interior = frozenset(d.id for d in ctx.doors if d.id not in entrances)
        value = np.zeros(ctx.grid.shape)
        facing = np.zeros(ctx.grid.shape + (2,))
        for share, open_doors in ((1.0 - p.doors_open, frozenset()), (p.doors_open, interior)):
            if share <= 0:
                continue
            v, vec = _one(ctx, p, open_doors)
            norm = np.hypot(vec[..., 0], vec[..., 1])
            value += share * v
            facing += share * (vec / np.maximum(norm, 1e-12)[..., None]) * v[..., None]
        free = ctx.free
        return (np.clip(value, 0, 1) * free).astype(np.float32), (facing * free[..., None]).astype(np.float32)

    return sight._memo(ctx, ("arrival", p), build)


def compute(ctx, radius: float, activity: str, p: Params) -> np.ndarray:
    return measure(ctx, p)[0]


def facing(ctx, radius: float, activity: str, p: Params) -> np.ndarray:
    return measure(ctx, p)[1]


LAYER = LayerDef(
    name="arrival",
    label="Entrance sightline",
    summary="How much of an entrance a person sees: the visible share of its width, full within 12 ft "
    "(3.66 m), fading to 1/4 at 25 ft (7.62 m). The best entrance counts.",
    rationale="People orient toward arrivals (slide 14). Entrances are detected from geometry, not flags; "
    "distances follow Hall's proxemics (greeting vs merely seeing). Same eye-height sight as View out. "
    "Placed figures face the entrance (ADR 0013).",
    params=Params,
    compute=compute,
    facing=facing,
)

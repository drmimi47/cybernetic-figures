"""The ways a figure might walk (ADR 0151, 0152): routes from where a perceptant stands to destinations the
designer names, and a walk along one, for the plan to draw.

The designer names where the walks go (what-if destinations: nothing is inferred about why the figure walks
there, ADR 0015). Each route is the shortest walk on the floor where the body fits (`Context.floor_mask`, the
Move tool's and Populate's rule), round the drawing's furniture and the other figures standing there, kept
`clearance` off them where there is room, then smoothed (`route`). The walk along one is its samples every
`step` m, each facing the route `ahead` m on (`walk`): what the plan draws a figure walking it from.

Nothing here is seen or measured: who sees a route is the vision model's (field/vision.py: a watcher's field of
view on the plan). Information lost: the figure walks the shortest way at one pace; the other figures stand
still. Tunables live in `field/walk.yaml`.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from scipy import ndimage
from shapely.geometry import LineString, Point, shape
from shapely.ops import unary_union

from ..field.config import make_params, param, read_yaml
from ..field.layers.path_activity import _cell, descent, trace, travel_cost
from ..geometry import polygons_of


@dataclass(frozen=True)
class WalkParams:
    ahead: float = param(
        1.0, "A figure walking faces the route this far ahead, so it turns into a bend before reaching it "
        "(anticipatory head turns, Grasso et al. 1998)", "m", 0.0, 3.0, 0.1, label="Faces ahead",
    )  # fmt: skip
    clearance: float = param(
        0.15, "Room a route keeps off walls, furniture and other figures beyond the body's own half-width, "
        "where there is room for it (none in a door)", "m", 0.0, 0.5, 0.05, label="Route clearance",
    )  # fmt: skip
    smooth: float = param(
        0.8, "A route traced on the grid is smoothed over this length, as a walker rounds a corner", "m",
        0.0, 2.0, 0.1, label="Smoothing", advanced=True,
    )  # fmt: skip
    step: float = param(
        0.25, "Between the walk's samples along the route: about a third of a step", "m", 0.1, 1.0, 0.05,
        label="Sample step", advanced=True,
    )  # fmt: skip


def load_walk_params(path: str | Path | None = None, overrides: dict | None = None) -> WalkParams:
    """WalkParams: dataclass defaults <- walk.yaml <- overrides."""
    raw = read_yaml("walk.yaml", path)
    return make_params(WalkParams, {**raw, **(overrides or {})}, "walk")


@dataclass(frozen=True)
class Body:
    """A figure standing on the plan: its centre (m) and body radius (m)."""

    x: float
    y: float
    r: float


# --- routes -------------------------------------------------------------------------------------
def passable(ctx, radius: float, furniture: list, others: list[Body]) -> np.ndarray:
    """Cells a body of `radius` may stand on: where it fits clear of walls and is reachable
    (`Context.floor_mask`), clear of `furniture` (polygons) and of the `others`' bodies."""
    g = ctx.grid
    keep_off = [f.buffer(radius) for f in furniture] + [Point(b.x, b.y).buffer(b.r + radius) for b in others]
    blocked = g.rasterize(unary_union(keep_off)) if keep_off else np.zeros(g.shape, bool)
    return ctx.floor_mask(radius) & ~blocked


def route(ctx, free: np.ndarray, start, goal, p: WalkParams) -> list[tuple[float, float]] | None:
    """The shortest walk from `start` to `goal` (plan m) over `free`, kept `clearance` off its edges where
    there is room (walking slows toward them), smoothed over `smooth`; None when the goal is out of reach."""
    g = ctx.grid
    a = ctx.nearest_cell(free, *start, max_dist=1.0)
    b = ctx.nearest_cell(free, *goal, max_dist=1.0)

    def far(cell, q) -> bool:  # a point off the grid is clipped onto its edge: no cell near it
        return math.hypot(g.x0 + (cell[1] + 0.5) * g.res - q[0], g.y0 + (cell[0] + 0.5) * g.res - q[1]) > 1.0

    if a is None or b is None or far(a, start) or far(b, goal):
        return None
    room = ndimage.distance_transform_edt(free) * g.res - g.res / 2
    speed = np.clip(room / max(p.clearance, g.res), 0.1, 1.0) if p.clearance > 0 else np.ones(g.shape)
    source = np.zeros(g.shape, bool)
    source[b] = True
    cost = travel_cost(free, speed, source, g.res)
    if not np.isfinite(cost[a]):
        return None
    angle, receiver = descent(cost, g.res)
    path = trace(cost, angle, receiver, (float(a[0]), float(a[1])))
    if cost.flat[_cell(path[-1][0]) * g.nx + _cell(path[-1][1])] != 0:
        return None
    pts = [tuple(start)] + [(g.x0 + (x + 0.5) * g.res, g.y0 + (y + 0.5) * g.res) for y, x in path] + [tuple(goal)]
    return smoothed(np.asarray(pts, float), p.smooth)


def smoothed(pts: np.ndarray, length: float) -> list[tuple[float, float]]:
    """A polyline resampled every 5 cm and averaged over `length` m (its ends kept), less points that move it
    under a centimetre."""
    line = LineString(pts)
    n = max(2, int(line.length / 0.05) + 1)
    q = np.array([line.interpolate(t).coords[0] for t in np.linspace(0, line.length, n)])
    k = int(length / 0.05) // 2
    if k > 0 and len(q) > 2 * k + 1:
        pad = np.vstack([np.repeat(q[:1], k, 0), q, np.repeat(q[-1:], k, 0)])
        kernel = np.ones(2 * k + 1) / (2 * k + 1)
        q = np.column_stack([np.convolve(pad[:, i], kernel, mode="valid") for i in (0, 1)])
        q[0], q[-1] = pts[0], pts[-1]
    out = LineString(q).simplify(0.01)
    return [(round(x, 3), round(y, 3)) for x, y in out.coords]


# --- the walk -----------------------------------------------------------------------------------
def samples(line: LineString, p: WalkParams) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """The walk's samples every `step` along `line`: their places (n, 2), how far along (m), and the heading
    each faces (radians: toward the route `ahead` m on, the last one's kept at the end)."""
    s = np.arange(0.0, line.length + 1e-9, p.step)
    if s[-1] < line.length - 1e-6:
        s = np.r_[s, line.length]
    at = np.array([line.interpolate(t).coords[0] for t in s])
    on = np.array([line.interpolate(min(t + max(p.ahead, 0.05), line.length)).coords[0] for t in s])
    d = on - at
    heading = np.arctan2(d[:, 1], d[:, 0])
    for i in range(len(s) - 1, -1, -1):  # at the end, where ahead is the end itself
        if np.hypot(*d[i]) < 1e-6:
            heading[i] = heading[i + 1] if i + 1 < len(s) else (heading[i - 1] if i else 0.0)
    return at, s, heading


def walk(line: LineString, p: WalkParams) -> dict:
    """The walk along `line`: its samples ([x, y, heading]) and how far along each is (`s`, m)."""
    at, s, heading = samples(line, p)
    return {
        "samples": [
            [round(float(x), 3), round(float(y), 3), round(float(hd), 4)]
            for (x, y), hd in zip(at, heading, strict=True)
        ],
        "s": [round(float(t), 3) for t in s],
    }


def furniture_of(removed: list[dict]) -> list:
    """The drawing's furniture (as the server lists it) as polygons."""
    return [poly for f in removed for poly in polygons_of(shape(f["geometry"]))]


__all__ = ["Body", "WalkParams", "furniture_of", "load_walk_params", "passable", "route", "walk"]

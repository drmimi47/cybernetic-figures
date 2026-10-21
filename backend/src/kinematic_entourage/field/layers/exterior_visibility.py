"""Exterior Visibility (`exterior_visibility`): how much of the outside a person sees from each cell (ADR 0013).

For every cell, the horizontal angle of open air it sees: the sum, over sight sources it has a
clear line to (field/sight.py: exterior windows, entrances and open edges such as a balcony railing), of
the exact angle each source segment subtends at the cell. Wider and more windows, closer and
more frontal views all score higher; walls and tall obstacles occlude.

The angle is scored on the view-out levels of EN 17037:2018 (horizontal sight angle):
0 deg -> 0, `angle_minimum` (14 deg) -> 1/3, `angle_medium` (28 deg) -> 2/3, `angle_high`
(54 deg) -> 1, linear in between.

Facing: the angle-weighted mean direction to the visible sources (where a person looking out
would face), with length = value x coherence (1 when every visible source lies in one direction).

Doors: every door gap, entrances included, is see-through: sight carries on through doorways as
if the doors stood open (ADR 0027), so a room without its own window still sees out through the
next room's. An entrance is a view to the outside like a window: its open doorway is a sight source (ADR 0029).
The outside around the plan is not see-through, so views do not wrap round it.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .. import sight
from .base import LayerDef, lift, param

# drawn sight lines (`lines`, display only): sources at least this far apart (m), and rays per source,
# every rays / RAYS_SHOWN-th of the layer's own; rays shorter than BLOCKED (m) end in the window's own
# reveal or the wall beside it (a window's outward rays stop at its outer face)
SOURCE_GAP = 0.5
RAYS_SHOWN = 72
BLOCKED = 0.3


@dataclass(frozen=True)
class Params:
    eye_height: float = param(
        1.55,
        "Eye height of the sight lines: walls, obstacles and window sills at or above it block the view (adult 50th percentile: about 1.50 m women, 1.63 m men)",
        "m",
        0.8,
        2.0,
        0.05,
        label="Eye height",
    )
    open_edge: float = param(
        0.483,
        "Shortest stretch of plan edge open to the outside that makes floor open-air (one shoulder breadth, 1'-7\"); shorter slits are drawing gaps",
        "m",
        0.05,
        3.0,
        0.01,
        label="Smallest opening to outside",
        advanced=True,
    )
    angle_minimum: float = param(
        14.0,
        "Horizontal sight angle of the outside scoring 1/3 (EN 17037 view out: minimum)",
        "deg",
        1.0,
        90.0,
        1.0,
        label="Minimum view angle",
    )
    angle_medium: float = param(
        28.0,
        "Horizontal sight angle scoring 2/3 (EN 17037 view out: medium)",
        "deg",
        1.0,
        120.0,
        1.0,
        label="Medium view angle",
    )
    angle_high: float = param(
        54.0,
        "Horizontal sight angle scoring 1 (EN 17037 view out: high)",
        "deg",
        1.0,
        180.0,
        1.0,
        label="High view angle",
    )
    sample_spacing: float = param(
        0.1,
        "Length of the source segments along windows and open edges",
        "m",
        0.02,
        0.5,
        0.01,
        label="Window sampling",
        advanced=True,
    )
    rays: int = param(
        720, "Sight rays cast from each source point", "", 90, 2880, 90, label="Sight rays", advanced=True
    )
    base: float = param(
        0.0,
        "Value of floor with no view of the outside: the score maps onto base-1 (0 = no view is black; reasons are averaged, so it vetoes nothing, ADR 0021, 0023)",
        "",
        0.0,
        1.0,
        0.05,
        label="Floor with no view",
        advanced=True,
    )


def _angles(ctx, p: Params) -> tuple[np.ndarray, np.ndarray]:
    """(angle in radians, sum of angle x unit vector to the source), with every door open."""
    g = ctx.grid
    see = sight.sight_mask(ctx, p.eye_height, p.open_edge, frozenset(sight.door_cells(ctx)))
    src = sight.exterior_visibility_sources(ctx, p.eye_height, p.sample_spacing, p.open_edge)
    ang = np.zeros(g.shape)
    vec = np.zeros((*g.shape, 2))
    for j, (sl, vis, dy, dx, r) in enumerate(sight.visibility(ctx, see, src.q, int(p.rays))):
        # exact angle subtended by the source segment a-b at each cell centre c = q + (dx, dy)
        ax, ay = src.a[j, 0] - src.q[j, 0] - dx, src.a[j, 1] - src.q[j, 1] - dy
        bx, by = src.b[j, 0] - src.q[j, 0] - dx, src.b[j, 1] - src.q[j, 1] - dy
        a = np.arctan2(np.abs(ax * by - ay * bx), ax * bx + ay * by) * vis
        rr = np.maximum(r, 1e-9)
        ang[sl] += a
        vec[(*sl, 0)] -= a * dx / rr
        vec[(*sl, 1)] -= a * dy / rr
    return ang, vec


def measure(ctx, p: Params) -> tuple[np.ndarray, np.ndarray]:
    """(value, facing) for the layer; cached on the context."""
    if not 0 < p.angle_minimum < p.angle_medium < p.angle_high:
        raise ValueError("exterior_visibility: need 0 < angle_minimum < angle_medium < angle_high")

    def build():
        ang, vec = _angles(ctx, p)
        value = np.interp(
            np.degrees(ang), [0.0, p.angle_minimum, p.angle_medium, p.angle_high], [0.0, 1 / 3, 2 / 3, 1.0]
        )
        norm = np.hypot(vec[..., 0], vec[..., 1])
        coherence = np.where(ang > 0, norm / np.maximum(ang, 1e-12), 0.0)
        facing = vec / np.maximum(norm, 1e-12)[..., None] * (value * coherence)[..., None]
        free = ctx.free
        return (value * free).astype(np.float32), (facing * free[..., None]).astype(np.float32)

    return ctx.cached(("exterior_visibility", p), build)


def lines(ctx, radius: float, p: Params, count: int = 0, seed: int = 0) -> list[list[tuple[float, float]]]:
    """The layer's own sight rays (ADR 0052): from its sources (exterior windows, entrances, open edges)
    thinned to SOURCE_GAP apart, every rays / RAYS_SHOWN-th of its rays, each from the source to where the
    layer's ray march stops (`sight.march_rays`), across the same sight mask with every door open. The
    ends of one source's rays outline its isovist. `count` and `seed` are unused: nothing is sampled."""
    g = ctx.grid
    see = sight.sight_mask(ctx, p.eye_height, p.open_edge, frozenset(sight.door_cells(ctx)))
    q = sight.exterior_visibility_sources(ctx, p.eye_height, p.sample_spacing, p.open_edge).q
    keep: list[int] = []
    for j, pt in enumerate(q):
        if all(np.hypot(*(pt - q[k])) >= SOURCE_GAP for k in keep):
            keep.append(j)
    if not keep:
        return []
    q = q[keep]
    rays = int(p.rays)
    dist = sight.march_rays(
        see, g, (q[:, 1] - g.y0) / g.res - 0.5, (q[:, 0] - g.x0) / g.res - 0.5, rays, np.hypot(g.nx, g.ny) * g.res
    )
    shown = np.arange(0, rays, max(1, rays // RAYS_SHOWN))
    ang = (shown + 0.5) * 2 * np.pi / rays  # the layer's ray directions (`sight.visibility`)
    out = []
    for (x, y), d in zip(q, dist[:, shown], strict=True):
        for a, r in zip(ang, d, strict=True):
            if r > BLOCKED:
                out.append([(round(x, 3), round(y, 3)), (round(x + r * np.cos(a), 3), round(y + r * np.sin(a), 3))])
    return out


def compute(ctx, radius: float, p: Params) -> np.ndarray:
    return lift(measure(ctx, p)[0], p.base, ctx.free)


def facing(ctx, radius: float, p: Params) -> np.ndarray:
    return measure(ctx, p)[1]


LAYER = LayerDef(
    name="exterior_visibility",
    label="Exterior Visibility",
    summary="How much of the outside a person sees from each spot, through windows, doors and over railings.",
    rationale="People settle where they can see out (prospect-refuge, Appleton 1975). The horizontal view angle "
    "scores 1/3, 2/3 and white at 14 / 28 / 54 deg (EN 17037 minimum / medium / high). Sight is at eye height: "
    "half walls, low sills, interior windows and doorways pass it; full walls and tall obstacles block it. "
    "Placed figures face the view (ADR 0013).",
    params=Params,
    compute=compute,
    facing=facing,
    influence=0.75,
    lines=lines,
    lines_label="Show Exterior Visibility",
)

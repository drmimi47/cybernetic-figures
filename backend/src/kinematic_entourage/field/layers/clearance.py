"""Clearance: how much free space surrounds a body at each cell, relative to what the space offers.

Two parts, kept separate (ADR 0011, 0012):

- **Hard constraint** (physical, absolute): with g = distance from the body's edge to the
  nearest wall or obstacle (centre distance minus body radius), the value is 0 wherever the body
  does not fit (g < 0, the same test as `Context.local_floor_mask`, so Populate and the composite
  mask agree) and off the floor. Every cell with g > 0 is > 0.
- **Soft preference** (comfort, relative to the space): a black-to-white ramp that starts at the
  hard limit (g = 0, value 0) and reaches 1 at the transition width

      w = s_abs * (T / s_abs) ** sharpness,   T = min(s_abs, relative * A),   value = clip(g / w, 0, 1)

  where s_abs is `saturation` (2'-0"; `door_saturation` in a doorway, widening over
  `door_reach`) and A is the largest g on the floor connected to the cell within `context`
  walking distance (a geodesic maximum: it never looks through walls). A measures how much
  space the room offers from its geometry alone (no room types or names). In a large room
  T = s_abs, so w = s_abs: the absolute 2'-0" ramp, wall-hugging stays dark. The less space a
  room offers, the shorter and steeper its ramp: in a 32 ft2 bath (A ~1'-5") w is ~5", so it
  is still black at the hard limit, grey for a few inches and white beyond; a living room keeps 2'-0". `sharpness` = 1 is ADR 0011
  (w = T); larger values sharpen small rooms more and leave large rooms unchanged.
  Corners and niches of a large room keep the large room's A. The result is multiplied by
  ramp(A, 0, tight_gap): a space whose best reachable gap is below `tight_gap` (a passage barely
  wider than the body) cannot read fully clear.

The value is continuous in the geometry (no room-size classes), never darker than the absolute
model, and keeps exactly the absolute model's boundary between fitting and not fitting.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import ndimage
from shapely.geometry import shape

from .base import LayerDef, param, ramp

_CROSS = ndimage.generate_binary_structure(2, 1)
_SQUARE = np.ones((3, 3), bool)


@dataclass(frozen=True)
class Params:
    saturation: float = param(0.6, "Gap between the body's edge and the nearest wall at which clearance reaches 1, where the space allows it", "m", 0.05, 2.0, 0.05)
    door_saturation: float = param(0.15, "The same gap in a doorway (a 32\" clear door, ADA 404.2.3, is white at its centre)", "m", 0.0, 2.0, 0.05)
    door_reach: float = param(0.6, "Distance from a door gap over which the margin widens back to the walls' saturation", "m", 0.0, 2.0, 0.05)
    relative: float = param(0.5, "Fraction of the best gap reachable nearby that already reads fully clear (1 = only the best spot)", "", 0.05, 1.0, 0.05)
    context: float = param(1.5, "Walking distance within which the best reachable gap is sought (0 = absolute saturation everywhere)", "m", 0.0, 5.0, 0.1)
    sharpness: float = param(1.5, "How much faster small spaces go from black to white: ramp width = saturation * (target / saturation) ** sharpness (1 = ramp as wide as the target, ADR 0011)", "", 1.0, 4.0, 0.1)
    tight_gap: float = param(0.3, "Best reachable gap below which a space cannot read fully clear (a passage barely wider than the body)", "m", 0.0, 1.0, 0.05)


def door_gaps(ctx, radius: float) -> np.ndarray:
    """Floor cells in the gaps of doors that open onto a room (other units' doors are left out)."""
    g = ctx.grid
    skip = {d for d, why in ctx.door_status(radius).items() if why == "no room"}
    out = np.zeros(g.shape, bool)
    for d in ctx.doors:
        if d.id not in skip:
            out |= g.rasterize(shape(d.geometry))
    return out & ctx.free


def best_reachable(v: np.ndarray, floor: np.ndarray, reach: float, res: float) -> np.ndarray:
    """Max of v over floor cells within `reach` of each floor cell, walking on the floor only
    (geodesic grey dilation; alternating 4- and 8-neighbour steps approximate a disc). -inf off floor."""
    a = np.where(floor, v, -np.inf)
    for i in range(int(round(reach / res))):
        a = np.where(floor, ndimage.grey_dilation(a, footprint=_CROSS if i % 2 == 0 else _SQUARE), -np.inf)
    return a


def compute(ctx, radius: float, activity: str, p: Params) -> np.ndarray:
    g = ctx.grid
    sat = np.full(g.shape, p.saturation)
    gaps = door_gaps(ctx, radius)
    if gaps.any() and p.door_saturation < p.saturation:
        from_gap = ndimage.distance_transform_edt(~gaps) * g.res
        widen = ramp(from_gap, 0.0, p.door_reach) if p.door_reach > 0 else (from_gap > 0).astype(float)
        sat = p.door_saturation + (p.saturation - p.door_saturation) * widen
    gap = ctx.edt_free - radius  # body edge to the nearest boundary; < 0 = the body overlaps it
    target = sat.copy()
    cap = np.ones(g.shape)
    if p.context > 0:
        best = best_reachable(gap, ctx.free, p.context, g.res)
        target = np.minimum(sat, p.relative * np.maximum(best, 0.0))
        if p.tight_gap > 0:
            cap = ramp(best, 0.0, p.tight_gap)
    safe = np.maximum(sat, 1e-9)
    width = safe * (target / safe) ** p.sharpness  # ramp width: the full margin in large rooms, shorter in small ones
    soft = np.where(width > 1e-9, np.clip(gap / np.maximum(width, 1e-9), 0, 1), 1.0)
    fits = ctx.local_floor_mask(radius)  # hard limit: the body overlaps no wall or obstacle
    return (soft * cap * fits).astype(np.float32)


LAYER = LayerDef(
    name="clearance",
    label="Wall clearance",
    summary="Room for a body clear of walls. Black where the body would overlap a wall or obstacle; white at 2'-0\" from it in "
    "large rooms, within inches in small ones (6\" in doorways), with a ramp in between.",
    rationale="Figures pressed against walls read as collisions (slide 11). Touching is a hard limit everywhere; "
    "the comfortable distance scales with the space the room offers nearby, measured from geometry, not "
    "room type (ADR 0011, 0012).",
    params=Params,
    compute=compute,
)

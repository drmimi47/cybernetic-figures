"""Doorway clearance (id `threshold`): floor where a figure would not stand in a door's way (ADR 0014).

Value 1 = clear of every door, 0 = a body here overlaps a doorway (white = fine, as in every
layer). Only what the plan records is used:

- **Doorway**: the door gap. A body of the given radius overlaps it within one body radius;
  the value returns to 1 over `fade`. Every door has one.
- **Swing**: the floor the door's leaves sweep (`Opening.swing`: quarter discs on the side the
  door opens to, from the IFC operation type and placement, ingest/ifc.py). A body overlapping it
  gets `swing_value` (grey: a swing is in the way only while the door moves), fading the same way.
  Sliding and folding doors, doorless openings and doors whose operation the source does not
  record (all Swiss Dwellings doors) have no swing: only their doorway is kept clear. Swings are
  never guessed (ADR 0014 replaces the symmetric semicircles of ADR 0007).

Zones only cover floor reached from the door gap without crossing a wall, and doors that touch
no room (neighbouring units' doors) have none.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import ndimage
from shapely.geometry import shape

from ..entrances import door_axes
from .base import LayerDef, param, ramp


@dataclass(frozen=True)
class Params:
    fade: float = param(0.3, "Distance beyond a doorway or swing over which the value returns to 1", "m", 0.0, 1.0, 0.05)
    swing_value: float = param(0.5, "Value where a body overlaps a recorded door swing (0 = as blocked as the doorway, 1 = swings ignored)", "", 0.0, 1.0, 0.05)


def door_zone(ctx, door, radius: float, p: Params) -> np.ndarray | None:
    """0-1 'in the way of this door' raster (1 = in the doorway), or None if the door has no zone."""
    g = ctx.grid
    gap = shape(door.geometry)
    ax = door_axes(gap)
    if ax is None:
        return None
    (cx, cy), u, n, width, thick = ax
    X, Y = g.centers()
    a = (X - cx) * u[0] + (Y - cy) * u[1]  # along the wall
    b = (X - cx) * n[0] + (Y - cy) * n[1]  # across the wall
    dist = np.hypot(np.maximum(np.abs(a) - width / 2, 0), np.maximum(np.abs(b) - thick / 2, 0))
    zone = 1.0 - ramp(dist, radius, radius + p.fade)
    if door.swing is not None and p.swing_value < 1:
        swept = g.rasterize(shape(door.swing))
        if swept.any():
            d = ndimage.distance_transform_edt(~swept) * g.res
            zone = np.maximum(zone, (1.0 - p.swing_value) * (1.0 - ramp(d, radius, radius + p.fade)))
    # only floor reached from the door gap without crossing a wall
    reach = (zone > 0) & ctx.free
    labels, _ = ndimage.label(reach)
    seeds = np.unique(labels[g.rasterize(gap) & reach])
    seeds = seeds[seeds > 0]
    if not seeds.size:
        return None
    return np.where(np.isin(labels, seeds), zone, 0.0)


def compute(ctx, radius: float, activity: str, p: Params) -> np.ndarray:
    unused = {k for k, why in ctx.door_status(radius).items() if why == "no room"}
    in_way = np.zeros(ctx.grid.shape)
    for d in ctx.doors:
        if d.id in unused:
            continue
        z = door_zone(ctx, d, radius, p)
        if z is not None:
            in_way = np.maximum(in_way, z)
    return ((1.0 - in_way) * ctx.room_floor).astype(np.float32)


LAYER = LayerDef(
    name="threshold",
    label="Doorway clearance",
    summary="White = clear of doors. Black where a body would stand in a doorway; grey (swing_value) where it "
    "overlaps a door swing the plan records; back to white over 1'-0\" (fade).",
    rationale="A figure drawn in a doorway or across a drawn door swing reads as blocking it. Only recorded "
    "geometry counts: the gap always, the swing only from the door's IFC operation type and placement, so "
    "sliding doors and unknown swings keep just the gap clear. Zones stop at walls; other units' doors are "
    "ignored (ADR 0014).",
    params=Params,
    compute=compute,
    role="constraint",
)

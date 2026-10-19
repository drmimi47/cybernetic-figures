"""Circulation: how much of a plan's walking passes through each cell.

Model (ADR 0006). Every pair of rooms exchanges one trip, and the outside (through the
detected entrances) counts as one more room. A trip starts at a uniformly random point on one
room's floor and ends at a uniformly random point on the other's, along the shortest route.
The layer is the expected share of all trips crossing a 3'-0" gate centred on each cell.

This is what a walking-agent simulation with those trips converges to, computed directly:
- distance from a room to every cell: fast marching (`skfmm`), isotropic, so routes are
  straight lines in open space rather than grid zig-zags;
- every cell sends its trip mass downhill along that distance toward the room, split between
  the two neighbours either side of the true descent direction (D-infinity, Tarboton 1997),
  and mass accumulates on the way, like water on a terrain. Equally short routes share traffic
  in proportion to the floor that uses each of them.

Inside a dead-end room the traffic only comes in and goes back out, so it fans out from the
door and fades with depth. Rooms that lie between others (halls) carry through-traffic.

Routes are traced for the body's centre, which keeps one body radius from walls; the value is
then carried out to the floor the walker's body covers, so walls get no dark band of their own.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import skfmm
from scipy import ndimage, sparse
from scipy.sparse.linalg import spsolve_triangular
from shapely.geometry import shape

from .base import LayerDef, param, ramp

# the value is the share of all trips crossing a gate this wide (a standard door), so it reads
# the same on every plan and at every grid resolution
GATE = 0.9144  # m (3'-0")
# a body reaches floor this far from where its centre may stand (in body radii): the band along
# a straight wall is one radius, a room's inside corner sqrt(2)
BODY_REACH = np.sqrt(2)
# 8 neighbours (dy, dx), counter-clockwise in 45 degree steps
_OFF = np.array([(0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1), (-1, 0), (-1, 1)])
_LEN = np.hypot(_OFF[:, 0], _OFF[:, 1])


@dataclass(frozen=True)
class Params:
    entrance_weight: float = param(1.0, "Trips to and from the outside, relative to one room (1 = the outside counts as one more room)", "", 0.0, 5.0, 0.1)
    min_room_area: float = param(0.25, "Smallest room counted as a trip end: floor area where the body fits", "m2", 0.0, 5.0, 0.05)
    centering: float = param(2.0, "Extra walking cost near walls (higher = routes keep to corridor centres)", "", 0.0, 10.0, 0.25)
    centering_range: float = param(0.5, "Gap beyond the body radius at which the extra cost vanishes", "m", 0.05, 2.0, 0.05)
    spread: float = param(0.35, "Gaussian width of walking lanes (people do not walk one exact line)", "m", 0.0, 1.5, 0.05)
    saturation: float = param(0.3, "Share of all trips crossing a 3'-0\" gate at which the value reaches 1", "", 0.05, 1.0, 0.05)


def trip_rooms(ctx, passable: np.ndarray, min_area: float) -> np.ndarray:
    """Room index per cell (-1 = no room) over the passable floor; rooms below min_area are dropped."""
    g = ctx.grid
    room = np.full(g.shape, -1, np.int32)
    n = 0
    for s in ctx.level.spaces:
        m = g.rasterize(shape(s.geometry)) & passable & (room < 0)
        if m.any() and m.sum() * g.res**2 >= min_area:
            room[m] = n
            n += 1
    return room


def entrance_cells(ctx, passable: np.ndarray) -> np.ndarray:
    """Passable cells in the entrance door gaps (or the nearest passable cell to each entrance)."""
    g = ctx.grid
    out = np.zeros(g.shape, bool)
    for e in ctx.entrances:
        gap = g.rasterize(shape(e.door.geometry)) & passable
        if not gap.any():
            c = shape(e.door.geometry).centroid
            cell = ctx.nearest_cell(passable, c.x, c.y)
            if cell is None:
                continue
            gap[cell] = True
        out |= gap
    return out


def travel_cost(passable: np.ndarray, speed: np.ndarray, source: np.ndarray, res: float) -> np.ndarray:
    """Least walking cost from `source` to every passable cell (inf elsewhere), by fast marching."""
    rest = passable & ~source
    # fast marching starts where a source cell has a passable side neighbour outside the source;
    # with none (nothing else, or floor touching it only corner to corner) there is nothing to route
    touches = np.zeros_like(source)
    touches[1:] |= rest[:-1]
    touches[:-1] |= rest[1:]
    touches[:, 1:] |= rest[:, :-1]
    touches[:, :-1] |= rest[:, 1:]
    if not (source & touches).any():
        return np.where(source, 0.0, np.inf)
    phi = np.ma.MaskedArray(np.where(source, -1.0, 1.0), ~passable)
    t = np.ma.filled(skfmm.travel_time(phi, speed, dx=res, order=1), np.inf)
    t = np.where(passable, t, np.inf)
    t[source] = 0.0
    return t


def downhill(c: np.ndarray, res: float):
    """D-infinity receivers: per cell the two neighbours bracketing the descent direction.

    Returns (cells, receiver1, receiver2, share to receiver2), flat indices; cells without a
    downhill neighbour (the sources) are left out.
    """
    ny, nx = c.shape
    pad = np.pad(c, 1, constant_values=np.inf)
    with np.errstate(invalid="ignore"):
        slope = np.stack([(c - pad[1 + dy : 1 + dy + ny, 1 + dx : 1 + dx + nx]) / (res * ln)
                          for (dy, dx), ln in zip(_OFF, _LEN)])
    slope[~np.isfinite(slope)] = -np.inf
    k1 = np.argmax(slope, 0)
    s1 = np.take_along_axis(slope, k1[None], 0)[0]
    left, right = (k1 + 1) % 8, (k1 - 1) % 8
    sl = np.take_along_axis(slope, left[None], 0)[0]
    sr = np.take_along_axis(slope, right[None], 0)[0]
    k2, s2 = np.where(sl >= sr, left, right), np.maximum(sl, sr)
    cells = np.flatnonzero((s1 > 0) & np.isfinite(c))
    s1, s2, k1, k2 = s1.flat[cells], s2.flat[cells], k1.flat[cells], k2.flat[cells]
    # angle of the descent direction past k1 toward k2, from the two directional slopes
    tan_phi = np.clip(np.sqrt(2) * np.maximum(s2, 0) / s1 - 1, 0, 1)
    share2 = np.where(s2 > 0, np.arctan(tan_phi) / (np.pi / 4), 0.0)
    iy, ix = np.divmod(cells, nx)
    r1 = (iy + _OFF[k1, 0]) * nx + ix + _OFF[k1, 1]
    r2 = (iy + _OFF[k2, 0]) * nx + ix + _OFF[k2, 1]
    return cells, r1, r2, share2


def accumulate(c: np.ndarray, flow, weight: np.ndarray, keep: np.ndarray | None = None) -> np.ndarray:
    """Mass passing each cell when every cell sends `weight` downhill along c.

    `keep(cells, receivers)` drops links (their mass is discarded). Solved as one sparse
    triangular system with cells ordered by decreasing cost.
    """
    cells, r1, r2, share2 = flow
    rows = np.concatenate([r1, r2])
    cols = np.concatenate([cells, cells])
    vals = np.concatenate([1 - share2, share2])
    ok = vals > 0
    if keep is not None:
        ok &= keep(cols, rows)
    finite = np.flatnonzero(np.isfinite(c.ravel()))
    order = finite[np.argsort(-c.ravel()[finite], kind="stable")]
    pos = np.full(c.size, -1)
    pos[order] = np.arange(order.size)
    n = order.size
    P = sparse.csr_matrix((vals[ok], (pos[rows[ok]], pos[cols[ok]])), shape=(n, n))
    F = spsolve_triangular((sparse.identity(n, format="csr") - P).tocsr(), weight.ravel()[order], lower=True)
    out = np.zeros(c.size)
    out[order] = F
    return out.reshape(c.shape)


def body_cover(ctx, passable: np.ndarray, value: np.ndarray, radius: float) -> np.ndarray:
    """Carry each passable cell's value to the floor a body standing there covers.

    Floor that no body centre reaches (along walls, in corners) takes the value of the nearest
    passable cell, within BODY_REACH radii and only in floor connected to the passable floor.
    """
    g = ctx.grid
    if not passable.any():
        return value * passable
    dist, (iy, ix) = ndimage.distance_transform_edt(~passable, return_indices=True)
    lab, _ = ndimage.label(ctx.free)
    reached = np.isin(lab, np.unique(lab[passable & (lab > 0)]))
    band = ctx.free & reached & (dist * g.res <= BODY_REACH * radius + g.res)
    return np.where(passable, value, np.where(band, value[iy, ix], 0.0))


def compute(ctx, radius: float, activity: str, p: Params) -> np.ndarray:
    g = ctx.grid
    passable = ctx.floor_mask(radius)
    room = trip_rooms(ctx, passable, p.min_room_area)
    n_rooms = int(room.max()) + 1
    ent = entrance_cells(ctx, passable) if p.entrance_weight > 0 else np.zeros(g.shape, bool)
    if not ent.any() and ctx.entrances and p.entrance_weight > 0:
        ctx.warnings.append(f"circulation: no entrance is passable at body radius {radius} m")
    for door, why in ctx.door_status(radius).items():
        ctx.warnings.append(f"circulation: door {door} " + ("touches no room; ignored" if why == "no room"
                            else f"is too narrow for a {radius} m body radius; no route uses it"))
    trips = n_rooms * (n_rooms - 1) / 2 + (p.entrance_weight * n_rooms if ent.any() else 0.0)
    if trips <= 0:
        return np.zeros(g.shape, np.float32)

    cost = 1.0 + p.centering * (1.0 - ramp(ctx.edt_free, radius, radius + p.centering_range))
    speed = 1.0 / np.where(passable, cost, 1.0)
    sizes = np.bincount(room[room >= 0], minlength=n_rooms)
    weight = np.where(room >= 0, 1.0 / np.maximum(sizes[room], 1), 0.0)  # each room totals one trip end
    flat_room = room.ravel()

    def same_room(src, dst):
        return flat_room[dst] == flat_room[src]

    total = np.zeros(g.shape)
    for a in range(n_rooms):
        src = room == a
        c = travel_cost(passable, speed, src, g.res)
        flow = downhill(c, g.res)
        w = np.where(src, 0.0, weight)
        # trips from every other room into a, reversed. Inside the origin room this is that room's
        # own fan (counted once); elsewhere it is route traffic, also produced by the reverse trip
        # from a, so it is counted half here
        every = accumulate(c, flow, w)
        own = accumulate(c, flow, w, keep=same_room)
        total += 0.5 * (every + own)
    if ent.any():
        # the outside has no floor of its own, so its trips are counted once, in full
        c = travel_cost(passable, speed, ent, g.res)
        total += p.entrance_weight * accumulate(c, downhill(c, g.res), np.where(ent, 0.0, weight))

    if p.spread > 0:
        # normalised by the passable floor under the kernel, so walls do not dim the lanes beside them
        sigma = p.spread / g.res
        total = np.where(passable, ndimage.gaussian_filter(total, sigma)
                         / np.maximum(ndimage.gaussian_filter(passable.astype(float), sigma), 1e-9), 0.0)
    share = total * (GATE / g.res) / trips
    return body_cover(ctx, passable, ramp(share, 0.0, p.saturation), radius).astype(np.float32)


LAYER = LayerDef(
    name="circulation",
    label="Circulation flow",
    summary="Where movement concentrates: the share of all room-to-room trips (the outside counts as a room) passing each "
    "spot on the shortest route. White = at least 30% of trips (saturation) through a 3'-0\" width.",
    rationale="Measures routes only, not what a figure there is doing. Every room pair counts as one trip, so no room "
    "use is guessed: halls carry through-traffic, dead-end rooms fade with depth (ADR 0006).",
    params=Params,
    compute=compute,
)

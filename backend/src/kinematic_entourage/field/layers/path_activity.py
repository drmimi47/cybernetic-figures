"""Path Activity (`path_activity`): how much of a plan's walking passes through each cell.

Model (ADR 0006). Every pair of rooms exchanges one trip, and trips to and from the outside (through
the detected entrances) are `entrance_share` of all trips, whatever the number of rooms (ADR 0046), shared
equally among the rooms; they end on the outer face of the entrance's door gap, so they walk through the
doorway (ADR 0028). A trip starts at a uniformly random point on one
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

Routes run on the whole free floor, up to the walls (ADR 0020): the body's size stays with the
figures, whose centres Populate only places where the body fits. It enters routing twice: a
door too narrow for the body is closed, and floor no body can reach (rooms behind such doors)
is left out. A door narrower than the body's breadth but at least its depth (`sideways` of its breadth)
is walked through turned sideways, so the room behind it still exchanges trips (ADR 0062: a 42 cm
kitchen door had left a kitchen black). `centering` keeps routes in corridor centres; `room_centering` bows routes through a
room toward its middle, as people cross a room through its open centre rather than along its walls
(ADR 0031). Lanes are `spread` wide where the floor is tight (doors, halls, along walls) and widen
with the room around them, by `room_spread` of the distance to the nearest wall, so a route through
a big room balloons into it and the trips gathering from all over a room fan out; the 3'-0" gate
widens with the lane, so a wide lane is as bright as a narrow one carrying as many trips (ADR 0032).

`lines` draws what the layer sums (ADR 0052): sampled trips, each the centre line of its route, traced
down the same cost fields and descent directions the layer's traffic flows along, before the lanes
spread it.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
import skfmm
from scipy import ndimage, sparse
from scipy.sparse.linalg import spsolve_triangular
from shapely.geometry import LineString, shape

from .base import LayerDef, lift, param, ramp

# the value is the share of all trips crossing a gate this wide (a standard door), so it reads
# the same on every plan and at every grid resolution
GATE = 0.9144  # m (3'-0")
# a body reaches floor this far from where its centre can get (in body radii): one radius along a
# straight wall, sqrt(2) into a room's inside corner; slots longer than twice this are closed
BODY_REACH = np.sqrt(2)
# 8 neighbours (dy, dx), counter-clockwise in 45 degree steps
_OFF = np.array([(0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1), (-1, 0), (-1, 1)])
_LEN = np.hypot(_OFF[:, 0], _OFF[:, 1])
# the value reaches 1 - WHITE_GAP at `saturation`: 1 - exp(-SOFT x share / saturation)
WHITE_GAP = 0.05
SOFT = -np.log(WHITE_GAP)
# ratio between the lane widths blurred and interpolated between (display scale, not a tunable)
LANE_STEP = 1.5
# drawn trips (`lines`, display only): step along a route, and the deviation its polyline may simplify
# away, in cells
TRACE_STEP = 0.5
TRACE_TOLERANCE = 0.5
# a trip end lies anywhere in its cell, kept off the cell's edge so it stays in that cell
JITTER = 0.49


@dataclass(frozen=True)
class Params:
    entrance_share: float = param(
        0.5,
        "Share of all trips that go to or from the outside, on every plan whatever its number of rooms (0.5 matches the old 'outside = 4 rooms' on a 9-room plan, ADR 0024, 0028, 0046)",
        "share",
        0.0,
        0.95,
        0.05,
        label="Entrance traffic",
    )
    sideways: float = param(
        0.65,
        "A door narrower than the body is walked through turned sideways when at least this share of the body's width wide (its depth: Panero and Zelnik, 95th-percentile man 33 cm deep, 51 cm across); 0 = never (ADR 0062). Off with a mobility aid: a wheelchair does not turn sideways",
        "share",
        0.0,
        1.0,
        0.05,
        label="Doors passed sideways",
        advanced=True,
    )
    min_room_area: float = param(
        0.25,
        "Smallest room counted as a trip end: floor area where the body fits",
        "m2",
        0.0,
        5.0,
        0.05,
        label="Smallest room counted",
        advanced=True,
    )
    centering: float = param(
        2.0,
        "Extra walking cost near walls (higher = routes keep to corridor centres)",
        "",
        0.0,
        10.0,
        0.25,
        label="Keep away from walls",
    )
    centering_range: float = param(
        0.5,
        "Gap beyond the body radius at which the extra cost vanishes",
        "m",
        0.05,
        2.0,
        0.05,
        label="Wall avoidance distance",
        advanced=True,
    )
    room_centering: float = param(
        3.0,
        "Extra walking cost toward a room's edges, relative to how deep its deepest spot lies (higher = routes through a room bow further toward its middle, ADR 0031)",
        "",
        0.0,
        10.0,
        0.25,
        label="Pull through room centres",
    )
    spread: float = param(
        0.35,
        "Gaussian width of walking lanes where the floor is tight: doors, halls, along walls (people do not walk one exact line)",
        "m",
        0.0,
        1.5,
        0.05,
        label="Path width",
    )
    room_spread: float = param(
        0.4,
        "Lane width per metre of floor to the nearest wall, where wider than spread: lanes balloon into big rooms and fan out where a room's trips gather (ADR 0032)",
        "",
        0.0,
        1.0,
        0.05,
        label="Widen in open rooms",
    )
    saturation: float = param(
        0.3,
        "Share of all trips crossing a 3'-0\" gate at which the value reaches 0.95 (approached gradually, ADR 0033)",
        "share",
        0.05,
        1.0,
        0.05,
        label="White at",
        advanced=True,
    )
    base: float = param(
        0.0,
        "Value of floor no trip crosses: the trip share maps onto base-1 (0 = quiet floor is black; reasons are averaged, so it vetoes nothing, ADR 0021, 0023)",
        "",
        0.0,
        1.0,
        0.05,
        label="Floor with no traffic",
        advanced=True,
    )


def walk_floor(ctx, radius: float, sideways: float = 0.0) -> np.ndarray:
    """Floor routes run on: the floor a body of `radius` reaches from wherever its centre can get
    (`Context.floor_mask`, BODY_REACH), so the band along walls and room corners are in and long slots
    too narrow for the body are out; minus the gaps of doors too narrow for the body (a thin wall
    would not keep them apart). Doors it passes turned sideways (`sideways` > 0,
    `Context.sideways_doors`) stay open, gap and all, and the floor behind them is reached."""
    g = ctx.grid
    centre = ctx.floor_mask(radius, sideways)
    if not centre.any():
        return centre
    open_ = ctx.free & (ndimage.distance_transform_edt(~centre) * g.res <= BODY_REACH * radius + g.res)
    for d in ctx.sideways_doors(radius, sideways):
        open_ |= ctx.free & g.rasterize(shape(d.geometry))
    status = ctx.door_status(radius, sideways)
    for d in ctx.doors:
        if status.get(d.id) == "too narrow":
            open_ &= ~g.rasterize(shape(d.geometry))
    labels, _ = ndimage.label(open_)  # 4-connected: floor touching corner to corner across a wall stays apart
    keep = np.unique(labels[centre])
    return np.isin(labels, keep[keep > 0])


def trip_rooms(ctx, passable: np.ndarray, min_area: float, fits: np.ndarray | None = None) -> np.ndarray:
    """Room index per cell (-1 = no room) over the passable floor; rooms with less than min_area of
    floor in `fits` (default: the passable floor) are dropped."""
    g = ctx.grid
    fits = passable if fits is None else fits
    room = np.full(g.shape, -1, np.int32)
    n = 0
    for s in ctx.level.spaces:
        m = g.rasterize(shape(s.geometry)) & passable & (room < 0)
        if m.any() and (m & fits).sum() * g.res**2 >= min_area:
            room[m] = n
            n += 1
    return room


def entrance_cells(ctx, passable: np.ndarray) -> np.ndarray:
    """Where trips to the outside end: the outer face of each entrance's door gap (passable gap cells
    within one cell of its outermost, along the entrance's outward direction), so those trips walk
    through the whole doorway instead of stopping at the first gap cell they reach. Falls back to the
    nearest passable cell to an entrance whose gap has none."""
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
        iy, ix = np.nonzero(gap)
        depth = (ix * e.outward[0] + iy * e.outward[1]) * g.res  # how far out each cell lies
        face = depth >= depth.max() - g.res
        out[iy[face], ix[face]] = True
    return out


def soft_white(share: np.ndarray, saturation: float) -> np.ndarray:
    """Share of trips -> 0-1, rising steeply from 0 and approaching white gradually: 1 - WHITE_GAP at
    `saturation` (ADR 0033). A linear ramp clipped there flattened every busy hall to one white
    plateau, ending in a hard edge where a lane branches off it into a room."""
    return 1.0 - np.exp(-SOFT * np.maximum(share, 0.0) / max(saturation, 1e-9))


def lanes(ctx, total: np.ndarray, passable: np.ndarray, p: Params) -> np.ndarray:
    """Spread routes into lanes: each cell's traffic spreads as a gaussian of width
    max(spread, room_spread x its distance to the nearest wall), so lanes stay narrow at doors and
    along walls and widen in open floor. Widths vary by source cell: its traffic is split between
    blurs at LANE_STEP-spaced widths, each normalised by the floor under its kernel (as one fixed
    `spread` blur was), so walls do not dim the lanes beside them; a kernel no wider than half the
    distance to the wall barely reaches it, so wide lanes do not bleed into the next room. Traffic in
    a wider lane is counted over a gate widened in proportion (the 3'-0" GATE where lanes are
    narrowest), so a lane ballooning into a room keeps its brightness instead of fading (ADR 0032)."""
    g = ctx.grid
    if p.spread <= 0 and p.room_spread <= 0:
        return total
    width = np.maximum(p.spread, p.room_spread * ctx.edt_free) / g.res  # in cells
    floor = passable.astype(float)
    lo = max(float(width[passable].min()), 0.5) if passable.any() else 0.5
    hi = max(float(width[passable].max()), lo) if passable.any() else lo
    levels = lo * LANE_STEP ** np.arange(int(np.ceil(np.log(hi / lo) / np.log(LANE_STEP) - 1e-9)) + 1)
    k = np.clip(np.log(np.maximum(width, lo) / lo) / np.log(LANE_STEP), 0, len(levels) - 1)  # fractional level
    out = np.zeros(g.shape)
    for i, sigma in enumerate(levels):
        share = np.clip(1 - np.abs(k - i), 0, 1)  # linear split between the two nearest levels
        mass = total * share * passable
        if mass.any():
            # the gate widens with the lane: a lane spread wider over open floor keeps its brightness
            out += (
                (sigma / levels[0])
                * ndimage.gaussian_filter(mass, sigma)
                / np.maximum(ndimage.gaussian_filter(floor, sigma), 1e-9)
            )
    return out * passable


def room_depth(ctx, passable: np.ndarray) -> np.ndarray:
    """How deep each passable cell lies in its room: distance to the nearest wall over the room's
    largest, 0 at the walls and 1 at its deepest spot. Floor in no room (door gaps) reads 1."""
    g = ctx.grid
    depth = np.ones(g.shape)
    for s in ctx.level.spaces:
        m = g.rasterize(shape(s.geometry)) & passable
        if m.any():
            depth[m] = ctx.edt_free[m] / max(float(ctx.edt_free[m].max()), g.res)
    return depth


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
        slope = np.stack(
            [
                (c - pad[1 + dy : 1 + dy + ny, 1 + dx : 1 + dx + nx]) / (res * ln)
                for (dy, dx), ln in zip(_OFF, _LEN, strict=True)
            ]
        )
    slope[~np.isfinite(slope)] = -np.inf
    # no diagonal step between two blocked side neighbours: it would cut through a wall one cell thick
    open_ = np.isfinite(pad)
    for k, (dy, dx) in enumerate(_OFF):
        if dy and dx:
            slope[k][~open_[1 + dy : 1 + dy + ny, 1 : 1 + nx] & ~open_[1 : 1 + ny, 1 + dx : 1 + dx + nx]] = -np.inf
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


def outside_per_room(n_rooms: int, share: float) -> float:
    """Trips each room exchanges with the outside so that they are `share` of all trips, next to one trip
    per room pair: O / (n (n - 1) / 2 + O) = share with O = n x this (ADR 0046). A single room has no room
    pairs, so every trip is to the outside (one; the share scale divides it out)."""
    if share <= 0:
        return 0.0
    return share * (n_rooms - 1) / (2 * (1 - share)) if n_rooms > 1 else 1.0


@dataclass(frozen=True)
class Trips:
    """The trips the layer counts, and the floor they walk."""

    passable: np.ndarray
    room: np.ndarray
    """Room index per cell (-1 = no room)."""
    n_rooms: int
    ent: np.ndarray
    """The entrances' outer faces, where trips to the outside end."""
    outside: float
    """Trips each room exchanges with the outside (next to one per room pair)."""
    speed: np.ndarray
    weight: np.ndarray
    """Trip-end weight per cell: each room totals one."""

    @property
    def total(self) -> float:
        return self.n_rooms * (self.n_rooms - 1) / 2 + self.outside * self.n_rooms


def trips(ctx, radius: float, p: Params) -> Trips:
    g = ctx.grid
    passable = walk_floor(ctx, radius, p.sideways)
    room = trip_rooms(ctx, passable, p.min_room_area, fits=ctx.floor_mask(radius, p.sideways))
    n_rooms = int(room.max()) + 1
    ent = entrance_cells(ctx, passable) if p.entrance_share > 0 else np.zeros(g.shape, bool)
    cost = 1.0 + p.centering * (1.0 - ramp(ctx.edt_free, radius, radius + p.centering_range))
    cost += p.room_centering * (1.0 - room_depth(ctx, passable))
    sizes = np.bincount(room[room >= 0], minlength=n_rooms)
    return Trips(
        passable,
        room,
        n_rooms,
        ent,
        outside_per_room(n_rooms, p.entrance_share) if ent.any() else 0.0,
        1.0 / np.where(passable, cost, 1.0),
        np.where(room >= 0, 1.0 / np.maximum(sizes[room], 1), 0.0),
    )


def compute(ctx, radius: float, p: Params) -> np.ndarray:
    g = ctx.grid
    t = trips(ctx, radius, p)
    passable, room, n_rooms, ent, outside, speed, weight = (
        t.passable,
        t.room,
        t.n_rooms,
        t.ent,
        t.outside,
        t.speed,
        t.weight,
    )
    if not ent.any() and ctx.entrances and p.entrance_share > 0:
        ctx.warnings.append(f"path_activity: no entrance is passable at body radius {radius} m")
    for door, why in ctx.door_status(radius, p.sideways).items():
        ctx.warnings.append(
            f"path_activity: door {door} "
            + (
                "touches no room; ignored"
                if why == "no room"
                else f"is too narrow for a {radius} m body radius; no route uses it"
            )
        )
    if t.total <= 0:
        return lift(np.zeros(g.shape), p.base, passable)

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
        total += outside * accumulate(c, downhill(c, g.res), np.where(ent, 0.0, weight))

    total = lanes(ctx, total, passable, p)
    share = total * (GATE / g.res) / t.total
    return lift(soft_white(share, p.saturation), p.base, passable)


def descent(c: np.ndarray, res: float) -> tuple[np.ndarray, np.ndarray]:
    """Per cell, the direction its traffic flows down `c` (radians from +x toward +y, NaN where none):
    the D-infinity descent between its two receivers (`downhill`), and its main receiver (flat index)."""
    nx = c.shape[1]
    cells, r1, r2, share2 = downhill(c, res)
    a1 = np.arctan2(r1 // nx - cells // nx, r1 % nx - cells % nx)
    a2 = np.arctan2(r2 // nx - cells // nx, r2 % nx - cells % nx)
    angle = np.full(c.size, np.nan)
    angle[cells] = a1 + share2 * np.angle(np.exp(1j * (a2 - a1)))  # past the first toward the second
    receiver = np.full(c.size, -1)
    receiver[cells] = r1
    return angle, receiver


def _cell(v: float) -> int:
    """The cell a fractional index lies in (integers are cell centres)."""
    return math.floor(v + 0.5)


def trace(c: np.ndarray, angle: np.ndarray, receiver: np.ndarray, start: tuple[float, float]) -> list:
    """The route from `start` (fractional cell indices y, x; integers are cell centres) down `c` to its
    source, along each cell's descent direction (`descent`) in steps of TRACE_STEP cells. A step that
    would leave the floor or not go down moves to the cell's main receiver instead. Returns (y, x) points."""
    ny, nx = c.shape
    y, x = start
    path = [(y, x)]
    for _ in range(int(4 * (nx + ny) / TRACE_STEP)):
        iy, ix = _cell(y), _cell(x)
        i = iy * nx + ix
        if c.flat[i] == 0 or receiver[i] < 0:  # at the source, or nowhere further down
            break
        y2, x2 = y + TRACE_STEP * np.sin(angle[i]), x + TRACE_STEP * np.cos(angle[i])
        iy, ix = _cell(y2), _cell(x2)
        j = iy * nx + ix
        if not (0 <= iy < ny and 0 <= ix < nx and (j == i or c.flat[j] < c.flat[i])):
            y2, x2 = divmod(int(receiver[i]), nx)
        y, x = y2, x2
        path.append((y, x))
    return path


def lines(ctx, radius: float, p: Params, count: int, seed: int) -> list[list[tuple[float, float]]]:
    """`count` trips as the layer counts them (ADR 0052), each a polyline in plan metres from start to end.
    A trip is a room pair (one trip each) or a room and the outside (`outside` trips each), drawn in
    proportion; its ends are uniform random points on the two rooms' floor (the layer's trip ends). The
    route is traced down the destination's cost field until it enters that room, then on to the end
    point along the destination room's own fan (traced from the end point the other way), as the layer
    counts a trip's route and its fans. Same plan, params and seed -> same trips."""
    g = ctx.grid
    t = trips(ctx, radius, p)
    if t.total <= 0 or count <= 0:
        return []
    kinds = [(a, b) for a in range(t.n_rooms) for b in range(a + 1, t.n_rooms)]
    n_pairs = len(kinds)
    if t.outside > 0:
        kinds += [(a, -1) for a in range(t.n_rooms)]  # -1: the outside
    w = np.r_[np.ones(n_pairs), np.full(len(kinds) - n_pairs, t.outside)]
    rng = np.random.default_rng(seed)
    fields: dict[int, tuple] = {}

    def down_to(dest: int):
        if dest not in fields:
            c = travel_cost(t.passable, t.speed, t.ent if dest < 0 else t.room == dest, g.res)
            fields[dest] = (c, *descent(c, g.res))
        return fields[dest]

    def point(room: int) -> tuple[float, float]:
        iy, ix = np.nonzero(t.room == room)
        k = rng.integers(len(iy))
        return iy[k] + rng.uniform(-JITTER, JITTER), ix[k] + rng.uniform(-JITTER, JITTER)

    out = []
    for k in rng.choice(len(kinds), size=count, p=w / w.sum()):
        a, b = kinds[k]
        if b >= 0 and rng.random() < 0.5:  # a pair's trip goes either way
            a, b = b, a
        c, angle, receiver = down_to(b)
        path = trace(c, angle, receiver, point(a))
        if c.flat[_cell(path[-1][0]) * g.nx + _cell(path[-1][1])] != 0:
            continue  # the start cannot reach the destination: the layer counts no such route
        if b >= 0:
            back = trace(*down_to(a), point(b))
            path += [q for q in back if t.room[_cell(q[0]), _cell(q[1])] == b][::-1]
        if len(path) < 2:
            continue
        line = LineString([(g.x0 + (x + 0.5) * g.res, g.y0 + (y + 0.5) * g.res) for y, x in path])
        out.append([(round(x, 3), round(y, 3)) for x, y in line.simplify(TRACE_TOLERANCE * g.res).coords])
    return out


LAYER = LayerDef(
    name="path_activity",
    label="Path Activity",
    summary="Where people walk between rooms and the entrance: the busier the route, the brighter.",
    rationale="Every pair of rooms is one trip on the shortest route, and half of all trips go to or from the outside, so no "
    "room use is guessed: halls carry through-traffic, dead-end rooms fade with depth (ADR 0006, 0046). Near white = 30% "
    "of all trips through a 3'-0\" width; lanes widen into open rooms (ADR 0031-0033).",
    params=Params,
    compute=compute,
    lines=lines,
    lines_label="Show Path Activity",
    lines_count=40,
)

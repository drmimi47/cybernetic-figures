"""A person's field of view on a floor plan (ADR 0089): exact visibility in the plan's own plane, with a
declared extrusion for what the plan does not draw.

A floor plan pins down one plane exactly and gives heights only where its source does. The workbench reads
it as a 3D world seen from above, the mannequins whole figures standing in it, by a declared extrusion
(`occluders`, for eyes at a given height):
- walls stand from the floor all the way up; a wall the source gives a height lower than the eyes is seen
  over (a railing, a half wall, a parapet);
- a window is seen through when the eyes are between its sill and its head; a sill or head the source does
  not give is taken to let the eyes through (the plan's cut passes through the glass);
- every door stands open (as for Exterior Visibility, ADR 0027), seen through below its head;
- obstacles at least as tall as the eyes, or of unknown height, stop sight (the workbench's plans have none);
- undrawn holes inside the plan (shafts, stair voids) stop sight; the plan's outline is where sight leaves
  it (a view out): nothing beyond it is drawn;
- the floor is flat at the level's height. Nothing above the eyes is drawn, so nothing there stops sight
  but the walls.

Sight across the plan is exact 2D visibility from the eyes (`_cast`): rays toward every corner the eyes
may see and just either side of it, so the field's edges along walls and its shadow edges from corners are
the plan's own lines, with no grid and no sampling. Gaps narrower than `2 * GAP` between drawn parts are
drawing slop, closed before.

The field is a human visual field, not a camera's, made of the two eyes' fields as perimetry measures them
(`_isopter`). An eye sees a sight line `ecc` degrees from the line of sight when its isopter reaches that
far along the line's meridian: the eye's measured reach along eight meridians (`temporal`, `up_temporal`,
`up`, `up_nasal`, `nasal`, `down_nasal`, `down`, `down_temporal`), smoothly between them; the left eye's
is the right's mirrored. The whole field is where either eye sees (100 degrees to each side, 60 up, 75
down, fullest low and to the outside), the part both eyes see where both do (55-60 degrees all round, 75
down). All of it is in the head's own frame, so its turn, nod and tilt count. The workbench's viewer
draws the same field by the same rules (web/src/mannequin/viewCone.ts).

The plan shows the field where it lands on the plan: the floor the figure sees (`View.footprint`; the
part both eyes see, `View.binocular`). Along each bearing that floor lies between where the field's lowest
and highest sight lines there meet it, in sight of the eyes. A head looking up at the ceiling sees floor
only far ahead, if at all; one looking down sees the floor about its feet, and ahead only as far as its
highest line reaches. The figure's own body hides floor below and behind its eyes: two vertical cylinders
on the seed's centre, in shares of the eye height, the torso (`torso` in radius, from the floor up to
`shoulders`) and the neck (`neck` in radius, from there up to the eyes). Walls and obstacles lower than the
eyes, and the wall under a window's sill, are seen over but hide the floor just behind them. These shadows
are exact (`_shadows`); the field's own curved edges are drawn every `step` degrees of bearing.

Sight has no range and no fall-off: a line that takes in the horizon runs on until a wall, an obstacle or
the plan's outline stops it (`Occluders.size` is longer than any line across the plan).

The vision z-buffer (`View.depth`, `View.priority`) ranks what the field sees by how close it is to the
eyes, and only that: depth is the straight distance from the eyes to a point of floor seen, and its
priority runs from 1 at the nearest floor seen to 0 at the farthest, linearly (a z-buffer between its near
and far planes); 0 outside the field.

For the reports, the field also reaches across the plan along each bearing as far as any of its sight
lines does (`View.reach`): on to the walls where it takes in a line at or above the horizon, else to where
its highest line meets the floor; the shares they count are of these bearings, every `step`.

Information lost (the drawing has no more): heights the source does not give are taken as above; the
field ends at the plan's outline; door leaves, glass and frames are not modelled; a window's sill and head
apply along its whole width; the body is two cylinders, not the posed figure; other people do not block
sight. The eyes are one point (the 6.5 cm between them is left out) and hold still on the line of sight: a
person glancing about without turning the head sees more over a few moments. Tunables live in `field/sense.yaml`, under `vision`.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from enum import IntEnum
from functools import lru_cache
from pathlib import Path

import numpy as np
import shapely
from shapely.affinity import scale
from shapely.geometry import Point, Polygon, shape
from shapely.geometry.base import BaseGeometry
from shapely.ops import nearest_points, unary_union

from ..geometry import centre_line, polygons_of
from .config import make_params, param, read_yaml

TAU = 2 * math.pi
GAP = 0.03  # m: gaps between drawn parts narrower than twice this are drawing slop, closed
THROUGH = 0.05  # m: an opening seen through is cut this far past each face of its wall
VOID = 0.02  # m: undrawn holes thinner than twice this are drawing slop, not voids
EXIT = 0.3  # m: a view out passes through the opening on the plan's outline this close to where it leaves
SIDE = 1e-5  # rad: the rays either side of a corner
ELEVATIONS = 61  # each bearing's sight lines are first found every 3 degrees of elevation, then refined
REFINE = 11  # halvings that refine an edge of the field (3 degrees to under 0.002)
MERIDIANS = 1440  # the field's reach is looked up every quarter degree of meridian, straight between


@dataclass(frozen=True)
class VisionParams:
    # One eye's visual field: how far its normal isopter (Goldmann V4e) reaches from the line of sight along
    # eight meridians, temporal (toward the ear), nasal (toward the nose), up, down and the four between.
    # The four main ones are the textbook extents (Spector, Clinical Methods, ch. 116; Harrington, The
    # Visual Fields): 100 temporal, 60 up and nasal, 75 down; the oblique ones are read off a normal
    # isopter, rounded.
    temporal: float = param(100.0, "One eye's field toward the ear (100)", "deg", label="Temporal")
    up_temporal: float = param(75.0, "Up and toward the ear (75)", "deg", label="Up, temporal")
    up: float = param(60.0, "Up, under the brow (60)", "deg", label="Up")
    up_nasal: float = param(55.0, "Up and toward the nose (55)", "deg", label="Up, nasal")
    nasal: float = param(60.0, "Toward the nose, which cuts it off (60)", "deg", label="Nasal")
    down_nasal: float = param(60.0, "Down and toward the nose, past the cheek (60)", "deg", label="Down, nasal")
    down: float = param(75.0, "Down (75)", "deg", label="Down")
    down_temporal: float = param(
        85.0, "Down and toward the ear, its fullest after temporal (85)", "deg", label="Down, temporal"
    )
    step: float = param(
        0.5, "Between the bearings the field's curved edges are drawn at and the reports' shares counted at "
        "(its edges along walls and from corners are exact)", "deg", label="Bearing step", advanced=True,
    )  # fmt: skip
    torso: float = param(
        0.095, "The body's radius about its centre, as a share of the eye height (1.56 m eyes: 0.15 m)", "share",
        label="Torso", advanced=True,
    )  # fmt: skip
    shoulders: float = param(
        0.84, "The torso's top, as a share of the eye height (1.56 m eyes: the shoulders at 1.31 m)", "share",
        label="Shoulders", advanced=True,
    )  # fmt: skip
    neck: float = param(
        0.035, "The neck's radius above the shoulders, as a share of the eye height (1.56 m eyes: 0.055 m)", "share",
        label="Neck", advanced=True,
    )  # fmt: skip


def load_vision_params(path: str | Path | None = None, overrides: dict | None = None) -> VisionParams:
    """VisionParams: dataclass defaults <- sense.yaml's `vision` block <- overrides."""
    raw = read_yaml("sense.yaml", path).get("vision") or {}
    return make_params(VisionParams, {**raw, **(overrides or {})}, "vision")


class Hit(IntEnum):
    NONE = 0  # nothing: a line of sight straight up
    WALL = 1
    OBSTACLE = 2
    VOID = 3  # an undrawn hole inside the plan
    OUT = 4  # the plan's outline: sight leaves the drawn plan (a view out)
    FLOOR = 5
    BODY = 6  # the figure's own body


@dataclass(frozen=True)
class Occluders:
    """What stops sight across the plan for eyes at one height, by the declared extrusion:
    - `solid` stops it, and `inside`'s outline is where it leaves the plan; their edges as segments (`seg`,
      (n, 4): x0, y0, x1, y1), with what each is (`kind`, Hit);
    - `walls`: the walls whose tops the eyes may see (seen over, or under an opening seen through), which
      are not floor;
    - `exits` (the openings on the outline: kind, id, polygon) and `railings` (the walls seen over) name what
      a view out passes through;
    - `size` is further than any sight line runs;
    - `low`: what the eyes see over (walls and obstacles lower than them, the wall under a window's sill),
      with its top."""

    solid: BaseGeometry
    inside: BaseGeometry
    seg: np.ndarray
    kind: np.ndarray
    walls: BaseGeometry
    exits: tuple[tuple[str, str, BaseGeometry], ...]
    railings: BaseGeometry
    size: float
    low: tuple[tuple[BaseGeometry, float], ...]  # what the eyes see over, with its top (m): it hides floor behind it


def _closed(g: BaseGeometry) -> BaseGeometry:
    """`g` with gaps narrower than `2 * GAP` closed, its corners kept sharp."""
    return g.buffer(GAP, join_style="mitre").buffer(-GAP, join_style="mitre")


def _cut(gap: BaseGeometry) -> BaseGeometry:
    """An opening's footprint run `THROUGH` past each face of its wall, so seeing through it leaves no
    sliver of wall."""
    cl = centre_line(gap)
    return gap if cl is None else cl[0].buffer(cl[1] / 2 + THROUGH, cap_style="flat").union(gap)


def _ring_edges(geom: BaseGeometry) -> np.ndarray:
    """Every ring's edges of `geom`'s polygons, (n, 4)."""
    out = []
    for p in polygons_of(geom):
        for ring in (p.exterior, *p.interiors):
            c = np.asarray(ring.coords)
            out.append(np.hstack([c[:-1], c[1:]]))
    return np.vstack(out) if out else np.zeros((0, 4))


def occluders(ctx, eye_height: float) -> Occluders:
    """What stops sight across `ctx`'s plan for eyes `eye_height` m above the floor (cached per what the
    eyes see over and through)."""
    lv = ctx.level

    def past(lo, hi) -> bool:
        return (lo is None or lo < eye_height) and (hi is None or hi > eye_height)

    low_flags = tuple(w.height is not None and w.height < eye_height for w in lv.walls)
    through = tuple(
        past(o.sill_height, o.head_height) if o.kind == "window" else past(None, o.head_height) for o in lv.openings
    )
    tall = tuple(o.height is None or o.height >= eye_height for o, _ in ctx.obstacles)

    def build() -> Occluders:
        gaps = [shape(o.geometry) for o in lv.openings]
        walls = [shape(w.geometry) for w in lv.walls]
        drawn = _closed(unary_union([ctx.walk_geom, ctx.walls_geom, *gaps]))
        inside = unary_union([Polygon(p.exterior) for p in polygons_of(drawn)])
        voids = unary_union([v for v in polygons_of(inside.difference(drawn)) if not v.buffer(-VOID).is_empty])
        obstacles = unary_union([p for (_, p), t in zip(ctx.obstacles, tall, strict=True) if t])
        blocking = [g for g, seen_over in zip(walls, low_flags, strict=True) if not seen_over]
        shut = [g for g, t in zip(gaps, through, strict=True) if not t]
        solid = _closed(unary_union([*blocking, *shut, voids, obstacles]))
        cuts = unary_union([_cut(g) for g, t in zip(gaps, through, strict=True) if t])
        solid = solid.difference(cuts)
        solid = solid.intersection(inside)
        inner, edge = _ring_edges(solid), _ring_edges(inside)
        mid = (inner[:, :2] + inner[:, 2:]) / 2
        kind = np.full(len(inner), Hit.WALL, np.uint8)
        if not voids.is_empty:
            kind[shapely.intersects_xy(voids.buffer(1e-3), mid[:, 0], mid[:, 1])] = Hit.VOID
        if not obstacles.is_empty:
            kind[shapely.intersects_xy(obstacles.buffer(1e-3), mid[:, 0], mid[:, 1])] = Hit.OBSTACLE
        outline = inside.boundary.buffer(0.02)
        exits = tuple((o.kind, o.id, g) for o, g in zip(lv.openings, gaps, strict=True) if g.intersects(outline))
        railings = unary_union([g for g, s in zip(walls, low_flags, strict=True) if s])
        x0, y0, x1, y1 = inside.bounds if not inside.is_empty else (0, 0, 1, 1)
        low = [(g, w.height) for g, w, s in zip(walls, lv.walls, low_flags, strict=True) if s]
        low += [(g, o.height) for (o, g) in ctx.obstacles if o.height is not None and o.height < eye_height]
        low += [
            (g, o.sill_height)
            for o, g, t in zip(lv.openings, gaps, through, strict=True)
            if t and o.kind == "window" and o.sill_height
        ]
        return Occluders(
            solid,
            inside,
            np.vstack([inner, edge]),
            np.concatenate([kind, np.full(len(edge), Hit.OUT, np.uint8)]),
            unary_union(polygons_of(ctx.walls_geom.intersection(unary_union([cuts, railings])))),
            exits,
            railings,
            math.hypot(x1 - x0, y1 - y0) + 1.0,
            tuple(low),
        )

    return ctx.cached(("occluders", low_flags, through, tall), build)


def _cast(o: np.ndarray, angles: np.ndarray, occ: Occluders) -> tuple[np.ndarray, np.ndarray]:
    """How far rays from `o` (plan x, y) at `angles` (radians) run before the first edge of `occ`, and
    which (inf and -1 where none). Each edge is tried only against the rays within the angle it spans."""
    seg = occ.seg
    n = len(angles)
    dist, which = np.full(n, np.inf), np.full(n, -1)
    if not len(seg) or not n:
        return dist, which
    p0, p1 = seg[:, :2] - o, seg[:, 2:] - o
    a0 = np.arctan2(p0[:, 1], p0[:, 0]) % TAU
    a1 = np.arctan2(p1[:, 1], p1[:, 0]) % TAU
    d = (a1 - a0) % TAU
    flip = d > math.pi
    start = np.where(flip, a1, a0)
    span = np.where(flip, TAU - d, d)
    a = angles % TAU
    order = np.argsort(a)
    sa = np.concatenate([a[order], a[order] + TAU])
    si = np.concatenate([order, order])
    lo = np.searchsorted(sa, start - 1e-12)
    hi = np.searchsorted(sa, start + span + 1e-12, side="right")
    count = hi - lo
    s = np.repeat(np.arange(len(seg)), count)
    r = si[np.repeat(lo, count) + np.arange(count.sum()) - np.repeat(np.cumsum(count) - count, count)]
    ux, uy = np.cos(angles[r]), np.sin(angles[r])
    wx, wy = p0[s, 0], p0[s, 1]
    ex, ey = p1[s, 0] - wx, p1[s, 1] - wy
    den = ux * ey - uy * ex
    with np.errstate(divide="ignore", invalid="ignore"):
        t = (wx * ey - wy * ex) / den
        f = (wx * uy - wy * ux) / den
    ok = (np.abs(den) > 1e-12) & (t > 1e-9) & (f >= -1e-9) & (f <= 1 + 1e-9)
    r, s, t = r[ok], s[ok], t[ok]
    k = np.lexsort((t, r))
    r, s, t = r[k], s[k], t[k]
    first = np.r_[True, r[1:] != r[:-1]] if len(r) else np.zeros(0, bool)
    dist[r[first]], which[r[first]] = t[first], s[first]
    return dist, which


def _cylinder(q: np.ndarray, h: float, d: np.ndarray, r: float, z0: float, z1: float) -> np.ndarray:
    """How far rays from eyes `q` (plan x, y) from a vertical cylinder's axis and `h` high run along `d`
    (unit, (n, 3)) before meeting the cylinder of radius `r` from `z0` up to `z1`: its top, from above, or its
    side, from outside; inf where they miss."""
    t = np.full(len(d), np.inf)
    if h > z1:  # down onto its top
        with np.errstate(divide="ignore", invalid="ignore"):
            tc = np.where(d[:, 2] < -1e-9, (z1 - h) / d[:, 2], np.inf)
        at = q + d[:, :2] * np.where(np.isfinite(tc), tc, 0)[:, None]
        t = np.where(np.isfinite(tc) & ((at**2).sum(axis=1) <= r * r), tc, t)
    if q @ q > r * r:  # the eyes outside it: its side
        a = (d[:, :2] ** 2).sum(axis=1)
        b = 2 * (d[:, :2] @ q)
        disc = b * b - 4 * a * (q @ q - r * r)
        with np.errstate(divide="ignore", invalid="ignore"):
            t1 = (-b - np.sqrt(np.maximum(disc, 0))) / (2 * a)
        z = h + d[:, 2] * t1
        side = (a > 1e-12) & (disc >= 0) & (t1 > 0) & (z >= z0) & (z <= z1)
        t = np.where(side, np.minimum(t, t1), t)
    return t


def body_hit(o: np.ndarray, d: np.ndarray, body, p: VisionParams) -> np.ndarray:
    """How far each ray from eyes at `o` along `d` (unit, (n, 3)) runs before meeting the body standing at
    `body` (plan x, y): the torso and the neck; inf where it misses (or with no body)."""
    if body is None:
        return np.full(len(d), np.inf)
    h = float(o[2])
    q = o[:2] - np.asarray(body, float)
    top = p.shoulders * h
    return np.minimum(_cylinder(q, h, d, p.torso * h, 0.0, top), _cylinder(q, h, d, p.neck * h, top, h))


def head_frame(forward, up) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Orthonormal (line of sight, up, left) from a posed head's gaze and up (plan axes, z up)."""
    f = np.asarray(forward, float)
    f = f / np.linalg.norm(f)
    u = np.asarray(up, float)
    u = u - f * (u @ f)
    if np.linalg.norm(u) < 1e-6:  # up along the gaze: any square up
        u = np.cross(f, [1.0, 0, 0] if abs(f[0]) < 0.9 else [0, 1.0, 0])
    u = u / np.linalg.norm(u)
    return f, u, np.cross(u, f)


ISOPTER = ("temporal", "up_temporal", "up", "up_nasal", "nasal", "down_nasal", "down", "down_temporal")


def _isopter(meridian, p: VisionParams) -> tuple[np.ndarray, np.ndarray]:
    """How far from the line of sight (radians) the field reaches along `meridian` (radians about the line
    of sight, counter-clockwise from the head's right as the eyes look): the whole field (either eye) and
    the part both eyes see. The right eye's isopter runs smoothly (a closed Catmull-Rom spline) through its
    eight measured reaches, temporal at 0; the left eye's is it mirrored."""
    reach = np.radians([getattr(p, k) for k in ISOPTER]).astype(np.float32)

    def eye(m):
        t = (np.asarray(m, np.float32) % TAU) / (TAU / 8)
        i = np.floor(t).astype(int)
        s = (t - i).astype(np.float32)
        a, b, c, d = (reach[(i + k) % 8] for k in (-1, 0, 1, 2))
        return b + 0.5 * s * (c - a + s * (2 * a - 5 * b + 4 * c - d + s * (3 * (b - c) + d - a)))

    right, left = eye(meridian), eye(math.pi - np.asarray(meridian))
    return np.maximum(right, left), np.minimum(right, left)


def _in_field(theta, e, frame, p: VisionParams) -> tuple[np.ndarray, np.ndarray]:
    """Whether the sight lines at plan bearings `theta` and elevations `e` (radians, broadcast) are in the
    whole field and in the part both eyes see, for a head `frame` (line of sight, up, left)."""
    f, u, left = frame
    theta, e = np.asarray(theta, np.float32), np.asarray(e, np.float32)  # single precision: twice as fast
    ce, se = np.cos(e), np.sin(e)
    x, y = ce * np.cos(theta), ce * np.sin(theta)

    def dot(v):
        return x * v[0] + y * v[1] + se * v[2]

    ahead, above, right = dot(f), dot(u), -dot(left)
    t = (np.arctan2(above, right) % TAU) * (MERIDIANS / TAU)  # the line's meridian, in table steps
    i = np.minimum(t.astype(np.int32), MERIDIANS - 1)  # a meridian a hair under a turn rounds to a whole one
    s = t - i
    whole, both = _isopter_table(p)
    lerp = lambda r: r[i] + s * (r[i + 1] - r[i])  # noqa: E731
    # a unit sight line is within `reach` of the line of sight when its cosine there is at least cos(reach)
    return ahead >= lerp(whole), ahead >= lerp(both)


@lru_cache(maxsize=8)
def _isopter_table(p: VisionParams) -> tuple[np.ndarray, np.ndarray]:
    """The cosine of `_isopter` every 1 / MERIDIANS of a turn, closed (its first entry repeated), to look up
    by meridian: the whole field's and both eyes'."""
    whole, both = _isopter(np.arange(MERIDIANS + 1) * (TAU / MERIDIANS), p)
    return np.cos(whole).astype(np.float32), np.cos(both).astype(np.float32)


def _bands(theta: np.ndarray, frame, p: VisionParams) -> np.ndarray:
    """The highest and lowest elevation (radians) of the field's sight lines at each bearing `theta`: (4, n),
    the whole field's top and bottom, then those of the part both eyes see; nan where it has none."""
    e = np.radians(np.linspace(-90, 90, ELEVATIONS))
    m, n = len(e), len(theta)
    ins, outs, has = [], [], []
    for inside in _in_field(theta[:, None], e[None, :], frame, p):
        top = m - 1 - np.argmax(inside[:, ::-1], axis=1)
        bot = np.argmax(inside, axis=1)
        ins += [top, bot]
        outs += [top + 1, bot - 1]
        has += [inside.any(axis=1)] * 2
    i_in, i_out, has = np.concatenate(ins), np.concatenate(outs), np.concatenate(has)
    th, both = np.tile(theta, 4), np.repeat([False, False, True, True], n)
    a, b = e[i_in], e[np.clip(i_out, 0, m - 1)]
    for _ in range(REFINE):  # between the last elevation inside and the next outside
        mid = (a + b) / 2
        whole, overlap = _in_field(th, mid, frame, p)
        ok = np.where(both, overlap, whole)
        a, b = np.where(ok, mid, a), np.where(ok, b, mid)
    edge = (i_out >= 0) & (i_out < m)
    return np.where(has, np.where(edge, a, e[i_in]), np.nan).reshape(4, n)


def _disc(q: np.ndarray, theta: np.ndarray, r: float) -> tuple[np.ndarray, np.ndarray]:
    """Where lines along bearings `theta` from a point `q` from a disc's centre enter and leave the disc of
    radius `r` (0 if they start inside it); (inf, -inf) where they miss it."""
    b = q[0] * np.cos(theta) + q[1] * np.sin(theta)
    disc = b * b - (q @ q - r * r)
    root = np.sqrt(np.maximum(disc, 0))
    hit = (disc >= 0) & (root - b > 0)
    return np.where(hit, np.maximum(-b - root, 0), np.inf), np.where(hit, root - b, -np.inf)


def _star(o: np.ndarray, theta: np.ndarray, r: np.ndarray) -> BaseGeometry:
    """The region about `o` reaching `r` along each bearing `theta` (sorted), straight between them."""
    pts = o + np.column_stack([np.cos(theta), np.sin(theta)]) * r[:, None]
    keep = np.r_[True, np.any(np.abs(np.diff(pts, axis=0)) > 1e-9, axis=1)]
    pts = pts[keep]
    if len(pts) < 3:
        return Polygon()
    return shapely.make_valid(Polygon(pts)).buffer(0)


def _sweep(g: BaseGeometry, o: np.ndarray, k0: float, k1: float) -> BaseGeometry:
    """The region `g` sweeps scaled about `o` by every factor from `k0` to `k1`: the floor a prism standing on
    `g` hides from eyes above `o` (a point at height z of the prism lands on the floor scaled by h / (h - z)).
    It is `g` at both ends and, between them, the quadrilateral each of its edges sweeps."""
    ends = [scale(g, k0, k0, origin=(o[0], o[1])), scale(g, k1, k1, origin=(o[0], o[1]))]
    edges = [np.asarray(r.coords) - o for q in polygons_of(g) for r in (q.exterior, *q.interiors)]
    if not edges:
        return unary_union(ends)
    a = np.vstack([c[:-1] for c in edges])
    b = np.vstack([c[1:] for c in edges])
    quads = np.stack([o + k0 * a, o + k0 * b, o + k1 * b, o + k1 * a], axis=1)
    return unary_union([*ends, *shapely.polygons(quads)]).buffer(0)


def _ends_hull(g: BaseGeometry, o: np.ndarray, k0: float, k1: float) -> BaseGeometry:
    """The hull of convex `g` scaled about `o` by `k0` and by `k1`: the region it sweeps between them (each
    point between is k·c for c in `g`, k between the two)."""
    c = shapely.get_coordinates(g) - o
    return shapely.multipoints(np.vstack([o + k0 * c, o + k1 * c])).convex_hull


def _shadows(eye: np.ndarray, body, p: VisionParams, low, big: float) -> BaseGeometry:
    """The floor hidden from eyes at `eye` (plan metres, z above the floor) by their own body (at `body`; None:
    none) and by what they see over (`low`: (footprint, top), only those in sight: floor seen past anything
    else is not behind it), out to `big` m."""
    h, o = float(eye[2]), eye[:2]
    parts = [
        (_ends_hull if g.convex_hull.area - g.area < 1e-9 else _sweep)(g, o, 1.0, h / (h - top))
        for g, top in low
        if 0 < top < h
    ]
    if body is not None:
        k = 1 / (1 - p.shoulders)  # the shoulders' height lands on the floor scaled by this
        at = Point(body[0], body[1])
        torso, neck = at.buffer(p.torso * h, quad_segs=16), at.buffer(p.neck * h, quad_segs=16)
        # a disc swept about a point is the hull of its two ends
        parts.append(_ends_hull(torso, o, 1.0, k))
        gap = at.distance(Point(o)) - p.neck * h
        if gap > 0:  # eyes over the neck itself see past it
            parts.append(_ends_hull(neck, o, k, big / gap + k))
    return unary_union(parts) if parts else Polygon()


def _part(g: BaseGeometry, o: np.ndarray) -> BaseGeometry:
    """`g`'s polygon containing `o` or nearest it (sight is connected to the eyes)."""
    parts = polygons_of(g)
    if len(parts) <= 1:
        return parts[0] if parts else Polygon()
    at = Point(o)
    return min(parts, key=lambda q: q.distance(at))


@dataclass(frozen=True)
class View:
    """One field of view across a plan. Per bearing (`bearing`, radians, sorted; `even`: every `step`, the
    bearings the reports count): how far its sight lines reach across the plan before anything stops them
    (`reach`, m; inf: on to the walls; 0: the field does not reach the plan there) and how far it is to
    what stops sight there (`wall`, m) and what that is (`wall_hit`, Hit). Where it lands on the plan: the
    floor it sees (`footprint`) and the part of it both eyes see (`binocular`). Where the line
    of sight ends (`gaze`, plan metres, z up), how far (`gaze_dist`, m) and on what (`gaze_hit`)."""

    eye: np.ndarray
    forward: np.ndarray
    up: np.ndarray
    left: np.ndarray
    body: np.ndarray | None
    origin: np.ndarray
    bearing: np.ndarray
    even: np.ndarray
    reach: np.ndarray
    wall: np.ndarray
    wall_hit: np.ndarray
    footprint: BaseGeometry
    binocular: BaseGeometry
    gaze: np.ndarray
    gaze_dist: float
    gaze_hit: Hit
    occ: Occluders

    @property
    def counted(self) -> np.ndarray:
        """The bearings the reports count: every `step` where the field reaches the plan."""
        return self.even & (self.reach > 0)

    def ends(self) -> tuple[np.ndarray, np.ndarray]:
        """Per bearing, what ends the field's reach across the plan (Hit: a wall, the outline, or the floor
        before them) and how far from the eyes."""
        to_wall = self.reach >= self.wall
        return np.where(to_wall, self.wall_hit, Hit.FLOOR), np.where(to_wall, self.wall, self.reach)

    def exits(self, points: np.ndarray) -> list[tuple[str, str]]:
        """What views out leaving the plan at `points` (n, 2) pass through, once each: (kind, id) of a window
        or door on the outline, ("railing", "") over a wall seen over, ("edge", "") past the plan's edge."""
        if not len(points):
            return []
        pts = shapely.points(points)
        best = np.full(len(points), np.inf)
        name: list[tuple[str, str]] = [("edge", "")] * len(points)
        for kind, oid, g in self.occ.exits:
            d = shapely.distance(g, pts)
            for i in np.flatnonzero((d < best) & (d <= EXIT)):
                best[i], name[i] = d[i], (kind, oid)
        if not self.occ.railings.is_empty:
            d = shapely.distance(self.occ.railings, pts)
            for i in np.flatnonzero((d < best) & (d <= EXIT)):
                best[i], name[i] = d[i], ("railing", "")
        return list(dict.fromkeys(name))

    @property
    def depth(self) -> tuple[float, float]:
        """The vision z-buffer's near and far depths: the straight distance from the eyes (m) to the nearest
        and the farthest floor the field sees; (0, 0) when it sees none."""
        if self.footprint.is_empty:
            return 0.0, 0.0
        eye = Point(self.eye[:2])
        corners = shapely.get_coordinates(self.footprint) - self.eye[:2]  # the farthest point is a corner
        h2 = float(self.eye[2]) ** 2
        near = math.sqrt(self.footprint.distance(eye) ** 2 + h2)
        return near, math.sqrt(float(np.max(np.einsum("ij,ij->i", corners, corners))) + h2)

    def priority(self, points) -> np.ndarray:
        """The vision z-buffer at plan `points` (n, 2): 1 at the nearest floor the field sees, 0 at the
        farthest, linearly in the straight distance from the eyes; 0 where it sees no floor. The reference for
        the workbench's gradient: the API sends only `depth`, and web/src/fov.ts ranks by it the same way."""
        pts = np.asarray(points, float).reshape(-1, 2)
        near, far = self.depth
        if far <= 0:
            return np.zeros(len(pts))
        d = np.sqrt(((pts - self.eye[:2]) ** 2).sum(axis=1) + float(self.eye[2]) ** 2)
        seen = shapely.contains_xy(self.footprint, pts[:, 0], pts[:, 1])
        return np.where(seen, np.clip((far - d) / max(far - near, 1e-9), 0, 1), 0.0)

    def point(self, i: np.ndarray, dist: np.ndarray) -> np.ndarray:
        """Plan points `dist` m from the eyes along bearings `i`."""
        th = self.bearing[i]
        return self.origin + np.column_stack([np.cos(th), np.sin(th)]) * np.asarray(dist)[:, None]


def look(occ: Occluders, eye, forward, up, p: VisionParams, body=None) -> View:
    """The field of view of eyes at `eye` (plan metres, z above the floor) along `forward`, the head's top
    toward `up`, across a plan's `occ` (for eyes at that height); the body they belong to stands at `body`
    (plan x, y; None: no body)."""
    frame = f, u, left = head_frame(forward, up)
    e3 = np.asarray(eye, float).copy()
    h = e3[2] = max(e3[2], 0.01)
    b = None if body is None else np.asarray(body, float)
    # where sight starts on the plan: the eyes, or out of a wall they lean into
    o = e3[:2].copy()
    if shapely.contains_xy(occ.solid, o[0], o[1]):
        if b is not None and not shapely.contains_xy(occ.solid, b[0], b[1]):
            o = b.copy()
        else:
            q = np.asarray(nearest_points(occ.solid.boundary, Point(o))[0].coords[0])
            o = q + (q - o) / max(np.linalg.norm(q - o), 1e-9) * 1e-3
    # bearings every `step` about the line of sight's, and the field's own side edges between them
    heading = math.atan2(f[1], f[0]) if math.hypot(f[0], f[1]) > 1e-6 else math.atan2(u[1], u[0])
    n = round(360 / p.step)
    even = heading + np.arange(n) * TAU / n
    grid = np.radians(np.linspace(-90, 90, ELEVATIONS))[None, :]

    def reaches(th: np.ndarray) -> np.ndarray:
        return _in_field(th[:, None], grid, frame, p)[0].any(axis=1)

    bands = _bands(even, frame, p)
    has = ~np.isnan(bands[0])
    flips = np.flatnonzero(has != np.roll(has, -1))
    a, c = even[flips], even[flips] + TAU / n  # the field reaches the plan at `a` iff it does at its bearing
    for _ in range(REFINE):
        m = (a + c) / 2
        same = reaches(m) == has[flips]
        a, c = np.where(same, m, a), np.where(same, c, m)
    edges = np.where(has[flips], a, c)
    theta = np.concatenate([even, edges]) % TAU
    order = np.argsort(theta)
    theta = theta[order]
    is_even = np.concatenate([np.ones(n, bool), np.zeros(len(edges), bool)])[order]
    top, bot, top_b, bot_b = np.concatenate([bands, _bands(edges, frame, p)], axis=1)[:, order]
    # where the field's sight lines meet the floor along each bearing, less what the body hides
    q = e3[:2] - b if b is not None else None
    hide_in, hide_out = np.full(len(theta), np.inf), np.full(len(theta), -np.inf)  # the torso's
    neck_from = np.full(len(theta), np.inf)
    if q is not None:
        t_in, t_out = _disc(q, theta, p.torso * h)
        hide_in, hide_out = t_in, t_out / (1 - p.shoulders)
        n_in, _ = _disc(q, theta, p.neck * h)
        neck_from = n_in / (1 - p.shoulders)

    def ground(top, bot):
        """Per bearing, where the field's lowest and highest sight lines meet the floor (m; nan: none)."""
        with np.errstate(divide="ignore", invalid="ignore"):
            near = np.where(bot < 0, h / np.tan(-bot), np.inf)
            far = np.where(top < 0, h / np.tan(-top), np.inf)
        return np.nan_to_num(near, nan=np.inf), np.nan_to_num(far, nan=-np.inf)

    # how far the field reaches across the plan (the reports): on to the walls where it takes in the horizon,
    # else to the furthest floor its body does not hide
    near, far = ground(top, bot)
    far_seen = np.minimum(far, neck_from)
    near_seen = np.where(hide_in <= near, np.maximum(near, hide_out), near)
    reach = np.where(top >= 0, np.inf, np.where(near_seen < far_seen, far_seen, 0.0))
    reach = np.where(np.isnan(top), 0.0, reach)
    # sight across the plan: rays at the bearings, and at and either side of every corner it may see
    big = occ.size
    wall, which = _cast(o, theta, occ)
    corners = np.unique(np.vstack([occ.seg[:, :2], occ.seg[:, 2:]]), axis=0)
    ca = np.arctan2(corners[:, 1] - o[1], corners[:, 0] - o[0]) % TAU
    cd = np.hypot(corners[:, 0] - o[0], corners[:, 1] - o[1])
    # a corner no further than what stops sight at the bearings either side of it is in sight; one further
    # (behind a wall, or a room's own inner corner, which those bearings meet short of) is tried by a ray of
    # its own
    k = np.searchsorted(theta, ca) % len(theta)
    w = np.nan_to_num(wall, posinf=big)
    nearby = np.maximum.reduce([w[(k + i) % len(theta)] for i in (-2, -1, 0, 1)])
    unsure = np.flatnonzero(cd > nearby + 1e-6)
    seen = np.ones(len(ca), bool)
    seen[unsure] = cd[unsure] <= _cast(o, ca[unsure], occ)[0] + 1e-6
    ca = ca[seen]
    extra = np.concatenate([ca - SIDE, ca, ca + SIDE])
    xd, _ = _cast(o, extra, occ)
    rays = np.concatenate([theta, extra % TAU])
    dists = np.minimum(np.concatenate([wall, xd]), big)
    order = np.argsort(rays, kind="stable")
    vis = _part(_star(o, rays[order], dists[order]), o)
    # the floor the field lands on, in sight and not hidden
    seen_over = [(g, top) for g, top in occ.low if vis.intersects(g)]
    hidden = _shadows(e3, b, p, seen_over, big)
    eyes = e3[:2]

    def ring(lo, hi) -> BaseGeometry:
        seen = lo < hi
        return _star(eyes, theta, np.where(seen, np.minimum(hi, big), 0.0)).difference(
            _star(eyes, theta, np.where(seen, np.minimum(lo, big), 0.0))
        )

    footprint = unary_union(polygons_of(vis.intersection(ring(near, far))))
    for cut in (hidden, occ.walls):
        if not (footprint.is_empty or cut.is_empty):
            footprint = unary_union(polygons_of(footprint.difference(cut)))
    binocular = unary_union(polygons_of(footprint.intersection(ring(*ground(top_b, bot_b)))))
    # the line of sight
    fh = math.hypot(f[0], f[1])
    t_body = float(body_hit(e3, f[None, :], b, p)[0])
    t_floor = h / -f[2] if f[2] < -1e-9 else math.inf
    t_wall, wall_kind = math.inf, Hit.OUT
    if fh > 1e-6:
        d, s = _cast(o, np.array([math.atan2(f[1], f[0])]), occ)
        t_wall = float(d[0]) / fh
        wall_kind = Hit(int(occ.kind[s[0]])) if s[0] >= 0 else Hit.OUT
    t = min(t_body, t_floor, t_wall)
    if not math.isfinite(t):
        gaze_hit, t = Hit.NONE, 0.0
    else:
        gaze_hit = Hit.BODY if t == t_body else Hit.FLOOR if t == t_floor else wall_kind
    gaze = e3 + f * t
    if gaze_hit == Hit.FLOOR:
        gaze[2] = 0.0
    return View(
        e3,
        f,
        u,
        left,
        b,
        o,
        theta,
        is_even,
        reach,
        np.nan_to_num(wall, posinf=big),
        np.where(which >= 0, occ.kind[np.maximum(which, 0)], Hit.OUT).astype(np.uint8),
        footprint,
        binocular,
        gaze,
        t,
        gaze_hit,
        occ,
    )


def outline(g: BaseGeometry) -> list[list[list[list[float]]]]:
    """A field's polygons for the workbench: each part's rings, its outline then its holes (plan metres, mm),
    less the corners that move them under a millimetre (the rays' points along a wall, a curve's finest
    steps). Slivers under a square centimetre are left out."""
    out = []
    for part in polygons_of(g.simplify(1e-3)):
        if part.area < 1e-4:
            continue
        rings = [np.asarray(r.coords)[:-1] for r in (part.exterior, *part.interiors)]
        out.append([[[round(float(x), 3), round(float(y), 3)] for x, y in r] for r in rings if len(r) >= 3])
    return out


__all__ = [
    "ISOPTER",
    "Hit",
    "Occluders",
    "View",
    "VisionParams",
    "body_hit",
    "head_frame",
    "load_vision_params",
    "look",
    "occluders",
    "outline",
]

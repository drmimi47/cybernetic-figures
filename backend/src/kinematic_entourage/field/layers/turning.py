"""Turning space: can a wheelchair user turn around *here*?

A cell scores by the turning spaces that fit on the floor and include it (ADR 0008), not by
where a circle's centre may stand:
- **Circle**. The cell's value comes from the largest circle that fits in the free floor and
  covers it (the floor's *local thickness*, measured in quarter-cell steps so the grey is
  continuous), on a three-point scale:
    `start_diameter`   4'-0" -> 0   a chair's length (ADA 305.3): it cannot turn in place
    `full_diameter`    5'-0" -> `minimum_value`   the legal minimum (ADA 2010 304.3.1)
    `comfort_diameter` 5'-7" -> 1   ICC A117.1-2017 304.3.1 (1700 mm), sized from newer
                                    wheelchair anthropometry
  A corridor exactly 5'-0" wide reads `minimum_value` across its whole width.
- **T-shaped turn** (304.3.2): a T inside a 5'-0" square, arms and base 3'-0" wide. It fits
  where two 3'-0" passages meet; it is legal but needs a three-point turn, so the full T scores
  `t_turn_value`; smaller Ts (down to start/full of its size, the circles' ratio) get partial
  credit. The T is tried in four directions at each of the plan's dominant wall angles.
- **Repositioning**: inside a turning space the value is highest where the chair can turn on
  the spot (a fitting space is centred here) and falls to `reposition_value` of it at the rim,
  where the chair must first shift up to one radius (half the T's square) to centre itself.
  This is the gradient within each space: open floor reads white, wall edges and corners grey.
- **Rolling to a turning space** (ADR 0030): floor a wheelchair can pass but not turn on (door
  gaps, which every chair fits through, and passages at least `pass_width` wide) takes the value
  of the best turning space it can roll to, falling with the distance rolled at the repositioning
  rate (1 - `reposition_value`) per `full_diameter` / 2. Doorways read like the floor beside
  them, and a passage too narrow to turn in darkens with its distance from a place to turn.
- Edges are anti-aliased with a one-cell blur over the free floor, so rotated plans do not
  show grid staircases.

Turning spaces stay inside the plan (the open ground beyond the entrance does not count). The
body radius does not enter: the wheelchair profile's passing width is the placement mask.
Knee and toe space under counters (304.3) is ignored while plans are served without furniture.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import ndimage
from scipy.signal import fftconvolve
from shapely import affinity
from shapely.geometry import box
from shapely.geometry import shape as as_shape

from .. import sight
from ..grid import Grid
from .base import LayerDef, param, ramp

# ADA 304.3.2 T-shaped turning space, in a 5'-0" square: 3'-0" deep crossbar, 3'-0" wide base
T_SQUARE, T_ARM = 1.524, 0.9144
# dominant wall angles tried for the T: up to this many, at least this far apart (degrees, mod 90)
T_ANGLES, T_ANGLE_GAP = 2, 10.0
# T sizes tried, from the full ADA T down toward the smallest credited one
T_SIZES = 4
# radius step of the local thickness, in grid cells (finer = smoother grey, slower)
STEP_CELLS = 0.25
# anti-aliasing blur over the free floor, in grid cells (display scale, not a tunable)
AA_CELLS = 1.0


@dataclass(frozen=True)
class Params:
    start_diameter: float = param(1.2192, "Widest circle with no credit: a wheelchair's length (ADA 305.3: 4'-0\")", "m", 0.6, 1.6, 0.05)
    full_diameter: float = param(1.524, "Legal minimum circle (ADA 2010 304.3.1: 5'-0\"); scores minimum_value", "m", 0.9, 2.5, 0.05)
    comfort_diameter: float = param(1.7018, "Circle with full credit (ICC A117.1-2017 304.3.1: 5'-7\" / 1700 mm)", "m", 0.9, 3.0, 0.05)
    minimum_value: float = param(0.8, "Value of the legal minimum circle", "", 0.0, 1.0, 0.05)
    reposition_value: float = param(0.7, "Value at the rim of a turning space, relative to its centre (the chair shifts to centre itself first)", "", 0.0, 1.0, 0.05)
    t_turn_value: float = param(0.6, "Value of the full T-shaped turn (ADA 304.3.2: legal, but a three-point turn)", "", 0.0, 1.0, 0.05)
    pass_width: float = param(0.8128, "Narrowest passage a wheelchair rolls through to a turning space (ADA 404.2.3 / 403.5.1: 32\"); door gaps always pass", "m", 0.6, 1.2, 0.01)


def diameter_value(d: float, p: Params) -> float:
    """Credit for a turning circle of diameter d: 0 at start, minimum_value at full, 1 at comfort."""
    if d >= max(p.comfort_diameter, p.full_diameter):
        return 1.0
    if d >= p.full_diameter:
        return p.minimum_value + (1 - p.minimum_value) * float(ramp(np.array(d), p.full_diameter, p.comfort_diameter))
    if p.full_diameter <= p.start_diameter:
        return 0.0
    return p.minimum_value * float(ramp(np.array(d), p.start_diameter, p.full_diameter))


def circle_score(free: np.ndarray, res: float, p: Params) -> np.ndarray:
    """Best circle credit per cell: diameter_value of a fitting circle covering the cell, times the
    repositioning factor (1 at that circle's centre, reposition_value at its rim)."""
    edt = np.maximum(ndimage.distance_transform_edt(free) * res - res / 2, 0)
    out = np.zeros(free.shape)
    hi = max(p.full_diameter, p.comfort_diameter) / 2
    for r in np.arange(hi, p.start_diameter / 2, -res * STEP_CELLS):  # largest first; a cell keeps its best
        centres = edt >= r - 1e-9
        if not centres.any():
            continue
        d = ndimage.distance_transform_edt(~centres) * res  # to the nearest centre of a fitting circle
        out = np.maximum(out, diameter_value(2 * r, p) * reposition(d, r, p) * (d <= r + 1e-9))
    return out * free


def reposition(d: np.ndarray, reach: float, p: Params) -> np.ndarray:
    """1 where a turning space is centred on the cell, reposition_value at distance `reach`."""
    return 1 - (1 - p.reposition_value) * np.clip(d / reach, 0, 1)


def wall_angles(level) -> list[float]:
    """Up to T_ANGLES dominant wall directions (degrees mod 90), length weighted."""
    hist = np.zeros(90)
    for w in level.walls:
        g = as_shape(w.geometry)
        for poly in getattr(g, "geoms", [g]):
            xy = np.asarray(poly.exterior.coords)
            d = np.diff(xy, axis=0)
            ang = np.degrees(np.arctan2(d[:, 1], d[:, 0])) % 90
            np.add.at(hist, np.round(ang).astype(int) % 90, np.hypot(d[:, 0], d[:, 1]))
    if not hist.any():
        return [0.0]
    smooth = sum(np.roll(hist, k) for k in (-1, 0, 1))
    picked: list[float] = []
    for a in np.argsort(-smooth):
        if smooth[a] <= 0 or len(picked) == T_ANGLES:
            break
        if all(min(abs(a - b), 90 - abs(a - b)) >= T_ANGLE_GAP for b in picked):
            picked.append(float(a))
    return picked


def t_kernels(res: float, angles: list[float], size: float = 1.0) -> list[np.ndarray]:
    """Rasterised T shapes (crossbar on top, base below, centred on the square) per direction,
    scaled by `size` (1 = the ADA T in a 5'-0" square)."""
    h, arm = T_SQUARE * size / 2, T_ARM * size
    t = box(-h, h - arm, h, h).union(box(-arm / 2, -h, arm / 2, h - arm))
    n = int(np.ceil(T_SQUARE * size * 1.5 / res)) | 1
    g = Grid(-n * res / 2, -n * res / 2, res, n, n)
    return [g.rasterize(affinity.rotate(t, base + quarter, origin=(0, 0))).astype(float)
            for base in angles for quarter in (0, 90, 180, 270)]


def t_score(free: np.ndarray, kernels: list[np.ndarray], res: float, reach: float, p: Params) -> np.ndarray:
    """Cells inside some T that fits entirely on free floor (morphological opening by each T),
    times the repositioning factor from that T's centre (reach = centre to the square's corner)."""
    blocked = (~free).astype(float)
    out = np.zeros(free.shape)
    for k in kernels:
        fits = fftconvolve(blocked, k[::-1, ::-1], mode="same") < 0.5  # no blocked cell under the T
        fits &= free
        if fits.any():
            inside = fftconvolve(fits.astype(float), k, mode="same") > 0.5
            d = ndimage.distance_transform_edt(~fits) * res
            out = np.maximum(out, reposition(d, reach, p) * inside)
    return out * free


def tee_score(free: np.ndarray, res: float, angles: list[float], p: Params) -> np.ndarray:
    """Best T-turn credit per cell: the full T scores t_turn_value, smaller Ts proportionally
    less, reaching 0 at start/full of the full size (the same ratio as the circles)."""
    s0 = min(p.start_diameter / p.full_diameter, 1.0) if p.full_diameter > 0 else 1.0
    out = np.zeros(free.shape)
    for size in np.linspace(1.0, s0, T_SIZES, endpoint=False):  # largest first
        value = p.t_turn_value * ((size - s0) / (1 - s0) if s0 < 1 else 1.0)
        reach = T_SQUARE * size / np.sqrt(2)
        out = np.maximum(out, t_score(free, t_kernels(res, angles, size), res, reach, p) * value)
    return out


def passable(ctx, free: np.ndarray, res: float, p: Params) -> np.ndarray:
    """Floor a wheelchair can roll over: where a `pass_width` disc fits (morphological opening),
    plus every door gap (all standard doors take a chair, whatever width the plan draws)."""
    centres = ndimage.distance_transform_edt(free) * res - res / 2 >= p.pass_width / 2 - 1e-9
    out = ndimage.distance_transform_edt(~centres) * res <= p.pass_width / 2 + 1e-9 if centres.any() else centres
    for cells in sight.door_cells(ctx).values():
        out = out | cells
    return out & free


def roll(turn: np.ndarray, can_pass: np.ndarray, res: float, p: Params) -> np.ndarray:
    """Best turning value reachable over passable floor, less the distance rolled to it times the
    repositioning rate (1 - reposition_value per full_diameter / 2): max(turn(y) - rate * d(x, y))
    by an 8-neighbour sweep, kept where it beats the cell's own turning value."""
    rate = (1 - p.reposition_value) / (p.full_diameter / 2) if p.full_diameter > 0 else np.inf
    if not np.isfinite(rate) or rate <= 0 or not turn.any():
        return turn
    straight, diagonal = rate * res, rate * res * np.sqrt(2)
    cross = np.array([[0, 1, 0], [1, 0, 1], [0, 1, 0]], bool)
    corners = np.array([[1, 0, 1], [0, 0, 0], [1, 0, 1]], bool)
    v = turn.copy()
    for _ in range(int(np.ceil(1 / straight)) + 1):  # a value cannot travel further than 1 / rate
        reach = np.maximum(ndimage.grey_dilation(v, footprint=cross, mode="constant", cval=0) - straight,
                           ndimage.grey_dilation(v, footprint=corners, mode="constant", cval=0) - diagonal)
        nxt = np.where(can_pass, np.maximum(v, reach), v)
        if np.array_equal(nxt, v):
            break
        v = nxt
    return v


def antialias(v: np.ndarray, free: np.ndarray) -> np.ndarray:
    """Blur by AA_CELLS over the free floor only (normalised, so walls do not darken edges)."""
    if AA_CELLS <= 0:
        return v
    w = ndimage.gaussian_filter(free.astype(float), AA_CELLS)
    return np.where(free, ndimage.gaussian_filter(v * free, AA_CELLS) / np.maximum(w, 1e-9), 0.0)


def compute(ctx, radius: float, activity: str, p: Params) -> np.ndarray:
    # the body radius does not enter, so one result (cached on the context) serves every radius
    key = ("turning", p)
    if key not in ctx.memo:
        g = ctx.grid
        free = ctx.free  # inside the plan only: the apron beyond the entrance is not floor to turn on
        circle = circle_score(free, g.res, p)
        tee = tee_score(free, g.res, wall_angles(ctx.level), p)
        turn = roll(np.maximum(circle, tee), passable(ctx, free, g.res, p), g.res, p)
        ctx.memo[key] = np.clip(antialias(turn, free), 0, 1).astype(np.float32)
    return ctx.memo[key]


LAYER = LayerDef(
    name="turning",
    label="Wheelchair turning space",
    summary="Where a wheelchair can turn around: white in a 5'-7\" circle (ICC A117.1-2017), light grey in the "
    "5'-0\" ADA minimum, darker for a T-turn or smaller circle, black where none fits. Dimmer toward each "
    "space's rim; doorways and narrow passages take the value of the turning space they lead to, dimmer the "
    "further away it is.",
    rationale="ADA 2010 304.3 turning space (circle or T); slide 17 wheelchair check. Each spot takes the best "
    "turning space covering it, so a corridor that allows a turn reads bright across its width (ADR "
    "0008); a chair rolls through any doorway to turn beyond it (ADR 0030).",
    params=Params,
    compute=compute,
)

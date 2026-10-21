"""Sight at standing eye height, used by the Exterior Visibility layer `exterior_visibility` (ADR 0013).

What a standing person can see across, from plan geometry and heights only:

- **Transparent**: room floor not covered by obstacles at least eye height high; walls lower
  than eye height (railings, half walls, parapets: `Wall.height`); windows whose sill is
  below eye height (`Opening.sill_height`; unknown = transparent), interior windows included.
- **Opaque**: walls and obstacles of unknown height or at least eye height; door gaps, except
  doors that stand open for the layer (`open_doors`; Exterior Visibility opens them all, ADR 0027) and doors
  onto open-air floor, which are taken to be glazed.
- **Outside**: undrawn ground connected to the edge of the grid. Undrawn holes inside the plan
  (shafts, stair voids) are not outside.
- **Open-air floor**: floor whose edge meets the outside across a low wall, or directly along at
  least `min_edge` (balconies, loggias, terraces), found from geometry, not from room types.

Views to the outside start at **sources**, short segments on the boundary between the plan and
the outside through which the outside can be seen:
- each exterior window (one side outside, the other not), along its centre line;
- each entrance, along its door gap's centre line: the doorway is a view to the outside like a window (ADR 0029);
- the plan outline where its inside is open-air floor or a low wall (a balcony's railing).
A window onto a balcony is not a source: the view passes through it and across the balcony to
the railing, where the source is.

Everything here is deterministic and cached on the Context (`Context.cached`).
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from itertools import pairwise

import numpy as np
from scipy import ndimage
from shapely.geometry import LineString, Polygon, shape
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

from ..geometry import centre_line, polygons_of
from .context import thin_wall_cores
from .entrances import ONE_SIDED, PROBE_DEPTH, door_axes, probe_strip
from .grid import Grid

_CROSS = ndimage.generate_binary_structure(2, 1)


def _blocks(height: float | None, eye_height: float) -> bool:
    return height is None or height >= eye_height


def _drawn(ctx):
    """Everything the plan draws: walkable floor, walls and openings."""
    return unary_union([ctx.walk_geom, ctx.walls_geom, *(shape(o.geometry) for o in ctx.level.openings)])


def door_cells(ctx) -> dict[str, np.ndarray]:
    """Cells of each door gap, at least one cell thick across the wall (so a closed door seals)."""

    def build():
        g, out = ctx.grid, {}
        for d in ctx.doors:
            gap = shape(d.geometry)
            cells = g.rasterize(gap)
            cl = centre_line(gap)
            if cl is not None:
                cells |= g.rasterize(cl[0].buffer(g.res * 0.501, cap_style="flat"))
            out[d.id] = cells
        return out

    return ctx.cached(("door_cells",), build)


def low_walls(ctx, eye_height: float) -> np.ndarray:
    """Wall cells a standing eye sees over (walls lower than eye height, not shared with taller walls)."""

    def build():
        g, lv = ctx.grid, ctx.level
        tall = [w for w in lv.walls if _blocks(w.height, eye_height)]
        geoms = [shape(w.geometry) for w in tall]
        opaque = g.rasterize(unary_union(geoms) if geoms else Polygon()) | g.rasterize(thin_wall_cores(lv, g.res, tall))
        return ctx.wall_r & ~opaque

    return ctx.cached(("low_walls", round(eye_height, 3)), build)


def outside(ctx) -> np.ndarray:
    """Undrawn ground connected to the grid edge (the open air around the plan)."""

    def build():
        lab, _ = ndimage.label(~ctx.grid.rasterize(_drawn(ctx)), structure=_CROSS)
        edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
        return np.isin(lab, edge[edge > 0])

    return ctx.cached(("outside",), build)


def open_air(ctx, eye_height: float, min_edge: float) -> np.ndarray:
    """Floor in the open air: rooms (split at door gaps) whose edge meets the outside across a low
    wall, or directly along a stretch at least `min_edge` long. Contact beside an entrance (within
    the entrances' probe depth) and shorter slits (wall pieces that do not quite meet) do not count."""

    def build():
        g = ctx.grid
        out, low, cells = outside(ctx), low_walls(ctx, eye_height), door_cells(ctx)
        gaps = np.zeros(g.shape, bool)
        for c in cells.values():
            gaps |= c
        ent = np.zeros(g.shape, bool)
        for e in ctx.entrances:
            if e.door.id in cells:
                ent |= cells[e.door.id]
        near_entrance = ndimage.binary_dilation(ent, _CROSS, iterations=max(1, math.ceil(PROBE_DEPTH / g.res)))
        floor = ctx.room_floor & ~gaps
        touch_out = ndimage.binary_dilation(out, _CROSS)
        contact = floor & touch_out & ~near_entrance
        runs, n = ndimage.label(contact, structure=np.ones((3, 3), bool))
        sizes = np.bincount(runs.ravel(), minlength=n + 1)
        long_runs = np.isin(runs, np.flatnonzero(sizes * g.res >= min_edge)) & (runs > 0)
        lw, _ = ndimage.label(low, structure=_CROSS)
        railings = np.isin(lw, np.unique(lw[low & touch_out]))
        railings &= lw > 0
        edge = long_runs | (floor & ndimage.binary_dilation(railings, _CROSS))
        lab, _ = ndimage.label(floor, structure=_CROSS)
        ids = np.unique(lab[edge])
        return np.isin(lab, ids[ids > 0])

    return ctx.cached(("open_air", round(eye_height, 3), round(min_edge, 3)), build)


def glazed_doors(ctx, eye_height: float, min_edge: float) -> frozenset[str]:
    """Doors onto open-air floor (balcony doors): taken to be glazed, so they never block sight."""

    def build():
        air = ndimage.binary_dilation(open_air(ctx, eye_height, min_edge), _CROSS, iterations=2)
        return frozenset(d for d, c in door_cells(ctx).items() if (c & air).any())

    return ctx.cached(("glazed", round(eye_height, 3), round(min_edge, 3)), build)


def sight_mask(ctx, eye_height: float, min_edge: float, open_doors: frozenset[str] = frozenset()) -> np.ndarray:
    """Cells a standing eye sees across. Door gaps are opaque unless in `open_doors` or glazed."""

    def build():
        g = ctx.grid
        see = ctx.see_through(eye_height) | low_walls(ctx, eye_height)
        wins = [
            shape(o.geometry).buffer(g.res / 2)
            for o in ctx.windows
            if o.sill_height is None or o.sill_height < eye_height
        ]
        if wins:
            see |= g.rasterize(unary_union(wins))
        keep = open_doors | glazed_doors(ctx, eye_height, min_edge)
        for d, cells in door_cells(ctx).items():
            if d not in keep:
                see &= ~cells
        return see

    return ctx.cached(("sight", round(eye_height, 3), round(min_edge, 3), open_doors), build)


@dataclass(frozen=True)
class Sources:
    """Sight sources: point q inside a transparent cell, and the segment a-b it stands for."""

    q: np.ndarray  # (n, 2) x, y
    a: np.ndarray  # (n, 2)
    b: np.ndarray  # (n, 2)

    def __len__(self) -> int:
        return len(self.q)


def _segments(line: LineString, spacing: float):
    """(a, b, centre) of consecutive pieces at most `spacing` long along a straight line."""
    (x0, y0), (x1, y1) = line.coords[0], line.coords[-1]
    n = max(1, math.ceil(line.length / spacing))
    t = np.linspace(0, 1, n + 1)
    pts = np.c_[x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]
    return pts[:-1], pts[1:], (pts[:-1] + pts[1:]) / 2


def _share(ctx, mask: np.ndarray, poly: Polygon) -> float:
    cells = ctx.grid.rasterize(poly)
    return float(mask[cells].mean()) if cells.any() else 0.0


def exterior_windows(ctx, eye_height: float) -> list:
    """Windows with the outside on one side only (the window's own geometry decides, not its flag)."""
    out = outside(ctx)
    found = []
    for o in ctx.windows:
        if not (o.sill_height is None or o.sill_height < eye_height):
            continue
        ax = door_axes(shape(o.geometry))
        if ax is None:
            continue
        c, u, n, width, thick = ax
        s = [_share(ctx, out, probe_strip(c, u, (n[0] * k, n[1] * k), width, thick / 2, PROBE_DEPTH)) for k in (1, -1)]
        if max(s) >= ONE_SIDED and min(s) < ONE_SIDED:
            found.append(o)
    return found


def exterior_visibility_sources(ctx, eye_height: float, spacing: float, min_edge: float) -> Sources:
    """Exterior windows and entrances (centre lines) and open edges of the outline (open-air floor, low walls)."""

    def build():
        g = ctx.grid
        qs, as_, bs = [], [], []
        # exterior windows, and entrances: their doors stand open for Exterior Visibility's sight (ADR 0027), so the
        # doorway is a view to the outside like a window
        gaps = [o.geometry for o in exterior_windows(ctx, eye_height)] + [e.door.geometry for e in ctx.entrances]
        for gap in gaps:
            cl = centre_line(shape(gap))
            if cl is None:
                continue
            a, b, q = _segments(cl[0], spacing)
            qs.append(q)
            as_.append(a)
            bs.append(b)
        # open edges: outline pieces whose inside neighbour is a low wall or open-air floor
        air = open_air(ctx, eye_height, min_edge) | low_walls(ctx, eye_height)
        probe = 0.75 * g.res
        for poly in polygons_of(_drawn(ctx)):
            ring = orient(poly, 1.0).exterior.coords  # counter-clockwise: the inside is on the left
            for (x0, y0), (x1, y1) in pairwise(ring):
                seg = LineString([(x0, y0), (x1, y1)])
                if seg.length < 1e-9:
                    continue
                tx, ty = (x1 - x0) / seg.length, (y1 - y0) / seg.length
                a, b, q = _segments(seg, spacing)
                inner = q + np.array([-ty, tx]) * probe
                iy = np.floor((inner[:, 1] - g.y0) / g.res).astype(int).clip(0, g.ny - 1)
                ix = np.floor((inner[:, 0] - g.x0) / g.res).astype(int).clip(0, g.nx - 1)
                ok = air[iy, ix]
                if ok.any():
                    qs.append(inner[ok])
                    as_.append(a[ok])
                    bs.append(b[ok])
        if not qs:
            z = np.zeros((0, 2))
            return Sources(z, z, z)
        return Sources(np.concatenate(qs), np.concatenate(as_), np.concatenate(bs))

    return ctx.cached(
        ("exterior_visibility_sources", round(eye_height, 3), round(spacing, 4), round(min_edge, 3)), build
    )


def visibility(ctx, see: np.ndarray, q: np.ndarray, rays: int):
    """For each source point, yields (cell slices, visible mask, dy, dx, r in metres) over the bounding
    box of what its rays reach. dy (column) and dx (row) broadcast; they point from the source to
    each cell centre."""
    g = ctx.grid
    oy, ox = (q[:, 1] - g.y0) / g.res - 0.5, (q[:, 0] - g.x0) / g.res - 0.5
    reach = math.hypot(g.nx, g.ny) * g.res  # the grid's diagonal
    dist = march_rays(see, g, oy, ox, rays, reach)
    ang = (np.arange(rays) + 0.5) * 2 * np.pi / rays
    for j in range(len(q)):
        ey, ex = oy[j] + np.sin(ang) * dist[j] / g.res, ox[j] + np.cos(ang) * dist[j] / g.res
        y0, y1 = max(int(np.floor(min(ey.min(), oy[j]))) - 1, 0), min(int(np.ceil(max(ey.max(), oy[j]))) + 2, g.ny)
        x0, x1 = max(int(np.floor(min(ex.min(), ox[j]))) - 1, 0), min(int(np.ceil(max(ex.max(), ox[j]))) + 2, g.nx)
        dy = ((np.arange(y0, y1, dtype=np.float32) - oy[j]) * g.res)[:, None]  # broadcast, not full grids
        dx = ((np.arange(x0, x1, dtype=np.float32) - ox[j]) * g.res)[None, :]
        k = np.floor(np.arctan2(dy, dx) * (rays / (2 * np.pi))).astype(np.int64) % rays
        r = np.hypot(dy, dx)
        yield (slice(y0, y1), slice(x0, x1)), r <= dist[j].astype(np.float32)[k], dy, dx, r


def march_rays(see: np.ndarray, g: Grid, oy: np.ndarray, ox: np.ndarray, n_rays: int, max_dist: float) -> np.ndarray:
    """Distance to the first non-`see` cell along n_rays directions from each origin.

    Origins are fractional cell indices. Returns (N, n_rays) distances in metres (max_dist if a
    ray never hits). Rays are dropped as soon as they hit, so cost follows what is actually seen.
    """
    ang = (np.arange(n_rays) + 0.5) * 2 * np.pi / n_rays
    step = g.res * 0.5
    n_steps = int(np.ceil(max_dist / step))
    n = len(oy)
    dist = np.full(n * n_rays, float(max_dist))
    idx = np.arange(n * n_rays)
    py, px = np.repeat(np.asarray(oy, float), n_rays), np.repeat(np.asarray(ox, float), n_rays)
    dy, dx = np.tile(np.sin(ang) * step / g.res, n), np.tile(np.cos(ang) * step / g.res, n)
    for k in range(1, n_steps + 1):
        iy, ix = np.floor(py + dy * k + 0.5).astype(int), np.floor(px + dx * k + 0.5).astype(int)
        inside = (iy >= 0) & (iy < g.ny) & (ix >= 0) & (ix < g.nx)
        ok = np.zeros(idx.size, bool)
        ok[inside] = see[iy[inside], ix[inside]]
        if not ok.all():
            dist[idx[~ok]] = k * step
            idx, py, px, dy, dx = idx[ok], py[ok], px[ok], dy[ok], dx[ok]
            if not idx.size:
                break
    return dist.reshape(n, n_rays)

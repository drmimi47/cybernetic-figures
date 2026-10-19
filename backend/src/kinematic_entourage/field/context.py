"""Rasters shared by all layers for one plan level at one resolution."""

from __future__ import annotations

import numpy as np
from scipy import ndimage
from shapely.geometry import Polygon, shape
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union

from ..geometry import centre_line, polygons_of
from ..model import SEAT_CATEGORIES, Level, Obstacle
from ..validate import walkable_region
from .entrances import find_entrances
from .grid import Grid

# an obstacle belongs to this level's analysis if this share of it lies on walkable floor
OBSTACLE_OVERLAP = 0.3
# a door this close to a space touches it (as in validate.py)
DOOR_TOUCH = 0.05
# a wall part this close to its bounding rectangle gets a one-cell core when thinner than a cell
RECTANGULAR = 0.9


def thin_wall_cores(level: Level, res: float, walls: list | None = None) -> BaseGeometry:
    """One-cell-wide centre strips of wall parts thinner than a cell.

    Cells are wall when their centre lies inside a wall, so a 0.15 m wall can fall between
    the centres of a 0.2 m grid and vanish, merging rooms. The core keeps it closed; it lies
    inside any wall at least one cell thick, so it changes nothing there.
    """
    cores = []
    for w in level.walls if walls is None else walls:
        for part in polygons_of(shape(w.geometry)):
            cl = centre_line(part)
            if cl and cl[1] < res and part.area >= RECTANGULAR * part.minimum_rotated_rectangle.area:
                cores.append(cl[0].buffer(res * 0.501, cap_style="flat"))
    return unary_union(cores) if cores else Polygon()


class Context:
    """
    walkable   spaces + door gaps
    free       walkable minus walls and obstacles
    entrances  doors onto undrawn ground (field/entrances.py); always >= 1 when the level has doors
    apron_r    undrawn ground in front of the entrances: open, not an obstacle
    edt_free   distance (m) from each free cell to the nearest wall/obstacle/outside, where the
               ground in front of an entrance counts as open (0 off the free cells)
    seat_r     seat furniture footprints (placement surface for seated figures)
    memo       per-context cache for layers that compute several outputs at once (field/sight.py)
               or do not depend on the body radius (turning)
    """

    def __init__(self, level: Level, grid: Grid):
        self.level, self.grid = level, grid
        self.warnings: list[str] = []
        g = grid
        self.walk_geom = walkable_region(level)
        self.walls_geom = unary_union([shape(w.geometry) for w in level.walls]) if level.walls else Polygon()
        obs = [(o, shape(o.geometry)) for o in level.obstacles]
        self.obstacles: list[tuple[Obstacle, BaseGeometry]] = [
            (o, p) for o, p in obs if p.area > 0 and p.intersection(self.walk_geom).area > OBSTACLE_OVERLAP * p.area
        ]
        self.obst_geom = unary_union([p for _, p in self.obstacles]) if self.obstacles else Polygon()
        self.walkable = g.rasterize(self.walk_geom)
        self.wall_r = g.rasterize(self.walls_geom) | g.rasterize(thin_wall_cores(level, g.res))
        self.obst_r = g.rasterize(self.obst_geom)
        self.room_floor = self.walkable & ~self.wall_r
        self.free = self.room_floor & ~self.obst_r
        self.entrances, self.entrance_warnings = find_entrances(level, self.walls_geom)
        self.warnings += self.entrance_warnings
        self.apron_r = g.rasterize(unary_union([e.apron for e in self.entrances])) & ~self.walkable & ~self.wall_r
        res = g.res
        edt = ndimage.distance_transform_edt(self.free | self.apron_r) * res - res / 2
        self.edt_free = np.where(self.free, np.maximum(edt, 0), 0).astype(np.float32)
        seats = [p for o, p in self.obstacles if o.category in SEAT_CATEGORIES]
        self.seat_r = g.rasterize(unary_union(seats)) if seats else np.zeros(g.shape, bool)
        self.doors = [o for o in level.openings if o.kind == "door"]
        self.windows = [o for o in level.openings if o.kind == "window"]
        self._see: dict[float, np.ndarray] = {}
        self._reach: dict[float, np.ndarray] = {}
        self.memo: dict = {}

    # --- sight -----------------------------------------------------------------
    def see_through(self, tall_height: float) -> np.ndarray:
        """Room floor not covered by obstacles at least `tall_height` high (unknown height = tall)."""
        key = round(tall_height, 3)
        if key not in self._see:
            tall = [p for o, p in self.obstacles if (o.height if o.height is not None else 99.0) >= tall_height]
            self._see[key] = self.room_floor & ~self.grid.rasterize(unary_union(tall) if tall else Polygon())
        return self._see[key]

    # --- placement masks -------------------------------------------------------
    def nearest_cell(self, mask: np.ndarray, x: float, y: float, max_dist: float = 0.8):
        """Nearest True cell of `mask` to world point (x, y) within max_dist, deterministic."""
        g = self.grid
        iy, ix = g.index(x, y)
        if mask[iy, ix]:
            return iy, ix
        k = int(np.ceil(max_dist / g.res))
        y0, y1, x0, x1 = max(iy - k, 0), min(iy + k + 1, g.ny), max(ix - k, 0), min(ix + k + 1, g.nx)
        sub = mask[y0:y1, x0:x1]
        if not sub.any():
            return None
        yy, xx = np.nonzero(sub)
        d2 = (yy + y0 - iy) ** 2 + (xx + x0 - ix) ** 2
        j = int(np.lexsort((xx, yy, d2))[0])
        return int(yy[j] + y0), int(xx[j] + x0)

    def local_floor_mask(self, radius: float) -> np.ndarray:
        """Cells where a body of `radius` fits, ignoring whether it can get there."""
        return self.free & (self.edt_free >= radius - 1e-6)

    def floor_mask(self, radius: float) -> np.ndarray:
        """Cells where a body fits *and* that are reachable from a door at that body size.

        Reachability is from the entrances when any is passable, else from any door; a level
        without passable doors keeps the local mask (with a warning).
        """
        key = round(radius, 4)
        if key in self._reach:
            return self._reach[key]
        local = self.local_floor_mask(radius)
        labels, _ = ndimage.label(local, structure=np.ones((3, 3), bool))
        ext = [e.door for e in self.entrances]
        out = local
        for group in (ext, self.doors):
            seeds = set()
            for d in group:
                c = shape(d.geometry).centroid
                e = self.nearest_cell(local, c.x, c.y)
                if e is not None and labels[e]:
                    seeds.add(int(labels[e]))
            if seeds:
                out = np.isin(labels, sorted(seeds))
                break
        else:
            if self.doors:
                self.warnings.append(f"no door passable at body radius {radius} m; reachability not enforced")
        self._reach[key] = out
        return out

    def door_status(self, radius: float) -> dict[str, str]:
        """Doors no walking route can use, with the reason: 'no room' (the door touches no space,
        e.g. a neighbouring unit's door in Swiss Dwellings) or 'too narrow' (the body does not fit
        through it at this radius). Usable doors are left out."""
        spaces = [shape(s.geometry) for s in self.level.spaces]
        local = self.local_floor_mask(radius)
        out = {}
        for d in self.doors:
            g = shape(d.geometry)
            if not any(p.distance(g) < DOOR_TOUCH for p in spaces):
                out[d.id] = "no room"
            elif not (self.grid.rasterize(g) & local).any():
                out[d.id] = "too narrow"
        return out

    def placement_mask(self, placement: str, radius: float) -> np.ndarray:
        if placement == "seat":
            return self.seat_r & self.walkable
        return self.floor_mask(radius)

"""Rasters shared by all layers for one plan level at one resolution."""

from __future__ import annotations

import numpy as np
from scipy import ndimage
from shapely.geometry import Polygon, shape
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union

from ..geometry import centre_line, polygons_of
from ..model import SEAT_CATEGORIES, Level, Obstacle
from ..validate import room_doors, walkable_region
from .entrances import find_entrances
from .grid import Grid

# an obstacle belongs to this level's analysis if this share of it lies on walkable floor
OBSTACLE_OVERLAP = 0.3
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
    walkable   spaces + the gaps of doors that touch them (a door touching no space is ignored)
    free       walkable minus walls and obstacles
    entrances  doors onto undrawn ground (field/entrances.py); always >= 1 when the level has doors
    apron_r    undrawn ground in front of the entrances: open, not an obstacle
    edt_free   distance (m) from each free cell to the nearest wall/obstacle/outside, where the
               ground in front of an entrance counts as open (0 off the free cells)
    seat_r     seat furniture footprints (placement surface for seated figures)
    memo       per-context cache (`cached`)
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
        self.room_door_ids = {o.id for o in room_doors(level)}
        self.windows = [o for o in level.openings if o.kind == "window"]
        self.memo: dict = {}

    def cached(self, key, build):
        """`build()`, computed once per key for this context: for results that do not depend on the body
        radius, or that one computation yields together (field/sight.py)."""
        if key not in self.memo:
            self.memo[key] = build()
        return self.memo[key]

    def see_through(self, tall_height: float) -> np.ndarray:
        """Room floor not covered by obstacles at least `tall_height` high (unknown height = tall)."""

        def build():
            tall = [p for o, p in self.obstacles if (o.height if o.height is not None else 99.0) >= tall_height]
            return self.room_floor & ~self.grid.rasterize(unary_union(tall) if tall else Polygon())

        return self.cached(("see_through", round(tall_height, 3)), build)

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

    def floor_mask(self, radius: float, sideways: float = 0.0) -> np.ndarray:
        """Cells where a body fits *and* that are reachable from a door at that body size.

        Reachability is from the entrances when any is passable, else from any door; a level
        without passable doors keeps the local mask (with a warning). With `sideways` > 0 the body
        also gets through a room's doors too narrow for it face on but at least `sideways` of its
        width wide (`sideways_doors`), so the rooms behind them are reachable.
        """

        def build():
            local = self.local_floor_mask(radius)
            reach = local.copy()
            if sideways > 0:
                # the body turned sideways (narrower) links the floor on either side of such a door
                thin = self.local_floor_mask(sideways * radius)
                for d in self.sideways_doors(radius, sideways):
                    reach |= thin & self.grid.rasterize(shape(d.geometry).buffer(radius + 2 * self.grid.res))
            labels, _ = ndimage.label(reach, structure=np.ones((3, 3), bool))
            for group in ([e.door for e in self.entrances], self.doors):
                seeds = set()
                for d in group:
                    c = shape(d.geometry).centroid
                    cell = self.nearest_cell(reach, c.x, c.y)
                    if cell is not None and labels[cell]:
                        seeds.add(int(labels[cell]))
                if seeds:
                    return local & np.isin(labels, sorted(seeds))
            if self.doors:
                self.warnings.append(f"no door passable at body radius {radius} m; reachability not enforced")
            return local

        return self.cached(("floor_mask", round(radius, 4), round(sideways, 4)), build)

    def door_fits(self, door, radius: float) -> bool:
        """Whether a body of `radius` fits in `door`'s gap."""
        return bool((self.grid.rasterize(shape(door.geometry)) & self.local_floor_mask(radius)).any())

    def sideways_doors(self, radius: float, sideways: float) -> list:
        """A room's doors too narrow for a body of `radius` face on that it passes turned sideways: at
        least `sideways` of its width (its depth, as a share of its breadth) fits through."""
        if sideways <= 0:
            return []
        return [
            d
            for d in self.doors
            if d.id in self.room_door_ids and not self.door_fits(d, radius) and self.door_fits(d, sideways * radius)
        ]

    def door_status(self, radius: float, sideways: float = 0.0) -> dict[str, str]:
        """Doors no walking route can use, with the reason: 'no room' (the door touches no space,
        e.g. a neighbouring unit's door in Swiss Dwellings) or 'too narrow' (the body does not fit
        through it at this radius, nor, with `sideways` > 0, turned sideways). Usable doors are
        left out."""
        out = {}
        for d in self.doors:
            if d.id not in self.room_door_ids:
                out[d.id] = "no room"
            elif not self.door_fits(d, radius) and not (sideways > 0 and self.door_fits(d, sideways * radius)):
                out[d.id] = "too narrow"
        return out

    def placement_mask(self, placement: str, radius: float) -> np.ndarray:
        if placement == "seat":
            return self.seat_r & self.walkable
        return self.floor_mask(radius)

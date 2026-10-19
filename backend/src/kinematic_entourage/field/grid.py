"""Regular raster grid over a plan level. Arrays are indexed [iy, ix], y up (origin lower-left)."""

from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np
import shapely
from shapely.geometry.base import BaseGeometry


@dataclass(frozen=True)
class Grid:
    x0: float
    y0: float
    res: float
    nx: int
    ny: int

    @classmethod
    def around(cls, geom: BaseGeometry, res: float, pad: float = 0.5) -> "Grid":
        minx, miny, maxx, maxy = geom.bounds
        # snap origin to a multiple of res so results are stable under small bound changes
        x0 = np.floor((minx - pad) / res) * res
        y0 = np.floor((miny - pad) / res) * res
        nx = int(np.ceil((maxx + pad - x0) / res))
        ny = int(np.ceil((maxy + pad - y0) / res))
        return cls(float(x0), float(y0), float(res), nx, ny)

    @property
    def shape(self) -> tuple[int, int]:
        return (self.ny, self.nx)

    @property
    def extent(self) -> tuple[float, float, float, float]:
        """(left, right, bottom, top) for matplotlib imshow(origin='lower')."""
        return (self.x0, self.x0 + self.nx * self.res, self.y0, self.y0 + self.ny * self.res)

    def centers(self) -> tuple[np.ndarray, np.ndarray]:
        xs = self.x0 + (np.arange(self.nx) + 0.5) * self.res
        ys = self.y0 + (np.arange(self.ny) + 0.5) * self.res
        return np.meshgrid(xs, ys)

    def rasterize(self, geom: BaseGeometry | None) -> np.ndarray:
        """Boolean mask of cells whose centre lies inside geom."""
        if geom is None or geom.is_empty:
            return np.zeros(self.shape, dtype=bool)
        X, Y = self.centers()
        shapely.prepare(geom)
        return shapely.contains_xy(geom, X, Y)

    def index(self, x: float, y: float) -> tuple[int, int]:
        ix = int(np.clip((x - self.x0) / self.res, 0, self.nx - 1))
        iy = int(np.clip((y - self.y0) / self.res, 0, self.ny - 1))
        return iy, ix

    def world(self, iy: float, ix: float) -> tuple[float, float]:
        return self.x0 + (ix + 0.5) * self.res, self.y0 + (iy + 0.5) * self.res

    def to_dict(self) -> dict:
        return asdict(self)

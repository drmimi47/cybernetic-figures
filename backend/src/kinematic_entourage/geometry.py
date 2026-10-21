"""Mesh -> plan geometry helpers (sections and projected footprints)."""

from __future__ import annotations

import math

import numpy as np
import shapely
from shapely.geometry import LineString, MultiPolygon, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.ops import linemerge, polygonize, unary_union

EMPTY = Polygon()


def _clean(geom: BaseGeometry) -> BaseGeometry:
    if geom.is_empty:
        return EMPTY
    geom = shapely.make_valid(geom)
    polys = [g for g in getattr(geom, "geoms", [geom]) if isinstance(g, (Polygon, MultiPolygon))]
    out = unary_union(polys) if polys else EMPTY
    return out.simplify(0.002) if not out.is_empty else EMPTY


def projected_footprint(verts: np.ndarray, faces: np.ndarray) -> BaseGeometry:
    """Union of all triangles projected onto XY (silhouette in plan)."""
    if len(faces) == 0:
        return EMPTY
    tri = verts[faces][:, :, :2]
    a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
    area = 0.5 * np.abs((b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1]))
    tri = tri[area > 1e-7]
    if len(tri) == 0:
        return EMPTY
    polys = shapely.polygons(np.round(tri, 6))
    return _clean(shapely.union_all(polys).buffer(0.0005).buffer(-0.0005))


def section(verts: np.ndarray, faces: np.ndarray, z: float) -> BaseGeometry:
    """Horizontal cut of a closed triangle mesh at height z (even-odd fill)."""
    if len(faces) == 0:
        return EMPTY
    tri = verts[faces]
    d = tri[:, :, 2] - z
    d = np.where(np.abs(d) < 1e-9, 1e-9, d)
    s = np.sign(d)
    cross = ~((s[:, 0] == s[:, 1]) & (s[:, 1] == s[:, 2]))
    tri, d = tri[cross], d[cross]
    if len(tri) == 0:
        return EMPTY
    pts = []
    for i, j in ((0, 1), (1, 2), (2, 0)):
        vi, vj, di, dj = tri[:, i], tri[:, j], d[:, i], d[:, j]
        # canonical edge order so shared edges produce bit-identical points
        swap = (
            (vi[:, 0] > vj[:, 0])
            | ((vi[:, 0] == vj[:, 0]) & (vi[:, 1] > vj[:, 1]))
            | ((vi[:, 0] == vj[:, 0]) & (vi[:, 1] == vj[:, 1]) & (vi[:, 2] > vj[:, 2]))
        )
        a = np.where(swap[:, None], vj, vi)
        b = np.where(swap[:, None], vi, vj)
        da = np.where(swap, dj, di)
        db = np.where(swap, di, dj)
        hit = np.sign(da) != np.sign(db)
        t = np.where(hit, da / np.where(hit, da - db, 1.0), np.nan)
        p = a[:, :2] + t[:, None] * (b[:, :2] - a[:, :2])
        pts.append(np.where(hit[:, None], p, np.nan))
    pts = np.stack(pts, axis=1)  # (m, 3, 2)
    segs = []
    for row in np.round(pts, 6):
        valid = row[~np.isnan(row[:, 0])]
        if len(valid) == 2 and not np.allclose(valid[0], valid[1]):
            segs.append(valid)
    if not segs:
        return EMPTY
    lines = linemerge(shapely.multilinestrings(segs))
    lines = list(getattr(lines, "geoms", [lines]))
    if all(ln.is_ring for ln in lines):
        out = EMPTY
        for ln in lines:
            ring = Polygon(ln)
            if ring.area > 1e-8:
                out = out.symmetric_difference(ring)
        return _clean(out)
    faces_ = list(polygonize(unary_union(lines)))
    return _clean(unary_union(faces_)) if faces_ else EMPTY


def polygons_of(geom: BaseGeometry) -> list[Polygon]:
    if geom.is_empty:
        return []
    return [g for g in getattr(geom, "geoms", [geom]) if isinstance(g, Polygon) and g.area > 0]


def long_side(geom: BaseGeometry) -> float:
    """Longest side of the geometry's minimum rotated rectangle (e.g. a door gap's width)."""
    c = list(geom.minimum_rotated_rectangle.exterior.coords)
    return max((math.dist(c[i], c[i + 1]) for i in range(len(c) - 1)), default=0.0)


def centre_line(poly: BaseGeometry) -> tuple[LineString, float] | None:
    """Long axis of a (near-)rectangular part, jamb to jamb, and its thickness (short side)."""
    rect = poly.minimum_rotated_rectangle
    if poly.is_empty or rect.geom_type != "Polygon":
        return None
    c = list(rect.exterior.coords)[:4]
    sides = [(c[i], c[(i + 1) % 4]) for i in range(4)]
    i = min(range(4), key=lambda k: math.dist(*sides[k]))
    (a0, a1), (b0, b1) = sides[i], sides[(i + 2) % 4]
    line = LineString([((a0[0] + a1[0]) / 2, (a0[1] + a1[1]) / 2), ((b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2)])
    return line, math.dist(*sides[i])

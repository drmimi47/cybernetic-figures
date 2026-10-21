"""PNG previews of fields over plan linework (matplotlib's object API: headless, no pyplot state)."""

from __future__ import annotations

from pathlib import Path

import numpy as np
from matplotlib.figure import Figure
from matplotlib.patches import PathPatch
from matplotlib.path import Path as MPath
from shapely.geometry import shape
from shapely.ops import unary_union

from ..geometry import polygons_of
from ..model import Level
from .compose import FieldResult

CMAP = (
    "gray"  # black = 0 -> white = 1, same as the workbench (docs/results/2026-10-18-layer-colour-and-populate-audit.md)
)
WALL = "#000000"  # lowest colour of the map: walls score 0


def _patch(poly, **kw) -> PathPatch:
    verts, codes = [], []
    for ring in [poly.exterior, *poly.interiors]:
        xy = list(ring.coords)
        verts += xy
        codes += [MPath.MOVETO] + [MPath.LINETO] * (len(xy) - 2) + [MPath.CLOSEPOLY]
    return PathPatch(MPath(verts, codes), **kw)


def draw_plan(ax, level: Level, labels: bool = True, obstacle_fill: str = "#ffffff") -> None:
    for sp in level.spaces:
        for p in polygons_of(shape(sp.geometry)):
            ax.add_patch(_patch(p, facecolor="none", edgecolor="#9aa3ad", lw=0.4, ls=(0, (2, 2)), zorder=3))
        if labels:
            c = shape(sp.geometry).representative_point()
            ax.text(
                c.x,
                c.y,
                sp.name,
                ha="center",
                va="center",
                fontsize=6,
                color="#222",
                zorder=6,
                bbox={"boxstyle": "round,pad=0.15", "fc": "white", "ec": "none", "alpha": 0.6},
            )
    for ob in level.obstacles:
        for p in polygons_of(shape(ob.geometry)):
            ax.add_patch(_patch(p, facecolor=obstacle_fill, edgecolor="#333", lw=0.5, alpha=0.85, zorder=4))
    for p in polygons_of(unary_union([shape(w.geometry) for w in level.walls])):
        ax.add_patch(_patch(p, facecolor=WALL, edgecolor=WALL, lw=1.6, zorder=5))
    for o in level.openings:
        if o.kind == "door":
            for p in polygons_of(shape(o.geometry)):
                ax.add_patch(_patch(p, facecolor="none", edgecolor="#d9480f", lw=0.8, zorder=6))


def draw_field(ax, res: FieldResult, arr: np.ndarray, mask: np.ndarray, vmax: float = 1.0) -> None:
    """`arr` on `mask` (transparent elsewhere), grey scale, axes fitted to the grid."""
    extent = res.grid.extent
    ax.imshow(
        np.ma.masked_where(~mask, arr),
        origin="lower",
        extent=extent,
        cmap=CMAP,
        vmin=0,
        vmax=vmax,
        interpolation="bilinear",
        zorder=1,
    )
    ax.set_aspect("equal")
    ax.set_xlim(extent[0], extent[1])
    ax.set_ylim(extent[2], extent[3])
    ax.set_xticks([])
    ax.set_yticks([])


def obstacle_fill(res: FieldResult) -> str:
    """Seat profiles place figures on furniture, so obstacles are drawn hollow there."""
    return "none" if res.profile.placement == "seat" else "#ffffff"


def render_heatmap(res: FieldResult, level: Level, path: str | Path, title: str | None = None) -> Path:
    g = res.grid
    width = 7.0  # in
    fig = Figure(figsize=(width, width * g.ny / g.nx + 0.5), dpi=160)
    ax = fig.subplots()
    draw_field(ax, res, res.suitability, res.mask)
    draw_plan(ax, level, obstacle_fill=obstacle_fill(res))
    ax.set_title(title or f"{res.plan_name} - {res.profile.name}", fontsize=9)
    fig.tight_layout()
    fig.savefig(path)
    return Path(path)


def render_layers(res: FieldResult, level: Level, path: str | Path) -> Path:
    arrays = {**res.layers, "prior": res.prior, "suitability": res.suitability}
    cols = min(4, len(arrays))
    rows = int(np.ceil(len(arrays) / cols))
    g = res.grid
    fig = Figure(figsize=(3.2 * cols, 3.2 * rows * g.ny / g.nx + 0.4 * rows), dpi=130)
    axes = fig.subplots(rows, cols, squeeze=False).ravel()
    for ax, (name, arr) in zip(axes, arrays.items(), strict=False):
        draw_field(ax, res, arr, res.domain if name != "suitability" else res.mask)
        draw_plan(ax, level, labels=False)
        w = res.profile.weights.get(name)
        tag = f"  w={w:+.2f}" if w is not None else "  gate" if name in res.profile.gate else ""
        ax.set_title(f"{name}{tag}", fontsize=8)
    for ax in axes[len(arrays) :]:
        ax.axis("off")
    fig.tight_layout()
    fig.savefig(path)
    return Path(path)

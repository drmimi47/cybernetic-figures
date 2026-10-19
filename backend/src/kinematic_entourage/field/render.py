"""PNG previews of fields over plan linework (matplotlib, headless)."""

from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.patches import PathPatch  # noqa: E402
from matplotlib.path import Path as MPath  # noqa: E402
from shapely.geometry import shape  # noqa: E402
from shapely.ops import unary_union  # noqa: E402

from ..geometry import polygons_of  # noqa: E402
from ..model import Level  # noqa: E402
from .compose import FieldResult  # noqa: E402

CMAP = "gray"  # black = 0 -> white = 1, same as the workbench default (docs/results/2026-10-18-layer-colour-and-populate-audit.md)
WALL_FILL = "#000000"  # lowest colour of the map: walls score 0
WALL_OUTLINE = "#000000"  # same black as 0 (workbench debug mode draws it green)


def _patch(poly, **kw):
    verts, codes = [], []
    for ring in [poly.exterior, *poly.interiors]:
        xy = list(ring.coords)
        verts += xy
        codes += [MPath.MOVETO] + [MPath.LINETO] * (len(xy) - 2) + [MPath.CLOSEPOLY]
    return PathPatch(MPath(verts, codes), **kw)


def draw_plan(ax, level: Level, labels: bool = True, obstacle_fill: str = "#ffffff"):
    for sp in level.spaces:
        for p in polygons_of(shape(sp.geometry)):
            ax.add_patch(_patch(p, facecolor="none", edgecolor="#9aa3ad", lw=0.4, ls=(0, (2, 2)), zorder=3))
        if labels:
            c = shape(sp.geometry).representative_point()
            ax.text(c.x, c.y, sp.name, ha="center", va="center", fontsize=6, color="#222", zorder=6,
                    bbox=dict(boxstyle="round,pad=0.15", fc="white", ec="none", alpha=0.6))
    for ob in level.obstacles:
        for p in polygons_of(shape(ob.geometry)):
            ax.add_patch(_patch(p, facecolor=obstacle_fill, edgecolor="#333", lw=0.5, alpha=0.85, zorder=4))
    walls = unary_union([shape(w.geometry) for w in level.walls])
    for p in polygons_of(walls):
        ax.add_patch(_patch(p, facecolor=WALL_FILL, edgecolor=WALL_OUTLINE, lw=1.6, zorder=5))
    for o in level.openings:
        if o.kind == "door":
            for p in polygons_of(shape(o.geometry)):
                ax.add_patch(_patch(p, facecolor="none", edgecolor="#d9480f", lw=0.8, zorder=6))


def _show(ax, res: FieldResult, arr: np.ndarray, mask: np.ndarray, vmax: float = 1.0):
    data = np.ma.masked_where(~mask, arr)
    ax.imshow(data, origin="lower", extent=res.grid.extent, cmap=CMAP, vmin=0, vmax=vmax, interpolation="bilinear", zorder=1)
    ax.set_aspect("equal")
    ax.set_xlim(res.grid.extent[0], res.grid.extent[1])
    ax.set_ylim(res.grid.extent[2], res.grid.extent[3])
    ax.set_xticks([])
    ax.set_yticks([])


def render_heatmap(res: FieldResult, level: Level, path: str | Path, title: str | None = None) -> Path:
    g = res.grid
    w_in = 7.0
    h_in = w_in * g.ny / g.nx + 0.5
    fig, ax = plt.subplots(figsize=(w_in, h_in), dpi=160)
    _show(ax, res, res.suitability, res.mask)
    draw_plan(ax, level, obstacle_fill="none" if res.profile.placement == "seat" else "#ffffff")
    ax.set_title(title or f"{res.plan_name} - {res.profile.name}", fontsize=9)
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)
    return Path(path)


def render_layers(res: FieldResult, level: Level, path: str | Path) -> Path:
    names = list(res.layers) + ["prior", "suitability"]
    arrays = {**res.layers, "prior": res.prior, "suitability": res.suitability}
    n = len(names)
    cols = min(4, n)
    rows = int(np.ceil(n / cols))
    g = res.grid
    fig, axes = plt.subplots(rows, cols, figsize=(3.2 * cols, 3.2 * rows * g.ny / g.nx + 0.4 * rows), dpi=130, squeeze=False)
    for ax, name in zip(axes.flat, names):
        _show(ax, res, arrays[name], res.domain if name != "suitability" else res.mask)
        draw_plan(ax, level, labels=False)
        w = res.profile.weights.get(name)
        tag = f"  w={w:+.2f}" if w is not None else "  gate" if name in res.profile.gate else ""
        ax.set_title(f"{name}{tag}", fontsize=8)
    for ax in list(axes.flat)[n:]:
        ax.axis("off")
    fig.tight_layout()
    fig.savefig(path)
    plt.close(fig)
    return Path(path)

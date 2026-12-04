"""Draw three styles of each person v1's Render stage made, for the style slider in the site's Render section
(src/sections/RenderPrompt.tsx) and the style pass in the Plugins row's Render window (src/render/): a hand sketch, an
outline and a poché.

These three are drawn from v1's render by a fixed image filter, here; they are not made by the image model. v1's
Render prompt asks for one photorealistic person (backend/src/kinematic_entourage/render/prompt.py), so the model was
never asked for a drawing, and nothing here calls it. The same render gives the same three images on every run (the
sketch's jitter and the outline's colour clusters start from fixed seeds).

Reads site/public/renders/<key>.png (v1's render, copied from its cache; its chroma green is already keyed out into
alpha, and one still on green would be keyed by v1's own `chroma.key_out`) for each figure in
site/public/data/render_prompts.json and each person in site/public/data/household.json, and writes site/public/renders/styles/<key>.sketch.png, .outline.png and
.poche.png: transparent PNGs in the site's ink, of the render's exact size, with the person where the render has it, so
the wipe and the dots line up across the styles. From the repo root:

    python -m uv run python site/scripts/export_render_styles.py

The silhouette is the render's alpha cut at one half (pinholes filled), at four times the size with the stair-steps
blurred off, and averaged back down, so every edge is anti-aliased. Then:
- poché: the silhouette filled solid;
- outline: the silhouette's edge as one even line (LINE px wide), and a few thinner lines inside it where the render's
  colour regions meet (hair and face or neck, sleeve and arm, shirt and trousers): the colours are clustered by k-means
  in a space that discounts shading (log luminance, chromaticity), clusters with near colours merged, the map smoothed
  so no texture survives, and patches too small to read merged into their neighbours;
- sketch: the pencil filter (grey on white -> inverted -> blurred -> colour-dodged back into the grey, darkened), with
  pencil hatching over the darker tones and two light strokes along the edge, each on a copy of the silhouette moved
  by a smooth noise field; all of it kept inside the silhouette.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.cluster.vq import kmeans2

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "site" / "public" / "data" / "render_prompts.json"
HOUSEHOLD = ROOT / "site" / "public" / "data" / "household.json"
RENDERS = ROOT / "site" / "public" / "renders"
OUT = RENDERS / "styles"
STYLES = ("sketch", "outline", "poche")

INK = np.array([0x14, 0x14, 0x16]) / 255  # tokens.css --ink
LUMA = np.array([0.299, 0.587, 0.114])
SS = 4  # supersampling for the silhouette's edges
SMOOTH = 0.6  # px: the alpha's blur before it is cut at one half (takes the keying's stair-steps off)
HOLE = 120  # px: holes in the silhouette smaller than this are keying pinholes, filled

# outline
LINE = 2.5  # px: the silhouette's line
INNER = 1.4  # px: the lines inside it
CLUSTERS = 6  # colour clusters the render is first read as
SHADE = 0.35  # weight of log luminance against chromaticity: low, so a shadow on a shirt stays the shirt
MERGE = 0.3  # clusters whose colours are nearer than this are one region
REGION_SMOOTH = 3.0  # px: how far the regions are smoothed (no hair strands, folds or print survive it)
REGION_MIN = 0.02  # share of the silhouette: a patch smaller than this is merged into its neighbours
EDGE_KEEP = 3.0  # px: inner lines nearer the edge than this are left to the edge's own line

# sketch
PENCIL_BLUR = 5.0  # px: the inverted grey's blur in the dodge
PENCIL_GAMMA = 2.2  # darkens the dodge's lines
HATCH = 5.0  # px: the hatching's spacing
HATCH_TONES = (0.36, 0.2)  # grey below which the first (45 deg) and the cross (-45 deg) hatching come in
HATCH_INK = 0.55  # the hatching's darkest
JITTER = 1.3  # px: how far the edge strokes wander
JITTER_SCALE = 18.0  # px: how smoothly they wander
STROKES = ((0.62, 0.75), (0.8, 0.5))  # each edge stroke: the silhouette level it follows, and its ink
SEED = 20261202  # with each figure's key, the seed of the sketch's jitter and the outline's clusters


def read_render(path: Path) -> np.ndarray:
    """The render as RGBA floats, its green keyed out (v1 keys before caching; an unkeyed one is keyed as v1 does)."""
    rgba = np.asarray(Image.open(path).convert("RGBA"), dtype=np.float32) / 255
    if rgba[..., 3].min() < 0.99:
        return rgba
    from kinematic_entourage.render.chroma import key_out  # only for a render still on green

    return key_out(rgba[..., :3])


def write_png(path: Path, alpha: np.ndarray) -> None:
    """The style in ink, its alpha the drawing; fully transparent pixels black, so the file is the same every run."""
    rgb = np.where(alpha[..., None] > 0, INK, 0.0)
    rgba = np.dstack([rgb, alpha])
    Image.fromarray(np.clip(np.rint(rgba * 255), 0, 255).astype(np.uint8), "RGBA").save(path, optimize=True)


def down(hi: np.ndarray) -> np.ndarray:
    """Average SS x SS blocks: a coverage at the render's size."""
    h, w = hi.shape[0] // SS, hi.shape[1] // SS
    return hi.reshape(h, SS, w, SS).mean(axis=(1, 3))


def silhouette(alpha: np.ndarray) -> np.ndarray:
    """The person's shape at SS x the size, as booleans: the render's alpha cut at one half, pinholes filled."""
    solid = alpha > 0.5
    holes, n = ndimage.label(ndimage.binary_fill_holes(solid) & ~solid)
    if n:
        sizes = ndimage.sum_labels(np.ones_like(alpha), holes, index=np.arange(1, n + 1))
        alpha = np.where(np.isin(holes, 1 + np.flatnonzero(sizes < HOLE)), 1.0, alpha)
    hi = ndimage.zoom(alpha, SS, order=1, grid_mode=True, mode="nearest")
    return ndimage.gaussian_filter(hi, SMOOTH * SS) > 0.5


def signed_distance(mask: np.ndarray) -> np.ndarray:
    """Distance to the mask's edge, negative inside, in the mask's own pixels."""
    return np.where(mask, -ndimage.distance_transform_edt(mask), ndimage.distance_transform_edt(~mask))


def iso_line(field: np.ndarray, level: float, width: float) -> np.ndarray:
    """Coverage of a line `width` px wide along the field's `level` contour, anti-aliased: each pixel's distance to
    the contour is read as |field - level| / |gradient|."""
    gy, gx = np.gradient(field)
    d = np.abs(field - level) / np.maximum(np.hypot(gx, gy), 1e-4)
    return np.clip(width / 2 + 0.5 - d, 0, 1)


def noise(shape: tuple[int, int], rng: np.random.Generator, scale: float) -> np.ndarray:
    """A smooth noise field, -1..1 at its strongest."""
    n = ndimage.gaussian_filter(rng.standard_normal(shape), scale)
    return n / (np.abs(n).max() + 1e-9)


def poche(sil: np.ndarray) -> np.ndarray:
    return down(sil.astype(np.float32))


def regions(rgba: np.ndarray, inside: np.ndarray, seed: int) -> np.ndarray:
    """The render read as a few smooth colour regions: each region's smoothed share per pixel, (regions, h, w)."""
    rgb = np.dstack([ndimage.gaussian_filter(rgba[..., c], 1.5) for c in range(3)])
    total = rgb.sum(-1) + 0.06
    feats = np.dstack(
        [
            SHADE * np.log(rgb @ LUMA + 0.05),
            2 * (rgb[..., 0] - rgb[..., 1]) / total,
            2 * (rgb[..., 2] - (rgb[..., 0] + rgb[..., 1]) / 2) / total,
        ]
    )
    # k-means from a fixed start: the mean colour of each slice of the pixels sorted by luminance
    pts = feats[inside].astype(np.float64)
    start = np.stack([s.mean(0) for s in np.array_split(pts[np.argsort(pts[:, 0], kind="stable")], CLUSTERS)])
    centres, label = kmeans2(pts, start, iter=30, minit="matrix")
    # clusters of near colours are one region: the nearest two merged, at their weighted mean, until none are near
    group = np.arange(CLUSTERS)
    weight = np.bincount(label, minlength=CLUSTERS).astype(np.float64)
    alive = list(np.flatnonzero(weight))
    while len(alive) > 1:
        d, i, j = min((np.linalg.norm(centres[i] - centres[j]), i, j) for a, i in enumerate(alive) for j in alive[:a])
        if d >= MERGE:
            break
        centres[j] = (centres[i] * weight[i] + centres[j] * weight[j]) / (weight[i] + weight[j])
        weight[j] += weight[i]
        group[group == i] = j
        alive.remove(i)
    ids = sorted(alive)
    full = np.full(inside.shape, -1)
    full[inside] = np.searchsorted(ids, group[label])

    def smooth(lab: np.ndarray) -> np.ndarray:
        return np.stack(
            [ndimage.gaussian_filter((lab == g).astype(np.float32), REGION_SMOOTH) for g in range(len(ids))]
        )

    lab = smooth(full).argmax(0)
    # patches too small to read go to the nearest region kept
    keep = np.zeros(inside.shape, bool)
    for g in range(len(ids)):
        patch, n = ndimage.label((lab == g) & inside)
        if n:
            sizes = ndimage.sum_labels(np.ones(inside.shape), patch, index=np.arange(1, n + 1))
            keep |= np.isin(patch, 1 + np.flatnonzero(sizes >= REGION_MIN * inside.sum()))
    _, (iy, ix) = ndimage.distance_transform_edt(~keep, return_indices=True)
    lab = np.where(inside, lab[iy, ix], -1)
    return smooth(lab)


def outline(rgba: np.ndarray, sil: np.ndarray, seed: int) -> np.ndarray:
    sd = signed_distance(sil)
    edge = down((np.abs(sd) <= LINE * SS / 2).astype(np.float32))
    share = regions(rgba, rgba[..., 3] > 0.5, seed)
    lines = np.zeros(edge.shape, np.float32)
    if len(share) > 1:
        # a line where a region gives way to the next: the zero contour of its share less the strongest other's
        best = share.argmax(0)
        for g in range(len(share)):
            others = np.delete(share, g, axis=0).max(0)
            lines = np.maximum(lines, iso_line(share[g] - others, 0.0, INNER) * (best == g))
    # only well inside the person, clear of the edge's own line
    depth = down(np.maximum(-sd, 0)) / SS
    return np.maximum(edge, lines * np.clip(depth - EDGE_KEEP, 0, 1))


def sketch(rgba: np.ndarray, sil: np.ndarray, seed: int) -> np.ndarray:
    rng = np.random.default_rng([SEED, seed])
    cover = down(sil.astype(np.float32))
    h, w = cover.shape
    # the pencil filter: the grey (on white) dodged by its own blurred inverse
    grey = (rgba[..., :3] @ LUMA) * cover + (1 - cover)
    blur = ndimage.gaussian_filter(1 - grey, PENCIL_BLUR)
    pencil = 1 - np.clip(grey / np.maximum(1 - blur, 1e-3), 0, 1) ** PENCIL_GAMMA
    # hatching over the darker tones, its lines wavering a little
    tone = ndimage.gaussian_filter(grey, 2.0)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    waver = noise((h, w), rng, JITTER_SCALE) * 0.6
    hatch = np.zeros((h, w), np.float32)
    for turn, below in zip((1, -1), HATCH_TONES, strict=True):
        phase = (xx + turn * yy) / np.sqrt(2) / HATCH + waver
        stroke = np.clip(1 - np.abs(phase - np.round(phase)) * HATCH / 1.1, 0, 1)
        hatch = np.maximum(hatch, stroke * np.clip((below - tone) / below * 1.6, 0, 1) * HATCH_INK)
    # light strokes along the edge, each on a copy of the silhouette moved by a smooth noise field
    soft = ndimage.gaussian_filter(cover, 1.0)
    edges = np.zeros((h, w), np.float32)
    for level, ink in STROKES:
        dy, dx = noise((h, w), rng, JITTER_SCALE) * JITTER, noise((h, w), rng, JITTER_SCALE) * JITTER
        moved = ndimage.map_coordinates(soft, [yy + dy, xx + dx], order=1, mode="nearest")
        edges = np.maximum(edges, iso_line(moved, level, 1.1) * ink)
    drawn = 1 - (1 - pencil) * (1 - hatch) * (1 - edges)
    return np.clip(drawn * cover, 0, 1)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    keys = [fig["key"] for fig in json.loads(DATA.read_text(encoding="utf-8"))["figures"]]
    keys += [m["render"] for m in json.loads(HOUSEHOLD.read_text(encoding="utf-8"))["people"]]
    for key in dict.fromkeys(keys):
        seed = int(key[:8], 16)
        rgba = read_render(RENDERS / f"{key}.png")
        sil = silhouette(rgba[..., 3])
        drawn = {"sketch": sketch(rgba, sil, seed), "outline": outline(rgba, sil, seed), "poche": poche(sil)}
        for name in STYLES:
            path = OUT / f"{key}.{name}.png"
            write_png(path, drawn[name].astype(np.float32))
            print(f"{path.relative_to(ROOT).as_posix()}: {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()

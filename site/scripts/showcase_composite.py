"""Set the site's mannequins into a drawing, drawn in ink, for the showcase strip (src/sections/Showcase.tsx).

Each figure is the site's own lay figure (src/three), posed by a spec in poses.ts's terms (from a shared pose, a hand-written
one, or one whose contacts scripts/pose_solve.mjs solves: soles on a tread, hands on a rail), drawn from the side the
drawing sees it by scripts/export_showcase_figures.mjs (the dev server running), then turned into a drawn figure here by
a fixed filter and laid into the drawing. Nothing is sent to an image model; the same layout gives the same picture.

    python -m uv run python site/scripts/showcase_composite.py <layout.json> <drawing> <out> [--cache <dir>]

(the cache keeps each figure's passes, by its pose and view, in the system's temp folder unless --cache says)

A layout is {"ss": 3, "line": 1.2, "figures": [...]}; a figure:
    id, body (child | teen | adult | elderly | wheelchair), base (a POSES name) and/or spec, solve (pose_solve.mjs's
    params and targets), pos, heading, look, cane: the pose, in pose_solve.mjs's terms (the floor point at pos);
    at [x, y]: where in the drawing (px) the floor point stands, or origin [x, y]: where the world's origin is (the
    floor point then falls where its solved pos puts it); ppm: the drawing's px a metre there; z: drawing order;
    az, el (degrees): the side the drawing sees the figure from and how far it looks down;
    key: the light's place for a rendered picture (showcase_figures.ts ShotView.key);
    style: line | poche | wash | shade | flat; shadow: a soft contact shadow under it (0 none .. 1); cast: [lean, squash, strength],
    the shadow it casts on the floor; behind: polygons (drawing px) of whatever stands in front of it, where it is
    masked; tone: the fill's lightness; ink: the ink lifted toward the paper (0 .. 1). Each may be set on the layout.
The styles, each drawn at ss x the size and averaged down, so every edge is anti-aliased:
- line: paper white in two flat tones from the porcelain's light, outlined in ink (`line` px), a thinner line where a
  limb passes in front of the body (a jump in depth), and a fainter one where two parts meet (the lay figure's joints);
  a wheelchair's frame and wheels and a cane drawn solid in ink;
- poche: the figure solid in ink, a thin paper line where a limb passes in front of the body;
- wash: the porcelain's light as a grey wash, outlined in ink;
- shade: the porcelain's light over its full range, lightly outlined: for a render, lit as the picture is (key);
- flat: one flat tone, outlined, as a figure cut out for a collage.
A plan's figures are drawn from straight above: el 90, az the side of the plan that is its foot (0: the figure's
heading 0 points down the sheet).
"""

from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

HERE = Path(__file__).resolve().parent
SITE = HERE.parent

INK = np.array([0x14, 0x14, 0x16]) / 255  # tokens.css --ink
PAPER = np.array([0xF7, 0xF6, 0xF2]) / 255
SHADOW_TONE = 0.80  # the fill's darker tone, as a share of the paper (line style)
TONE_CUT = 0.62  # the porcelain's lightness below which the fill takes the darker tone
DEPTH_JUMP = 0.06  # m: a jump in depth this large between neighbours is a limb's edge in front of what is behind it
INNER = 0.7  # the inner lines' width, as a share of the outline's
SEAM = 0.45  # the joints' lines: width as a share of the outline's, and their ink
SOLID_PROPS = ("prop13", "prop14", "prop16", "prop17")  # the wheelchair's frame and tyres, the cane and its tip


def solve(figs: list[dict], cache: Path) -> list[dict]:
    """Each figure's pose (its shared pose under its own spec), its contacts solved where it asks (pose_solve.mjs)."""
    if not figs:
        return []
    cache.mkdir(parents=True, exist_ok=True)
    src = cache / "_solve.json"
    src.write_text(json.dumps(figs), encoding="utf-8")
    try:
        out = subprocess.run(
            ["node", str(HERE / "pose_solve.mjs"), str(src)], capture_output=True, text=True, check=True, cwd=SITE
        ).stdout
    finally:
        src.unlink(missing_ok=True)
    return json.loads(out)


def shoot(jobs: list[dict], cache: Path) -> None:
    """Draw every job not already in the cache (export_showcase_figures.mjs)."""
    todo = list({j["id"]: j for j in jobs if not (cache / f"{j['id']}.json").exists()}.values())
    if not todo:
        return
    cache.mkdir(parents=True, exist_ok=True)
    src = cache / "_jobs.json"
    src.write_text(json.dumps(todo), encoding="utf-8")
    subprocess.run(
        ["node", str(HERE / "export_showcase_figures.mjs"), "--jobs", str(src), "--out", str(cache)],
        check=True,
        cwd=SITE,
    )


def load(cache: Path, key: str) -> dict:
    meta = json.loads((cache / f"{key}.json").read_text(encoding="utf-8"))
    n = meta["size"]
    raw = np.frombuffer((cache / f"{key}.parts.raw").read_bytes(), np.uint8).reshape(n, n, 4)
    shade = np.asarray(Image.open(cache / f"{key}.shade.png").convert("RGBA"), dtype=np.float32) / 255
    mask = raw[..., 3] > 0
    depth = (raw[..., 0].astype(np.float32) * 256 + raw[..., 1]) / 65535 * meta["depth"]
    part = raw[..., 2].astype(np.int32)
    return {"meta": meta, "mask": mask, "depth": depth, "part": part, "shade": shade}


def _near_edges(depth: np.ndarray, mask: np.ndarray, jump: float) -> np.ndarray:
    """Pixels of the figure with a neighbour (either axis, up to 2 px off) of the figure that much farther away: the
    near side of every occluding edge inside the figure."""
    out = np.zeros_like(mask)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (0, 2), (0, -2), (2, 0), (-2, 0)):
        q = np.roll(np.roll(depth, dy, 0), dx, 1)
        qm = np.roll(np.roll(mask, dy, 0), dx, 1)
        out |= mask & qm & (q - depth > jump)
    return out


def _seams(part: np.ndarray, depth: np.ndarray, mask: np.ndarray, jump: float) -> np.ndarray:
    out = np.zeros_like(mask)
    for dy, dx in ((0, 1), (1, 0)):
        q = np.roll(np.roll(part, dy, 0), dx, 1)
        qd = np.roll(np.roll(depth, dy, 0), dx, 1)
        qm = np.roll(np.roll(mask, dy, 0), dx, 1)
        out |= mask & qm & (q != part) & (np.abs(qd - depth) <= jump)
    return out


def _stroke(seed: np.ndarray, width: float) -> np.ndarray:
    """A line `width` px wide along the seed pixels."""
    if not seed.any():
        return np.zeros(seed.shape, np.float32)
    d = ndimage.distance_transform_edt(~seed)
    return np.clip(width / 2 + 0.5 - d, 0, 1).astype(np.float32)


def draw(shot: dict, style: str, line: float, ss: int, tone: float = 1.0, ink_lift: float = 0.0) -> np.ndarray:
    """The figure drawn in a style at the shot's size: RGBA floats, premultiplied. `tone` darkens the fill (1 paper),
    `ink_lift` lightens the ink toward the paper (0 the site's ink)."""
    inkc = INK + (PAPER - INK) * ink_lift
    mask, depth, part, shade = shot["mask"], shot["depth"], shot["part"], shot["shade"]
    names = shot["meta"]["names"]
    w = line * ss
    inside = ndimage.distance_transform_edt(mask)
    outline = (mask & (inside <= w)).astype(np.float32)
    edges = _near_edges(depth, mask, DEPTH_JUMP)
    inner = _stroke(edges, w * INNER) * mask
    solid = np.isin(part, [i + 1 for i, nm in enumerate(names) if nm in SOLID_PROPS]) & mask
    light = shade[..., :3] @ np.array([0.299, 0.587, 0.114])
    rgb = np.zeros((*mask.shape, 3), np.float32)
    if style == "poche":
        rgb[:] = inkc
        rgb = rgb * (1 - inner[..., None] * 0.85) + PAPER * inner[..., None] * 0.85
    else:
        if style == "wash":
            k = np.clip((light - 0.25) / 0.7, 0, 1)
            fill = PAPER * (0.62 + 0.38 * k[..., None]) * tone
        elif style == "shade":
            # the porcelain's own light, its full range: for a rendered image, lit as the picture is (view.key)
            k = np.clip((light - 0.1) / 0.8, 0, 1)
            fill = PAPER * (0.2 + 0.8 * k[..., None]) * tone
            outline, inner = outline * 0.45, inner * 0.3
        elif style == "flat":
            # one tone, cut out: no light, no folds
            fill = np.broadcast_to(PAPER * tone, (*mask.shape, 3))
            inner = inner * 0
        else:
            dark = ndimage.gaussian_filter((light < TONE_CUT).astype(np.float32), 0.6 * ss) > 0.5
            fill = PAPER * np.where(dark, SHADOW_TONE, 1.0)[..., None] * tone
        seams = _stroke(_seams(part, depth, mask, DEPTH_JUMP), w * SEAM) * mask * SEAM * (style == "line")
        ink = np.maximum.reduce([outline, inner, seams, solid.astype(np.float32)])
        rgb = fill * (1 - ink[..., None]) + inkc * ink[..., None]
    a = mask.astype(np.float32)
    return np.dstack([rgb * a[..., None], a])


def down(img: np.ndarray, ss: int) -> np.ndarray:
    h, w = img.shape[:2]
    h2, w2 = h // ss, w // ss
    return img[: h2 * ss, : w2 * ss].reshape(h2, ss, w2, ss, -1).mean(axis=(1, 3))


def _polys(shape: tuple[int, int], polys: list) -> np.ndarray:
    im = Image.new("L", (shape[1], shape[0]), 0)
    d = ImageDraw.Draw(im)
    for p in polys:
        d.polygon([tuple(v) for v in p], fill=255)
    return np.asarray(im, dtype=np.float32) / 255


def place(
    base: np.ndarray,
    sprite: np.ndarray,
    anchor: tuple[float, float],
    at: tuple[float, float],
    behind=None,
    shadow: float = 0.0,
    shadow_w: float = 0.0,
    cast=None,
) -> None:
    """Lay a premultiplied sprite into the drawing (RGB floats, in place), its anchor on `at`, masked where `behind`'s
    polygons stand in front of it; a soft contact shadow under it first, and the shadow it casts on the floor if `cast`
    is given ([lean, squash, strength]: the silhouette laid down on the floor behind it, `squash` of its height, each
    px of height moved `lean` px sideways)."""
    H, W = base.shape[:2]
    if cast:
        lean, squash, strength = cast
        full = np.zeros((H, W), np.float32)
        h, w = sprite.shape[:2]
        ix, iy = round(at[0] - anchor[0]), round(at[1] - anchor[1])
        x0, y0, x1, y1 = max(ix, 0), max(iy, 0), min(ix + w, W), min(iy + h, H)
        if x1 > x0 and y1 > y0:
            full[y0:y1, x0:x1] = sprite[y0 - iy : y1 - iy, x0 - ix : x1 - ix, 3]
            ay = at[1]
            m = np.array([[1 / squash, 0], [lean / squash, 1]])
            off = np.array([ay * (1 - 1 / squash), -lean * ay / squash])
            sh = ndimage.affine_transform(full, m, off, order=1, mode="constant")
            sh = ndimage.gaussian_filter(sh, 1.2) * strength
            if behind:
                sh *= 1 - _polys((H, W), behind)
            base *= (1 - sh)[..., None]
    if shadow > 0 and shadow_w > 0:
        yy, xx = np.mgrid[0:H, 0:W]
        rx, ry = shadow_w / 2, shadow_w / 7
        g = np.exp(-(((xx - at[0]) / rx) ** 2 + ((yy - at[1] - ry * 0.2) / ry) ** 2) * 2.2) * shadow
        if behind:
            g *= 1 - _polys((H, W), behind)
        base *= (1 - g * 0.55)[..., None]
    h, w = sprite.shape[:2]
    # whole px, the remainder taken by shifting the sprite (bilinear)
    ox, oy = at[0] - anchor[0], at[1] - anchor[1]
    ix, iy = int(np.floor(ox)), int(np.floor(oy))
    fx, fy = ox - ix, oy - iy
    sp = ndimage.shift(sprite, (fy, fx, 0), order=1, mode="constant")
    x0, y0 = max(ix, 0), max(iy, 0)
    x1, y1 = min(ix + w, W), min(iy + h, H)
    if x1 <= x0 or y1 <= y0:
        return
    s = sp[y0 - iy : y1 - iy, x0 - ix : x1 - ix]
    if behind:
        m = 1 - _polys((H, W), behind)[y0:y1, x0:x1]
        s = s * m[..., None]
    a = s[..., 3:4]
    base[y0:y1, x0:x1] = base[y0:y1, x0:x1] * (1 - a) + s[..., :3]


def _at(origin, pos, ppm: float, az: float, el: float) -> tuple[float, float]:
    """Where a world point (m, y up) falls in the drawing, given where the world's origin does (the camera's side az
    and height el, as the figure is drawn from)."""
    a, e = np.radians(az), np.radians(el)
    right = np.array([np.cos(a), 0, -np.sin(a)])
    up = np.array([-np.sin(e) * np.sin(a), np.cos(e), -np.sin(e) * np.cos(a)])
    p = np.asarray(pos, dtype=float)
    return origin[0] + float(p @ right) * ppm, origin[1] - float(p @ up) * ppm


def key(job: dict) -> str:
    return hashlib.sha1(json.dumps(job, sort_keys=True).encode()).hexdigest()[:12]


def run(layout: dict, drawing: Path, out: Path, cache: Path) -> dict:
    ss = int(layout.get("ss", 3))
    line = float(layout.get("line", 1.2))
    figs = layout["figures"]
    keys = ("id", "body", "stature", "base", "spec", "pos", "heading", "look", "solve")
    solved = {s["id"]: s for s in solve([{k: f[k] for k in keys if k in f} for f in figs], cache)}
    jobs, report = [], []
    for f in figs:
        s = solved[f["id"]]
        # turned about the world's origin once solved (a pose solved facing +x, set facing its own way)
        t = np.radians(f.get("turn", 0))
        px, py, pz = s["pos"]
        pos = [round(px * np.cos(t) + pz * np.sin(t), 4), py, round(-px * np.sin(t) + pz * np.cos(t), 4)]
        fig = {
            "body": f.get("body", "adult"),
            "spec": s["spec"],
            "pos": pos,
            "heading": s["heading"] + f.get("turn", 0),
            "look": s["look"],
            "cane": bool(f.get("cane")),
        }
        view = {"az": f.get("az", 0), "el": f.get("el", 0), "ppm": f["ppm"] * ss, "frame": f.get("frame", 2.6)}
        if f.get("key", layout.get("key")):
            view["key"] = f.get("key", layout.get("key"))
        job = {"fig": fig, "view": view}
        job["id"] = key(job)
        jobs.append(job)
        report.append({"id": f["id"], "cost": s.get("cost"), "pos": s["pos"], "effs": s.get("effs")})
    shoot(jobs, cache)
    base = np.asarray(Image.open(drawing).convert("RGB"), dtype=np.float32) / 255
    # far figures first, so a nearer one stands in front
    order = sorted(range(len(figs)), key=lambda i: figs[i].get("z", figs[i]["ppm"]))
    for i in order:
        f, job = figs[i], jobs[i]
        shot = load(cache, job["id"])
        img = draw(
            shot,
            f.get("style", layout.get("style", "line")),
            f.get("line", line),
            ss,
            f.get("tone", layout.get("tone", 1.0)),
            f.get("ink", layout.get("ink", 0.0)),
        )
        sprite = down(img, ss)
        ax, ay = shot["meta"]["anchor"]
        bodyw = 0.55 if f.get("body") != "wheelchair" else 1.0
        at = f.get("at") or _at(f["origin"], jobs[i]["fig"]["pos"], f["ppm"], f.get("az", 0), f.get("el", 0))
        place(
            base,
            sprite,
            (ax / ss, ay / ss),
            tuple(at),
            f.get("behind"),
            f.get("shadow", layout.get("shadow", 0)),
            f["ppm"] * bodyw,
            f.get("cast", layout.get("cast")),
        )
    Image.fromarray(np.clip(base * 255 + 0.5, 0, 255).astype(np.uint8)).save(out, quality=92)
    return {"figures": report}


if __name__ == "__main__":
    args = sys.argv[1:]
    cache = (
        Path(args[args.index("--cache") + 1]) if "--cache" in args else Path(tempfile.gettempdir()) / "showcase-figures"
    )
    rep = run(json.loads(Path(args[0]).read_text(encoding="utf-8")), Path(args[1]), Path(args[2]), cache)
    print(json.dumps(rep))

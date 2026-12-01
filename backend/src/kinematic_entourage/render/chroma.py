"""The cutout (ADR 0140): the image model paints the person on flat chroma green, since it gives no
transparency; here the green is keyed out into alpha, with despill and a soft edge, and the figure registered
onto the reference's square, so the plan places it as it places the mannequin.

Images are float arrays in 0-1, [row, col, channel], row 0 at the top.
"""

from __future__ import annotations

import io

import numpy as np
from PIL import Image
from scipy import ndimage

GREEN = np.array([0.0, 1.0, 0.0])
# keying: how green a pixel is, as a share of the background's own greenness (g - max(r, b)); below LO it is
# the figure, above HI the background, a smooth ramp between
LO = 0.3
HI = 0.65
FEATHER = 0.6  # px: the alpha's blur, for a soft edge
SPECK = 0.002  # opaque islands smaller than this share of the image are noise, dropped
SCALE_RANGE = (0.5, 2.0)  # the registration's scale, clamped: a wildly different framing is not trusted


def read_image(data: bytes) -> np.ndarray:
    """PNG / JPEG / WebP bytes as RGB(A) floats."""
    im = Image.open(io.BytesIO(data))
    im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
    return np.asarray(im, dtype=np.float32) / 255.0


def write_png(rgba: np.ndarray) -> bytes:
    out = io.BytesIO()
    Image.fromarray(np.clip(np.rint(rgba * 255), 0, 255).astype(np.uint8), "RGBA").save(out, "PNG", optimize=True)
    return out.getvalue()


def background(rgb: np.ndarray) -> np.ndarray:
    """The background colour: the median of the image's border, if it is green enough; else pure green."""
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])[:, :3]
    c = np.median(border, axis=0)
    return c if c[1] - max(c[0], c[2]) > 0.25 else GREEN


def _smoothstep(lo: float, hi: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def key_out(img: np.ndarray) -> np.ndarray:
    """RGB on chroma green -> RGBA: alpha from greenness, the green spill pulled out of the edges and of the
    figure, a soft edge, and small specks dropped."""
    rgb = img[..., :3].astype(np.float32)
    bg = background(rgb)
    green = rgb[..., 1] - np.maximum(rgb[..., 0], rgb[..., 2])
    t = green / max(float(bg[1] - max(bg[0], bg[2])), 1e-3)
    alpha = 1.0 - _smoothstep(LO, HI, t)
    # despill: no pixel greener than its red and blue allow
    out = rgb.copy()
    out[..., 1] = np.minimum(rgb[..., 1], np.maximum(rgb[..., 0], rgb[..., 2]))
    # specks: opaque islands too small to be the person
    solid, n = ndimage.label(alpha > 0.5)
    if n > 1:
        sizes = ndimage.sum_labels(np.ones_like(alpha), solid, index=np.arange(1, n + 1))
        small = np.isin(solid, 1 + np.flatnonzero(sizes < SPECK * alpha.size))
        alpha[small] = 0.0
    alpha = np.clip(ndimage.gaussian_filter(alpha, FEATHER), 0, 1)
    alpha[alpha < 0.02] = 0.0
    return np.dstack([out, alpha])


def mask_of(img: np.ndarray) -> np.ndarray:
    """The figure's pixels in a reference image on chroma green (or in an RGBA cutout: its opaque pixels)."""
    if img.shape[-1] == 4 and img[..., 3].min() < 0.99:
        return img[..., 3] > 0.5
    return key_out(img)[..., 3] > 0.5


def _box(mask: np.ndarray) -> tuple[float, float, float, float] | None:
    """(centre x, centre y, width, height) of the mask's pixels, in pixels; None if empty."""
    ys, xs = np.nonzero(mask)
    if not len(xs):
        return None
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    return (x0 + x1) / 2, (y0 + y1) / 2, float(x1 - x0), float(y1 - y0)


def register(cutout: np.ndarray, size: int, target: tuple[float, float, float, float] | None) -> np.ndarray:
    """The cutout moved and scaled onto a `size` px square so its figure's box lands on `target` (centre x,
    centre y, width, height, in that square's pixels): the reference mannequin's box. Scaled evenly (the mean
    of the two ratios, clamped), centred on the target's centre. No target or no figure: just resized."""
    h, w = cutout.shape[:2]
    box = _box(cutout[..., 3] > 0.5)
    im = Image.fromarray(np.clip(np.rint(cutout * 255), 0, 255).astype(np.uint8), "RGBA")
    if box is None or target is None:
        return np.asarray(im.resize((size, size), Image.Resampling.LANCZOS), dtype=np.float32) / 255.0
    cx, cy, bw, bh = box
    tx, ty, tw, th = target
    s = float(np.clip(np.sqrt((tw / bw) * (th / bh)), *SCALE_RANGE))
    scaled = im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(scaled, (round(tx - cx * s), round(ty - cy * s)))  # onto clear pixels: a plain copy
    return np.asarray(canvas, dtype=np.float32) / 255.0


def cutout(rendered: bytes, reference: bytes, size: int, target_m: tuple[float, float] | None, half: float) -> bytes:
    """The model's image keyed out and registered onto the reference's square (`size` px a side, `half` m half
    side), as a PNG. `target_m` (width across, length front to back, m) replaces the reference mannequin's box
    when the figure is not the mannequin's shape (a wheelchair); else the reference's box is the target."""
    keyed = key_out(read_image(rendered))
    if target_m is not None:
        px = size / (2 * half)
        target = (size / 2, size / 2, target_m[0] * px, target_m[1] * px)
    else:
        ref = read_image(reference)
        box = _box(mask_of(ref))
        sx, sy = size / ref.shape[1], size / ref.shape[0]
        target = None if box is None else (box[0] * sx, box[1] * sy, box[2] * sx, box[3] * sy)
    return write_png(register(keyed, size, target))

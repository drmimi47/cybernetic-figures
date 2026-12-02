"""Key the chroma green out of a Render reference image (the posed mannequin v1 sends to the image model), so the
site can show it beside its render on the page's paper. v1 keys its renders the same way (render/, ADR 0140).

Usage: python site/scripts/key_reference.py <in.png> <out.png>
"""

import sys

import numpy as np
from PIL import Image


def key(src: str, dst: str) -> None:
    rgb = np.asarray(Image.open(src).convert("RGB")).astype(np.float32) / 255
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # how much greener than the other channels: 0 on the figure, ~1 on the screen
    green = np.clip((g - np.maximum(r, b)) * 2.2, 0, 1)
    alpha = 1 - green
    # take the green spill off the edges
    g2 = np.minimum(g, np.maximum(r, b) + 0.02)
    out = np.dstack([r, g2, b, alpha])
    Image.fromarray((out * 255).round().astype(np.uint8), "RGBA").save(dst, optimize=True)


if __name__ == "__main__":
    key(sys.argv[1], sys.argv[2])

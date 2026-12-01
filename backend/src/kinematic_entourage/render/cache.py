"""Renders kept on disk (ADR 0140): one transparent PNG per figure, with a small JSON beside it, in a gitignored
folder (`data/renders/`). The key is a hash of everything that shapes the image: the posture (mannequin.js's
own record, rounded), the type, the aid, the height, the style line, the model and the prompt version. A
figure costs a call only the first time; replays are instant and offline.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
from pathlib import Path

from .prompt import PROMPT_VERSION, clean_style

KEY = re.compile(r"^[0-9a-f]{24}$")


def _rounded(v, places: int = 1):
    """Floats rounded (so a posture saved again with float noise keys the same), lists and dicts walked."""
    if isinstance(v, float):
        r = round(v, places)
        return 0.0 if r == 0 else r
    if isinstance(v, list | tuple):
        return [_rounded(x, places) for x in v]
    if isinstance(v, dict):
        return {k: _rounded(x, places) for k, x in sorted(v.items())}
    return v


def cache_key(
    type_: str, aid: bool, height: float, pose: list | None, style: str | None, model: str, note: str | None = None
) -> str:
    """The figure's key: 24 hex characters of a SHA-256 over its canonical JSON. A figure's own note (ADR 0143)
    is in it only when there is one, so the keys of figures without one are as before."""
    doc = {
        "type": type_,
        "aid": bool(aid),
        "height": round(float(height), 2),
        "pose": _rounded(pose) if pose is not None else None,
        "style": clean_style(style).lower(),
        "model": model,
        "prompt": PROMPT_VERSION,
    }
    if clean_style(note):
        doc["note"] = clean_style(note).lower()
    return hashlib.sha256(json.dumps(doc, sort_keys=True, separators=(",", ":")).encode()).hexdigest()[:24]


class RenderCache:
    """`<dir>/<key>.png` and `<key>.json` (the square's half side in m, the model, when it was made)."""

    def __init__(self, folder: Path):
        self.folder = Path(folder)

    def png(self, key: str) -> Path:
        if not KEY.match(key):
            raise ValueError(f"bad render key {key!r}")
        return self.folder / f"{key}.png"

    def get(self, key: str) -> dict | None:
        """The render's info ({half, model, ...}) if it is cached."""
        png = self.png(key)
        meta = png.with_suffix(".json")
        if not (png.is_file() and meta.is_file()):
            return None
        try:
            return json.loads(meta.read_text(encoding="utf-8"))
        except ValueError:
            return None

    def put(self, key: str, data: bytes, info: dict) -> None:
        """Saved atomically (written aside, then moved), the image before its info, so a half-written render is
        never read as cached."""
        self.folder.mkdir(parents=True, exist_ok=True)
        png = self.png(key)
        for path, content in ((png, data), (png.with_suffix(".json"), json.dumps(info, indent=1).encode())):
            tmp = path.with_suffix(path.suffix + ".part")
            tmp.write_bytes(content)
            os.replace(tmp, path)

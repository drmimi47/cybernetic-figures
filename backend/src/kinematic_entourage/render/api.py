"""The Render stage's endpoints (ADR 0140), mounted by server.py: the key's status (never the key), the key
pasted from the panel, cached renders looked up, one figure rendered, and the cached images served.

The browser never calls the image model: it sends the posed mannequin's reference images and measurements
here, and the backend builds the prompt, calls the provider with the key it holds, keys the green out and
caches the cutout.
"""

from __future__ import annotations

import base64
import binascii
import time
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from .cache import RenderCache, cache_key
from .chroma import cutout
from .keys import KeyStore, load_dotenv
from .prompt import PROMPT_VERSION, PoseSummary, build_prompt, clean_style
from .providers import Provider, RefImage, RenderError, provider_from_env

CACHE_DIR = "data/renders"
OUT_PX = 768  # the cutout's side, px
MAX_IMAGE_B64 = 12_000_000  # characters of one base64 reference image
STATUS = {"no_key": 400, "bad_key": 400, "quota": 429, "refused": 422, "timeout": 504}

router = APIRouter(prefix="/api/render", tags=["render"])


class _State:
    provider: Provider
    keys: KeyStore
    cache: RenderCache


state = _State()


def configure(root: Path, provider: Provider | None = None, keys: KeyStore | None = None) -> None:
    """Where the cache and `.env` are (the repository root), and which provider (KE_RENDER_PROVIDER, by default
    Gemini). Called once by server.py; tests call it again with their own."""
    root = Path(root)
    state.provider = provider or provider_from_env()
    dotenv = load_dotenv(root / ".env")
    if not dotenv:  # started elsewhere: the repository's own root
        dotenv = load_dotenv(Path(__file__).resolve().parents[4] / ".env")
    state.keys = keys or KeyStore(dotenv)
    state.cache = RenderCache(root / CACHE_DIR)


class Spec(BaseModel):
    """One figure as the cache knows it."""

    type: Literal["adult", "teenager", "child", "elderly"]
    aid: bool = False
    height: float = Field(..., gt=0.3, lt=2.6)
    # mannequin.js's posture record's data (posture.ts); null: the default posture
    pose: list | None = Field(None, max_length=400)
    style: str = Field("", max_length=1000)
    # one figure's own appearance note, in the user's words (ADR 0143); empty: none
    note: str = Field("", max_length=1000)


class LookupRequest(BaseModel):
    figures: list[Spec] = Field(..., max_length=200)


class RenderRequest(Spec):
    summary: PoseSummary | None = None
    # the reference square's half side (m): the plan figure's (planFigure.ts)
    half: float = Field(..., gt=0.05, lt=3)
    overhead: str = Field(..., max_length=MAX_IMAGE_B64, description="base64 PNG, from directly above")
    side: str | None = Field(None, max_length=MAX_IMAGE_B64, description="base64 PNG, front three-quarter")
    # the figure's box on the plan (width across, length front to back, m) when it is not the mannequin's
    # (a wheelchair); null: the overhead reference's
    target: tuple[float, float] | None = None
    # render again even if cached (the demo's live render); the new image replaces the cached one
    fresh: bool = False


class KeyRequest(BaseModel):
    key: str = Field("", max_length=400)


def _key_of(s: Spec) -> str:
    return cache_key(s.type, s.aid, s.height, s.pose, s.style, state.provider.model, s.note)


def _found(key: str, info: dict | None) -> dict:
    if info is None:
        return {"key": key, "url": None, "half": None}
    return {"key": key, "url": f"/api/render/image/{key}?v={info.get('made', 0)}", "half": info["half"]}


def _status() -> dict:
    _, source = state.keys.get()
    p = state.provider
    return {
        "provider": p.name,
        "model": p.model,
        "needs_key": p.needs_key,
        "key_set": source is not None or not p.needs_key,
        "key_from": source,
    }


@router.get("/status")
def status():
    """The provider and model, and whether a key is set and from where ("panel", "env", ".env"); never the key."""
    return _status()


@router.post("/key")
def set_key(req: KeyRequest):
    """Holds a key pasted in the Render panel in memory for this server's life (empty: forgets it). Answers with
    the status only."""
    state.keys.paste(req.key)
    return _status()


@router.post("/lookup")
def lookup(req: LookupRequest):
    """Each figure's cache key, and its cached render's URL and square (null if it is not cached)."""
    return {"figures": [_found(k, state.cache.get(k)) for k in map(_key_of, req.figures)]}


def _png(b64: str, what: str) -> bytes:
    try:
        data = base64.b64decode(b64.split(",", 1)[-1], validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(422, {"kind": "bad_request", "message": f"The {what} image is not base64."}) from None
    if not data.startswith(b"\x89PNG"):
        raise HTTPException(422, {"kind": "bad_request", "message": f"The {what} image is not a PNG."})
    return data


@router.post("")
def render(req: RenderRequest):
    """One figure rendered (or its cached render, unless `fresh`): the prompt and reference images to the
    provider, its image keyed out and registered onto the reference square, cached. Errors are
    {kind, message}."""
    key = _key_of(req)
    if not req.fresh and (info := state.cache.get(key)):
        return {**_found(key, info), "cached": True}
    overhead = _png(req.overhead, "overhead")
    images = [RefImage("overhead pose reference", overhead)]
    if req.side:
        images.append(RefImage("front three-quarter view of the same pose", _png(req.side, "side")))
    prompt = build_prompt(req.type, req.aid, req.summary, req.style, side_view=len(images) > 1, note=req.note)
    secret, _ = state.keys.get()
    t0 = time.perf_counter()
    try:
        image = state.provider.generate(prompt, images, secret)
        png = cutout(image, overhead, OUT_PX, req.target, req.half)
    except RenderError as e:
        raise HTTPException(STATUS.get(e.kind, 502), {"kind": e.kind, "message": e.message}) from None
    except (OSError, ValueError) as e:  # an image Pillow cannot read
        raise HTTPException(502, {"kind": "bad_response", "message": f"Unreadable image: {e}"[:200]}) from None
    info = {
        "half": req.half,
        "model": state.provider.model,
        "prompt_version": PROMPT_VERSION,
        "type": req.type,
        "aid": req.aid,
        "style": clean_style(req.style),
        "note": clean_style(req.note),
        "made": int(time.time() * 1000),
        "seconds": round(time.perf_counter() - t0, 2),
    }
    state.cache.put(key, png, info)
    # what the model was given, kept beside the render to compare it with (ADR 0144); never the key
    folder = state.cache.png(key).parent
    (folder / f"{key}.prompt.txt").write_text(prompt, encoding="utf-8")
    for i, im in enumerate(images, 1):
        (folder / f"{key}.ref{i}.png").write_bytes(im.png)
    return {**_found(key, info), "cached": False}


@router.get("/image/{key}")
def image(key: str):
    try:
        path = state.cache.png(key)
    except ValueError:
        raise HTTPException(404, "no such render") from None
    if not path.is_file():
        raise HTTPException(404, "no such render")
    return FileResponse(path, media_type="image/png", headers={"Cache-Control": "public, max-age=31536000"})

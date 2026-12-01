"""Image model adapters for the Render stage (ADR 0140): each takes the prompt and the reference images and
returns one image of the person on chroma green. Gemini is the one built; `mock` is for offline tests and
development (no key, no network). Another provider (OpenAI, say) is one more class with `generate` and an
entry in PROVIDERS.

Errors are `RenderError`s with a short kind the workbench shows: no_key, bad_key, quota, refused, network,
timeout, bad_response.
"""

from __future__ import annotations

import base64
import io
import json
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Protocol

import numpy as np
from PIL import Image

from .prompt import AGE

# Nano Banana 2 (Gemini 3.1 Flash Image), stable as of 2026-11 (ai.google.dev/gemini-api/docs/models);
# the older Nano Banana is "gemini-2.5-flash-image"
GEMINI_MODEL = "gemini-3.1-flash-image"
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
GEMINI_TIMEOUT = 90.0  # s for one call; the workbench gives up waiting sooner in the demo (25 s)
IMAGE_SIZE = "1K"
# finish / block reasons that mean the model declined (generateContent's FinishReason and BlockReason)
REFUSALS = {
    "SAFETY",
    "IMAGE_SAFETY",
    "PROHIBITED_CONTENT",
    "IMAGE_PROHIBITED_CONTENT",
    "BLOCKLIST",
    "SPII",
    "RECITATION",
    "IMAGE_RECITATION",
    "OTHER",
}


class RenderError(Exception):
    """A render that did not come back, with a short `kind` and a message fit for the panel."""

    def __init__(self, kind: str, message: str):
        super().__init__(message)
        self.kind = kind
        self.message = message


@dataclass
class RefImage:
    """A reference image sent with the prompt: its role in a word ("overhead", "side") and its PNG bytes."""

    role: str
    png: bytes


class Provider(Protocol):
    name: str
    model: str
    needs_key: bool

    def generate(self, prompt: str, images: list[RefImage], key: str | None) -> bytes: ...


class Gemini:
    """Google's Gemini image generation over REST (models.generateContent): the prompt, then each reference
    image after a line naming it, and an image back in candidates[0].content.parts[].inlineData."""

    name = "gemini"
    needs_key = True

    def __init__(self, model: str = GEMINI_MODEL, timeout: float = GEMINI_TIMEOUT):
        self.model = model
        self.timeout = timeout

    def request(self, prompt: str, images: list[RefImage]) -> dict:
        """The JSON body sent (no key in it: the key goes in the x-goog-api-key header)."""
        parts: list[dict] = [{"text": prompt}]
        for i, im in enumerate(images, 1):
            parts.append({"text": f"Image {i} ({im.role}):"})
            parts.append({"inline_data": {"mime_type": "image/png", "data": base64.b64encode(im.png).decode()}})
        return {
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {
                "responseModalities": ["IMAGE"],
                "imageConfig": {"aspectRatio": "1:1", "imageSize": IMAGE_SIZE},
            },
        }

    def post(self, body: dict, key: str) -> dict:
        """The HTTP call (stubbed in tests)."""
        req = urllib.request.Request(
            GEMINI_URL.format(model=self.model),
            data=json.dumps(body).encode(),
            headers={"Content-Type": "application/json", "x-goog-api-key": key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            raise _http_error(e.code, e.read()[:2000].decode(errors="replace")) from None
        except TimeoutError:
            raise RenderError("timeout", "The image model took too long.") from None
        except urllib.error.URLError as e:
            if isinstance(e.reason, TimeoutError):
                raise RenderError("timeout", "The image model took too long.") from None
            raise RenderError("network", "No connection to the image model.") from None

    def generate(self, prompt: str, images: list[RefImage], key: str | None) -> bytes:
        if not key:
            raise RenderError("no_key", "Renders need an API key.")
        return parse_response(self.post(self.request(prompt, images), key))


def _http_error(status: int, text: str) -> RenderError:
    """A short error from a failed HTTP status (and the body's message, never shown with any key in it)."""
    try:
        msg = json.loads(text).get("error", {}).get("message", "")
    except (ValueError, AttributeError):
        msg = ""
    if status in (401, 403) or "API key" in msg:
        return RenderError("bad_key", "The API key was not accepted.")
    if status == 429:
        return RenderError("quota", "Quota or rate limit reached; try again later.")
    if status == 400 and msg:
        return RenderError("bad_response", f"The image model refused the request: {msg[:160]}")
    if status >= 500:
        return RenderError("network", "The image model is unavailable; try again.")
    return RenderError("bad_response", f"The image model answered {status}.")


def parse_response(data: dict) -> bytes:
    """The image bytes of a generateContent response: the last image part that is not a thought (Gemini 3
    image models may send interim thought images first)."""
    block = (data.get("promptFeedback") or {}).get("blockReason")
    if block:
        raise RenderError("refused", f"The image model declined ({block.lower()}).")
    cands = data.get("candidates") or []
    if not cands:
        raise RenderError("bad_response", "The image model sent no image.")
    parts = (cands[0].get("content") or {}).get("parts") or []
    images = [p for p in parts if (p.get("inlineData") or p.get("inline_data")) and not p.get("thought")]
    if images:
        blob = images[-1].get("inlineData") or images[-1].get("inline_data")
        return base64.b64decode(blob["data"])
    reason = cands[0].get("finishReason", "")
    if reason in REFUSALS:
        raise RenderError("refused", f"The image model declined ({reason.lower()}).")
    text = " ".join(p.get("text", "") for p in parts if p.get("text")).strip()
    raise RenderError("bad_response", f"The image model sent no image{': ' + text[:120] if text else '.'}")


class Mock:
    """Offline stand-in: the overhead reference returned as the 'render', its mannequin tinted by type, on the
    green it was drawn on (so the cutout runs as for a real render). KE_RENDER_MOCK_DELAY sets its pause (s)."""

    name = "mock"
    model = "mock"
    needs_key = False
    TINTS = {  # noqa: RUF012
        "adult": (0.85, 0.55, 0.4),
        "teenager": (0.35, 0.5, 0.85),
        "child": (0.95, 0.75, 0.25),
        "elderly": (0.6, 0.45, 0.7),
    }

    def __init__(self, delay: float | None = None):
        self.delay = float(os.environ.get("KE_RENDER_MOCK_DELAY", "0.8")) if delay is None else delay

    def generate(self, prompt: str, images: list[RefImage], key: str | None) -> bytes:
        if self.delay:
            time.sleep(self.delay)
        if not images:
            raise RenderError("bad_response", "No reference image.")
        im = np.asarray(Image.open(io.BytesIO(images[0].png)).convert("RGB"), dtype=np.float32) / 255
        green = (im[..., 1] - np.maximum(im[..., 0], im[..., 2])) > 0.4
        tint = next((v for k, v in self.TINTS.items() if AGE[k] in prompt), None)
        tint = np.array(tint or (0.8, 0.6, 0.5), dtype=np.float32)
        out = np.where(green[..., None], im, im * tint)
        buf = io.BytesIO()
        Image.fromarray(np.clip(out * 255, 0, 255).astype(np.uint8)).save(buf, "PNG")
        return buf.getvalue()


PROVIDERS: dict[str, type] = {"gemini": Gemini, "mock": Mock}


def provider_from_env() -> Provider:
    """KE_RENDER_PROVIDER picks the adapter (gemini by default; mock for offline work). Not offered in the UI."""
    name = os.environ.get("KE_RENDER_PROVIDER", "gemini").strip().lower()
    return PROVIDERS.get(name, Gemini)()

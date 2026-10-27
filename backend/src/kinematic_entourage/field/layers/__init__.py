"""Layer registry. To add a layer: create a module exporting `LAYER`, import it here,
add its defaults to `field/layers.yaml`, and add a test in backend/tests/test_layers.py."""

from __future__ import annotations

from pathlib import Path

from ..config import read_yaml
from . import exterior_visibility, path_activity
from .base import LayerDef

REGISTRY: dict[str, LayerDef] = {m.LAYER.name: m.LAYER for m in (path_activity, exterior_visibility)}


def load_layer_params(path: str | Path | None = None, overrides: dict | None = None) -> dict:
    """Resolved Params per layer: dataclass defaults <- layers.yaml <- overrides."""
    raw = read_yaml("layers.yaml", path)
    unknown = set(raw) - set(REGISTRY)
    if unknown:
        raise ValueError(f"layers.yaml: unknown layers {sorted(unknown)}")
    overrides = overrides or {}
    return {
        name: ld.make_params({**(raw.get(name) or {}), **(overrides.get(name) or {})}) for name, ld in REGISTRY.items()
    }


__all__ = ["REGISTRY", "LayerDef", "load_layer_params"]

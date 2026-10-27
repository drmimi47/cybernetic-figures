"""Measure registry. To add a measure: create a module exporting `MEASURE`, import it here, add its block
to `field/sense.yaml`, and add a test in backend/tests/test_sense.py."""

from __future__ import annotations

from pathlib import Path

from ...field.config import read_yaml
from ..base import MeasureDef
from . import enclosure, floor_seen, view_depth, view_out

REGISTRY: dict[str, MeasureDef] = {m.MEASURE.name: m.MEASURE for m in (view_depth, view_out, enclosure, floor_seen)}

VISION = "vision"  # sense.yaml's block for the visual field (field/vision.py), not a measure


def load_measure_params(path: str | Path | None = None, overrides: dict | None = None) -> dict:
    """Resolved Params per measure: dataclass defaults <- sense.yaml <- overrides."""
    raw = read_yaml("sense.yaml", path)
    raw.pop(VISION, None)
    unknown = set(raw) - set(REGISTRY)
    if unknown:
        raise ValueError(f"sense.yaml: unknown measures {sorted(unknown)}")
    overrides = overrides or {}
    return {
        name: md.make_params({**(raw.get(name) or {}), **(overrides.get(name) or {})}) for name, md in REGISTRY.items()
    }


__all__ = ["REGISTRY", "MeasureDef", "load_measure_params"]

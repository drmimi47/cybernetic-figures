"""Shared machinery for the Sense step's measures (ADR 0087).

A measure is one module in `sense/measures/` that exports `MEASURE = MeasureDef(...)`:

    Params   frozen dataclass of tunables; every field documented with `param(...)` (thresholds for the
             phrases among them)
    compute  (view, at, params) -> Reading: one number about what a figure sees from where it stands,
             read from its field of view across the plan (`field/vision.py`) and the plan's geometry (`at`)
    phrase   (reading, params) -> str | None: a sentence from fixed templates and thresholds that states
             the reading's number; never free text, never an activity (ADR 0015)

Defaults live in the dataclass; `field/sense.yaml` (one block per measure) overrides them. Nothing tunable
is hard-coded in `compute` or `phrase`.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

from ..field.config import make_params, param

if TYPE_CHECKING:
    from shapely.geometry.base import BaseGeometry

    from ..field.context import Context
    from ..field.vision import View
    from ..model import Space


@dataclass(frozen=True)
class Standpoint:
    """Where a viewer stands, for the measures: the plan's context, and the room its eyes are in (None: in
    no room) with that room's floor (its drawn area less its walls; empty when in no room)."""

    ctx: Context
    room: Space | None
    room_floor: BaseGeometry


@dataclass(frozen=True)
class Reading:
    """A measure's number (`value`, in the measure's unit) and the numbers behind it (`detail`)."""

    value: float
    detail: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class MeasureDef:
    name: str
    label: str
    unit: str
    """"m", "m2", or "share" (a 0-1 fraction, shown as a percentage)."""
    summary: str
    """What the measure reads, in one short plain sentence (the report's description)."""
    params: type
    compute: Callable[[View, Standpoint, Any], Reading]
    phrase: Callable[[Reading, Any], str | None]

    def make_params(self, overrides: dict | None = None):
        return make_params(self.params, overrides, f"measure {self.name}")

    def schema(self) -> dict:
        return {"name": self.name, "label": self.label, "unit": self.unit, "summary": self.summary}


def percent(share: float) -> int:
    """A share as a whole percentage, rounded half up (as the workbench rounds it, `Math.round`)."""
    return math.floor(100 * share + 0.5)


def one(v: float) -> str:
    """A number to one decimal, rounded half up (as the workbench rounds it: `Math.round(v * 10) / 10`)."""
    return f"{math.floor(10 * v + 0.5) / 10:.1f}"


def pct(share: float) -> str:
    """A share as a whole percentage, "<1%" for a little above none."""
    return "<1%" if 0 < share < 0.005 else f"{percent(share)}%"


__all__ = ["MeasureDef", "Reading", "Standpoint", "one", "param", "pct", "percent"]

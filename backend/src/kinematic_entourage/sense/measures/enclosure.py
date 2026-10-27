"""Enclosure: the share of the figure's view across the plan that meets a wall close by."""

from __future__ import annotations

from dataclasses import dataclass

from ...field.vision import Hit, View
from ..base import MeasureDef, Reading, Standpoint, one, param, pct


@dataclass(frozen=True)
class Params:
    near: float = param(2.0, "A sight line meeting a wall within this counts as enclosing", "m", label="Near")
    enclosed: float = param(
        0.5, "This share of its view enclosing or more reads as enclosed", "share", 0.0, 1.0, 0.05, label="Enclosed"
    )
    open: float = param(
        0.15, "This share of its view enclosing or less reads as open", "share", 0.0, 1.0, 0.05, label="Open"
    )


def compute(view: View, at: Standpoint, p: Params) -> Reading:
    m = view.counted
    hit, dist = view.ends()
    close = m & (hit == Hit.WALL) & (dist <= p.near)
    return Reading(float(close.sum() / m.sum()) if m.any() else 0.0, {"near": p.near})


def phrase(r: Reading, p: Params) -> str:
    what = f"{pct(r.value)} of its view meets a wall within {one(p.near)} m"
    if r.value >= p.enclosed:
        return f"Enclosed: {what}"
    if r.value <= p.open:
        return f"Open: {what}"
    return f"Partly enclosed: {what}"


MEASURE = MeasureDef(
    name="enclosure",
    label="Enclosure",
    unit="share",
    summary="The share of the figure's view across the plan that meets a wall close by.",
    params=Params,
    compute=compute,
    phrase=phrase,
)

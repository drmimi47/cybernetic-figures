"""View out: the share of the figure's view across the plan that reaches outside, and through what."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from ...field.vision import Hit, View
from ..base import MeasureDef, Reading, Standpoint, param, pct, percent


@dataclass(frozen=True)
class Params:
    some: float = param(
        0.02,
        "A share of its view below this is only a glimpse outside",
        "share",
        0.0,
        0.2,
        0.005,
        label="Some view out",
    )


def compute(view: View, at: Standpoint, p: Params) -> Reading:
    m = view.counted
    hit, dist = view.ends()
    out = m & (hit == Hit.OUT)
    kinds = [k for k, _ in view.exits(view.point(np.flatnonzero(out), dist[out]))]
    return Reading(
        float(out.sum() / m.sum()) if m.any() else 0.0,
        {
            "windows": kinds.count("window"),
            "doors": kinds.count("door"),
            "railing": int("railing" in kinds),
            "edge": int("edge" in kinds),
        },
    )


def _count(n: int, noun: str) -> str:
    return f"a {noun}" if n == 1 else f"{n} {noun}s"


def how(d: dict) -> str:
    """What the view out passes, in words: "through 2 windows and a door", "over a railing"."""
    through = [_count(d[k], noun) for k, noun in (("windows", "window"), ("doors", "door")) if d[k]]
    parts = [f"through {' and '.join(through)}"] if through else []
    if d["railing"]:
        parts.append("over a railing")
    if d["edge"]:
        parts.append("past the plan's edge")
    return " and ".join(parts)


def phrase(r: Reading, p: Params) -> str:
    if r.value <= 0:
        return "No view out (0% of its view)"
    if percent(r.value) < percent(p.some):  # as shown: "2%" is never a glimpse when 2% is some
        return f"A glimpse outside {how(r.detail)}: {pct(r.value)} of its view"
    return f"Sees outside {how(r.detail)}: {pct(r.value)} of its view"


MEASURE = MeasureDef(
    name="view_out",
    label="View out",
    unit="share",
    summary="The share of the figure's view across the plan that reaches outside, and through which windows and doors.",
    params=Params,
    compute=compute,
    phrase=phrase,
)

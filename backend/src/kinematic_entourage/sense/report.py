"""A viewer's report (ADR 0087, 0089): every measure's reading of its field of view, and the phrases they
give.

The report names the room the eyes are in (the PlanModel's space containing them) and lists, in the
registry's order, each measure's number and the numbers behind it, then its phrase. Phrases come from fixed
templates and thresholds (`field/sense.yaml`) and state their numbers: nothing is inferred about what the
figure is doing or feels (ADR 0015).
"""

from __future__ import annotations

import numpy as np
from shapely.geometry import Point, Polygon, shape

from ..field.context import Context
from ..field.vision import View
from .base import Reading, Standpoint
from .measures import REGISTRY


def standpoint(ctx: Context, eye) -> Standpoint:
    """Where eyes at `eye` stand: the room containing them (the first space drawn there), and its floor."""
    at = Point(float(eye[0]), float(eye[1]))
    room = next((s for s in ctx.level.spaces if shape(s.geometry).covers(at)), None)
    if room is None:
        return Standpoint(ctx, None, Polygon())
    floor = ctx.cached(("room_floor_geom", room.id), lambda: shape(room.geometry).difference(ctx.walls_geom))
    return Standpoint(ctx, room, floor)


def _plain(v):
    """A reading's number as reported: floats rounded to 4 decimals (the phrase is made from these, so it
    shows what the workbench shows)."""
    if isinstance(v, float | np.floating):
        return round(float(v), 4)
    return v


def report(view: View, at: Standpoint, params: dict) -> dict:
    """`view`'s readings by every measure, and their phrases."""
    readings, phrases = [], []
    for name, m in REGISTRY.items():
        got = m.compute(view, at, params[name])
        r = Reading(_plain(got.value), {k: _plain(v) for k, v in got.detail.items()})
        readings.append({"measure": name, "label": m.label, "unit": m.unit, "value": r.value, "detail": r.detail})
        phrase = m.phrase(r, params[name])
        if phrase:
            phrases.append({"measure": name, "text": phrase})
    room = at.room
    return {
        "room": None if room is None else {"id": room.id, "name": room.name, "type": room.space_type.value},
        "eye_height": round(float(view.eye[2]), 3),
        "readings": readings,
        "phrases": phrases,
    }


__all__ = ["report", "standpoint"]

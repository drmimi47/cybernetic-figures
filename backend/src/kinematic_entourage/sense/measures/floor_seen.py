"""Floor seen: the floor inside the figure's field of view and in sight of its eyes, and how much of its own
room's floor that is."""

from __future__ import annotations

from dataclasses import dataclass

from ...field.vision import View
from ..base import MeasureDef, Reading, Standpoint, one, param, pct


@dataclass(frozen=True)
class Params:
    most: float = param(
        0.75, "Seeing this share of its room's floor or more reads as most of it", "share", 0, 1, 0.05, label="Most"
    )
    little: float = param(
        0.25, "Seeing this share of its room's floor or less reads as little of it", "share", 0, 1, 0.05, label="Little"
    )


def compute(view: View, at: Standpoint, p: Params) -> Reading:
    seen = view.footprint
    room = at.room_floor.area
    share = seen.intersection(at.room_floor).area / room if room else 0.0
    name = (at.room.name or at.room.space_type.value) if at.room else None
    return Reading(float(seen.area), {"room": name, "room_share": float(share), "room_area": float(room)})


def phrase(r: Reading, p: Params) -> str:
    if not r.detail["room_area"]:
        return f"Sees {one(r.value)} m² of floor"
    share = r.detail["room_share"]
    many = "most" if share >= p.most else "little" if share <= p.little else "part"
    return f"Sees {many} of the {r.detail['room']}'s floor ({pct(share)}, {one(r.value)} m² of floor in all)"


MEASURE = MeasureDef(
    name="floor_seen",
    label="Floor seen",
    unit="m2",
    summary="The floor the figure sees, and the share of its own room's floor that is.",
    params=Params,
    compute=compute,
    phrase=phrase,
)

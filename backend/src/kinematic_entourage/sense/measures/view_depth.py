"""View depth: how far the figure sees along its line of sight, and what it meets there."""

from __future__ import annotations

from dataclasses import dataclass

from ...field.vision import Hit, View
from ..base import MeasureDef, Reading, Standpoint, one, param

# what the line of sight meets, as the phrases name it
NAMES = {Hit.WALL: "a wall", Hit.OBSTACLE: "an obstacle", Hit.VOID: "the edge of an undrawn area"}
# what a view out passes, as the phrases name it (View.exits)
THROUGH = {
    "window": "through a window",
    "door": "through a door",
    "railing": "over a railing",
    "edge": "past the plan's edge",
}


@dataclass(frozen=True)
class Params:
    close: float = param(1.0, "A line of sight ending within this faces something close", "m", label="Close")
    long: float = param(6.0, "A line of sight reaching this far is a long view", "m", label="Long")


def compute(view: View, at: Standpoint, p: Params) -> Reading:
    detail = {"ends": view.gaze_hit.name.lower()}
    if view.gaze_hit == Hit.OUT:
        detail["through"] = view.exits(view.gaze[None, :2])[0][0]
    return Reading(float(view.gaze_dist), detail)


def phrase(r: Reading, p: Params) -> str | None:
    d, ends = r.value, r.detail["ends"]
    if ends == "none":  # straight up: nothing the plan draws ends it
        return None
    if ends == "out":
        return f"Looks outside {THROUGH[r.detail['through']]}, {one(d)} m ahead"
    if ends == "floor":
        return f"Looks at the floor {one(d)} m ahead"
    if ends == "body":
        return f"Looks down at its own body {one(d)} m away"
    what = NAMES[Hit[ends.upper()]]
    if d <= p.close:
        return f"Faces {what} {one(d)} m ahead"
    if d >= p.long:
        return f"A long view: {one(d)} m ahead to {what}"
    return f"Looks at {what} {one(d)} m ahead"


MEASURE = MeasureDef(
    name="view_depth",
    label="View depth",
    unit="m",
    summary="How far the figure sees along its line of sight, and what it meets there.",
    params=Params,
    compute=compute,
    phrase=phrase,
)

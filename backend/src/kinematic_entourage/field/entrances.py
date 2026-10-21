"""Entrances: the doors through which a person enters the drawn plan.

An entrance is a door with plan floor (a space) on one side and nothing drawn on the
other: the stair hall, corridor or street beyond it is not part of the plan. This is
detected from geometry, not from the source's exterior flag: Swiss Dwellings flags
ENTRANCE_DOOR on doors of neighbouring units that touch no space, and synthetic plans
have unflagged doors into unmodelled rooms.

Every plan with a door gets at least one entrance. If no door is clearly one-sided, one door
is inferred (a flagged exterior door first, then the most one-sided, then the one nearest the
plan's outline) and a warning is recorded.

The undrawn ground in front of an entrance is an *apron*: open ground, not a wall. The
context counts it as free space when measuring distances, so the floor stays open across
the doorway (a body fits it, routes widen through it) instead of reading the plan's outer edge
as an obstacle there.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from shapely.geometry import Polygon, shape
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union

from ..geometry import centre_line
from ..model import Level, Opening

# depth of the strip probed on each side of a door, beyond its wall faces
PROBE_DEPTH = 0.3  # m (1'-0")
# a door is one-sided when the floor share of its two probe strips differs by this much (windows: when
# the outside covers at least this share on one side and less on the other, field/sight.py)
ONE_SIDED = 0.5
# open ground assumed in front of an entrance: ADA 404.2.4 maneuvering clearance depth
APRON_DEPTH = 1.525  # m (5'-0")


@dataclass(frozen=True)
class Entrance:
    door: Opening
    outward: tuple[float, float]
    """Unit vector from the plan floor out through the door."""
    apron: BaseGeometry
    """Undrawn ground in front of the door (door width x APRON_DEPTH, minus anything drawn)."""
    inferred: bool = False
    """True when no door was clearly one-sided and this one was the best available."""

    def to_dict(self) -> dict:
        return {"door": self.door.id, "outward": [round(v, 4) for v in self.outward], "inferred": self.inferred}


def door_axes(gap: BaseGeometry):
    """(centre, along-wall unit vector, across-wall unit vector, door width, wall thickness)."""
    cl = centre_line(gap)
    if cl is None:
        return None
    line, thick = cl
    (x0, y0), (x1, y1) = line.coords
    width = math.dist((x0, y0), (x1, y1))
    if width <= 0:
        return None
    ux, uy = (x1 - x0) / width, (y1 - y0) / width
    c = line.interpolate(0.5, normalized=True)
    return (c.x, c.y), (ux, uy), (-uy, ux), width, thick


def probe_strip(c, u, n, width: float, start: float, depth: float) -> Polygon:
    """Rectangle `width` wide along u, from `start` to `start + depth` along n from centre c."""
    hw = width / 2
    pts = [
        (c[0] + u[0] * a + n[0] * b, c[1] + u[1] * a + n[1] * b)
        for a, b in ((-hw, start), (hw, start), (hw, start + depth), (-hw, start + depth))
    ]
    return Polygon(pts)


def find_entrances(level: Level, walls: BaseGeometry | None = None) -> tuple[list[Entrance], list[str]]:
    """Entrances of a level and any warnings about how they were found."""
    spaces = unary_union([shape(s.geometry) for s in level.spaces]) if level.spaces else Polygon()
    if walls is None:
        walls = unary_union([shape(w.geometry) for w in level.walls]) if level.walls else Polygon()
    drawn = unary_union([spaces, walls, *(shape(o.geometry) for o in level.openings)])
    outline, middle = drawn.boundary, drawn.centroid
    scored = []
    for d in (o for o in level.openings if o.kind == "door"):
        ax = door_axes(shape(d.geometry))
        if ax is None:
            continue
        c, u, n, width, thick = ax
        share = []
        for s in (1, -1):
            probe = probe_strip(c, u, (n[0] * s, n[1] * s), width * 0.8, thick / 2, PROBE_DEPTH)
            share.append(probe.intersection(spaces).area / probe.area)
        if share[0] != share[1]:
            out = 1 if share[0] < share[1] else -1  # the emptier side is outside
        else:  # no evidence either way: outside is away from the middle of the plan
            out = 1 if (c[0] - middle.x) * n[0] + (c[1] - middle.y) * n[1] >= 0 else -1
        score = abs(share[0] - share[1])
        edge = outline.distance(shape(d.geometry))
        scored.append((score, d, c, u, (n[0] * out, n[1] * out), width, thick, edge))

    warnings: list[str] = []
    chosen = [t for t in scored if t[0] >= ONE_SIDED]
    inferred = False
    if not chosen and scored:
        best = max(scored, key=lambda t: (t[1].exterior, t[0], -t[7]))
        chosen, inferred = [best], True
        warnings.append(f"no door opens clearly onto undrawn ground; using {best[1].id} as the entrance")
    if not chosen:
        warnings.append("no entrance found (level has no doors)")

    entrances = []
    for _, d, c, u, n, width, thick, _ in chosen:
        apron = probe_strip(c, u, n, width, thick / 2, APRON_DEPTH).difference(drawn)
        entrances.append(Entrance(door=d, outward=n, apron=apron, inferred=inferred))
    return entrances, warnings

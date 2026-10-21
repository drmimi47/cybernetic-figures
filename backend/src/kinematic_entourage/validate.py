"""Geometric validation of a PlanModel. Produces a report; never mutates the plan."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from typing import Literal

from shapely.geometry import shape
from shapely.ops import unary_union

from .model import Level, Opening, PlanModel

Severity = Literal["error", "warning", "info"]


@dataclass
class Issue:
    severity: Severity
    level: str
    message: str

    def __str__(self) -> str:
        return f"[{self.severity}] {self.level}: {self.message}"


# Gaps narrower than twice this between spaces / door gaps are closed: source polygons that
# should touch often leave hairline slivers, which would otherwise act as walls. Real walls are
# removed afterwards (thin ones keep a one-cell core), so closing never opens a wall.
CLOSE_GAP = 0.05  # m (2", closes gaps up to 4")
# a door this close to a space touches it
DOOR_TOUCH = 0.05  # m


def room_doors(level: Level) -> list[Opening]:
    """Doors that touch a space. Any other door (a neighbouring unit's door in Swiss Dwellings, or one
    drawn outside the rooms) is ignored: it is not walkable floor and no route uses it."""
    spaces = [shape(s.geometry) for s in level.spaces]
    return [
        o
        for o in level.openings
        if o.kind == "door" and any(p.distance(shape(o.geometry)) < DOOR_TOUCH for p in spaces)
    ]


def walkable_region(level: Level):
    """Spaces plus the gaps of the doors that touch them, i.e. where a body centre could be before
    obstacles are removed."""
    parts = [shape(s.geometry) for s in level.spaces] + [shape(o.geometry) for o in room_doors(level)]
    return unary_union(parts).buffer(CLOSE_GAP, join_style="mitre").buffer(-CLOSE_GAP, join_style="mitre")


def validate(plan: PlanModel) -> list[Issue]:
    return [Issue(sev, lv.name or lv.id, msg) for lv in plan.levels for sev, msg in _check_level(lv)]


def _check_level(lv: Level) -> list[tuple[Severity, str]]:
    out: list[tuple[Severity, str]] = []
    if not lv.walls:
        out.append(("warning", "no walls"))
    if not lv.spaces:
        out.append(("error", "no spaces"))
        return out
    polys = [shape(s.geometry) for s in lv.spaces]
    for s, p in zip(lv.spaces, polys, strict=True):
        if not p.is_valid:
            out.append(("error", f"space {s.name!r} has invalid geometry"))
        if p.area < 0.5:
            out.append(("warning", f"space {s.name!r} is tiny ({p.area:.2f} m2)"))
    total = sum(p.area for p in polys)
    union = unary_union(polys)
    if total - union.area > 0.01 * total:
        out.append(("warning", f"spaces overlap by {total - union.area:.2f} m2"))

    doors = [o for o in lv.openings if o.kind == "door"]
    if not doors:
        out.append(("warning", "no doors: Path Activity layer will be empty"))
    for o in doors:
        g = shape(o.geometry)
        touching = [s.name for s, p in zip(lv.spaces, polys, strict=True) if p.distance(g) < DOOR_TOUCH]
        if not touching:
            out.append(("warning", f"door {o.id} touches no space: ignored (not walkable, no route uses it)"))
        elif len(touching) > 2:
            out.append(("info", f"door {o.id} touches {len(touching)} spaces: {touching}"))

    if lv.walls:
        overlap = unary_union([shape(w.geometry) for w in lv.walls]).intersection(union).area
        if overlap > 0.02 * union.area:
            out.append(("warning", f"walls overlap spaces by {overlap:.2f} m2 (room boundaries at wall centre?)"))

    outside = 0
    for ob in lv.obstacles:
        g = shape(ob.geometry)
        if g.area > 0 and g.intersection(union).area < 0.5 * g.area:
            outside += 1
    if outside:
        out.append(("info", f"{outside} obstacle(s) mostly outside spaces (ignored by fields)"))

    # connectivity of the walkable region through doors
    walk = walkable_region(lv)
    n_parts = len(getattr(walk, "geoms", [walk]))
    if n_parts > 1:
        out.append(("info", f"walkable region has {n_parts} disconnected parts"))

    cats = dict(Counter(ob.category.value for ob in lv.obstacles))
    out.append(("info", f"{len(lv.spaces)} spaces ({union.area:.1f} m2), {len(doors)} doors, obstacles {cats}"))
    return out

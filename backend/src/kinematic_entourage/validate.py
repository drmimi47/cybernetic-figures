"""Geometric validation of a PlanModel. Produces a report; never mutates the plan."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from shapely.geometry import shape
from shapely.ops import unary_union

from .model import Level, PlanModel


@dataclass
class Issue:
    severity: Literal["error", "warning", "info"]
    level: str
    message: str

    def __str__(self) -> str:
        return f"[{self.severity}] {self.level}: {self.message}"


# Gaps narrower than twice this between spaces / door gaps are closed: source polygons that
# should touch often leave hairline slivers, which would otherwise act as walls. Real walls are
# removed afterwards (thin ones keep a one-cell core), so closing never opens a wall.
CLOSE_GAP = 0.05  # m (2", closes gaps up to 4")


def walkable_region(level: Level):
    """Spaces plus door gaps, i.e. where a body centre could be before obstacles are removed."""
    parts = [shape(s.geometry) for s in level.spaces]
    parts += [shape(o.geometry) for o in level.openings if o.kind == "door"]
    return unary_union(parts).buffer(CLOSE_GAP, join_style="mitre").buffer(-CLOSE_GAP, join_style="mitre")


def validate(plan: PlanModel) -> list[Issue]:
    issues: list[Issue] = []
    for lv in plan.levels:
        name = lv.name or lv.id

        def add(sev, msg):
            issues.append(Issue(sev, name, msg))

        if not lv.walls:
            add("warning", "no walls")
        if not lv.spaces:
            add("error", "no spaces")
            continue
        polys = [shape(s.geometry) for s in lv.spaces]
        for s, p in zip(lv.spaces, polys):
            if not p.is_valid:
                add("error", f"space {s.name!r} has invalid geometry")
            if p.area < 0.5:
                add("warning", f"space {s.name!r} is tiny ({p.area:.2f} m2)")
        total = sum(p.area for p in polys)
        union = unary_union(polys)
        if total - union.area > 0.01 * total:
            add("warning", f"spaces overlap by {total - union.area:.2f} m2")

        doors = [o for o in lv.openings if o.kind == "door"]
        if not doors:
            add("warning", "no doors: circulation layer will be empty")
        for o in doors:
            g = shape(o.geometry)
            touching = [s.name for s, p in zip(lv.spaces, polys) if p.distance(g) < 0.05]
            if not touching:
                add("warning", f"door {o.id} touches no space")
            elif len(touching) > 2:
                add("info", f"door {o.id} touches {len(touching)} spaces: {touching}")

        walls = unary_union([shape(w.geometry) for w in lv.walls]) if lv.walls else None
        if walls is not None:
            overlap = walls.intersection(union).area
            if overlap > 0.02 * union.area:
                add("warning", f"walls overlap spaces by {overlap:.2f} m2 (room boundaries at wall centre?)")

        outside = 0
        for ob in lv.obstacles:
            g = shape(ob.geometry)
            if g.area > 0 and g.intersection(union).area < 0.5 * g.area:
                outside += 1
        if outside:
            add("info", f"{outside} obstacle(s) mostly outside spaces (ignored by fields)")

        # connectivity of walkable region through doors
        walk = walkable_region(lv)
        n_parts = len(getattr(walk, "geoms", [walk]))
        if n_parts > 1:
            add("info", f"walkable region has {n_parts} disconnected parts")

        cats = {}
        for ob in lv.obstacles:
            cats[ob.category.value] = cats.get(ob.category.value, 0) + 1
        add("info", f"{len(lv.spaces)} spaces ({union.area:.1f} m2), {len(doors)} doors, obstacles {cats}")
    return issues

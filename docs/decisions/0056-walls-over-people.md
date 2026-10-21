# 0056 Walls drawn over the people; viewer background and reset

Status: accepted (2026-10-20). Amends 0054 / 0055 (viewer) and the plan's drawing order. The API and the
backend are unchanged. Amended by 0058: the viewer's background is the panel itself (a clear canvas), not
#EBEBE9.

## Context
A posed figure can reach past its body circle (ADR 0055), so an arm or a leg can cross a wall. The
people were drawn over the walls, so the limb lay on top of the wall. This breaks the reading of the
figure as standing on the floor of the drawing: it seems to float above the partition. The author asked
that walls always be drawn in front of the mannequins. They also asked that the viewer's background
match the Seeds panel (#EBEBE9), keeping its light grey border, and that "reset pose" also reset the
view.

## Decision
- **Drawing order** (`Viewport`). The plan overlay is drawn in two parts (`PlanOverlay layer`).
  - The floor's part goes under the people: rooms, walkable floor, doors, swings and entrance arrows.
    Doorways are floor, and a person may stand in one.
  - The walls' part goes over them: walls, windows (part of the partition), ignored doors (hatched, not
    floor) and the debug wall vertices.
  - The walls over the people take no clicks, so a seed under the edge of a wall can still be picked.
- **Viewer background** is #EBEBE9, with the 1px `--line` border unchanged. The viewer's neutral tone
  mapping compresses colours this light. The scene's background is the tone mapping solved backwards
  (`untoneMapped`), and the canvas shows #EBEBE9 exactly (read back in Chrome: 235, 235, 233).
- **Reset pose** also returns the viewer to its starting view (as a double-click does).

## Consequences
- A limb over a wall is hidden by it, as in a drawn plan.
- Layer lines (trips, sight rays) and room labels stay under the people and the walls.

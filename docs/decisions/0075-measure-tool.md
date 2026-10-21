# 0075 Measure tool: a dimension between two points, snapped to the walls' outline

Status: accepted (2026-10-21). Replaces the placeholder Measure button of 0048. The backend is unchanged.

## Context
The author asked for the Measure tool to work like this. Once armed, it takes two points and draws a
line between them, with its length shown live in architectural units (N'-N"). It snaps to the detected
outline of the walls, and favours wall corners when the pointer is near one.

## Decision
- **Arming.** The toolbar's ruler button (or R) arms Measure; the cursor is a crosshair. Space-drag and
  the middle button still pan, and the wheel still zooms.
- **Two points.**
  - A click sets the first point. The line then follows the pointer, with its length shown live, and a
    second click ends it.
  - A press dragged from the first point and let go ends it too.
  - The finished dimension stays until the next click starts a new one.
  - Esc clears it; a second Esc returns to Select, as before. Changing tool or plan clears it too.
- **Drawing.** The dimension line is drawn in ink over everything, on a white halo so it reads over
  walls and floor alike.
  - It has 45° architectural ticks at both ends.
  - Its length is `feetInches`, to the nearest 1/8": for example 12'-5 3/4".
  - The length is set along the line, kept upright and a little off it, in 12 px semibold mono.
  - The label is drawn in screen pixels inside a group scaled to the plan. A font size under one plan
    unit (metres) renders wrongly in Chrome.
  - The pointer's snap shows as a hollow square on a corner, or a hollow diamond on an edge. The first
    point keeps its mark.
- **Snapping** (`measure.ts`, `wallSnapper`). It works on the plan's own wall polygons, joined.
  - **Corners first:** the outline's corners (`perimeterVertices`, as debug view's wall dots) within
    16 px of the pointer. The nearest one wins.
  - **Else edges:** the nearest point on a wall edge within 10 px. It must be on the outline: a point
    inside another wall, or on a seam between two, has no side outside every wall, so it is skipped
    for the next nearest.
  - **Else free:** the pointer itself.

Checked in the browser on swiss_5fd3777ee3:
- A click near a wall face snapped to the edge. The line followed the pointer with its length live,
  and the second click fixed it at 12'-9 5/8".
- At the corner's distances: 10 px from a corner gave the corner, 6 px from a face gave the edge, and
  20 px away gave a free point.
- A drag gave 7'-9 1/2". Esc cleared the dimension and kept the tool.

## Consequences
- One dimension at a time. It is not saved with the arrangement or exported.
- It snaps to walls only, not to doors, windows or seeds.

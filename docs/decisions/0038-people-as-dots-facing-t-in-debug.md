# 0038 Placed people as dots; a facing T in debug view

Status: accepted (2026-10-19). Replaces the chevron markers (roadmap 2026-10-18); amends 0036, 0037
(selection colours). Dot size and the debug T superseded by 0039.

## Context
The author asked for placed people to be drawn as dots rather than chevrons, for the facing to show
in debug view as a T (bar = shoulder width, stem = the way the person faces), for selection
highlights and related UI to be blue instead of orange, and for the cursor not to glitch over people.

## Decision
- **Dots**: each person is a disc as wide as their shoulders (2 x body radius), the footprint Populate
  keeps clear of walls and other people, in the accent blue with a white halo. Sizes follow user types
  and custom widths (ADR 0035-0037).
- **Debug view** draws a **T** over each dot: the bar spans the shoulder width through the body
  centre, the stem (1.6 body radii) points the way the person faces. Facing comes from the layer where
  it has one (View out); elsewhere it is random but fixed per spot, and the stem is dashed.
- **Blue** (`--accent`, #1971c2) for people, the selection ring, the drag box, selected Entourage rows
  and the "editing N selected" note. Overlapping people stay red.
- **Cursor**: the hover-cell outline drawn over the plan no longer takes the pointer. It followed the
  mouse on top of the people, so over a person the target flipped between the outline (crosshair) and
  the person (help / pointer) at every move. People now show one pointer cursor; the plan keeps its
  crosshair.

## Consequences
- Outside debug view the facing is not drawn; the Population card's swatch is a dot.

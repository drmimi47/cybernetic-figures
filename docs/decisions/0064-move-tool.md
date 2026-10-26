# 0064 Move tool: seeds dragged as a whole, kept where their body fits

Status: accepted (2026-10-21). Adds to 0048 (bottom toolbar), 0063 (body circles). New endpoint
`/api/fits`; layers, fields and Populate are unchanged. The Move tool is gone: a seed is dragged directly or by
the selection's gumball, by the same rule (0083).

## Context
The author asked for:
- the Pan button to show a hand;
- a new Move button, with Pan's old four-way-arrows icon, to move seeds and mannequins on the plan as a
  whole (the Seeds card's viewer poses their limbs);
- each seed's body circle to keep it from clipping into walls or leaving the walkable floor.

## Decision
- **Toolbar.** Select, Move (M), Pan (H, now a hand), Zoom, Fit, Measure.
- **Move.**
  - A drag on a seed moves it. When the seed is one of the selected, the drag moves all of them together.
  - A press on a seed that isn't selected selects it (Shift / Ctrl / Cmd adds it).
  - Elsewhere on the plan, Move acts as Select.
  - A moved seed keeps its facing, its type, posture, size and aid.
  - Its value is recomputed where it lands, the way Populate values a spot: every layer's mean,
    weighted by influence.
  - The arrangement's other edits and its pose undo history stay.
- **Where a body may go** is Populate's rule (`Context.floor_mask`). That is the cells where a body
  of that radius fits clear of walls (its circle) and that a body of that size reaches from the
  entrance.
  - `POST /api/fits` returns that mask per body radius. The workbench fetches one per radius in use
    while Move is on.
- **The drag walks.** Each seed walks from where it is toward where the pointer would put it, in steps
  of up to 2 cells (`move.ts`, `walk`).
  - Each step ends at the nearest spot within 3 cells where the body fits, so a seed slides along a
    wall.
  - The seed stops where a step no longer brings it nearer.
  - The floor on a wall's two sides is at least the wall plus a body's width apart, so a seed cannot
    cross a wall. It goes from room to room only through doors its body fits through, and stops at the
    plan's outline.
  - Snapping to the nearest spot instead let a seed jump through a wall into the next room.
- **Overlaps.** Seeds may be dropped onto each other. Overlapping seeds are marked red, as before.
  Overlaps are now checked for every arrangement, not only customised ones.

Checked in the browser on swiss_1261c90e22:
- Dragging into a wall stopped the seed with its circle touching the wall's face.
- Dragging along a wall slid it to the doorway; it then went through the door.
- Dragging far past the outline stopped it at the exterior wall.
- A Child mannequin kept its rotation, and its value was recomputed.
- Two selected seeds moved by the same amount.
- Dropping a seed on another marked both as overlapping.

## Consequences
- Move uses Populate's reachability, which does not include doors passed sideways (ADR 0062). A seed
  cannot be moved into swiss_5fd3777ee3's Kitchen, just as Populate places none there.
- Moves are not in the pose undo history.
- Changing the layer parameters redraws the arrangement and drops the moves, as it drops other edits.
  Since ADR 0066 the body width no longer does.

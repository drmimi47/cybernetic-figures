# 0091 The vision z-buffer

Status: proposed (2026-10-27). Adds a Display option beside Field of view (0060, 0089, 0090). The field,
its cast and the reports (0087) stay. It is now drawn in Sense in place of the field (0105), falling off
within a few steps (0110).

## Context
The author asked for two things.
- **No fall-off.** The field of view should run from the eyes until the walls or the drawing's outline stop
  it, with no fall-off built in. 0089 already does this on the plan: a sight line that takes in the horizon
  runs on until a wall, an obstacle or the outline stops it (`Occluders.size` is longer than any line across
  the plan), and the field is filled flat. The viewer's shell is drawn 0.6 m out only because the viewer has
  no walls to stop it. A test now holds the plan to this.
- **A vision z-buffer.** It goes with the field of view: a gradient ranking what each mannequin sees by how
  close it is to its eyes, and nothing else. It is to be used later for actions.

## Decision
- **The z-buffer is defined in the backend** (`vision.View.depth`, `View.priority`), so later steps read
  the same numbers the plan draws.
  - Depth is the straight 3D distance from the eyes to a point of floor the field sees.
  - The near and far depths (`depth`) are those of the nearest and the farthest floor seen. The farthest is
    at a corner of the floor seen.
  - A point's priority is `(far - depth) / (far - near)`: 1 at the nearest floor seen, 0 at the farthest,
    linear between, and 0 where the field sees no floor. Like a z-buffer between its near and far planes,
    it is relative to what this figure sees.
- **`/api/view`** sends each view's `depth` (near, far; 0, 0 with no floor seen).
- **Display > Vision z-buffer**, an option card after Field of view, the same rules:
  - It needs a mannequin, and it deals the field-of-view colours when Field of view is off.
  - Each figure's floor seen is filled by a radial gradient about its eyes' plan point, in its
    field-of-view colour: 0.6 opacity at the nearest floor, clear at the farthest.
  - The gradient has 16 stops at even plan radii, each at the priority its straight distance gives
    (`fov.zbufferStops`), so the drawing follows `View.priority`.
  - It is drawn under the field of view's fill, edge and line of sight. Either can be on alone; views are
    asked for when either is on (or in the Sense step).

Information lost:
- The z-buffer ranks floor only: the plan draws no wall faces or furniture to rank.
- It ranks nearness and nothing else: no salience, no attention, no activity (ADR 0015).
- On the plan, the gradient is straight between 16 stops.

## Checked
- Tests:
  - in a corridor, sight and the floor seen run to its far end (no range);
  - in `single_room`, the depths are the eye-to-nearest-floor and eye-to-far-corner distances;
  - priority falls from near to far, matches the formula, and is 0 behind the figure and when it sees
    no floor (looking up 80°);
  - `/api/view` sends `depth`.
- In the browser, with five adults on a Swiss plan:
  - the z-buffer alone fills each floor seen, strongest at the feet and fading to nothing at the farthest
    floor, through doorways too;
  - with Field of view on as well, the fields' edges and binocular parts draw over it;
  - the console showed no errors.

## Consequences
- Each mannequin has a per-point ranking of what it sees by nearness, ready for actions to read
  (`View.priority`).
- Because it is relative per figure, priorities compare places within one figure's view, not across figures.
  A later step that needs absolute nearness can read `depth` and the distance directly.

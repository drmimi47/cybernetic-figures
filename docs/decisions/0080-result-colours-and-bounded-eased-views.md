# 0080 A colour per result kind; eased zoom and bounded pan on the plan and the mannequin

Status: proposed (2026-10-26), on branch `ui-ux-updates`. Amends 0076 and 0077 (the Results tags'
colours), 0073 (the plan's furthest zoom) and 0053 (the mannequin viewer's zoom range). The backend is
unchanged. The easing is removed, and zooms are immediate (0082); the limits stand. The viewer zooms
toward the point it turns about, not the cursor (0084). The viewer's zoom range is 0.08 to 2.5 times its
home distance, and its zoom in follows the figure under the cursor (0085).

## Context
The Results tags took their plan feature's colour, so a Window tag was grey and a Walls tag black, and a
Warning was ochre. The author asked for warnings to be red always, and for the other kinds to be
colourful.

They also asked that the plan and the mannequin viewer zoom and pan smoothly. Each wheel notch used to
jump. Both views should stop the user from zooming too far in or out, or panning away from the plan or the
figure. The zoom limits were already there (0073 and 0053), but nothing kept the view's position, so a pan
could leave the plan or figure off screen.

## Decision
- **A colour per kind** (`parsed.ts` `KIND_COLOUR`). It sets a card's tag and the kind's highlight on the
  plan, the walls' included (no longer the accent blue):

  | Kind | Colour |
  | --- | --- |
  | Room | violet |
  | Door | orange |
  | Window | blue |
  | Entrance | pink |
  | Walls | grape |
  | Walkable floor | green |
  | Text | teal |
  | Furniture | brown |
  | Warning | red, always |
  | Source | lime |

  The tags no longer follow the Display chips' dealt hues or the debug palette.
- **The plan** (`Viewport.tsx`):
  - A wheel or pinch zoom, the canvas bar's − / + and Fit ease to the new view (time constant 70 ms), about
    the cursor. Notches in a row add up on the view being eased to, so a fast spin is one smooth glide.
  - A drag or two-finger scroll pans at once, as the hand moves. A press stops a zoom where it is.
  - Every pan and zoom keeps the view's centre over the plan's box, grown by a tenth of its longer side,
    so some of the plan always shows.
  - The furthest zoom is now the plan's box spanning 1 / 2.5 of the view (was 1 / 4). The nearest is still
    1.2 m across.
- **The mannequin viewer** (`stage.ts`):
  - A wheel or pinch zoom eases in over frames (same time constant), still about the point under the
    cursor. Its range is now 0.35× to 2× the starting distance (was 0.3× to 2.5×).
  - The view's centre stays within the figure's box, grown by 5% of its height. The box is measured again
    after each pose. A pan (right or middle drag, two-finger scroll) or zoom that would pass it moves the
    camera back with it. Turning the view is unchanged.

Checked in the browser:
- The Results tags read violet Room, orange Door, blue Window, pink Entrance, grape Walls, green Walkable
  floor, brown Furniture, red Warning and lime Source.
- On the plan, a notch eased from 22.0 to 18.9 m wide with the cursor's point fixed. Forty notches out
  stopped at 2.3× the fitted width. Panning far right, then far left, stopped at the plan's edges plus the
  margin.
- In the viewer, forty notches in stopped at the nearest distance. A long pan at that zoom left the
  figure's shoulder in view; a first try with a quarter-height margin left the view empty, so the margin
  is 5%.
- The test tab was hidden, so a timer stood in for animation frames, and the feel of the easing was not
  seen.

## Consequences
- A kind's colour is the same in every plan and step, so the tags read as a legend.
- A wheel zoom ends about a fifth of a second after the last notch, not at once.

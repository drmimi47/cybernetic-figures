# 0073 Plan zoom limits; Seed list eyes painted by drag, row buttons act on the selection

Status: accepted (2026-10-21). Amends 0040 (a row's visibility and delete buttons) and 0041 (plan
zoom). The backend is unchanged. The furthest zoom is 1 / 2.5 of the view, and pans stay over the plan (0080).

## Context
The author asked for:
- limits on zooming in and out, so the plan can be neither lost far away nor magnified past use;
- a click and drag down the Seed list to turn seeds on or off in a batch;
- the eye and bin of seeds selected together (the blue rows) to act on all of them.

## Decision
- **Zoom limits** (`Viewport.tsx` `zoomed`). These hold for the wheel and pinch, the zoom tool's drag and
  its click.
  - Zooming in stops when the view's shorter side is 1.2 m (`NEAREST`): about a figure and its body
    circle.
  - Zooming out stops when the plan's box spans a quarter of the view (`FURTHEST`), measured on the
    side it fills more of. That is about three times further out than Fit.
  - A view already past a limit may still move back toward it. Pan and Fit are unchanged.
- **Painting visibility** (`SeedList`).
  - Pressing a row's eye shows or hides that row, as before. Dragging on over other rows gives each
    one the same state, as in Photoshop's layers.
  - Every row between the last one reached and the current one is set, so a fast drag skips none.
  - The drag ends when the button is let go anywhere.
  - The eye acts on press. The click that follows is ignored, and a click with no press before it
    (the keyboard) still toggles.
- **Rows selected together.** A selected row's eye shows or hides every selected seed, and its bin
  deletes every selected seed. On a row that is not selected, they act on that row alone. The tooltips
  name the count.
- `App.setVisible(ids, show)` replaces `toggleVisible`. It updates from the latest edits, so several
  rows painted before a render all count.

Checked in the browser (5 seeds):
- Zooming in stopped at a 2.34 × 1.20 m view. Zooming out stopped at 112 × 58 m; Fit was 36 × 18 m.
- Dragging from row 1 to row 5 showed all five. Dragging from row 5 up to row 2 hid rows 2 to 5.
- With rows 1 and 2 selected, row 1's eye showed both, and row 2's bin deleted both.

## Consequences
- A drag that starts on an eye never selects rows; one that starts on a row's name does nothing new.

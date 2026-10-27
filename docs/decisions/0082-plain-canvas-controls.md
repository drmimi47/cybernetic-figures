# 0082 Plain controls: an arrow cursor, drag to select, Space to pan, no easing

Status: proposed (2026-10-26), on branch `ui-ux-updates`. Amends 0078 (a drag pans, the hand cursor) and 0080
(the eased zooms). It also amends the mannequin viewer's controls (0053, 0079). The pan and zoom limits of
0073 and 0080 stand. The backend is unchanged. The Move tool and its cursor are gone (0083).
The viewer's wheel and two-finger scroll zoom toward its middle, and a drag on the figure turns it (0084).
The viewer eases its jumps between views and a mouse wheel's notches, never a drag (0085).

## Context
The author asked for the cursor to be the normal arrow. On the plan it should turn into a hand only while
Space is held to pan. Otherwise a drag selects several seeds, the wheel and pinch zoom, and a two-finger
scroll pans. They also asked that both the plan and the mannequin viewer have plain, ordinary controls,
with no artificial smoothing or motion delay.

## Decision
- **The plan** (`Viewport.tsx`, `index.css`):
  - The cursor is the page's arrow, over seeds too.
  - Space held shows a hand, and a grabbing hand while a drag pans. Measure keeps its crosshair. Move keeps
    the four arrows over seeds and while they move.
  - A drag on the plan draws a selection box when there are seeds, with Select, Move (from empty floor) and
    Multi-select alike. Shift, Ctrl or Cmd adds to the selection, as does Multi-select. With no seeds a
    drag does nothing, and a click still picks a Results element.
  - Space-drag, the middle button and a two-finger scroll pan. The wheel and pinch zoom at the cursor.
  - Every zoom (wheel, pinch, − / +, Fit) is immediate. The easing of 0080 is removed.
- **The mannequin viewer** (`stage.ts`):
  - The cursor is the arrow throughout. The grab hand and the pointer over parts and rings are removed. A
    ring still thickens under the cursor.
  - The orbit's damping, which let the view glide on after the mouse let go, is off. The view stops when
    the drag stops.
  - The wheel and pinch zoom at once, about the cursor.
  - A left drag beside the figure turns the view. A right or middle drag, or a two-finger scroll, pans, and
    a double-click resets the view. These are unchanged.

Checked in the browser:
- On the plan:
  - The cursor read `default`, then `grab` with Space held and `grabbing` while a Space-drag panned (the
    view moved 2.6 m), and `default` again after.
  - A drag without Space left the view where it was.
  - One wheel notch changed the view within 50 ms, with no frames easing toward it.
- In Populate, a drag over the plan selected all 5 seeds, and the seed toolbar showed.
- The viewer's changes were checked by type-checking only.

## Consequences
- A plain drag no longer pans. A mouse without a middle button pans with Space-drag.
- Zooms jump by a wheel notch at a time.

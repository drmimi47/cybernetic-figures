# 0097 Copy pose: a format painter in the seed toolbar

Status: proposed (2026-10-27). Amends 0078 (the seed toolbar's buttons). The backend is unchanged.
A plain seed clicked takes the participant as well as the pose (0098). The button moves to the tool dock (0099).

## Context
A mannequin is posed in the Participant type card's viewer. Posing several the same way meant selecting
them all before posing, or posing each in turn. The author asked for a format-painter button in the floating
seed toolbar, to copy one mannequin's pose onto others.

## Decision
- **Copy pose** (a paint-roller icon) is the seed toolbar's third button, after Delete and Multi-select.
  It is enabled when exactly one seed is selected and it is a mannequin (has a participant type). With
  several seeds, or a plain seed, it is disabled, and its tooltip says to select one mannequin.
- It is a tool, `paint` (`tools.ts`), switched on and off like Multi-select:
  - A click on another mannequin on the plan gives it the selected one's pose (its default posture, if it
    has not been posed). Painting stays on, so several can be clicked in turn. The selection stays on the
    source.
  - A click on the source itself does nothing. (A plain seed was skipped too, at first; 0098 makes it take
    the participant and the pose.)
  - A click on empty floor, Esc, or the button again returns to Select. So does any change that leaves the
    selection without one mannequin.
  - While it is on, the cursor is `copy` and the gumball is hidden. A drag does nothing.
- Each copy is one step of the viewer's undo history (0061), for the seed that took the pose, so undo and
  redo under the viewer give it back its pose before.
- On a mannequin, only the posture is copied: not the type, height, width, mobility aid or facing.

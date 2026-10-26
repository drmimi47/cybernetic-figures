# 0079 A gumball poses the mannequin in place of the axis chips

Status: proposed (2026-10-26), on branch `ui-ux-updates`. Replaces the posing controls of 0054: the axis
chips, the mouse-button axes and the rotation gauge. Replaces the chip row of 0070 (order), 0071 (undo and
redo beside the axes) and 0072 (the row moving down). The editor's inverse kinematics, biological
constraints, the undo history (0061) and how a pose reaches the seeds (0055) are unchanged. The backend is
unchanged. Every part now shows all three rings and the spin ring, the free drag is gone, and inverse
kinematics applies to ring drags (0081).

## Context
To pose the Participants tab's mannequin, the author had to pick turn, bend or tilt from a row of chips,
then drag the part, and pick again for each other turn. They found the number of presses awkward. They
pointed to JustSketchMe and Cascadeur, where a spherical gumball on the selected joint holds every turn at
once: a ring per axis, and an outer ring for turning in the view.

## Decision
- **Select, then pose.** A click on a part selects it: it takes the accent tint, and a gumball appears on
  its joint. The part stays selected after the drag, until another part is clicked or there is a click
  beside the figure (moved under 4 px). Only the left button poses; right and middle drags pan, as before.
- **The gumball** (`mannequin/poser.ts`):
  - A faint grey sphere, 64 px in radius whatever the zoom, with a grey outline facing the view.
  - A ring for each axis the part turns about, in the part's own frame: x red, y green, z blue. A part
    that does not turn about an axis (a knee's x and y) shows no ring for it. The wrist's rings follow its
    swapped x and z, as the editor's turns do.
  - The sphere hides the far half of each ring, as in JustSketchMe, and only the near half takes a press.
  - On parts that turn every way, an outer amber ring facing the view.
  - The gumball is drawn after the ambient occlusion, in a scene of its own, so it sits on top of the
    figure and casts no shading.
  - The ring under the cursor, or held, is drawn twice as thick, and the others fade while one is held.
- **Gestures.**
  - Dragging an axis ring turns the part about that axis toward the cursor, with the editor's screen-space
    steps (`kinematic2D`), so one ring is one of the old chips.
  - Dragging the spin ring turns the part about the line of sight by the cursor's angle around the joint.
    It turns in steps of 2° or less, each kept only if the part stays within its limits (or comes nearer
    to them). The head shares the turn with the neck, as in the editor.
  - Dragging the part itself, or inside the sphere, turns it about every axis it has, so the point held
    follows the cursor. With Inverse kinematics on, the parts above it turn too, up to the torso or
    pelvis.
  - A ring in front of the part takes the press first.
- **Panel** (`MannequinView.tsx`). The turn, bend and tilt chips are gone.
  - The head line names the selected part, or says "Click a part to pose it". Reset pose and undo and redo
    (icon chips, as in 0071) sit at its right.
  - Under it, a key: a ring in each colour named with the turn it makes on the selected part (e.g. a left
    arm's turn, raise, straddle), then spin and free. The entry under the cursor or held is set in bold.
  - The Biological constraints and Inverse kinematics checkboxes stay.
- **Code.**
  - `PoseOptions` loses `mode`, and `PoseMode`, the unused Move X / Y / Z, and the gauge are removed.
  - The stage reports the selection (`onSelect`, null when none) and the handle under the cursor
    (`onHandle`). Over a part or a handle the cursor is a pointer.

Checked in the browser:
- Clicking the left arm showed the gumball on the shoulder, and the key read turn, raise, straddle, spin,
  free.
- Hovering lit the right key entry for each ring, free inside the sphere, and nothing beside the figure.
- Dragging the spin ring raised the arm sideways. Dragging the forearm bent the elbow. Dragging the
  torso, and then its red tilt ring, leaned the torso each way.
- The test tab was hidden, so the browser gave it no animation frames. A timer stood in for them, so the
  smoothness of a real drag was not seen.

## Consequences
- Every turn of a part is one drag away, with no mode to set first.
- A ring seen edge-on (a plane through the line of sight) is hard to drag. Turning the view, the spin ring,
  or a free drag reach the same turns.
- The spin ring turns about an axis that is not one of the part's own, so a spin can leave a part's three
  turns in an order the editor's own drags would not reach. The posture is saved the same way (0055).

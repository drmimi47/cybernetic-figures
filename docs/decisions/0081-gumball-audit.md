# 0081 The whole gumball on every part, no free drag, and a white mannequin with black joints

Status: proposed (2026-10-26), on branch `ui-ux-updates`. Amends 0079 (the gumball), 0068 (the viewer's
colours) and 0054 (the posture editor's inverse kinematics and constraints). The plan figures and the
backend are unchanged. A press on a part or inside the gumball now turns the view, and a click selects
(0084).

## Context
The author audited the gumball of 0079 and found:
- Some joints showed one ring. A knee, an elbow, a finger's middle and tip phalanges had only the bend ring
  and no spin ring, as the editor's table gave them one turn. The author expected the whole gumball on
  every ball joint.
- Biological constraints and inverse kinematics should each do what they say, ticked or not. With inverse
  kinematics off only the part selected should turn. Only with it on should the parts above it follow.
- The head's turns were named nod and tilt. The author asked for tilt alone.
- Dragging the part, or inside the sphere, turned it freely. The author asked for this to go, so that the
  red, green, blue and amber rings are the only controls.
- The mannequin should be white with black joints. It was in material-ID colours (0068).

## Decision
- **Every part gets the whole gumball** (`poser.ts`): three axis rings and the spin ring.
  - Each axis has a name on every part:

    | Part | x | y | z |
    | --- | --- | --- | --- |
    | Body, torso | tilt | turn | bend |
    | Head (with its neck) | tilt | turn | tilt |
    | Leg, arm | straddle | turn | raise |
    | Knee, elbow, ankle | tilt | turn | bend |
    | Wrist | bend | turn | tilt |
    | Finger and its phalanges | straddle | turn | bend |

  - The wrist's names follow its own axes, so its red ring is its x like every other part's. The editor's
    swap of x and z (`realAxis`) is gone.
  - The key names the head's two tilts the same. Their colours and tooltips tell them apart (forward and
    back, to the side).
- **Biological constraints.**
  - On: every turn, by a ring or the spin ring, is kept only if the part stays within its limits or comes
    nearer to them.
    - The limits hold a knee, an elbow or a phalanx still about x and y. Those rings are drawn faint, and
      their key entries muted, with a tooltip that says to untick the constraints.
  - Off: every ring turns its part any way. The library's limits no longer hold a part about an axis
    whose minimum and maximum are equal.
- **Inverse kinematics.**
  - Off: a drag turns only the part selected. The head turns with its neck, because the library saves one
    turn for both. Clicking the pelvis selects the whole body, as in the editor.
  - On: at each step of a ring drag, the part turns about its ring's axis first. Then the parts above it,
    up to the torso or pelvis, turn every way to bring the point held to the cursor.
  - The spin ring turns the part alone either way.
- **No free drag.**
  - A press on a part only selects it.
  - A press inside the sphere between the rings does nothing, so it neither turns the view nor deselects.
  - The free key entry is gone.
- **The head and neck stay alike.** A turn of the head now turns it and its neck together, kept or undone
  as one. The spin ring turns both by half the angle about the line of sight. Before, the spin could
  leave them different, and saving the posture (which keeps the head's turn for both) lost the
  difference.
- **Postures keep the new turns** (`vendor/mannequin`):
  - A knee or an elbow saves `[bend, x, y]` once it is turned besides its bend, and `[bend]` as upstream
    otherwise.
  - A finger appends its phalanges' turns about y once made.
  - Postures saved before still load.
- **Colours** (`figure.ts`). Figures take a `Look`: `arctic` (the plan), `ids` (debug view) or `posing` (the
  viewer, white `#ffffff` with the ball joints `#111111`). The plan figures are unchanged.

Checked in the browser:
- The mannequin shows white with black joints.
- Clicking the left knee showed all four rings. With the constraints on, its turn and tilt were faint and
  dragging the tilt ring left it still. With them off, the rings were full and the tilt ring swung the
  shin sideways, the thigh unmoved. Undo then redo brought the sideways knee back, so the posture kept it.
- With inverse kinematics off, the left elbow's bend ring bent the forearm and left the upper arm still.
  With it on, the same drag raised the upper arm too.
- The head's key read turn, tilt, tilt, spin, and its spin ring tilted it within its limits. Undo then redo
  left it as it was.
- A timer stood in for animation frames in the hidden test tab, so the feel of a real drag was not seen.

## Consequences
- Every joint is posed the same way, and the constraints checkbox is the only thing that limits a ring.
- With the constraints off, a knee or an elbow can bend in ways a body cannot, and such postures reach the
  plan figures.
- Pressing a part and dragging no longer poses it. Every turn starts on a ring.
- The viewer and the plan no longer share colours in debug view (0068's consequence).

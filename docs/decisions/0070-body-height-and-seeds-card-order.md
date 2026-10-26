# 0070 Body height slider; the Seeds card's controls reordered

Status: accepted (2026-10-21). Amends 0053 and 0054 (a mannequin as tall as its type), 0043 (the aid's
readout) and 0054 (the viewer's controls). The backend is unchanged. The rotate chips are gone (0079).

## Context
The author asked, in the Seeds panel, for:
- the rotate chips in the order turn, bend, tilt;
- the checkboxes in the order Biological constraints, Inverse kinematics, Uses a mobility aid;
- the aid's `30" · ADA 305.3` readout hidden;
- a BODY HEIGHT slider above BODY WIDTH, with a default for each participant type.

## Decision
- **Order.** The rotate chips are turn, bend, tilt (axes y, z, x). The checkboxes are Biological
  constraints, then Inverse kinematics, then Uses a mobility aid (just below the viewer).
- **The aid's readout** is gone from the row. The 30" clear width and ADA 305.3 stay in its tooltip.
- **Body height** (`BodyHeight`, 3'-0" to 7'-0" in 1/2" steps) sits above the body width. It is
  offered for participants only, as the width and the aid are (ADR 0069).
  - Each type's default is its mean stature (`USER_TYPES.height`): child 4'-2", teenager 5'-4",
    adult 5'-6", elderly 5'-4" (`heightOf`).
  - With seeds selected, letting go sets their height. With none selected, it sets the next
    Generate's (`defaultHeight`, kept with the arrangement as `drawn.height`).
  - A participant keeps their height through a width or aid change. Choosing a type gives them that
    type's default again.
  - The height is set when the slider is let go, not while it is dragged: each new height redraws the
    figures.
- **What it changes.** The mannequin is fitted to the height (`createFigure(type, debug, stature)`):
  - in the viewer, whose caption shows the height;
  - on the plan: the figures are drawn per type, height, posture and colouring, and the painter keeps
    the 8 most recent mannequins;
  - with Display > FOV, the eye height its field of view is cast from.
- **What it does not change.** The body circle (the width), placement and the layers are unchanged. A
  height change never moves a seed.

Checked in the browser on 5 adults:
- The defaults read 5'-6", and the order is as asked.
- Setting the selected seed to 6'-6" redrew that seed's figure only, and the viewer's caption read
  6'-6".
- Seeds set to 3'-4" and 4'-2" each got their own figure; the others kept theirs.

## Consequences
- The shoulder width stays the type's (ADR 0069), so a tall setting gives a slimmer-looking figure.
- Child figures keep the child's proportions (mannequin.js `Child`) at any height.

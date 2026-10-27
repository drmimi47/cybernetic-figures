# 0057 Mannequin material-ID colours in debug view; viewer only for a selection

Status: accepted (2026-10-20). Amends 0054 (the mannequin's look) and 0055 (who a posture is for). The
API and the backend are unchanged. Debug view is removed by 0092.

## Context
The author asked that the mannequin carry the material-ID colours (debug view's way of telling plan
features apart, `materialIds.ts`) with the ball joints black, then that the colours show only in debug
view, the entourage staying white otherwise. They also asked that the viewer show no mannequin while no
seed is selected, and that posing change several mannequins only when several are selected; the viewer
still shows one.

## Decision
- **Look.** Outside debug view nothing changes: matte off-white, the ball joints a shade darker
  (`figure.ts`). In debug view (`colourFigure(m, true)`, for the viewer and the plan figures alike) the
  parts take material-ID colours and the ball joints (joint spheres, merged in or separate, knuckles
  included) are black (#000000). Toggling debug view recolours the viewer's figure in place (the view and
  posture stay) and redraws the plan figures (their cache key includes the colouring).
- **Parts.** Sixteen are coloured, each with what hangs from it (a hand's fingers and nails are the
  hand): pelvis, torso, neck, head, and per side the upper arm, forearm, hand, thigh, shin and foot.
- **Colours** follow the debug palette's rule (`materialIdHues`, shared with it): fully saturated hues
  spread evenly round the wheel, lightness alternating 45% / 62%. They are fixed (the first hue at 0°),
  not dealt anew, so a part has the same colour in the viewer and on every plan figure; dealt down the
  body with a stride of 7, parts next to each other are far apart in hue and alternate light and dark.
- **Viewer** shows only while a selected seed has a participant type (one of them at random, as
  before); with no seed selected the Seeds card has no mannequin.
- **Posing** sets the posture of the selected seeds with a participant type, and of no others. The
  default posture for the whole arrangement (set while nothing was selected) is removed.

## Consequences
- A part already blue shows its selection tint less strongly in debug view.
- Posing every seed at once means selecting them all first.

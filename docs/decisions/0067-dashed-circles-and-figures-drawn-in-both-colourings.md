# 0067 Every body circle dashed; plan figures drawn in both colourings ahead

Status: accepted (2026-10-21). Amends 0063 (only a mobility aid's circle dashed) and 0057 (debug view
redraws the plan figures). The backend is unchanged. Amended by 0092: debug view is removed, so a plan figure
is drawn once.

## Context
The author asked for:
- every seed's body circle to be dashed, like the mobility aid's;
- a fix for the mannequins changing colour after the rest of the plan when debug view is toggled.

The plan's colours are CSS variables and change in the same frame. A plan figure is an image drawn by
WebGL (`planFigure.ts`): every posture in each colouring is a separate image. Debug view asked for
the other colouring's images only when it was toggled, and drew them one at a time. That took about
150 ms per posture on screen, and the white figures stayed meanwhile.

## Decision
- **Dashed circles.** Every body circle is dashed (3 px on, 3 px off), dot or mannequin, with or
  without an aid. Hover, selection and overlap still draw it solid. An aid's circle is told apart by
  its size (30" clear width), the tooltip and the Seeds card.
- **Both colourings drawn ahead** (`PeopleLayer`, `usePlanFigures`).
  - The figures wanted are the shown colouring's, then the other's, and are drawn in that order. The
    seeds' figures appear as soon as before, and the other colouring follows in the background.
  - Toggling debug view swaps the images in the same frame as the plan's colours.
  - Toggling it again before the background draws finish puts the new colouring first.
  - A seed whose figure is not drawn yet shows its type's last figure in the colouring on screen, so
    posing never flashes the other colouring.

Checked in the browser: before the change, the figures changed about 160 ms after the debug chip, with
one posture on screen.

## Consequences
- Twice the figure draws per posture, and twice the images in memory: two 1024 px PNGs per posture
  and colouring.
- While a seed is posed, the background draw of the other colouring can delay the next pose's figure
  by one draw (~150 ms).

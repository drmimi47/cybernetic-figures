# 0112 The Seed list back in the footer; disabled sliders on the placeholder layers

Status: proposed (2026-10-28). Supersedes 0106 (the Seed list first in Results) and returns to 0104's
footer, shorter; amends 0109 (Syntax's placeholders). The backend is unchanged.

## Context
With the Seed list first in Results (0106), it pushed Participant type and its mannequin viewer down. The
author asked for it to be anchored at the bottom of Results again, like Syntax's Cell inspector (0102), and
to take a little less height. The author also asked for the placeholder layers (Focal points, Approach
axes, Refuge edges, 0109) to have sliders like the heatmaps', greyed out because they drive nothing.

## Decision
- **Populate's Results:** Participant type scrolls in the panel's body, and the **Seed list sits in the
  footer** under it (`.panel-foot`, 0102).
  - Its rows scroll on their own past **a fifth of the window's height** (was a quarter, 0107).
  - The first seed selected still scrolls into view within the list only (0106).
- **Syntax's placeholder layers** each get an **influence slider** under their description, on the
  Monochromatic heatmap's grid and track (0108).
  - The slider is disabled and greyed (the sliders' disabled style), at 0%. Its tooltip says it is not
    built yet and has no say in Generate.

## Amendment (2026-11-11): collapsed by default
At the author's request the Seed list card is drawn **collapsed** whenever Results opens, in the workbench and
the demo alike (`Hud`'s `defaultOpen={false}`); its head opens it. The demo never reads the list.

# 0102 The Cell inspector anchored at the foot of the Syntax panel

Status: proposed (2026-10-27). Amends 0076 (the Syntax step's panel). The backend is unchanged.

## Context
The Syntax panel scrolled as one column: Heatmap layers, the scale, then the Cell inspector. More layers
are coming, and with a long enough list the inspector would scroll out of view while the plan is being
read. The author asked for the inspector to stay visible at the bottom.

## Decision
- The panel's body holds the Heatmap layers and the scale and scrolls on its own. The **Cell inspector sits
  under it in a footer** (`.panel-foot`, ruled off at the top) that does not scroll with it.
- The footer is at most half the panel's height and scrolls itself past that, so a long inspector (one row
  per layer) cannot squeeze the layers out.
- The inspector still collapses from its header, and still greys its last reading while the cursor is off
  the plan.

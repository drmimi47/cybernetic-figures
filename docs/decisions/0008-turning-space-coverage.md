# 0008 Turning space scored by the turning spaces that cover each spot

Status: accepted (2026-10-18). Amends 0002. A check view under 0023; an ordinary layer again since 0026. Doorways and narrow passages roll to a turning space since 0030. Layer removed in 0042.

## Context
The turning layer was `ramp(distance to the nearest wall, 2'-0", 2'-6")`: it marked where the
*centre* of a 5'-0" circle could stand. Reviewed in the workbench:
- A space exactly 5'-0" wide showed one thin white line down its middle, though it passes.
- It was a second ramp on the same wall-distance map as clearance: correlation with clearance
  0.91 (median of 57 plans), so the two images looked almost the same.
- No partial credit and no alternative: ADA 304.3.2 allows a T-shaped turning space, which fits
  where 3'-0" passages meet; a space just under 5'-0" scored the same as a closet.

## Decision
A cell scores by the turning spaces that fit on the free floor *and include it*:
- **Circle**: the largest circle that fits and covers the cell (the floor's local thickness,
  Hildebrand & Rüegsegger 1997), ramped from `start_diameter` = 4'-0" (a wheelchair's length,
  ADA 305.3: below that it cannot turn in place) to `full_diameter` = 5'-0" (ADA 304.3.1).
  Computed per radius step (1") as the cells within r of a centre with clearance >= r.
- **T-shaped turn** (ADA 304.3.2): a T inside a 5'-0" square, arms and base 3'-0" wide. Cells
  inside a T that fits score `t_turn_value` = 0.75 (compliant, but a three-point turn). The T is
  tried in four directions at up to two dominant wall angles of the plan (length-weighted
  histogram of wall edge directions), by morphological opening with FFT convolution.
- The value is the better of the two. Only floor inside the plan counts (the open apron beyond
  the entrance, ADR 0005, is not floor to turn on). Body radius does not enter.
- Parameters `start`, `full` (centre clearance) replaced by `start_diameter`, `full_diameter`,
  `t_turn_value`.

## Consequences
- A corridor that passes is white across its full width (tested); a 3'-0" T junction shows the
  T-turn value at the junction; a 4'-7" room shows a partial disc with black corners.
- Correlation with clearance: 0.91 -> 0.32 (median, 57 plans).
- Swiss plans: full circle 85% of free floor, T-turn only 7%, partial circle 4% (medians); the
  rest (doorways, slivers) is black. Compute: median 0.09 s, max 0.49 s per plan.
- A T at a wall angle other than the two dominant ones is missed.
- ADA 304.3 lets turning space include knee and toe clearance under counters; plans are served
  without furniture, so this returns with furniture support (needs underside heights).
- The wheelchair profile weights (clearance 0.6, turning 0.6) are unchanged but the turning
  layer now means coverage, not centre clearance; revisit with the M4 evaluation.

## Amendment (2026-10-18): gradients and visual polish
Reviewed in the workbench: a big improvement, but it read as flat cut-out shapes. Investigation
on swiss_1261c90e22 found only 9 grey levels in the whole plan:
- partial circles were stepped in 1" radius increments (6 levels between 4'-0" and 5'-0"), so a
  small bath was one flat disc;
- the T-turn was a single flat 0.75 (every room corner a hard-edged grey patch);
- coverage was binary per cell, so rotated plans showed grid staircases;
- 85% of the floor was one flat white: nothing distinguished turning on the spot from turning
  only after shifting toward the middle.
Changes:
- **Repositioning gradient** (`reposition_value` 0.7): inside a turning space the value is 1
  where a fitting space is centred on the cell and falls linearly to 0.7 of it at the rim (the
  chair must shift up to one radius, or half the T square's diagonal, before turning). This is
  the gradient within every space: open floor white, wall edges and corners grey.
- **Three-point circle scale**: 4'-0" -> 0, 5'-0" (ADA 2010 minimum) -> `minimum_value` 0.8,
  5'-7" (`comfort_diameter`, ICC A117.1-2017 304.3.1, 1700 mm) -> 1, in quarter-cell steps.
- **Partial T-turns**: Ts scaled down to start/full (0.8) of the ADA size get proportional
  credit; the full T scores `t_turn_value` 0.6 (0.75 x 0.8: legal like the 5'-0" circle, but a
  three-point turn).
- **Anti-aliasing**: a one-cell blur over the free floor (normalised, walls do not darken).
Results (57 Swiss plans, medians): ~950 grey levels per plan instead of 9; floor >= 0.95: 29%;
< 0.05: 2%. Correlation with clearance rose from 0.32 to 0.70: the gradient near walls resembles
clearance, but walls are not black (0.7 in a large room), and narrow spaces, doorways and small
rooms still differ. Setting `reposition_value` = 1 and `comfort_diameter` = `full_diameter`
returns the flat coverage reading. Compute: median 0.47 s, max 2.1 s per plan.
Tests: a 5'-0" corridor is inside a circle across its width (centre = minimum value), a 2.2 m
corridor is white down its middle, corners are darker than room middles.

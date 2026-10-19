# 0013 View layers: outlook (view out) and arrival (entrance view) replace exterior conditions

Status: accepted (2026-10-18); doors never stop View out's sight since 0027 (`doors_open` removed); entrances are view sources since 0029; amended by 0021 (no view / no entrance in sight reads `base` grey, 0.5). Supersedes the exterior conditions layer of 0003. Implements the
review docs/results/2026-10-18-exterior-layer-review.md (S1-S8, S10-S11; S9 and S12 open).

## Context
The exterior conditions layer (ADR 0003) mixed two phenomena in one number: seeing out of a window
and seeing who comes in at a door. The review measured it as nearly flat (96% of the floor >= 0.5),
blurred through walls, and blind to heights. Interior doorways were always see-through, balconies
were treated as interior floor, and it produced no orientation. Real plans also have half walls,
railings and windows between rooms, which a plan-only test cannot handle.

## Decision
Two layers that measure sight at standing eye height, sharing `field/sight.py`. The layer count
goes from 5 to 6.

**Sight (`field/sight.py`)**, from geometry and heights only:
- Heights now survive ingestion: `Wall.height`, `Opening.sill_height` / `head_height` (IFC: mesh
  z range; Swiss: dataset columns). `None` = unknown = full height for walls, transparent for windows.
- Eye height 1.55 m. It sees over walls lower than that (half walls, railings, parapets) and
  through windows whose sill is below it, **interior windows included**. It does not see past
  obstacles at least that tall, full-height walls or closed doors.
- Door gaps are closed. They open for sight if the door is an entrance (arrival only), if it is
  an interior door under the `doors_open` share (the result mixes the all-closed and all-open
  passes), or if it opens onto open-air floor (taken to be glazed: balcony doors).
- **Outside** = undrawn ground connected to the grid edge.
- **Open-air floor** (balconies, loggias, terraces) is floor whose edge meets the outside across a
  low wall, or directly along at least `open_edge` = 0.47 m. That is one shoulder breadth, the
  body diameter of ADR 0005; shorter slits are wall-joint drawing gaps. Contact near an entrance
  is ignored. Room types and exterior flags are not used.
- **Sources** of view out are exterior windows (outside on one side only, tested on the window's
  own geometry) and the plan outline where its inside is open-air floor or a low wall. A window
  onto a balcony is not a source: sight goes through it and across the balcony to the railing.

**outlook ("View out")**: for each cell, the sum over visible source segments (0.1 m) of the exact
horizontal angle each segment subtends. It is scored on the EN 17037:2018 view-out levels for
horizontal sight angle: 0 -> 0, 14 deg -> 1/3, 28 deg -> 2/3, 54 deg -> 1, linear in between.
There is no blur.

**arrival ("Entrance sightline"; first named "Entrance view")**: for each detected entrance (`ctx.entrances`, ADR 0005), the share
of its width in clear sight. Each piece counts fully up to 3.66 m (Hall 1966, end of social
distance, 12 ft) and falls linearly to 0.25 at 7.62 m (end of the public close phase, 25 ft).
The best entrance wins.

**Facing** (new, optional `LayerDef.facing`): a (ny, nx, 2) field whose length is a confidence.
- outlook: the angle-weighted mean direction to what is seen, times value x coherence.
- arrival: toward the visible part of the entrance, times value.

`Populate` returns `heading` (rad, counter-clockwise from +x) and `facing_confidence` for figures
placed from a layer with facing. The workbench draws a heading tick. Rigs get an orientation
without inferring activity.

**Profiles**: `waiting` split its exterior weight 0.5 into arrival 0.3 + outlook 0.2. These are
priors: arrival carries slide 14's "orientation: toward entrance"; outlook is secondary for
waiting. To be fitted in M4.

## Consequences
Measured with `runs/view_layers/view_audit.py` and `topq.py` on 50 Swiss plans (+7 synthetic for
detection and timing), furniture-free, 2" grid. Ground truth for detection is the room types,
used only for checking.
- **Open-air detection**: 55 / 55 outdoor spaces found, 1 false positive out of 365 other rooms
  (swiss_ec2b37ed0d: a kitchen with no wall drawn to its loggia, so the two are one floor).
  Before `open_edge` and the entrance exclusion there were 10 false positives.
- **Windowless rooms**: baths and storage rooms without their own exterior window read ~0
  (tested on every 10th Swiss plan). They light up only through open doors (`doors_open` > 0) or
  interior windows. Halls opening onto lit rooms keep a view, as they should: rooms without
  their own window average 0.32, and 45% of them are exactly 0.
- **Contrast** (review F1), outlook vs exterior, median plan:
  | | exterior | outlook |
  |---|---|---|
  | floor = 0 | 0% | 11% |
  | floor >= 0.5 | 96% | 81% |
  | draws on the top quartile of non-zero values (review's measure) | 0.28 | 0.53 |
  | draws on the best quarter of all floor | 0.28 | 0.33 |
  Outlook is less flat, mainly because dark rooms are now 0. It still saturates near windows:
  46% of the floor is >= 0.95, since apartments are window-rich and 54 deg is reached within
  about 2 m of a 2 m window. Raising `angle_high` would sharpen it, but the standard's levels are
  kept until the M4 annotations say otherwise. Arrival is very concentrated: 87% of the floor is 0.
- **Timing**: outlook median 0.34 s, max 1.9 s per plan; arrival median 0.03 s. Both are cached
  per context and parameter set.
- view_flat (new synthetic fixture) holds the cases:
  - the half wall does not block the window;
  - the study is lit only through its interior window, and is dark when that window's sill is raised above eye height;
  - the windowless bath is 0;
  - the railed balcony is open air with a glazed door, and is closed if its railings become full height.
  - Flipping every exterior flag changes neither layer.

## Limitations
- Door and wall glazing is not read. Glazed interior doors are opaque, and doors onto open air
  are assumed glazed.
- Undrawn courtyards, light wells and atria inside the outline are not "outside". A window onto
  one is not a source.
- Each 0.1 m source segment is visible or not from its midpoint. Cells at shadow edges can
  differ by a step: in the test, < 0.5% of cells lose < 0.1 when a window is widened.
- Swiss heights are the dataset's uniform defaults (walls 2.6 m, railings 1.0 m, sills 0.5 m),
  not survey data.
- Seated eye height (~1.2 m) is not modelled; set `eye_height` per run if needed.
- Window-place anchors (review S9) and annotation-based evaluation (S12) are open.

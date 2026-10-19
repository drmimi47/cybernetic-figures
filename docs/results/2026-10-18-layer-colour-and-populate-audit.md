# Layer colour scale and Populate fairness: audit

Date: 2026-10-18. Scope: all 6 layers, 58 plans (50 Swiss, 8 synthetic IFC), furniture-free, 2" grid,
body radius 9 1/4", default parameters. Script and raw output: `runs/populate_audit/`
(`audit.py`, `n10.json`, `n40.json`).

## 1. Colour: one scale for every layer
- **Rendering is identical.** The workbench (`web/src/colormap.ts`) and the `ke field` PNGs
  (`render.py`, `vmin=0, vmax=1`) draw every layer with the same linear black (0) to white (1)
  grey ramp, on the absolute value. There is no per-layer stretching, so a grey means the same
  number on every layer. Floor outside rooms is transparent.
- **Values are valid.** No NaN and nothing outside [0, 1] on any layer or plan. Every layer
  reaches white on every plan except:
  - View out on 2 plans with no view (the windowless corridor fixture, and one more);
  - Wheelchair turning space on 1 plan where no turning space fits.
  Both are correct readings, not compressed scales.
- **Polarity is consistent.** White always means more reason or room for a figure under that
  layer's criterion, and 0 means none. What 0 means differs by layer, by design: body overlaps a
  wall, no traffic, no view, entrance not visible, in a doorway, no turn.
- **Distributions differ by design.** Median floor share at 0 / at white:

  | layer | 0 | white |
  |---|---|---|
  | Wall clearance | 27% | 33% |
  | Circulation flow | 0% | 11% |
  | View out | 14% | 36% |
  | Entrance sightline | 87% | 7% |
  | Doorway clearance | 6% | 85% |
  | Wheelchair turning space | 1% | 19% |

  A mostly-white layer (Doorway clearance) barely steers Populate, and a mostly-black one
  (Entrance sightline) concentrates it. That is the layer's meaning on an absolute scale, not a
  colour problem.
- **Inconsistency found.** Floor where no body centre fits (bands along walls, gaps narrower
  than a body: about 20-27% of room floor):
  - Wall clearance paints it black (0), as part of its measurement.
  - Circulation, View out, Doorway clearance and Turning space paint it with their own value.
    Circulation does so on purpose: a body covers that floor.
  - Populate never places a body centre there, whatever the layer.
  So for five layers the heatmap showed bright floor that never gets a figure, which reads as
  biased sampling.

  A hatch over that floor was added to the workbench and then removed at the author's request
  (2026-10-18): the strip is the same on every layer and Populate's rule already excludes it.

## 2. Populate: accurate and proportional
Measured with linear sampling (ADR 0010). Since ADR 0016 Populate samples by max(value, 0.05) ^ focus
(default 2) on the body-fit floor, so black floor is rare but possible on every layer. Rerun with the
same script (`n10_floor.json`, `n40_floor.json`):
- 0 placements off the body-fit floor, 0 overlaps.
- N = 10: every layer matches the new rule to sampling noise (mean placed value 0.98-1.005 of the
  expectation under the same weights). People on black floor: 0 on Wall clearance, Circulation and
  Turning space, 1 in 4,200 on Doorway clearance, 4.6% on Entrance sightline (mostly black floor),
  9.6% on View out, almost all on the two plans with no view anywhere (there everyone stands on
  black floor, spread evenly, instead of nobody being placed).
- N = 40: Entrance sightline no longer runs short (was 140 of 420 runs): once its lit floor is
  full, the rest stand on black floor (23% of people; mean placed value 0.76 of the small-N
  expectation). Circulation crowding as before (0.87).

- **No violations**: 0 placements on a 0-value cell, 0 off the body-fit floor, 0 overlapping
  bodies. Every View out and Entrance sightline placement carries a heading.
- **N = 10: proportional.** Placements were compared with the layer's own proportional
  distribution, over value bins and over rooms (total variation distance, TVD). For every layer
  the gap equals that of an ideal independent proportional sampler of the same size (pure
  sampling noise). The mean placed value is 0.98-1.01 of the proportional expectation
  sum(v^2)/sum(v).
- **N = 40: crowding.** Bodies cannot overlap, so once the brightest floor is full, later draws
  fall on darker floor:
  | layer | mean placed value / expected | value-bin TVD vs noise |
  |---|---|---|
  | Circulation flow | 0.87 | 0.096 vs 0.028 |
  | Entrance sightline | 0.95 | 0.075 vs 0.018 |
  | other 4 layers | 0.98-1.00 | <= 0.035 |
  This is physical, not a sampler error: each draw is exactly proportional over the floor still
  free (tested). Entrance sightline also runs out of room: 140 of 420 runs placed fewer than
  40, because its lit floor is small. The workbench says so ("only k of n fit").
- **Stale placements fixed**: changing a layer parameter or the body radius now hides the
  previous placements, which were drawn with other values.
- **Tests added**:
  - Every layer: no zero-value, off-floor or overlapping placements; mean placed value within
    10% of proportional at small N; headings exactly on the facing layers.
  - The API's `placeable` mask equals the sampler's floor.

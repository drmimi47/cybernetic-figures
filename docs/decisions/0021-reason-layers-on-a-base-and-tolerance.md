# 0021 Reason layers start at a base grey; Populate's focus becomes tolerance (default 1)

Status: accepted (2026-10-19); base default back to 0 by 0023 (reasons averaged, not multiplied); tolerance default 2 by 0047. Amends 0006 (circulation), 0013 (view layers), 0016 (focus) and 0018
(multiply filter).

## Context
The author asked for the layers' 0-1 intensities to make more sense when multiplied in the layer
filter (ADR 0018), for "focus" to be renamed "tolerance", and for its default to be 1.

Every layer used 0 for two different things. For the three fit layers (Wall clearance, Doorway
clearance, Wheelchair turning space), 0 means the spot is bad for a body: it touches a wall, stands
in a doorway, or has no room to turn. For the three reason layers (Circulation flow, View out,
Entrance sightline), 0 only means the layer has no reason for a figure there: no trips, no view, no
entrance in sight. A multiply cannot tell these apart, so it treated "no reason" as a veto.
Measured on the floor a body fits on (`runs/layer_ranges/`, 25 plans, 2" grid, median over plans):

| layer | share at 0 | share < 0.2 | median |
|---|---|---|---|
| Wall clearance | 0% | 10% | 0.89 |
| Circulation flow | 0% | 56% | 0.16 |
| View out | 10% | 11% | 0.77 |
| Entrance sightline | 80% | 81% | 0.00 |
| Doorway clearance | 4% | 5% | 1.00 |
| Wheelchair turning space | 1% | 2% | 0.91 |

The product of all six left 93% of that floor below 0.01 and none of it above 0.5. Any multiply that
included Entrance sightline or Circulation was mostly black, whatever the other layers said.

## Decision
- **Reason layers map onto base-1.** Circulation, View out and Entrance sightline each take a
  `base` param (`layers.yaml`, default 0.5). The measurement m (unchanged) becomes
  `base + (1 - base) * m` on the layer's floor (`layers/base.py`, `lift`), and walls stay 0. With
  no reason a spot reads mid grey, so a reason layer can at most halve a spot in a multiply.
  It weighs the spot down; it never blacks it out.
- **Fit layers are unchanged.** Their 0 is a real problem for a body, and on the floor a body fits
  on they are mostly white already.
- 0.5 is the smallest round base at which every reason layer's median spot reads at least mid grey
  (Circulation would need 0.41, Entrance sightline 0.5). On the same plans, the 6-layer product:

  | base | product median | share > 0.2 | reason-3 product median | spread exp(H)/n |
  |---|---|---|---|---|
  | 0 (before) | 0.00 | 2% | 0.00 | 0.54 |
  | 0.25 | 0.07 | 7% | 0.09 | 0.65 |
  | 0.33 | 0.10 | 15% | 0.14 | 0.69 |
  | **0.5** | **0.19** | **48%** | **0.29** | **0.74** |
  | 0.6 | 0.26 | 58% | 0.39 | 0.75 |

- **Focus is renamed tolerance, default 1.** P(cell) is proportional to max(value, 0.05) ^ tolerance,
  the same rule as ADR 0016, now called `tolerance` in `seeds/`, `/api/populate` and the workbench.
  ADR 0016 set the default to 2 to keep people off Circulation's dark tail, which covered half its
  floor. That tail is now base grey and no longer near black, so the default is 1: proportional to
  what the heatmap shows. A mid-grey spot is half as likely as a white one, and black is 1/20 as
  likely (was 1/400). Higher values still keep people on the brightest floor.

## Consequences
- Placements report the lifted value. Headings are unchanged: the facing fields still use the
  measurement, so a spot at base grey on View out or Entrance sightline has no heading.
- `ke field` profiles use the same layers, so `baseline_circulation` loses contrast (its floor goes
  from 0 to 0.5 before rescaling). `compare_profiles.py` metrics against that baseline will move.
- Tests that check a measurement (dead-end fade, windowless rooms see nothing, saturation) run with
  `base` 0. A new test checks the lift.
- The base, like the weights and the tolerance, is a hypothesis about how much a missing reason
  should count against a spot. Change it with evidence from annotated plans, and record why.

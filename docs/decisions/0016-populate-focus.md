# 0016 Populate favours bright floor: chance = max(value, 0.05) ^ focus

Status: accepted (2026-10-18). Amends 0010 (heatmap-driven placement). Amended by 0021: focus renamed
`tolerance`, default 1 (the reason layers no longer have a dark tail).

## Context
In the workbench, Populate on Circulation flow often put a person in a near-black corner of a
room, far from the white routes. The sampler was not wrong: it drew each body centre with
probability proportional to the layer value (ADR 0010), and over 5,040 audit runs the placements
matched that rule. The cause is the shape of the circulation layer combined with linear sampling:
- Circulation is the only layer with almost no true zeros. Every spot carries some share of the
  room-to-room trips (ADR 0006 made sure dead-end rooms are not black), so a long dark tail covers
  about half the floor: median 53% of floor below 0.2, 36% below 0.1 (58 plans).
- Linear sampling counts area: a large area at 0.05 can outweigh a small area at 1 (ADR 0010
  consequence). That tail held 14% of the sampling mass (p90 20%). With 10 people per click,
  44% of clicks put someone on floor drawn darker than 0.1. The other five layers have real zeros
  and put at most 2% of the mass on floor below 0.2.

Options measured (`runs/circulation_dark/`):
- **Cut circulation's tail to 0** (traffic below a share counts as none): a cut at 0.1 empties the
  near-black floor, but floor between 0.1 and 0.2 still draws 8% of people. A cut at 0.2 turns
  48 of 392 rooms more than 80% black, undoing ADR 0006.
- **Raise the layer to a power** (picture and weights both change): the picture only darkens and
  the share of people on floor drawn dark barely moves (14% to 11% at power 2), because what is
  drawn is still what is sampled linearly.
- **Raise the weights, not the picture**: P(cell) proportional to value ^ focus. This works for
  every layer and leaves the layers unchanged. A first version kept value 0 impossible; the author
  then asked that no layer rule a spot out, so black now counts as a small floor value (below).

## Decision
- Populate samples body centres with P(cell) proportional to max(value, `FLOOR_VALUE`) ^ `focus`
  over the free floor where the body fits and can reach (`seeds/populate.py`, `sampling_weights`);
  `FOCUS = 2`, `FLOOR_VALUE = 0.05` by default. Powers are scale-invariant, as before.
- **No layer rules a spot out.** Black (0) counts as 5% grey: at the defaults a black spot is
  1/400 as likely as a white one (mid grey 1/4). Later rigs may stand with their backs against a
  wall or anywhere a layer reads 0 (no view, entrance hidden, in a doorway), so 0 means "least
  likely", not "impossible". The only floor never populated is where the body itself does not fit
  (its centre closer than one radius to a wall, i.e. the body inside the wall) or cannot reach;
  a body touching a wall is allowed. Placements on a facing layer's black floor carry no heading
  (the layer has no direction there).
- The same rule for every layer. The layers, their values and their colours are unchanged.
  Placements still report the layer value, not the weight. Focus 1 is proportional (with the
  floor), focus 0 treats every spot the body fits on the same.
- `POST /api/populate` takes `focus` (0-8, default 2) and echoes it. The workbench Populate bar
  has a focus box next to the count.

## Tuning (runs/focus_tuning/, 58 plans, 6 layers)
Targets set before the search: people on floor drawn darker than 0.2 at most 3% (median over
plans) and 5% (p90) on every layer, so dark floor is avoided; spread at least 0.98 on every layer,
so people are not squeezed onto the whitest cells (spread = effective sampled area exp(H) / area
drawn 0.5 or brighter; 1 = people use about all of the bright floor). Searched FLOOR_VALUE 0.03 /
0.05 / 0.1 and focus 1.5-3:

| floor value | focus | dark < 0.2, worst layer median / p90 | black, worst median / p90 | lowest spread |
|---|---|---|---|---|
| 0.05 | 1.5 | 9.5% / 18.6% (Entrance sightline) | 9.0% / 17.8% | 1.00 |
| 0.05 | 1.75 | 4.9% / 9.8% | 4.6% / 9.4% | 1.00 |
| **0.05** | **2** | **2.5% / 4.9%** | **2.3% / 4.8%** | **0.99** |
| 0.05 | 2.5 | 1.0% / 1.8% | 0.5% / 1.1% | 0.97 |
| 0.05 | 3 | 0.4% / 0.7% | 0.1% / 0.3% | 0.94 |
| 0.03 | 2 | 2.3% / 4.0% | 0.8% / 1.8% | 0.99 |
| 0.1 | 2 | 8.9% / 16.8% | 8.5% / 16.7% | 0.99 |

Focus 2 is the lowest focus that meets the dark-floor targets, and it keeps the spread. 0.05 is the
largest floor value that meets them: black stays a real possibility (about 2% of people on the
Entrance sightline, whose floor is mostly black; well under 1% on the others) rather than a
rounding error (0.03). Above focus 2.5 people start to crowd the whitest cells (spread 0.97 and
below, View out first).

## Consequences
- Circulation, 10 people per click: people on floor drawn darker than 0.1 fall from 0.64 to 0.09
  per click (44% of clicks to 8%); on floor below 0.2, from 1.50 to 0.34.
- Share of people on floor at 0.7 or brighter, median over plans: circulation 52% to 75%; the
  other layers already had 81-98% and gain a few points (View out's EN 17037 thirds now weigh
  1 : 4 : 9 instead of 1 : 2 : 3).
- The audit tests check the placed mean against the same weights. N = 10 matches the rule to
  sampling noise for every layer; N = 40 still shows crowding (bodies cannot overlap, so once the
  bright floor is full later people fall on darker floor), most on circulation.
- Focus and the floor value are hypotheses about how figures in a drawing gather on the most
  suitable floor; change them with evidence (annotated plans) and record why.

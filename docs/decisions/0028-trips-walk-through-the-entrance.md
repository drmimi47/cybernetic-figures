# 0028 Trips to the outside walk through the entrance

Status: accepted (2026-10-19). Amends 0006 (circulation as room trips) and 0024 (entrance weight). Entrance weight 4 replaced by a fixed 50% share of trips by 0046.

## Context
The author saw a hard line at the entrance in Circulation flow: grey floor ending in a stepped edge
against the white outside, where the floor should run white into the entrance.

Cause: the outside has no floor, so its trips started and ended on the entrance's door gap
(`entrance_cells`), and every cell of the gap was an end point. Traffic stopped at the first gap cell
it reached: across a wall 0.3 m thick that spread one doorway's traffic over the whole gap (89 cells
on swiss_1261c90e22 at 2"), so the gap read about a fifth of the traffic walking through it (share
0.16, against 0.3 for white), and the step to the white outside was hard.

## Decision
- **Trips to the outside end on the gap's outer face**: the passable gap cells within one cell of the
  outermost along the entrance's `outward` direction. They walk through the whole doorway, so the
  gap carries all of them, and the floor reads brightest at the threshold instead of dipping there.
- **`entrance_weight` 2 -> 4.** How white the doorway reads is bounded by the share of all trips that go
  outside. At 2 the outer face reached white (>= 0.95) on a third of the plans; at 4 on three quarters,
  for a small cost to the rest of the floor (below). The author asked for the floor to run white into the
  entrance. Like all weights it is a hypothesis to revisit with annotated plans.

## Consequences
Swiss fixtures (50 plans, 2" grid; `runs/circ_entrance/faces.py`, `rest.py`):

| | gap outer face, median (p10) | face white (>= 0.95) | floor within 0.5 m inside, median | floor > 2 m from the entrance, median of plan means |
|---|---|---|---|---|
| before (whole gap as end, weight 2) | 0.68 (0.44) | 6% | 0.72 | |
| outer face, weight 2 | 0.90 (0.66) | 32% | 0.83 | 0.233 |
| outer face, weight 3 | 0.97 (0.82) | 60% | 0.91 | 0.222 |
| **outer face, weight 4** | **0.99 (0.88)** | **74%** | **0.93** | **0.215** |

- A test checks that the doorway reads at least as bright as the floor just inside it; under the old
  end cells it read darker on both synthetic plans with an entrance tested (apartment 0.12 vs 0.16,
  view_flat 0.29 vs 0.35).
- How white the entrance can get is still bounded by the share of all trips that go outside,
  about 2w / (n - 1 + 2w) for n rooms and entrance weight w: plans with many rooms have greyer entrances.

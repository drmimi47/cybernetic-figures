# 0033 Circulation approaches white gradually (soft white point)

Status: accepted (2026-10-19). Amends 0006 (fixed share scale, `saturation`).

## Context
On swiss_3eee32c3ec the author saw the rooms off the central hall read as if barred at their doors:
the white hall stopped at each jamb and only a grey tongue went into the room, worst near the
entrance. Diagnosis (`runs/circ_entrance/blocked.py`, `profile.py`): no door is closed and every room
is a trip end. The hall carries several times the white point (30% of trips), so the linear ramp,
clipped at `saturation`, flattened it to one white plateau right up to its walls; each side room's
door carries only that room's trips (about 14% of all here), so it read 0.32-0.63. The step was the
clip, not a barrier.

## Decision
- **value = 1 - exp(-3 x share / saturation)** (`soft_white`): rises steeply from 0 and approaches
  white gradually, reaching 0.95 at `saturation` (0.3, unchanged). Busy halls keep a gradient instead of
  a plateau, and a lane branching off one into a room reads light, continuing the hall's white.
- No new parameter: `saturation` now means the share at 0.95 (was: at 1, clipped). Raising a linear
  share to a power (0.6, 0.4) was tried; it lifted doors too but washed every room grey.

## Consequences
Swiss fixtures (50 plans, 2" grid; `runs/circ_entrance/soft_metrics.py`), medians:

| | interior door gaps | floor mean | floor < 0.05 | floor > 0.95 |
|---|---|---|---|---|
| linear clip | 0.54 | 0.273 | 19% | 6.6% |
| soft white point | 0.78 | 0.437 | 2% | 6.0% |

- swiss_3eee32c3ec: the side rooms' doors on the hall 0.32-0.63 -> 0.60-0.84 (tested, >= 0.55).
- The layer is brighter overall: little floor stays black, since any floor some trip crosses now
  shows. Floor no trip crosses is still 0. Averaged with other layers, circulation now pulls more
  floor up; revisit `saturation` if Populate crowds rooms.
- Tests that read the raw share invert the curve (`_share`).

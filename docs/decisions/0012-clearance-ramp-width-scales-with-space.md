# 0012 Clearance: the black-to-white ramp gets shorter in smaller spaces

Status: accepted (2026-10-18). Amends 0011. Superseded by 0034 (layer removed).

## Context
After ADR 0011, small rooms still showed a dark perimeter. Two bands hug every wall:
1. **Hard band** (value 0): the body circle (radius 9 1/4") would overlap the wall. Physical.
2. **Soft band**: the ramp `g / T` (T = min(2'-0", half the best gap reachable nearby)). In
   a 32 ft2 bath T is ~8 1/2", so most of the floor where the body fits was grey. Rooms under 43 ft2:
   the first 4" of valid floor averaged 0.23, and 28% of the floor read white.

A first revision (same day) anchored the soft part as "comfort given up versus the best spot
nearby": `1 - (T - g) / s_abs`. Small rooms then jumped from black straight to light grey at
the hard limit. Reviewed in the workbench, this read as an abrupt black-to-white edge with no
gradient. That was rejected: the ramp must start at black and only get *steeper* in small spaces.

## Decision
Keep the hard limit; keep a continuous ramp from 0 at the hard limit; shorten the ramp where
the space offers less.

    w = s_abs * (T / s_abs) ** sharpness,  value = clip(g / w, 0, 1) * ramp(A, 0, tight_gap) * fits

- **Hard**: `fits` = `Context.local_floor_mask(radius)`, the same test as Populate and the
  composite placement mask. Unchanged, so no placement overlaps a wall. Every cell with g > 0
  is > 0 (tested).
- **Ramp width w**: s_abs (2'-0"; 6" in doorways) in a large room, where T = s_abs, for any
  `sharpness`. As the space shrinks, w falls faster than T: `w / T = (T / s_abs) ** (sharpness - 1)`.
  `sharpness` = 1 is ADR 0011 exactly (tested).
- **No room types**: T comes from A, the best body gap reachable within a 1.5 m walk on the floor,
  a purely geometric measure of how much space the room offers. Names, types and room polygons
  are not used, so unlabelled plans and open plans behave the same.
- `sharpness` = 1.5, tuned visually in the workbench on swiss_1261c90e22 at the 2" grid:
  | sharpness | ramp in the 32 ft2 bath | reads as |
  |---|---|---|
  | 1.0 (ADR 0011) | 8 1/2" | mostly grey |
  | 1.5 | ~5" (2-3 cells) | short visible gradient, white middle |
  | 2.0 | 3" | almost a step |
  | 2.5 | < 2" (under one cell) | abrupt black-to-white |
  Ramp widths at 1.5: storage 20 ft2 ~10", bath 48 ft2 ~8", kitchen 109 ft2 ~17",
  bedrooms 124-134 ft2 ~18", rooms over ~150 ft2 and the living room 2'-0".

Properties (tested): never darker than ADR 0011 or the absolute model; large rooms ignore
`sharpness`; at the same gap a smaller space is never darker (above `tight_gap`); the first
valid cell of a small room is < 0.5 (no jump); a 0.9 m closet is > 0 wherever the body fits and
never fully clear.

## Consequences (50 Swiss plans, 2" grid, floor where the body fits; before = ADR 0011)
| room (usable floor) | mean | white (>= 0.95) | >= 0.5 | first 4" of valid floor |
|---|---|---|---|---|
| < 43 ft2 | 0.61 -> 0.69 | 28% -> 42% | 59% -> 68% | 0.23 -> 0.33 |
| 43-86 ft2 | 0.67 -> 0.71 | 37% -> 44% | 66% -> 70% | 0.17 -> 0.20 |
| 86-129 ft2 | 0.68 -> 0.69 | 40% -> 42% | 67% -> 68% | 0.12 -> 0.13 |
| 129-215 ft2 | 0.72 -> 0.73 | 47% -> 48% | 72% -> 73% | 0.13 -> 0.14 |
| > 215 ft2 | 0.78 -> 0.78 | 57% -> 57% | 78% -> 78% | 0.11 -> 0.11 |
0 cells get a value where the body does not fit; 0 cells get darker.
- The hard band (9 1/4" for the round body) stays black by design: it is the collision zone.
- In the tiniest spaces w drops below one grid cell (a 0.9 m closet: ~1 1/2"), but there it
  is still ~30% of the depth available from wall to centre, and `tight_gap` keeps such spaces grey.
- Rejected: a narrower hard band through an oriented body ellipse (Populate places round
  bodies without heading, so those cells could never be used); a constant floor value for valid
  cells (arbitrary, lifts large rooms too); room area or type classes (see ADR 0011).
- Furniture, once analysed, narrows A and will sharpen rooms further. This is intended, but it
  should be checked when furniture enters the pipeline.

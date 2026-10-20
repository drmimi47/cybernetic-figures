# 0011 Clearance relative to the space reachable nearby

Status: accepted (2026-10-18). Amends 0005. Ramp width amended by 0012. Superseded by 0034 (layer removed).

## Context
Clearance was `ramp(g, 0, 2'-0")` with g = distance from the body's edge to the nearest wall
(doorways: 6", ADR 0005). It depends on g alone, so every room got the same band: on the 50 Swiss
plans the 0.5 contour lies 20.2-20.9" from the wall in every room-size class, from closets to
living rooms. In rooms under 43 ft2 the best spot averaged 0.88, 2% of the floor was white and,
of the floor a body fits on, only 5% read clear. Small rooms read as "nowhere comfortable"
although their middle is exactly where a person stands.

## Decision
Separate the hard constraint from the soft preference.
- **Hard (absolute, physical)**: value 0 where g <= 0 (the body overlaps a wall or obstacle) and
  off the floor. Unchanged.
- **Soft (relative)**: the gap that reads fully clear is
  `s_eff = min(s_abs, relative * A)`, with
  - `s_abs` the absolute margin (2'-0"; 6" in doorways widening over 2'-0", ADR 0005), and
  - `A` = the largest g on floor connected to the cell within `context` = 1.5 m walking distance:
    a geodesic grey dilation (alternating 4/8-neighbour steps, octagonal approximation of a disc)
    restricted to free floor, so it never looks through a wall.
  `value = clip(g / s_eff, 0, 1) * ramp(A, 0, tight_gap)`.
  `relative` = 0.5: the outer half of the reachable gap is the comfort ramp, the inner half reads
  clear. `tight_gap` = 1'-0": a space whose best reachable gap is smaller (a passage barely wider
  than the body) cannot read fully clear, so narrow passages stay distinct.

Why this measure and not room size:
- **Room polygons** are arbitrary in open plans and L-shaped halls; area is a poor proxy for
  how far from a wall one can get (a long thin room has a large area and no clear middle).
- **Local thickness** (largest inscribed disc covering the cell) shrinks in every corner, so it
  would relax the corners of large rooms, and makes a niche off a large room behave like a closet.
- **Best gap reachable within a short walk** is what a person compares against: being 10" from a
  wall is fine if no better spot is nearby, not fine if 3' of open floor is two steps away. It is
  continuous in the geometry (no size classes), ignores how rooms were drawn, keeps corners and
  niches of a large room at the large room's standard, and does not cross walls.
- `context` must be at least `s_abs / relative` (1.2 m) for straight walls of large rooms to keep
  the absolute margin exactly; 1.5 m gives that with margin. A doorway's own 6" rule still applies
  there (a doorway's reachable gap is the adjacent rooms').

## Consequences (same 50 plans; on floor the body fits)
| room (usable floor) | mean | white (>= 0.95) | >= 0.5 |
|---|---|---|---|
| < 43 ft2 | 0.39 -> 0.60 | 5% -> 28% | 30% -> 58% |
| 43-86 ft2 | 0.56 -> 0.66 | 21% -> 37% | 53% -> 65% |
| 86-129 ft2 | 0.66 -> 0.68 | 37% -> 41% | 64% -> 67% |
| 129-215 ft2 | 0.69 -> 0.72 | 43% -> 46% | 68% -> 71% |
| > 215 ft2 | 0.77 -> 0.77 | 56% -> 57% | 77% -> 77% |
The 0.5 contour moves from 20.2" to 14.6" off the wall in rooms under 43 ft2 and stays at
20.8" in rooms over 215 ft2. No cell gets darker (tested), the hard band is identical, large rooms
and their corners are numerically unchanged (tested). On swiss_1261c90e22, 28% of free cells
change, by up to +0.67 (baths, closets, the narrow bedroom).
- Absolute tightness is no longer visible in clearance alone for spaces wider than about 3'-6"
  (best gap >= tight_gap): a bath's middle reads clear. Turning space and the hard band still show
  how tight it is.
- `context` = 0 restores the absolute model exactly (tested).
- Compute: median 0.08 s, max 0.52 s per plan.
- Still open: nearest-boundary distance treats corners like straight walls at the same g;
  boundary type (window, partition) is not distinguished; furniture will change usable floor.

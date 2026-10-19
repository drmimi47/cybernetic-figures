# 0020 Circulation routes to the walls; the body's size stays with the figures

Status: accepted (2026-10-19). Supersedes the 2026-10-18 amendment of 0006 (no dark band along walls).

## Context
Circulation traced routes only on the floor a body centre fits on (one body radius, 9 1/2", off
every wall) and then copied each value outward to the nearest cell of that floor, so walls had no
dark band. In the workbench the copy read as a buffer running along every wall: values constant
across the band, stair-stepped streaks along angled walls (the copy follows the raster), and
fans at door jambs and corners. The author proposed keeping figures off walls through the seeds'
own diameter instead of through the layer. Populate already does this: it samples body centres only
on `Context.floor_mask(radius)` (ADR 0010, 0016), whatever the layer. The offset inside the layer
was there only for the route physics.

Squeezing every route into the body-centre floor also overstated narrow places. The value is the
share of trips crossing a 3'-0" gate, computed from traffic per cell. A 32" door leaves a strip
about 13" wide for body centres, so its traffic was counted as if packed into that strip: up to
about 3x the gate share.

## Decision
- **Routes run on the floor a body reaches** (`circulation.walk_floor`): free floor within
  BODY_REACH = sqrt(2) body radii of the reachable body-centre floor. That covers the band along walls
  and room corners. Slots narrower than the body and longer than about 2 x sqrt(2) radii (behind
  furniture) are left out. Doors too narrow for the body (`Context.door_status`) are cut, because a
  thin wall would not keep the two sides apart. Floor is grouped 4-connected, and D-infinity no longer
  steps diagonally between two blocked neighbours, so mass cannot cross a one-cell wall at a corner.
- **No values are copied**: `body_cover` is removed. The layer is 0 only off that floor.
- **Unchanged**: the trip model, `centering` (still at full cost wherever the body would touch a
  wall), `spread`, `saturation` 0.3, and trip-end rooms (`min_room_area` of floor where the body fits).
- Keeping figures off walls is Populate's job. Layers do not offset or fill a band to do it
  (CLAUDE.md).

## Consequences
Measured on all 58 fixtures (50 Swiss, 8 synthetic) at the 1" grid, furniture kept, against the
2026-10-19 code:
- The band and its streaks are gone. Values run continuously from the lane to the wall
  (test_routes_run_to_the_walls).
- On the body-centre floor (where Populate samples), mean absolute change is 0.036 (median plan;
  max 0.13), and the mean value goes from 0.31 to 0.27. Doorways and narrow corridors read darker
  because their traffic now spreads across their full width. Example: a 30" door on swiss_1261c90e22
  goes from 1.00 to 0.61. White floor (value >= 0.99) goes from 11% to 6% of the body-centre floor.
  `saturation` is unchanged; 0.2 would restore roughly the old brightness if wanted.
- Free floor exactly 0 is unchanged (median 0%; the maximum is a plan with an unreachable room).
- Rotation stability (30 deg, apartment) stays at 0.99. Starting the centering cost at the wall
  instead of the body radius was tried and rejected: it made two routes around the living-room
  table nearly equal, and the strictly shortest route flipped with rotation (0.87).
- Compute is slightly slower (more floor to route): median 1.4 s per plan vs 1.1 s.
- The lane blur (`spread`) still ignores thin walls, as before. With routes nearer the walls it can
  bleed a little more into the room behind a thin partition.
- Other layers: clearance stays black within a body radius of walls (it measures the body edge's gap;
  0 there is its meaning, not a fill). Doorway clearance offsets only around doors. View out, entrance
  view and turning space do not use the body radius. None copies values.

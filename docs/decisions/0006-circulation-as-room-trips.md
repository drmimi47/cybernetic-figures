# 0006 Circulation as room-to-room trips

Status: accepted (2026-10-18). Amends 0002. Amended by 0021: floor no trip crosses reads `base` grey (0.5), not black. Routes bow through rooms toward their middle since 0031. Lanes widen with the room around them since 0032. Soft white point since 0033.

## Context
The circulation layer traced one least-cost route between every pair of doors and normalised by
the busiest cell. Reviewed in the workbench on the 50 Swiss plans (furniture-free, 9 1/4" body):
- **Rooms with one door were black**: routes only joined doors, so nobody ever walked *into* a
  room. 197 rooms were more than 80% black (87 bedrooms, 43 baths, 30 balconies, 28 kitchens).
- **One route per pair**: equally good parallel routes did not share traffic.
- **The busiest cell set the scale**: one busy corridor dimmed every other path, and the same grey
  meant different traffic on different plans.
- **Dropped doors** (10 of 404 after ADR 0005): nearly all were neighbouring units' doors that
  touch no room, correctly unused but reported as "not reachable".

A walking-agent simulation was considered and rejected for this layer: agents need trip purposes
and schedules the plans do not contain (guessing them breaks ADR 0003); dwellings have 1-4
occupants, so crowd interaction, the reason to simulate agents, is negligible; and averaged over
many runs, shortest-route walkers converge to an expected flow that can be computed directly,
deterministically and in a fraction of the time. Agents may return in the rigs phase to sample
trajectories (headings, gait phase) for walking figures from this same model.

## Decision
- **Trips**: every pair of rooms exchanges one trip, all pairs equal (no room purpose is
  guessed). The outside, through the detected entrances (ADR 0005), counts as one more room
  (`entrance_weight`, default 1). A trip starts at a uniformly random point of one room's floor
  and ends at a uniformly random point of the other's. Rooms smaller than `min_room_area`
  (default 0.25 m2 = 2.7 ft2 of floor where the body fits) are not trip ends.
- **Routes**: the shortest route, with the existing extra cost near walls (`centering`) so
  routes keep to corridor centres. Distance is computed by fast marching (`scikit-fmm`, new
  dependency), which is isotropic: routes are straight in open space, not 8-direction zig-zags.
- **Flow**: each cell sends its trip mass downhill along the distance to the other room, split
  between the two neighbours either side of the true descent direction (D-infinity, Tarboton
  1997), and mass accumulates on the way, as water does on a terrain. Equally short routes share
  traffic in proportion to the floor that uses each. One sparse triangular solve per room.
- **Dead-end rooms are not through-routes**: their traffic only comes in and goes back out, so it
  fans from the door and fades with depth. Through-traffic appears only in rooms that lie between
  others. Implementation: for each room, trips from all others are accumulated toward it; the
  part inside the trip's own origin room (its fan) counts in full, the route part counts half,
  because the reverse trip produces it again. The outside has no floor, so its trips count once.
- **Scale**: the value is the share of all trips crossing a 3'-0" gate at that spot, and
  `saturation` (default 0.3; 0.5 until the 2026-10-18 review, which read too grey) is the share drawn white. The same grey means the same traffic on
  every plan and at every grid size. `spread` (1'-1 3/4") keeps its role as the width of walking
  lanes.
- **Unused doors** are reported with the reason (`Context.door_status`): "touches no room" or
  "too narrow for the body radius". The workbench debug view dashes them in red.
- Removed parameters: `exterior_door_weight`, `interior_door_weight`, `snap`.

## Consequences
- On all 57 fixtures: 0 of 414 rooms are more than 80% below a 2% share (was 197 more than 80%
  black). The busiest spot in the median Swiss plan carries 55% of all trips (range 34-91%).
- Compute time: median 0.21 s per plan, max 1.2 s (17-room plan), at the 2" grid.
- In a symmetric loop the two routes carry the same traffic (test: within 10%).
- Routes are strictly shortest: a route 5% longer gets no traffic. If observed movement shows
  people spreading over near-shortest routes, add a route-choice tolerance (logit over route
  cost) here.
- `baseline_circulation` is now this model, not the deck's door-to-door spine.

## Amendment (2026-10-18): no dark band along walls
Superseded by ADR 0020 (2026-10-19): routes now run on the floor the body reaches, so no values are copied.

Routes are traced for the body's centre, which stays one body radius off walls, and the layer
was masked to that floor: a black band 9 1/4" wide lined every wall (27% of free floor exactly 0
on the Swiss sample). Traffic is a property of the walker's body, not its centre point, so:
- the lane blur is normalised by the passable floor under the kernel (walls no longer dim the
  lanes beside them);
- floor no body centre reaches takes the value of the nearest passable cell, within sqrt(2) body
  radii (room corners included) and only in floor connected to it, so unreached rooms stay 0.
Result: free floor exactly 0 falls from 27% to under 0.1%; floor against a wall reads about
two thirds of the busiest lane in a corridor, because routes still keep to the middle
(`centering`).

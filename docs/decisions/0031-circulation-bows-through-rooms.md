# 0031 Circulation bows through rooms toward their middle

Status: accepted (2026-10-19). Amends 0006 (circulation as room trips).

## Context
The author asked for routes through a room to bulge into its centre, as people cross a room through
its open middle rather than along its walls. Routes were shortest paths with one wall term,
`centering`, which only acts within half a metre of the body's reach of a wall: a route from one door
to another on the same wall ran straight along that wall, a body's width off it.

## Decision
- **`room_centering`** (default 3): extra walking cost `room_centering x (1 - depth)`, where depth is
  a cell's distance to the nearest wall over its room's largest (`room_depth`: 0 at the walls, 1 at
  the room's deepest spot; door gaps and floor in no room read 1). Relative to the room, so a narrow
  hall's centre line costs nothing extra and a big room pulls routes toward its middle.
- Fast marching on this cost bends routes into smooth arcs: a route trades a little length for
  floor deeper in the room. The existing near-wall `centering` stays as it was.
- Default 3 chosen by eye on Swiss plans at 0, 1, 2, 3, 4 and 6 (`runs/circ_entrance/bulge.py`):
  routes bow visibly at 1; above 3 the change is small. Like every weight it is a hypothesis,
  adjustable live in the workbench.

## Consequences
- Swiss fixtures (50 plans, 2" grid; `runs/circ_entrance/depth.py`), medians, 0 -> 3:
  traffic-weighted room depth 0.45 -> 0.49, traffic within 0.5 m of a wall 46% -> 44%, floor mean
  0.223 -> 0.228, white floor 5.6% -> 5.9%; compute unchanged. The plan-wide numbers move little
  because most traffic is at door approaches and in halls; the visible change is in rooms crossed
  door to door.
- A test checks that traffic between two doors on one wall moves into the room's middle third
  (share there up by more than half; traffic-weighted depth up by more than 0.15 m).
- An L-shaped or very long room pulls routes toward its deepest part, which may not be its visual
  centre.

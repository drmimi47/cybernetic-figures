# 0032 Circulation lanes balloon into rooms

Status: accepted (2026-10-19). Amends 0006 (circulation as room trips; `spread`) and 0031.

## Context
The author found routes through rooms too thin: a lane crossing a room should widen to fill more of
its interior, and where a room's trips gather toward its door (the end of a route, taking trips from
every spot in the room) the lane should fan out. Lanes were one fixed gaussian (`spread` 0.35 m)
everywhere, the same in a 1 m hall as in a 5 m living room; with `room_centering` (0031) a room's
trips gathered onto its middle line and read as a thin tongue.

## Decision
- **Lane width follows the room**: each cell's traffic spreads as a gaussian of width
  max(`spread`, `room_spread` x its distance to the nearest wall), `room_spread` 0.4. Doors, halls and
  floor along walls keep `spread`; open floor in a big room spreads up to about a metre. A kernel at
  most 0.4 of the distance to the wall barely reaches it, so wide lanes do not bleed into the next room.
- Widths vary by *source* cell (its traffic is split between blurs at 1.5x-spaced widths, each
  normalised by the floor under its kernel, as the fixed blur was). Choosing the width by the
  receiving cell was tried first: it streaked lanes and left door gaps as bright squares.
- **The gate widens with the lane**: traffic in a lane spread k times wider is counted over a gate k
  times wider (3'-0" where lanes are narrowest), so a lane ballooning into a room keeps its brightness.
  Without this, the same traffic spread wider fades, and the balloons read as faint glows against
  bright doors (share of each room's open floor at half its peak fell from 49% to 27%).

## Consequences
Swiss fixtures (50 plans, 2" grid; `runs/circ_entrance/spread_metrics.py`), medians, room_spread 0 -> 0.4:

| | room open floor (1 m+ from walls) at half the room's peak | room open floor > 0.3 | floor mean | white floor | time |
|---|---|---|---|---|---|
| room_spread 0 | 49% | 35% | 0.228 | 5.9% | 0.3 s |
| room_spread 0.4 | 60% | 52% | 0.273 | 6.6% | 0.4 s |

- Renders compared at 0, 0.3, 0.4, 0.5 and 0.6 on Swiss plans (`runs/circ_entrance/spread.py`); 0.4
  chosen by eye, adjustable in the workbench. Halls and doorways are unchanged.
- The value is no longer strictly the share through a fixed 3'-0" gate in open rooms: there it is the
  share through a gate as wide as the lane. Saturation (0.3) is unchanged.
- A test checks that with room_spread the traffic covers more of a room's open floor at no loss of
  peak brightness.

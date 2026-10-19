# 0022 Doorway clearance removed

Status: accepted (2026-10-19). Supersedes 0007 and 0014 (door threshold / doorway clearance).

## Context
The author wants entourage at room entrances and doorways: a figure at a door reads well in a drawing.
Doorway clearance (`threshold`) was the one layer that pushed figures away from them. Measured on
33 plans (`runs/layer_review/overlap.py`, body-fit floor, 2" grid):
- it changed only 11% of the floor (share below 0.9), and that 11% was the doorways;
- its value within 2'-0" of a room door was 0.47 of its floor mean (0.37 at the entrance), while
  Circulation flow reads 1.26 there (1.32 at the entrance): every route passes through a door.

## Decision
- The layer is removed (`field/layers/threshold.py`, its yaml block and tests). Doors stay in the plan
  model; ingested swings (`Opening.swing`, ADR 0014) are kept for later use but read by no layer.
- Probe profiles in the tests gate on Wall clearance instead.

## Consequences
- Doorways are now as likely as the layers shown make them; with Circulation in the selection, more likely
  than average floor.
- Nothing keeps a figure out of the door gap itself: Wall clearance keeps the centre of a 32" door
  white by design (`door_saturation`). If annotations show figures should stand beside a door rather than
  in it, a doorway attractor (bright band just inside each door, dark in the gap) is the replacement.

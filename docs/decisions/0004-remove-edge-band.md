# 0004 Remove the edge band layer

Status: accepted (2026-10-18). Amends 0002 and 0003.

## Context
The edge band scored distance to the nearest wall with a fixed trapezoid (high 1'-5 3/4" to
3'-11 1/4" from a wall, zero beyond 7'-2 5/8"). Reviewed in the workbench it did not measure
what its rationale claimed (Gehl's edge effect):
- any space narrower than about 8' was "all edge", so corridors, closets and baths scored as
  prime lingering spots;
- every boundary counted the same (walls, windows, door-lined walls);
- it was a fixed ramp on the same wall-distance map as clearance and turning space, so it added
  little independent information.

## Decision
- Delete `layers/edge.py`, its `layers.yaml` block and `Context.edt_wall` (no other user).
- Remove `edge` from the profiles that used it (standing_conversing 0.5, waiting 0.8,
  wheelchair 0.2); their remaining weights are unchanged and still priors.

## Consequences
- Five layers remain: clearance, circulation, exterior, threshold, turning.
- Stationary profiles no longer prefer the perimeter. If an edge preference returns, it should
  be a measurement that knows room width and boundary type, recorded in a new ADR.

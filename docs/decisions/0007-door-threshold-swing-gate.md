# 0007 Door threshold: swing zones, wall-bounded, used as a gate

Status: accepted (2026-10-18); layer removed by 0022. Amends 0002. Zone shape superseded by 0014 (doorway always, swing only
where the plan records it; the symmetric semicircles are gone).

## Context
The door threshold layer was a disc around every door gap (radius 0.8 x door width, at least
2'-4 3/8"), blurred, and used with a negative weight as a penalty. Reviewed on the 50 Swiss plans:
- **Reversed polarity**: it was the only layer where white meant bad, so in the workbench doors
  looked like the best places to stand.
- **It bled through walls**: discs were rasterised from geometry, not floor. 189.5 m2 of zone
  over the 50 plans (about 3.8 m2 per plan) fell in rooms the door does not open into.
- **Doors of other units counted**: 14 Swiss doors that touch no room (neighbouring units'
  stair-hall doors) cast zones.
- **The shape did not match a door**: a disc reaches as far along the wall beside the jambs as
  in front of the door, though nothing sweeps there, and it ignored the body's size.

## Decision
- **Polarity**: 1 = clear of every door, 0 = a standing body here would block a doorway or a
  door swing. White = fine, as in every other layer.
- **Zone = the gap plus a semicircle on each side of the wall**, centred on the opening, radius
  one door width. Every door is taken as a single swing door (double doors are not expected at
  this stage); the swing side is not encoded (Swiss Dwellings, IFC ingestion) and a door can
  open either way, so both sides are kept clear. The exact envelope of both hinge options would
  be two overlapping quarter circles per side; the semicircle was chosen as the clearer, more
  conventional reading (2026-10-18 review). It reaches half a door width past each jamb along
  the wall, where no leaf sweeps, and falls about 4" short of the open leaf's tip in front of
  the hinge, which the body radius covers.
- **Body-aware**: the value is 0 within one body radius of the zone (the body overlaps it) and
  returns to 1 over `fade` = 1'-0".
- **Wall-bounded**: per door, only floor connected to the door gap through free cells inside
  the zone is kept, so a swing never reaches a room behind a wall.
- **Doors that touch no room have no zone** (`Context.door_status`, ADR 0006).
- **Composition**: profiles use the layer as a `gate` (suitability x threshold) instead of a
  negative weight: standing_conversing (was -0.8), waiting (-1.0), wheelchair_user (-1.0). With
  the new polarity a gate expresses "nowhere in a doorway" directly; the -0.8 vs -1.0 difference
  is dropped (both removed nearly all suitability in the zone).
- Parameters `radius_factor`, `min_width`, `blur` replaced by `fade`. Role: constraint.

## Consequences
- No zone crosses a wall (by construction; tested). Zone outside a door's own rooms is
  open-plan floor with no wall between, which is correct.
- Floor inside a door zone (value < 0.5): median 34% of each Swiss plan (old disc layer: 25%;
  quarter-circle envelope: 28%). Apartments have many doors; `fade` is the main control.
- Sliding doors are over-protected until ingestion records the IFC operation type and swing;
  then the zone can use only the real swing.

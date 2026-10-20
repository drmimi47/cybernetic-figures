# 0005 Entrances, open aprons and the clearance layer

Status: accepted (2026-10-18). Amends 0002. Clearance margin amended by 0011. The clearance layer is removed by 0034; entrances and aprons stay.

## Context
The clearance layer was reviewed in the workbench on furniture-free plans. Three problems:
- **The entrance read as a wall.** Distances were measured to anything that was not floor,
  including the undrawn ground (stair hall, corridor, street) beyond the entrance door. The door
  gap and the floor just inside it were black: the plan looked sealed where a person enters it.
- **Hairline slivers between rooms acted as walls.** Swiss Dwellings room polygons that should
  touch often miss each other by millimetres with no wall between them. Cells in those slivers
  were obstacles: clearance dipped along open room boundaries, and the reachability mask split
  apartments into pieces (measured with the apron below but before closing the slivers: on 10
  of 50 plans under half of the floor was reachable from the entrance; on 4, under 10%).
- **The body radius was a rough guess**: 0.25 m (9 7/8"), "half a typical shoulder breadth".

The `exterior` flag was not a reliable entrance signal either: Swiss Dwellings flags
ENTRANCE_DOOR on stair-hall doors of other units that touch no space in the plan, and synthetic
plans have unflagged doors that open into unmodelled rooms.

## Decision
- **Entrances are detected from geometry** (`field/entrances.py`): a door with plan floor on one
  side and nothing drawn on the other. Each side is probed with a 1'-0" deep strip; the door is
  an entrance when the floor share of its two strips differs by at least 0.5. Every level with a
  door gets at least one: if none is clearly one-sided, one is inferred (flagged exterior door
  first, then the most one-sided, then the one nearest the plan outline) and a warning is shown.
- **The ground in front of an entrance is an open apron** (door width x 5'-0", the ADA 404.2.4
  maneuvering depth, minus anything drawn). `Context.edt_free` treats it as free space, so
  distances across the doorway are limited by the jambs, not by the edge of the drawing.
  The apron is not floor: no layer is drawn there and no figure is placed there.
- **Reachability** (`floor_mask`) starts from the detected entrances instead of flagged doors.
- **`walkable_region` closes gaps up to 4"** (buffer +2" then -2") between spaces and door gaps.
  Walls are subtracted afterwards (thin ones keep their one-cell core), so this never opens a wall.
- **Body radius = 9 1/4" (0.235 m)**: half the 50th-percentile adult male shoulder (bideltoid)
  breadth, 470 mm = 1'-6 1/2" (US men 19-65, Pheasant & Haslegrave, *Bodyspace*). No clothing
  allowance (anthropometric tables commonly add about 10 mm for indoor clothing). One constant, `compose.ADULT_BODY_RADIUS`,
  used by the workbench default, seat profiles' walking radius and the standing profiles in
  `profiles.yaml`. The wheelchair profile keeps its own radius.

## Consequences
- On all 57 fixtures (50 Swiss, 7 synthetic) exactly the expected entrances are found, none
  inferred; the clearance in every entrance gap is above 0 (0.23-0.9 on the Swiss plans, mostly 0.3-0.45; the 0.9 is a 5'-1" door).
- Floor reachable from the entrance is 100% on 49 of the 50 Swiss plans; on the 50th
  (`swiss_5fd3777ee3`, 94%) a WC behind a narrow door is correctly unreachable at this body size.
- The workbench marks each entrance with a heavier door outline and an inward arrow.
- Circulation still weights doors by the `exterior` flag; switching it to detected entrances
  belongs with the circulation review.

## Amendment (2026-10-18): doorways have a smaller comfort margin
In the workbench every doorway read as a tight squeeze: the 2'-0" comfort margin applied to the
jambs as to any wall, so a 0.9 m door was dark grey (about 0.35) along its centre line. A door
is made to be passed close to its jambs. The margin is now `door_saturation` = 6" in the gap of
every door that opens onto a room, widening back to `saturation` over `door_reach` = 2'-0" from
the gap. 6" lets a 32" clear door (ADA 404.2.3) read white at its centre for the 9 1/4" body
radius. The black band (the body would overlap a jamb) is unchanged.
Swiss plans: in 72% of the 389 usable door gaps the centre line is now white (median 1.0; 10th
percentile 0.69, the narrowest doors still read grey).

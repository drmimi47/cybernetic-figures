# 0152 The nurse station example: one field, and the drawing revised on screen

Status: proposed (2026-11-11). Supersedes 0151's demo steps, its narrowed field and its seen-late analysis;
keeps its routes (`POST /api/walk`, simplified), its sight-reads-geometry rule (`server._vision_ctx`) and its
sight check's staged display. Amends 0115. The layers, Populate and the Umwelt reports are unchanged.

## Context
0151's two steps asked three questions at once (what a patient with a narrowed field sees late, who sees those
spots, where a post should be), drew a slider, numbered red marks and a metrics panel, and answered the design
question by moving a figure, not by changing the design. On a live audience the plain question reads better:
can the nurse station see its patients coming out of their rooms? And "perception feeds back into the design"
should be shown as the drawing changing, not only a figure moving.

## Decision
- **Step 11, *EXAMPLE: Can the nurse station see its patients?***: the same scene (0151: the ward populated,
  the crowd in the close-up taken out and the rest faded, a patient at room N06's door, the nurse at Nurse
  station B's desk, a visitor in Cross corridor 1), framed x 27-50, y 5-28. The nurse's field of view is the one
  field shown; the patient's routes to the three designer goals (0015: what-ifs, not intent; no longer named on
  the plan) are drawn alike, grey and dotted; a ghost (body and heading only) walks the Day room route. Two
  plain sentences on the card. The visitor stays: standing at the cross corridor's mouth it does not clutter.
- **Step 12, *Perception feeds back into the design***: the plan drawing changes on screen. The wall between
  Cross corridor 1 and Nurse station B (x 40.4, y 15-21.6) comes out, and the station's straight desk becomes an
  L, its leg running south from the west end to y 16.5 (0.7 m wide). First the change is marked on the plan as
  it was (the wall and the desk in the change colour, pulsing); then made: the wall fades from black to a
  dashed outline, the old desk fades, the L is drawn in stroke by stroke and stays in the change colour, the
  nurse's field is cast in the new drawing. The nurse is dragged to the L's inside corner (42.6, 19.25) and
  turned 60 deg on the gumball's ring to face the cross corridor and the patients' doors; the walk plays again,
  now in her sight. Measured (vision model, eyes 1.56 m): from the desk the nurse's field takes in ~10% of the
  routes and none of the cross corridor; from the L's corner ~51% of the routes (90% of the one to the station,
  44% of the Day room's; the Visitor WC's stays unseen) and ~65% of the cross corridor.
- **The revision is a plan variant**: `synthetic/specs.py` `hospital_ward(open_station=True)` (registered as
  `hospital_ward_open`, `fixtures/synthetic/hospital_ward_open.ifc`, served beside the ward). The wall is split
  where the Day room's side ends, so the separator between the station and the Day room keeps the rooms
  distinct. `FurnitureSpec.outline` gives a piece of furniture a polygon of its own (the L).
- **`GET /api/changes?base=&revised=`**: the walls taken out and added (plan geometry, GeoJSON) and the
  furniture taken out and added between two plans, a shapely difference above 0.01 m2; it drives the marking.
- **The revision is the drawing and the sight only** (`web/src/revision.ts`, `RevisionLayer`): the plan open
  keeps its layers, Populate and arrangement; the drawing, the walkable floor, the routes, the views and the
  reports are the revision's once it is made. Computing the revision's layers (~30 s on the ward) for a step
  that never shows them was not worth it. Back from step 12 (or any jump) puts the drawing as it was
  (`DemoApp.revise(null)`), the nurse back at the desk.
- **Fetched ahead** (`preload.ts`), after the hospital's layers: the ward's walk and the nurse's view at the
  desk, then the revision's drawing, its changes, its walk and the view at the desk in it. All are in ~3.4 s
  after the hospital's layers on a cold server. The view from the L's corner is cast live (~20 ms) where the
  drag lets go.
- **Removed**: the narrowed field (`vision.narrowed`, `vision.sees`, the slider, `field` on `/api/view` and
  `/api/walk`), the seen-late analysis (hazards, leads, protruding corners, `first_seen`), the walk's tunables
  for them (Field remaining, Gaze lowered, Walking speed, Reaction time, Near the route), `WalkPanel` (no
  metrics panel replaces it), the goals' names on the plan, the red and numbered marks, and the equipment
  trolley 0151 added to the ward (it was there only to be seen late). `field/walk.yaml` keeps Faces ahead,
  Route clearance and (advanced) Smoothing and Sample step.

## Consequences
- Step timings measured in Chrome on a second workbench (warm server, mock render provider): step 11 12-20 s
  (12 s from step 12's Back; 20 s played on from Umwelt, the scene staged), step 12 19.4 s; `ms` 16000 and
  19500. The cursor's part totals ~169 s by the steps' `ms` (test budget 180 s); under five minutes with the
  cards talked over.
- The plan menu still names the ward while the revision is shown (the revision is not a plan opened).

## Information lost
The revision has no layers of its own; the nurse's "sees the patient's way" is her field of view on the floor,
not attention; the routes are the shortest walks where the body fits, not anyone's choice.

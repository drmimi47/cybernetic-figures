# 0151 Sight along a walk: what a figure sees too late, and who sees it

Status: superseded in part by 0152 (2026-11-11): the demo steps, the narrowed field, the seen-late analysis,
the walk panel and the trolley are gone; the routes, `/api/walk` and the sight-reads-geometry rule stay.
Was: proposed (2026-11-11). Adds a Sense measure of a walk (`sense/walk.py`, `field/walk.yaml`, `POST
/api/walk`) and two live-demo steps after Umwelt (amends 0115). The layers, Populate and the Umwelt reports are
unchanged; Populate's rule (0021, 0047) and the field's mean (0026, 0045) are untouched.

## Context
Umwelt (0087, 0089) reports what a figure perceives from where it stands. The colloquium asks the next
question an architect asks of a perception model: does it change a design? A figure whose field of view is
narrowed (peripheral loss, as in advanced glaucoma) walking a corridor is the plainest case: obstacles beside
the route enter its field late, and whether anyone else can see the spots where that happens depends on where
a staff post is. Both are plan geometry plus the vision model already in `field/vision.py`; neither needs any
activity inference (0015): the designer names the destinations, as what-if routes, not as anyone's intent.

## Decision
- **The walk** (`sense/walk.py`, documented with its sources and its information lost): each designer goal's
  route is the shortest walk where the body fits (Path Activity's fast marching, `travel_cost` / `trace`, slowed
  near obstacles to keep `clearance` where there is room, then smoothed). Along the walked one the walker's own
  field (the eight-meridian isopter, every reach scaled to `field`: `vision.narrowed`) is cast every `step` m,
  its line of sight aimed `ahead` m along the route and lowered `pitch`. Obstacle points within `near` of the
  route (furniture corners, the walls' protruding corners, the other figures' bodies) are **seen late** when the
  field first takes them in less than `speed` x `reaction` m before the route passes them (or never). The same
  walk with the whole field says which are late only because of the loss. `vision.sees` (in the field, a clear
  2D line, not hidden by a body) is the one new test; nothing in the vision model changed.
- **Tunables** in `field/walk.yaml` (tests enforce yaml == params), each with a plain label: Field remaining
  0.2, Gaze lowered 30 deg (Patla 1997; Marigold & Patla 2007), Looks ahead 1.0 m (Grasso et al. 1998), Walking
  speed 0.8 m/s (Studenski et al. 2011), Reaction time 1.5 s (Patla 1997), Near the route 1.0 m, Route clearance
  0.15 m, and (advanced) Smoothing 0.8 m, Sample step 0.25 m. Field remaining is an assumption, labelled
  "simulated, not clinical" wherever it is shown.
- **`POST /api/walk`** {plan, grid, walker (x, y, radius, eye height), goals, walked, others (x, y, radius,
  height), field}: the routes, the walk (samples, the narrowed field's floor at each, the obstacle points with
  their leads) and the params; kept by request (`WALKS_KEPT` = 16), so the same scene asked again is answered at
  once. ~2 s on the hospital ward. `/api/view` takes an optional `field` share too (a narrowed cone, live).
- **Sight reads geometry only, never the grid**, so `/api/view`, `/api/reports` and `/api/walk` cast it in any
  context of the plan already built (`server._vision_ctx`: the one last used, else the default grid). The
  hospital's layers are on its 4" grid (0130); building its 1" context for sight alone took seconds for nothing.
- **On the plan** (`WalkLayer`, `WalkPanel` in Umwelt's panel, `sense/walk.ts`): a sight check names a walker,
  a watcher and the seeds in focus (the rest of the crowd faded to 25% and not sensed). It shows in stages: the
  walker's field narrowed (a slider, 5% steps, its cone narrowing live); the routes, dotted and named at their
  ends; a ghost walking the walked route with its narrowed field, each obstacle point marked as it passes (red
  dot: late only for the loss; red ring: late with the whole field too; grey: seen in time), the late ones
  numbered in the order reached and named in the panel with both leads; then the watcher's field, the route's
  samples it sees in blue, the rest grey, and a strong pulsing ring where the walker would be, reaching a late
  point, out of the watcher's sight. Moving or turning the watcher recomputes its view live; moving any figure
  in focus asks for the walk again (300 ms after the last change; the last answer stays, "computing..." shown).
  For now only the demo sets a check up (`DemoApp.setSight`); a control for it in the workbench is left for later.
- **The hospital spec gains an equipment trolley** (`synthetic/specs.py`: a 0.5 x 0.9 m cabinet, 1.0 m high,
  against Cross corridor 1's east wall near the north corridor), an obstacle a ward corridor really has.
- **Two demo steps** before the last card (amends 0115): *EXAMPLE: What this figure can't see* (~21-25 s) and
  *Perception feeds back into the design* (~11-14 s). The first opens the hospital populated (its Generate
  waited on only until placed), clears the crowd in the close-up and places three perceptants by hand (0119):
  an elderly patient walking out of room N06, a nurse at Nurse station B's desk, a visitor just inside Cross
  corridor 1; frames x 29-51, y 5-28; slides the patient's field 100% -> 20%; shows routes to the Visitor WC,
  Nurse station B and the Day room; walks the Day room route; then the nurse's view (0% of the route; both late
  spots out of it). The second drags the nurse round the desk to the junction of the north corridor and the
  cross corridor and turns it on the gumball's ring to face down the corridor: 74% of the route in its sight,
  no late spot out of it. Both walks (nurse at the desk, at the post) are fetched ahead after the hospital's
  layers (`preload.ts`), with the request the workbench makes (each figure's posed eye height), and kept on
  the server too.

## Finding: why 20%, not 35%
In this scene, with the gaze along the route ahead, a field narrowed to 35% sees nothing late that the whole
field sees in time: the two late points appear only at 25% or less (the Visitor WC door jamb; at 20% also the
visitor standing in the cross corridor, seen 2.0 m before with the whole field and not at all with 20%). The
trolley and the Day room's corners are seen in time at every share tried. The yaml default and the demo use
20%, and the card says the loss is simulated. This is a property of the model (a gaze kept on the route, the
isopter scaled uniformly), stated rather than tuned away.

## Also changed
- `Viewport`: a press and release dispatched in one task (the demo's `clickAt` on empty floor) left the
  selection box the press set, which then took every later drag on the plan (a replayed drag did nothing). The
  release now lets a box press go even when this render has no box yet.
- The demo test's budget: 13 steps, the cursor's part under 180 s (was 12 and 150 s). Measured in Chrome on a
  second workbench, clicking Next as each step finished: the cursor's part was 155 s in all with the server
  warm (204 s on a first run after the server started, the hospital's 100 figures taking 57 s of it), the new
  steps 25 s and 11-14 s; both runs include ~19 s of a Render step that timed out on the mock image provider.
  Under five minutes with the cards talked over. The Umwelt step's pauses trimmed by 2 s (hovers 0.8 s, pauses
  1.5 s and 1.7 s).

## Information lost
The walker keeps its eyes on the route ahead and never glances aside; walks at one pace; obstacle points are a
few points, not whole surfaces; what the eyes see over does not hide a point behind it; the other figures stand
still; a real field loss is patchy and differs eye to eye, not a uniform scaling of the isopter. The watcher's
"sees the route" is its field of view on the floor, not attention.

# 0086 The field of view, cast in 3D from the posed head

Status: proposed (2026-10-26). Replaces the field's computation in 0060: `POST /api/sight` and the browser's
2D ray march (`fov.ts` `castField`) are removed. The chip, the colours and what the plan draws stay. First
of two rounds toward the Sense step (0087), whose reports are cast from the same views. Amended by 0088:
the part both eyes see is the two eyes' overlap (an ellipse narrowing to 60° each side), the figure's
own body hides what lies below and behind its eyes (so the footprint stays a wedge when looking down),
and the viewer's shell is drawn by the cast's rules, 0.6 m out, in the participant's colour. Superseded
in its computation by 0089: the sight volume and the ray march are replaced by exact visibility in the
plan with a declared extrusion (walls all the way up, no ceiling); the posed head's frame, the visual
field, `/api/view` and the viewer stay.

## Context
The author wants a step after Populate, Sense, where each mannequin reports what it experiences from where
it stands. Those reports rest on what each figure can see, and 0060's field could not tell:
- **It kept the head's turn only.** `planFigure.ts` reduced the posed gaze to a bearing
  (`atan2(gaze.x, gaze.z)`). A figure nodded down at the floor, or looking up, still got a level arc, and
  no up vector was kept, so a tilted head looked like a level one.
- **It was 2D at one eye height.** A sight mask said, per cell, whether eyes at that height see across. A
  window head, a door's head and the ceiling never stopped sight, since nothing above the eye was modelled.

The author asked for accuracy first, and for features that grow in small finished steps.

## Decision
- **The posed head's full frame.** `head.ts` stores the head's top (`userData.up`) next to its gaze;
  `eyesOf` returns the eyes, the line of sight and the top in world space. `planFigure.ts`'s `figureEyes`
  poses a cached mannequin and reads them, without drawing. `sense/gaze.ts` turns them to the seed's
  facing and sets them on its centre: the one place a figure's frame becomes the plan's.
- **The sight volume** (`field/volume.py`): per grid cell, up to two solid height intervals and a kind.
  - Walls: solid to their height; lower than the ceiling, a low wall seen over.
  - Windows: solid below the sill and above the head, the glass clear.
  - Doors: open, solid above the head.
  - Obstacles: solid to their height. Undrawn holes inside the plan (voids): solid.
  - Outside: the open air around the plan; a ray reaching it is a view out.
  - The ceiling is flat at the tallest wall height (2.7 m on the synthetic plans, 2.6 m on the Swiss), or
    `ceiling` when no wall has one.
- **The visual field** (`field/vision.py`, tunables in `field/sense.yaml` under `vision`, tests enforce
  yaml == params): Panero and Zelnik's, as 0060's. Both eyes see 60° each side of the line of sight, one
  eye out to 100°; it reaches 50° above and 70° below. Its edge is an ellipse in those angles. Rays every
  2° each way, in the head's own frame, so turn, nod and tilt all count. Each ray carries a solid-angle
  weight (cos of its elevation) for the reports' shares.
- **The cast**: each ray is marched at half a cell to 12 m. It ends on something solid, the floor, the
  ceiling, or the open air. As in 0060, eyes starting inside something (over a wall) may leave it within
  0.3 m.
- **`POST /api/view`** `{plan_id, viewers: [{id, eye, forward, up}]}` returns per viewer:
  - `outline`: the plan footprint its sight lines cross seen from above. For each bearing (2° bins centred
    on the line of sight), it reaches as far as any ray at that bearing does. A field that does not surround
    the eye is a wedge from the eye, opened behind it at the longest run of empty bearings. Looking down far
    enough, the field takes in the floor round the feet and the footprint closes round the eye.
  - `binocular`: the same for the part both eyes see.
  - `gaze`: where the line of sight ends, and what ends it.
  - `/api/meta` gives the field's angles (`vision`), which the viewer's cone is drawn from.
- **The plan** (Display > FOV, unchanged chip): App works out each participant's eyes (`useEyes`).
  PeopleLayer builds the viewers where the seeds stand (a seed being dragged too) and draws the views
  (`sense/views.ts` `useViews`). Frames are rounded to 1 cm and 0.01 per direction component to be cached,
  so only seeds moved, turned or re-posed are cast again. A request waits 150 ms after the last change, a
  newer one cancels it, and a seed being cast again keeps its last view meanwhile. Every participant shown
  has a view, its figure drawn yet or not.
- **The viewer**: a **Show view** checkbox (on by default, kept for the page like Show camera) draws the
  field from the eyes (`viewCone.ts`). It is a shell 0.45 m out, faint where one eye sees and stronger where
  both do, with its rim, eight ribs and the line of sight. It is set on the head's frame each time the
  figure is drawn, so it follows posing live.

Information lost, recorded in `volume.py`:
- The plan has no ceiling or roof, so the ceiling is taken as flat and as high as the tallest wall
  (balconies get one too).
- Door leaves are not modelled (every door open), and glass is clear, without frames or tints.
- A window's sill and head apply along its whole width.
- Furniture is left out, as the layers leave it out (the workbench serves furniture-free plans).
- Other people do not block sight.

Checked:
- Tests (`test_vision.py`, `test_api.py`), on the synthetic plans' known geometry:
  - a level gaze meets the facing wall 1.9 m away;
  - from 1.6 m eyes, a gaze 45° down meets the floor 1.6 m ahead, and one 30° up meets the 2.7 m ceiling;
  - at a window, 1.6 m eyes see out, 0.7 m eyes meet the wall below the 0.9 m sill, and a look 30° up meets
    the wall above its 2.1 m head;
  - lower eyes see out no more than higher ones;
  - standing eyes see over a 1.1 m half wall that 1.0 m eyes meet 1.45 m away;
  - tilted 90°, the field's narrower vertical reach lies across the plan;
  - level rays agree with 0060's 2D sight mask (Exterior Visibility's rules) on at least 95% of rays;
  - looking down 60°, the line of sight meets the floor where trigonometry puts it, and the footprint
    closes round the feet.
- Timing: a cast is ~31 ms on a synthetic room (4,695 rays) and ~11 ms per viewer on a Swiss plan once its
  volume is built (5 viewers, 53 ms).
- In the browser, with five adults on a Swiss plan:
  - every participant got a view;
  - posing seed 0's head changed its footprint. A 40° nod shortened the line of sight from 1.70 m to
    1.21 m, and the footprint closed round the eye (180 points, no wedge). A 60° turn lengthened it to
    2.42 m, and a 40° tilt reshaped the binocular part;
  - the viewer's shell turned and nodded with the head;
  - the console showed no errors.
  - The poses were set by script: in the background test tab, Chrome throttles the frames a gumball drag
    needs.

## Consequences
- The plan's field now answers what the head is doing: looking down shows the floor near the feet, looking
  up stops at the ceiling, and a window shows out only between its sill and head, at the figure's own eye
  height.
- A field is a server round trip (~150 ms debounce plus ~11 ms per figure). Dragging a seed redraws its
  field when the drag pauses, not every frame as 0060's did.
- Exterior Visibility keeps its own 2D sight mask (`sight.sight_mask`); the two agree at eye level.
- The Sense step (0087) reads the same casts for its measures.

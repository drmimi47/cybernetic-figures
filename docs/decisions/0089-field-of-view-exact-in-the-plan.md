# 0089 The field of view, exact in the plan, with a declared extrusion

Status: proposed (2026-10-26; the plan's field amended 2026-10-27 to the floor seen, below). Replaces how
0086 computes the field: the sight volume (`field/volume.py`) and the 3D ray march are removed. The visual
field (0086, 0088), the viewer's shell and the Sense step (0087) stay; 0087's measures are re-scoped to what
a plan supports.

## Context
The author looked at the fields of view on the plan and found them fuzzy, without a clear edge. They also
asked whether 0086's method would scale to complicated plans with many mannequins. Its field was sampled
twice:
- rays every 2° were marched through a 5 cm grid;
- the plan's outline took one point per 2° bearing.

So a wall seen at an angle became a sawtooth and corners threw spikes. Each figure cost ~11 ms, and the
cost grew with the grid and the range.

The drawings this project ingests are architectural floor plans or sections, never a reflected ceiling plan
or a 3D model. The author settled what the plan is:
- a top-down view of a 3D world, not a cut at 1.2 m;
- the mannequins are whole figures standing in it;
- the walls are taken to go all the way up, with windows, doors and gaps where the drawing has them.

The mannequins' analysis has to be accurate within those bounds, and say nothing the drawing cannot support.
Sections were discussed and set aside: floor plans only for now.

## Decision
- **Exact visibility in the plan's own plane** (`field/vision.py`, `_cast`).
  - Rays go from the eyes toward every wall corner they may see and just either side of it (1e-5 rad), plus
    one every `step` (0.5°).
  - Each edge is tried only against the rays within the angle it spans.
  - The field's edges along walls and its shadow edges from corners are the plan's own lines: no grid.
  - A corner no further than what stops the neighbouring rays is in sight. One further is tried with a ray
    of its own: it is behind a wall, or it is a room's own inner corner, which the neighbouring rays meet
    short of. (Skipping all of these, as first done, cut every room corner off by 0.5°.)
- **A declared extrusion** (`occluders`, cached per what the eyes see over and through):
  - walls go up all the way; a wall the source gives a height lower than the eyes is seen over;
  - a window is seen through when the eyes are between its sill and its head; a sill or head the source
    does not give lets the eyes through (the plan's cut passes through the glass);
  - every door stands open, seen through below its head;
  - obstacles at least eye height, or of unknown height, stop sight;
  - undrawn holes inside the plan stop sight (voids);
  - the plan's outline is where sight leaves it (a view out); nothing beyond is drawn;
  - the floor is flat. Nothing above the eyes stops sight but the walls; there is no ceiling, since the plan
    draws none.
  - Gaps narrower than 6 cm between drawn parts are drawing slop, closed.
  - An opening seen through is cut 5 cm past each face of its wall, so no sliver of wall is left in it.
- **The field across the plan**, per bearing:
  - The highest and lowest sight line of the field are found every 3° of elevation and refined to under
    0.002°. Both parts are found in one pass: the whole field and the part both eyes see.
  - The field's side edges are refined by bisection to their exact bearing.
  - **The plan draws where the field lands: the floor it sees** (`footprint`, also `floor`; `binocular`
    the part both eyes see). Along each bearing, that floor lies between where its lowest and its highest
    sight lines meet the floor, in sight of the eyes, less what hides it:
    - Looking up, the lowest line rises: 40° up, the floor starts 2.7 m ahead of 1.56 m eyes; 60° up, it
      starts 8.8 m ahead, past most rooms, and nothing is drawn.
    - Looking down, the highest line falls: 80° down, the floor ends 2.7 m ahead, short of farther walls.
    - Level, the floor starts 0.58 m ahead (70° down), further at the sides.
    - The field's sides take in the horizon at any nod (a point 90° to the side is horizontal whatever the
      pitch), so far floor beside the figure stays in its periphery, faint.
  - **Shadows, exact** (`_shadows`). Anything standing on the floor hides, from eyes above it, the floor
    its own outline sweeps scaled about the eyes from 1 to h / (h − its top):
    - the body (0088's cylinders): the torso's disc to its shoulders' factor, the neck's from there on;
    - walls and obstacles lower than the eyes, and the wall under a window's sill, where they are in
      sight. A convex outline sweeps the hull of its two ends; others add each edge's quadrilateral.
    - The tops of walls in sight (seen over, or drawn under an opening seen through, such as a
      floor-to-ceiling window's) are not floor.
  - It was first drawn as the field seen from above: on to the walls wherever it took in the horizon. The
    author found that wrong looking up at the ceiling (the whole room still filled) and looking down (it
    still reached far walls). That reach stays only for the reports (`View.reach`).
- **The line of sight** is exact: the floor, a wall, the plan's outline or the body.
- **The plan** draws each field's edge as a 1 px line in its colour, as well as the fill.
  - `/api/view` sends each field as polygons with holes (each part's outline, then its holes): the floor
    seen can be several parts, or none, and the body's shadow can be a hole. The plan draws them as SVG
    paths filled even-odd.
  - Outlines drop the corners that move them under a millimetre.
  - Requests wait 50 ms after the last change (was 150 ms).
- **The reports (0087), within what a plan supports.** Shares are of the bearings the field reaches across
  the plan, every `step` ("of its view").
  - View depth: what the line of sight meets and how far: a wall, an obstacle, the edge of an undrawn area,
    the floor, its own body, or outside through a window, a door, over a railing or past the plan's edge.
  - View out: the share of its view that leaves the plan, and through which windows and doors, e.g. "Sees
    outside through 2 windows and a door: 14% of its view".
  - Enclosure: the share of its view that meets a wall within `near` (2 m).
  - Floor seen: the floor seen (an exact area, not grid cells) and its share of its room's floor.
  - Removed: the ceiling and range readings, the binocular median and binocular share, and solid-angle
    weights (the plan has no ceiling, and solid-angle weights spread over heights the plan does not draw).
- `vision`'s tunables lose `range`, `res`, `ceiling` and `start`. `step` is now 0.5°. Floor seen loses
  `spacing`.

Information lost, recorded in `vision.py`:
- heights the source does not give are taken as above;
- the field ends at the plan's outline;
- door leaves, glass and frames are not modelled, and a window's sill and head apply along its whole width;
- the body is two cylinders, not the posed figure; other people do not block sight;
- the floor seen is exact against walls, corners and shadows, but its edges where the field's lines meet the
  floor are drawn every 0.5° of bearing;
- what is seen over hides floor as a prism from the floor to its top (a sill's wall, a low wall, a table);
  the floor seen is flat, at the level's elevation, and the tops of low things are not counted as floor;
- a field whose band at a bearing has two separate parts (a strongly tilted head) is taken from its highest
  and lowest line.

Checked:
- Tests (`test_vision.py`, `test_sense.py`, `test_api.py`), on the synthetic plans' known geometry:
  - a level gaze meets the east wall exactly 1.9 m away;
  - looking 45° down meets the floor exactly 1.6 m ahead; looking 30° up meets the wall where trigonometry
    puts it;
  - 1.6 m eyes see out of the window, 0.7 m eyes meet the wall below its 0.9 m sill;
  - standing eyes see over a 1.1 m half wall that 1.0 m eyes meet 1.45 m away;
  - the footprint lies on the walls' faces and reaches out through the window. Its sides lie at 100°, and
    every outline corner beyond them lies on a wall, on a line from the eye through a corner, or at the eye;
  - a head tilted left or right mirrors the field;
  - level sight agrees with Exterior Visibility's 2D sight mask on at least 95% of bearings;
  - with a body, nothing straight behind its back nor under its chest is seen at nods of 40°, 60° and 80°;
    without one, the field closes round the feet;
  - the floor seen starts exactly where a level field's lowest lines meet it (0.582 m ahead, 1.079 m at
    60°) and runs into the room's corners;
  - looking up 40°, it starts 2.70 m ahead; 60° and 80° up, there is none in a 4 x 5 m room;
  - looking down 80°, it ends 2.70 m ahead, short of the north wall, yet reaches the west wall beside;
  - a 1.1 m half wall hides the floor behind it from 1.75 m eyes to exactly 1.55 x 1.75 / 0.65 m from them;
  - the phrases state their numbers as the workbench rounds them.
- Timing:
  - on Swiss plans, 100 figures each: median 5.5–5.8 ms per figure, p95 under 9 ms, as first drawn; with
    the floor seen and its shadows, median 7.4–8.7 ms, p95 under 12 ms;
  - occluders are built once per plan and eye height, 7–10 ms;
  - 0086 took ~11 ms per figure after a volume build.
- Pitch sweep, `swiss_daa3099146`, 1.56 m eyes (floor seen): 60° up 0 m², 40° up 3.8, 20° up 10.0,
  level 13.9, 20° down 17.1, 40° down 18.5, 60° down 19.3, 80° down 16.1 m².
- In the browser, the floor seen is drawn as paths with holes, follows a nodded head, and the console showed
  no errors.
- In the browser, with five adults on a Swiss plan (as first drawn):
  - each field is drawn with a crisp edge on the walls' faces, and its shadows run from the eyes past door
    jambs;
  - the Sense step lists, for example, "Sees outside through 4 windows and over a railing: 38% of its view";
  - the console showed no errors.
- Drawing slop: on five Swiss plans, no sight line slipped through a gap past the walls near it.

## Consequences
- The field is crisp and exact against the walls, at about half 0086's cost per figure. Its cost no longer
  depends on a grid or a range.
- What the reports say is within what a floor plan draws. A window whose heights the source does not give
  is assumed to let standing eyes through; the ADR and `vision.py` record it.
- Exterior Visibility keeps its own 2D sight mask (`sight.sight_mask`); the two agree at eye level.
- Sections can reuse the same visibility in their own plane later, with depth as the declared extrusion.

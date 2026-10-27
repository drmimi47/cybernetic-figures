# 0088 One field of view in the plan and the viewer

Status: proposed (2026-10-26). Amends 0086 (the field's binocular part, the body, the viewer's shell) and,
through it, the numbers of 0087's reports. The cast, the volume, the API's shape and the plan's drawing
otherwise stay. The cast and the volume are replaced by 0089; the field, the body and the viewer stay.
The field's shape (both ellipses) is replaced by 0090: each eye's measured isopter, the whole field
their union, the part both eyes see their overlap.

## Context
The author asked that the plan's field of view and the viewer's Show view show the same field, and that
the field be realistic to human eyes. 0086 drew them from the same angles, but by different rules:
- **Colour.** The viewer's shell was ink; the plan draws each participant's field in its own colour.
- **The figure's own body.** Neither side knew it. Nodding the head down, the lower part of the field
  pointed back under the chin. The plan's footprint then closed into a ring round the person, as if they
  saw the floor behind their heels. In the viewer, the shell passed through the chest.
- **The part both eyes see.** It was the whole field cut off at 60° each side, as tall at its sides as on
  the line of sight. The two eyes' fields overlap in a region that is tallest on the line of sight and
  narrows toward its sides. The nose and brows cut each eye's field inward, and the overlap ends where they
  do.

## Decision
- **Both eyes: an ellipse.** A ray is seen by both eyes when
  `(az / binocular)² + (el / (up or down))² ≤ 1`. That region is as tall as the whole field on the line of
  sight and narrows to points 60° each side. The whole field (either eye) keeps 0086's ellipse, 100° each
  side, 50° up, 70° down.
- **The body hides what lies below and behind the eyes** (`vision.body_hit`). The body is two vertical
  cylinders on the seed's centre, in shares of the eye height (tunables in `sense.yaml` under `vision`):
  - the torso: `torso` 0.095 in radius (0.15 m for 1.56 m eyes), from the floor up to `shoulders` 0.84
    (1.31 m);
  - the neck: `neck` 0.035 in radius (0.055 m), from there up to the eyes.

  A ray that meets the body ends there (`Hit.BODY`, 5). Its point is left out of the plan's footprint, so
  the footprint stays a wedge from the eyes at every nod. The viewers sent to `/api/view` and
  `/api/reports` carry `body` (the seed's centre, plan x, y); without it, nothing is hidden, as before.
  View depth says "Looks down at its own body 0.2 m away" when the line of sight ends on it.
- **The viewer draws the cast's rules** (`viewCone.ts`):
  - the same two ellipses (the whole field and the part both eyes see) as shells 0.6 m out;
  - each ray cut where the floor, the torso or the neck stops it, by the same cylinder test as
    `vision.py` (`_cylinder`; the body per pixel since the amendment below), recomputed each time the
    figure is drawn;
  - in the participant's field-of-view colour on the plan (`fieldColours`, ink with none). It uses the
    plan's opacities: 0.1 where one eye sees, plus 0.16 where both do, and 0.7 for the lines.
  - It still meets no walls: the viewer has none.

Information lost:
- The body is two cylinders, not the posed figure: a bent back, a turned torso, raised arms and the
  legs are not in it.
- The cylinders stand upright on the seed's centre, which is not exactly under a posed head.
- The nose and brows are folded into the binocular ellipse rather than modelled per eye.

Checked:
- Tests (`test_vision.py`, `test_api.py`):
  - the part both eyes see is the overlap ellipse: full height on the line of sight, none past 60°;
  - looking down 40°, 60° and 80°, the footprint is a wedge with the body and a ring without, and nothing
    straight behind the eyes is seen;
  - a level look has no body hits;
  - through the API, a viewer with a body has a wedge from its eyes and nothing behind its back.
- Backend sweep, `single_room`, 1.56 m eyes: with the body, nods of 0° to 80° all give wedges; without it,
  40° and more gave rings. A level look's field is unchanged.
- In the browser, with five adults on a Swiss plan:
  - the viewer's shell is in seed 0's pink, as its plan field is;
  - the side view shows the shell stopped at the chest when nodding;
  - the top view's footprint is the plan's forward wedge;
  - the plan stays a wedge at nods of 0°, 40° and 70°. Over those nods, the line of sight shortens from
    3.08 m to 1.21 m to 0.24 m (on its own chest);
  - the console showed no errors.

## Consequences
- The plan and the viewer show one field, by one set of rules, in one colour.
- Rays at the far sides can still reach a little behind the shoulders (a person's field does, past 90°
  each side), so a footprint's side edges can sit slightly behind the seed's centre.
- The reports' numbers shift (0087): the binocular shares are of a smaller, realistic region, and a figure
  looking down no longer counts the floor behind its own heels.

## Amended (2026-10-27): the body cut per pixel in the viewer
The author saw the viewer's shell jagged and folded where the body hides it, most of all with the head
nodded and turned; the plan's edge was smooth. The shell is a grid of rays (96 meridians by 18 steps out),
and each ray was pulled in to where it met the torso or neck. Rays either side of the body's silhouette end
far apart (one on the shoulders 0.2 m out, its neighbour 0.6 m out), and the triangles between them stretched
across the gap: a sawtooth edge and folds.
- The shell's rays now stop only at the floor, which has no silhouette, so they follow it smoothly.
- The body is tested for each pixel of the shells and lines drawn (`viewCone.ts` `hideBehindBody`, a
  fragment shader): a pixel whose sight line from the eyes meets the torso or neck before reaching it is not
  drawn. It is the same cylinder test as before and as `vision.py` `_cylinder`, so the field is unchanged;
  the edge of what the body hides is now its silhouette, smooth at any pose.
- The body is no longer drawn as part of the shell (the shell used to lie on the chest when looking down);
  what it hides is a hole in the shell, behind the figure.

- The edge of what the body hides is drawn as the shell's rims are, a line about a pixel wide at their
  opacity (0.7). The shader measures how near each pixel's sight line is to just missing the body (0 on the
  edge, smoothly), and draws the pixels within about a pixel of it. Only the whole field's shell draws it,
  so it is drawn once where the part both eyes see is cut too.
- **Show what blocks the view**, a check box under Show view (off by default, kept for the page as the
  camera's is), shows the two cylinders the field is cut by: the torso up to the shoulders and the neck up to
  the eyes, in the field's colour, faint, with their rims and eight lines up each side. They are drawn
  through the figure they stand in. The neck is left out when the eyes are within its radius, as it then
  hides nothing.

Checked in the browser: nodded 50° and turned 45°, and nodded 70°, turned −60° and tilted 20°, the hole the
body cuts is a smooth curve from every side, with its edge line; the cylinders stand on the body's axis, up
to the shoulders and the eyes; the console showed no errors.

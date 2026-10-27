# 0060 Display > FOV: each posed figure's field of view

Status: accepted (2026-10-20). Adds to 0053-0055 (the figures) and 0059 (the head). Display only: no
layer, Populate or field changes. The field's computation is replaced by 0086: cast in 3D from the posed
head (turn, nod and tilt) by `POST /api/view`; `/api/sight` and the browser's ray march are removed. The
chip, the visual field's angles and the colours stand.

## Context
The author asked for a Display button, FOV, that shows an accurate field of view projected from the face
of each posed figure, and hides it again when switched off.

## Decision
- **Chip.** A Display chip `FOV`, off by default. When it is on, every seed drawn as its mannequin (it
  has a participant type and is shown) gets its field of view, drawn under the figures and walls. Plain
  seeds (dots) have no face or posture, so they get no field, and neither do hidden seeds. Checked on a
  Swiss plan with 8 seeds (2 plain, 1 hidden): 5 fields for 5 mannequins.
- **From the face.** The head (head.ts) keeps where its eyes would be: on its middle line, at half its
  height up from the chin, 1.2 cm behind the face's surface. It also keeps their line of sight, straight
  ahead and level in the standing posture. Both are stored in the head's own frame, so they follow its
  posture. The plan figure (planFigure.ts) reports the eyes from the body centre (forward, left, height)
  and the gaze's turn from the figure's facing.
  - The adult's eyes are 1.565 m up (0.93 of stature) and 6.7 cm ahead of the body centre.
  - Turning the head by ±40° turns the gaze by ±39.8°, and the eyes swing about the neck ball.
- **The field** (fov.ts) is a human visual field, not a camera's. Both eyes see 60° each side of the line
  of sight, and one eye or the other sees out to 100° (after Panero and Zelnik, Human Dimension and
  Interior Space: about 60° binocular and 94-104° monocular). The whole field is drawn faintly, the
  binocular part stronger, and the line of sight as a dashed line.
- **Colours.** Each figure's field is in its own material-ID colour (fully saturated hues spread evenly
  round the wheel, lightness alternating, as in debug view), so overlapping fields read apart. Switching
  the chip on deals a new starting hue, as the other chips deal theirs.
- **Occlusion.** Rays every 0.5° run out to 12 m, to the first cell the eyes cannot see across at their
  height, or to the plan's outline. `POST /api/sight` gives each cell as 0 (stops sight), 1 (seen
  across) or 2 (the open air around the plan, `sight.outside`), by Exterior Visibility's sight rules
  (field/sight.py): walls and solid sills above the eye stop sight; windows, walls below the eye and
  every door (open) pass it. A ray through a window or over a balcony parapet ends where the open air
  begins. At first rays ran on into the open air; the long fans outside the plan were too busy, so the
  author asked for them to end at the outline. Masks are cached for each plan and eye height, rounded to
  5 cm, so figures of one type share one mask.

## Consequences
- Only the head's turn on the plan is used, not its tilt: a head nodded down still shows a level field.
  The vertical field (about 50° up and 70° down) is not drawn.
- Doors are treated as open, as Exterior Visibility treats them. A door closed in reality would cut the
  field.
- The field shows what can be seen inside the plan, not the view out: that is Exterior Visibility's.
- Colours follow the order of the seeds with fields, so adding or removing one can recolour the others.

# 0090 A measured visual field

Status: proposed (2026-10-27). Replaces the field's shape in 0086 and 0088 (an ellipse in angles; the part
both eyes see a narrower ellipse). How the field is cast across the plan (0089), the body, the plan's
drawing and the viewer's shell stay; they draw the new shape.

## Context
The author looked at a level-headed mannequin on the plan and asked why its field stood off its face,
leaving floor in front of it unseen. That floor is below the field's lowest sight line, which is right.
But the ellipse made the gap wider than a person's, most of all to the sides:
- The ellipse (100° each side, 50° up, 70° down) is narrowest in its corners. A real visual field is fullest
  low and to the outside: perimetry measures it reaching about 85° down and toward the ear.
- The part both eyes see was an ellipse narrowing to points 60° each side. The two eyes' fields overlap
  over about 120° across and nearly the whole height, cut by the nose and brows.
- The field's up and down reach (Panero and Zelnik's 50° and 70°) are measured from a standard line of
  sight below the horizon. Perimetry measures them from where the eye looks: 60° and 75°.

The author asked for a more realistic field.

## Decision
- **Each eye's field is its measured isopter** (`vision._isopter`). It is how far the eye sees from the line
  of sight along eight meridians: the textbook extents of a normal Goldmann V4e isopter (Spector, Clinical
  Methods, ch. 116; Harrington, The Visual Fields). The four main ones are the textbook values; the oblique
  ones are read off a normal isopter, rounded:

  | Meridian | Reach (deg) |
  | --- | --- |
  | temporal (toward the ear) | 100 |
  | up, temporal | 75 |
  | up | 60 |
  | up, nasal | 55 |
  | nasal (toward the nose) | 60 |
  | down, nasal | 60 |
  | down | 75 |
  | down, temporal | 85 |

  - Between the meridians it runs smoothly: a closed Catmull-Rom spline, through every measured value
    without overshoot.
  - The left eye's isopter is the right's, mirrored.
- **The whole field is where either eye sees, the part both eyes see where both do.** That gives 100° to
  each side, 60° up and 75° down, fullest low and to the outside (85°). The binocular part is 55–60° all
  round and 75° down.
- A sight line is in the field when its angle from the line of sight is within the reach along its
  meridian, all in the head's frame.
- The eight reaches are the tunables in `sense.yaml`, replacing `binocular`, `monocular`, `up` and `down`.
  `/api/view`'s `field` sends them, and the viewer's shell (`viewCone.ts`) draws the same spline.
- **Speed.** The isopter is tabulated once per parameter set every quarter degree of meridian, as cosines.
  - A sight line's test is then one table lookup: a unit vector is within reach R when its component along
    the line of sight is at least cos R.
  - The index is clamped: a meridian within about 1e-16 of a full turn rounds to a whole one.

Information lost, recorded in `vision.py`:
- the eyes are one point (the 6.5 cm between them is left out);
- the eyes hold still on the line of sight: a person glancing about without turning the head sees more over
  a few moments;
- the isopter is a normal adult's; it does not narrow with age or vary between people.

## Checked
- Tests (`test_vision.py`, `test_api.py`):
  - each eye's field reaches its measured value along all eight meridians;
  - the whole field and the binocular part are the two eyes' union and overlap;
  - the spline falls smoothly between them;
  - a level head sees 100° to each side, both eyes 60°; 60° up and 75° down;
  - a level field's floor starts 1.6 / tan 75° = 0.429 m ahead;
  - looking up 40°, the nearest floor seen is where the rim's lowest line meets it;
  - looking down 85°, the floor straight ahead ends where the line 25° below the horizon meets it;
  - looking ahead, the body hides only floor within its shoulders' shadow;
  - a sight line whose meridian is a hair under a full turn is tested (it overflowed the table before the
    clamp, found in the browser).
- The level field's floor, from 1.56 m eyes:

  | Bearing from the line of sight | Before | Now |
  | --- | --- | --- |
  | straight ahead | 0.57 m | 0.42 m |
  | 45° | 0.81 m | 0.48 m |
  | 60° | 1.08 m | 0.62 m |
  | 80° | 1.73 m | 1.31 m |

- Pitch sweep, `swiss_daa3099146`, 1.56 m eyes, floor seen:

  | Nod | Area (m²) |
  | --- | --- |
  | 60° up | 0.4 |
  | 40° up | 6.5 |
  | 20° up | 11.3 |
  | level | 14.7 |
  | 20° down | 17.3 |
  | 40° down | 18.9 |
  | 60° down | 19.3 |
  | 80° down | 18.2 |

- Timing, on Swiss plans with 100 figures each: median 9.3–10.3 ms per figure, p95 under 13 ms (8 ms with
  the ellipse).
- In the browser:
  - five adults' fields are drawn, starting close to the feet;
  - the viewer's shell has the measured shape, with the binocular part inside it;
  - the console showed no errors.

## Consequences
- The plan and the viewer show the field a person has, as perimetry measures it, not a designer's
  ellipse. The floor seen starts closer to the feet, most of all to the sides.
- More of the field is seen with both eyes, so the plan's stronger part is larger.
- The tunables name what a perimetrist measures, so they can be set from a person's own chart.

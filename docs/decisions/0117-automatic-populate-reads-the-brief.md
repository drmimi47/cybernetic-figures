# 0117 Automatic Populate reads the brief: who, how many, and a pose from what they do

Status: proposed (2026-11-10). Amends 0015 (no walking, standing or sitting treatment of figures) for
posture only, 0096 and 0116 (the brief not read, its Generate a placeholder). The field, the layers and
Populate's sampling are unchanged: placement still reads no activity.

## Context
Automatic Populate (0096) has kept a brief, "the building and the people in it", that nothing read; its
Generate (0116) said so in a toast. The author asked for the demo (0115) to type a brief, click that
Generate, and see the people it names placed and posed as they are described: some walking, some reaching
and so on. Asked how, the author chose a fixed word reader over a language model (works offline, the same
brief always gives the same people) and poses taken from the brief's words.

ADR 0015 recorded the author's direction that figures get no walking, standing or sitting treatment and
are not classified by gesture. Posing from the brief reverses that for posture: the brief's author says
what each person is doing, and the figure shows it. It does not reverse it for placement: where a figure
goes still comes from the layers alone, and no layer, profile or room prior reads an activity.

## Decision
- **The reader** (`web/src/brief.ts`, `readBrief`): the brief is cut into phrases at punctuation and at
  "and", "with", "while". A phrase naming people adds that many (`two parents`, `a young child`, `3
  visitors`, a range `three to five patients` its rounded mean, a plural with no count two; at most 50, 120 since 0131).
  - **Type** from the noun (parent, man, staff, patient… adult; teenager; child, son, daughter, baby… child;
    grandparent, senior… elderly) and the words before it (`elderly man`, `teenage daughter`).
  - **Pose** from the first activity word in the phrase: walking, heading, arriving… *walk*; cooking,
    reaching, washing, tidying… *reach*; reading, texting, writing… *read*; playing, kneeling, crouching…
    *crouch*; talking, chatting, greeting… *talk*; anything else (standing, waiting, none) *stand*. Sitting
    and lying are shown standing, and the toast says why: a furniture-free plan has no seats.
  - **A wheelchair** (`in a wheelchair`, `one of them using a wheelchair`) gives one person the mobility aid
    (0043); they keep the default posture.
  - A phrase naming no one but starting with *one*, *both*, *the other* (`two parents, one cooking and one
    talking on the phone`) gives its activity or aid to the people named just before, in turn.
  - "Family" is not read as people (`a family flat` names no one).
- **Generate** draws as many seeds as people, as Manual Populate's Generate does (the layers' mix at their
  influences, the default tolerance 1.5, the default body, or a wheelchair's with no door passed sideways if
  anyone uses one), then types each seed in order and gives it its pose. A toast says what was read
  ("Read 2 adults, 1 teenager, 1 child, 1 elderly person"), and how many fitted if not all did. The brief
  names no one: a toast asks who comes. The result is an ordinary arrangement: Results, the Seed list, the
  viewer, undo and Umwelt treat it as any other.
- **The poses** (`web/src/mannequin/poses.ts`): fixed joint angles on the type's mannequin, saved as
  mannequin.js postures (0055), so the plan figure, the eyes and Umwelt's reports follow them (a crouching
  child's eyes at 0.71 m) and the viewer poses them further. A pose whose feet leave the floor is lowered
  back onto it. Checked side-on and from above in the browser; mannequin.js's arm swings inward and back past
  a raise of about 80°, so the reach stays below it.
- **The demo** (0115) types a brief naming each person's activity, clicks Automatic Populate's Generate and
  shows the five placed, typed and posed; its separate Roll and casting steps are gone (nine steps). The step
  after it adjusts one by hand (0118).

## Consequences
- The brief now changes the drawing. Its vocabulary is small and literal: a person or activity it does not
  know is left out or stood, never guessed. Words are added to the lists in `brief.ts`, with a test.
- The tests in `web/tests/brief.test.ts` pin the demo's household and each rule.
- Placement is unchanged, so ADR 0015's thesis claim holds where it matters: the field says where a figure
  could be; the brief, written by a person, says what each is doing.

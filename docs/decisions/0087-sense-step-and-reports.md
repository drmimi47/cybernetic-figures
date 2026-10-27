# 0087 The Sense step: each participant reports what it sees

Status: proposed (2026-10-26). Adds a fourth step to the pipeline of 0076, after Populate. Builds on 0086:
the reports are read from the same fields of view cast in 3D. No layer, Populate or field changes.
Amended by 0088: the binocular shares are of the two eyes' overlap, the figure's own body stops sight
(View depth: "Looks down at its own body"), and the floor behind its heels is no longer counted.
Amended by 0089: the measures read the field across the plan; shares are of the bearings it reaches
("of its view"), View out names the windows and doors it passes, and the ceiling, range and binocular
readings are removed (a floor plan draws no ceiling).

## Context
The author asked for a step after Populate in which each mannequin gives feedback on how it experiences
its surroundings from where it stands, for example "mannequin 1 has clear views of the window",
"mannequin 3 feels the walls are cramped". The mannequins do not move yet, so each report is from a fixed
position.

The author also asked for the project to grow in small finished steps, not many half-built features. The
step should set up later measures rather than try to have them all.

The project's rules shape what a report may say:
- It measures plan geometry only (0003).
- It infers no activity, gesture or body type (0015).
- Its tunables live in YAML, with nothing tunable inside the computation.

A phrase such as "feels cramped" is an interpretation. Each phrase therefore comes from a fixed template
and thresholds, and states the number it rests on, so the reader can judge it.

## Decision
- **The step.** Sense follows Populate in the step bar ("each participant reports what it sees from where
  it stands"). Its panel has one tab, Reports.
  - The canvas shows the participants and their fields of view, whether or not Display > FOV is on: the
    reports are about those fields.
  - The step is done when the reports are current.
- **Measures, after the layers** (`sense/`, mirroring `field/layers/`):
  - A measure is a module in `sense/measures/` exporting `MEASURE = MeasureDef(...)`. It has a `Params`
    dataclass documented with `param(...)`, `compute(view, at, params) -> Reading`, and
    `phrase(reading, params) -> str`.
  - `at` is a `Standpoint`: the plan's context and sight volume, the visual field, and the room the eyes are
    in (the PlanModel space containing them).
  - A `Reading` is one number in the measure's unit (m, m², or a share) and the numbers behind it.
  - Each measure has a block in `field/sense.yaml`, next to the visual field's (`vision`). Tests enforce
    yaml == params.
- **The four measures.** Shares are of the field's solid angle (each ray weighted by the cosine of its
  elevation).

  | Measure | Number | Phrases (thresholds) |
  | --- | --- | --- |
  | View depth | the distance along the line of sight, and what ends it; the median over the binocular rays | "Faces a wall 0.3 m ahead" (within `close` 1 m); "A long view: 7.8 m ahead to a wall" (beyond `long` 6 m); "Looks outside", "Looks at the floor", "Looks at the ceiling" |
  | View out | the share of the field that reaches the open air around the plan; the share of the binocular part | "Sees outside: 12% of the view (16% of what both eyes see)"; under `some` (2%): "A glimpse outside"; none: "No view out" |
  | Enclosure | the share of the field that meets a wall or the ceiling within `near` (2 m) | "Enclosed" (at least `enclosed`, 50%), "Partly enclosed", "Open" (at most `open`, 15%) |
  | Floor seen | m² of floor in the field and in sight of the eyes (sampled every 0.1 m), and its share of the viewer's room's floor | "Sees most / part / little of the Kitchen's floor (62%, 9.5 m² of floor in all)" (`most` 75%, `little` 25%) |

  - Floor seen tests each floor sample for being inside the field and in sight of the eyes
    (`vision.sees`), rather than counting where rays land: rays 2° apart land sparsely on far floor.
- **Reports** (`sense/report.py`). `POST /api/reports` takes the viewers of `/api/view` and returns, for each
  viewer:
  - its room and eye height;
  - every measure's reading, in the registry's order;
  - every measure's phrase.

  It also lists the measures' labels, units and summaries.
  - Numbers are rounded to 4 decimals before the phrases are made.
  - Percentages and one-decimal numbers are rounded half up, as the workbench rounds them, so a phrase
    always shows its card's value.
- **The Reports panel** (`ReportsPanel.tsx`), after Parse's Results (0076): Formatted, Markdown or JSON,
  with copy and download as `<plan>.reports.md|json`.
  - One card per participant, titled with its type and number (Adult 3) and tagged in its field of view's
    colour on the plan.
  - Each card shows the room, the phrases, and a row per reading.
  - A click on a card selects its seed on the plan. A seed selected on the plan (or in the Seed list)
    selects its card and scrolls to it.
  - Reports are asked for only while the step is shown, 150 ms after the last change. While new ones are
    on their way, the cards fade and the header says "updating".

Not in this step, kept for later, in this order:
1. People in view and proxemics: who else is in the field, and how near.
2. Being seen by others.
3. Back to a wall (prospect and refuge).
4. A phrase on eye height against sills.
5. Bodies as occluders.
6. Doors open or closed.
7. A first-person snapshot.
8. Wording per participant type.

Checked:
- Tests (`test_sense.py`, `test_api.py`), on the synthetic room (4 × 5 m, a 1.5 m window to the north):
  - facing the window from 1.5 m, the line of sight goes out, and more of the binocular part than of the
    whole field sees out;
  - eyes at 1.0 m see out less than eyes at 1.6 m;
  - 0.3 m from the east wall, facing it, the report reads "Faces a wall 0.3 m ahead", no view out, and
    "Enclosed"; from the middle of the room, enclosure is under half of that;
  - looking down 60°, the line of sight ends on the floor, and the share of the room's floor seen rises
    above the level look's. The room's floor is 3.8 × 4.8 m within 0.5 m²;
  - every phrase states a number, and the numbers match the readings;
  - unknown params raise; `/api/reports` gives one report per viewer and a 422 for a zero vector.
- In the browser, with five adults on three Swiss plans:
  - the Sense step appeared after Populate and gave five cards in about 2 s;
  - every card's phrases matched its table (after fixing a mismatch: Python rounded 0.0949 to 9% where
    the table showed 10%, and 8.25 to 8.2 where it showed 8.3);
  - a click on a card selected its seed, and a seed clicked on the plan selected its card;
  - Markdown and JSON listed the same reports;
  - re-posing a seed with a 45° nod in Populate marked the reports stale on return, then updated them. "Looks
    outside ... 1.8 m ahead" became "Looks at the floor 1.7 m ahead", and the floor seen went from 27%
    (4.2 m²) to 62% (9.5 m²);
  - one seed in a bathroom doorway, looking out, read "Sees little of the Bathroom's floor (0%)", which is
    right: the room is behind its eyes;
  - the console showed no errors.
- Timing: ~45 ms per viewer on the synthetic room (the cast and the floor test).

## Consequences
- Each participant's experience is given as numbers with plain phrases, from the same field of view the
  plan draws. Reading or tuning a phrase means reading its thresholds in `sense.yaml`.
- A new measure is a module and a YAML block (CLAUDE.md, "Add a measure"), as a layer is.
- The room is the space containing the eyes. A seed standing in a doorway may report the room it is
  leaving.
- Reports cost a server round trip per change (~45 ms per participant), and are asked for only in the
  Sense step.

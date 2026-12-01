# 0130 A synthetic hospital ward, served, on a grid coarse enough for its size

Status: proposed (2026-11-10). Amends 0065 (Swiss plans only in the workbench) and 0017 (every plan on a 1"
grid). The layers, their parameters and Populate are unchanged.

## Context
The demo is to show Automatic Populate at a building's scale: about a hundred perceptants on one plan, roomy
enough that they do not crowd, and still adjustable by hand. The largest Swiss flat is 164 m². No public plan
of that scale comes into the pipeline as a PlanModel through an existing ingester with a clear licence, so the
plan is our own, a synthetic spec with ground truth like the other fixtures.

At 1" a plan of a few thousand m² is over four million cells; Path Activity runs one fast march and one flow
accumulation per room, so its cost is rooms × cells.

## Decision
- **`hospital_ward`** (`synthetic/specs.py`, written by `ke fixtures`): a ward floor of 96 x 30 m, 2,707 m² of
  rooms, 71 rooms. A racetrack plan: a lobby at the west end with the entrance (a 2 m double door), admissions
  and a cafe in its corners; two corridors 2.4 m wide; 40 single patient rooms (4.1 x 6 m, a 1.2 m door, a
  window, a bed) along both facades; a windowless core of three blocks between the corridors, crossed by two
  cross corridors: nurse stations, waiting areas and a day room open to their corridor (separators), and
  medication, utility, consult, treatment, staff, store, office, pantry and seminar rooms behind doors. Beds,
  nurse station desks, a reception desk and benches are drawn (the workbench strips furniture).
- **Ground truth**: the core blocks are walls standing free inside the corridors' ring, so `derived_rooms` now
  also takes the outline of a wall group lying inside another's hole as a room boundary. The other fixtures'
  rooms are unchanged.
- **Served**: `PLAN_DIRS` lists `fixtures/synthetic/hospital_ward.ifc` after the Swiss plans (the plan menu,
  largest last). The other synthetic plans stay out of the workbench.
- **Its grid**: the workbench computes a plan on 1" cells unless its floor would then exceed 600k cells; then
  on 2", else 4" (`web/src/gridRes.ts`, from the plan list's area; inches, so the cells nest). Every Swiss plan
  stays at 1" (the largest is ~250k floor cells); the hospital is on 4" (0.1016 m, 309 x 959 cells).
- **Tests**: the ingestion, entrance and validation tests pick the spec up; the field invariants check it on a
  0.25 m grid instead of 0.1 m (~8 s instead of ~50 s), the invariants holding at any resolution.

## Consequences
- Measured on this laptop: ingestion 1.2 s; both layers on the 4" grid ~28 s cold (Path Activity ~23 s,
  Exterior Visibility ~4 s), then kept by the server; Populate of 100 bodies 0.02 s. The demo preloads them
  (0131). At 1" it would have been minutes.
- A hospital's 4" cells resolve doors and corridors (0.9 m and up) to within a cell, enough for placement at
  this scale; gaps of a few inches, which ADR 0017 cared about for furnished flats, are not resolved there.
- Umwelt's fields of view and reports (`/api/view`, `/api/reports`) still build their engine at 1"; opened on
  the hospital, that takes a few seconds once.

# 0131 Demo: a hospital floor populated with a hundred, timed

Status: proposed (2026-11-10). Amends 0115 (the walkthrough, now eleven steps), 0117 (at most 50 people read
from a brief, now 120) and 0119 (the household brought back by later steps).

## Context
After the brief step the demo has shown five people in a flat. The author asked for the same Automatic
Populate on a very large plan with close to a hundred perceptants, to show the scale it works at, and for the
time it takes to be measured, for the step after it (0132).

## Decision
- **The step** "Populate · a hospital floor", right after the brief: the cursor picks `hospital_ward` (0130)
  from the plan menu, types a brief into the brief box and clicks Generate: "A hospital ward at visiting time:
  30 patients walking the corridors, 12 elderly patients resting, 16 nurses reading charts, 8 doctors talking,
  16 visitors waiting, 6 staff cleaning, 6 teenagers chatting and 6 children playing." The reader (0117) reads
  100 people of all four types in all six poses; Generate draws them from the layers (no hand placement). The
  view then zooms toward the lobby (pinches at a plan point) and the cursor sweeps the plan.
- **Timed**: from the Generate click to every figure placed, typed, posed and drawn on the plan, each its own
  mannequin (a figure drawn as another of its type while its own is drawn is marked `data-stand-in`, and not
  counted), checked every 16 ms. Kept for the page and the browser (`demo/timing.ts`).
- **MAX_PEOPLE** 120: a cap still, above the hundred.
- **Preloaded**: when the demo opens, the hospital's layers are fetched after the Swiss plan's layers and
  lines, so the Swiss steps never queue behind its ~28 s.
- **Back to the flat**: `adjust` and `umwelt` already reopen the Swiss plan and Generate the household when it
  is not there; the household's brief is now put back at once (`DemoApp.setBrief`) instead of typed, since the
  hospital's is in the box and those steps are not about the brief.
- `DemoApp` also reports the plan's area and how many arrangements Generate has drawn (to tell a new one from
  the last).

## Consequences
- Measured in Chrome, layers preloaded: the step ~19 s; Generate to all figures drawn 0.85 s on a fresh page
  (0.72-0.80 s on later fresh runs, 0.22 s on a replay with the figures already drawn: 24 type-pose figures at
  most, drawn once). A wheel zoom over the hundred figures renders in ~12 ms a frame; a figure is selected in the
  Seed list, posed in the viewer and moved on the plan as on any plan.
- From the hospital, `adjust` took ~19 s (the flat reopened, the household placed, then its own choreography).
- If the demo is opened on a cold server and run straight through quickly, the hospital step may wait for its
  layers (up to ~45 s cold for both plans); the plan load waits up to 90 s.
- A hidden browser tab throttles the cursor's timers and the figures' drawing; the measurement is meant for the
  tab on screen.

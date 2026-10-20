# 0047 Default tolerance 2, five people, one view

Status: accepted (2026-10-20). Amends 0021 (tolerance default 1) and 0018 (single / all-layers views).

## Context
The author asked for Populate to default to tolerance 2 and 5 people. They also asked to remove the
Single / All layers switch, since the workbench now has one view.

## Decision
- **Tolerance 2** is the default in `seeds.TOLERANCE`, so `/api/populate`, `ke` and the workbench dock
  agree.
  - A spot's chance is max(value, 0.05)², which favours brighter floor more than the proportional 1.
  - Mid grey is a quarter as likely as white, not a half.
  - Black stays possible but rare: 1 / 400 of white, was 1 / 20. In the two-halves test it is drawn 10
    times in 4,000, was 190.
  - Tolerance 1 remains a stepper value away.
- **5 people** is the dock's starting count. The API's own default `count` (10) is unchanged.
- **One view.** The Single / All layers switch and the all-layers sheet (`LayerGrid`) are removed. The
  plan view shows the layers through their eyes and influence sliders (ADR 0045). Clicking a layer's
  name still shows it alone.

## Consequences
- Arrangements at the defaults sit more on bright floor (circulation routes, rooms with a view) than
  before.
- Comparing the layers side by side now means toggling their eyes.

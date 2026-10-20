# 0044 Plain layer settings with steppers

Status: accepted (2026-10-20). Amends 0018 (the workbench's layer panel).

## Context
An expanded layer showed a long summary, a rationale, the module path, and each parameter under its code
name (`room_centering`) with a description beneath and a number box to type into. The author asked for
much shorter descriptions, names that need no description, and − / + controls like the dock's steppers.

## Decision
- **Labels.** `param(...)` takes a required `label` (plain words, no underscores, at most 30 characters;
  `test_layers` checks it) and an optional `advanced`. The workbench shows the label. The code name stays
  the id in `layers.yaml`, the API and the tests, so nothing about tuning changes. `desc` becomes the hover
  text.
  - **Circulation flow:** Entrance traffic, Keep away from walls, Pull through room centres, Path width,
    Widen in open rooms. Advanced: Smallest room counted, Wall avoidance distance, White at, Floor with no
    traffic.
  - **View out:** Eye height, Minimum / Medium / High view angle. Advanced: Smallest opening to outside,
    Window sampling, Sight rays, Floor with no view.
- **One-sentence descriptions.** The layer summary is the panel's whole description (at most 110
  characters, tested). The rationale moves to its hover text. The module path is no longer shown.
- **Steppers.** Each setting is a − value + stepper in the dock's style. The value is clamped to the
  setting's range and snapped to its step. Values show in the units of the plan: lengths in feet and
  inches stepped by whole inches, areas in ft², the "White at" trip share as a percentage, angles in
  degrees, entrance traffic in rooms. Clicks show at once and are sent together 450 ms after the last one,
  so a run of clicks recomputes the layers once. The new value stays on screen until the layers come back.
  Changed settings are bold, with a reset.
- Advanced settings sit behind an "Advanced settings" link in each layer.

## Consequences
- Values can no longer be typed in, only stepped. An exact value goes in `layers.yaml`, which stays the
  tuning surface.

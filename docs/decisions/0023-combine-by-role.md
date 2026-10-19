# 0023 Layers combine by role: fit layers multiply, reasons are averaged, check layers stay alone

Status: superseded by 0026 (no roles: shown layers are averaged alike) (2026-10-19). Amended 0018 (multiply filter) and 0021 (reason-layer base).

## Context
The layer review (2026-10-19, `runs/layer_review/`) found that the multiply filter (ADR 0018) is an AND:
a spot stays bright only where every selected layer agrees. Reason layers pull in different directions
(View out vs Circulation correlation -0.40, View out vs Entrance sightline -0.48), so their product favours
spots that are neither by a window nor on a route. A population is an OR: some people by windows, some on
routes, some at the door. Wheelchair turning space correlated +0.52 with Wall clearance and is a code check
(can a wheelchair turn here), not a reason for a figure to be somewhere.

## Decision
- Every layer declares a role (`LayerDef.role`):
  - **constraint**: whether a body fits (Wall clearance). Multiplied: 0 rules a spot out.
  - **attractor**: a reason for a figure to be there (Circulation flow, View out, Entrance sightline).
    Averaged: one reason is enough for a spot to be bright.
  - **check**: a view of its own (Wheelchair turning space). Never combined, sampled by Populate or used in a
    profile (`/api/populate` 422, `FieldEngine.compute` ValueError); in the workbench, selecting it shows it
    alone, and Populate is disabled while it is shown.
- `compose.combine(layers)` = product of constraints x mean of attractors: `compose()` with equal weights and
  the constraints as gates, unnormalised. The workbench view (`colormap.combineLayers`), the inspector's
  "combined" row and Populate (`placement_field`) all use it, so what is shown is what is sampled.
- **Reason-layer base back to 0** (the `base` param stays). The base lift (ADR 0021) stopped a reason layer
  from vetoing a multiply; averaged reasons cannot veto, and a base only flattens the mean. Clearance x
  mean(Circulation, View out, Entrance sightline), tolerance 1 (`runs/layer_review/base_under_mean.py`,
  median of 25 plans):

  | base | people on the quarter of floor with most reason | on the half with least | spread |
  |---|---|---|---|
  | **0** | **39%** | **32%** | 0.83 |
  | 0.25 | 34% | 37% | 0.86 |
  | 0.5 | 31% | 41% | 0.87 |

  At 0.5 sampling is close to uniform (25% / 50%); at 0 the reasons still steer it.

## Consequences
- With reasons averaged, a selection is never darker than its darkest reason times clearance, so the
  "mostly black" multiply of ADR 0021 cannot recur; single reason layers read black where they have no reason.
- An average of several reasons is smoother than any one of them, so contrast is modest at tolerance 1;
  raise the tolerance to concentrate people on the best floor.
- The mean weights every selected reason equally. Weights (or a per-person choice of reason) come with the
  M4 annotations, in `compose.py`, not as workbench sliders.

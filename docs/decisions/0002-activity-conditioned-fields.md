# 0002 Activity-conditioned, layered raster fields

Status: accepted (2026-10-17); layer set amended by 0003 (affordance, visibility and
working_at_counter removed; entrance view became exterior conditions); exterior conditions
replaced by outlook and arrival in 0013. The activity profiles are removed by 0015; the layered
raster fields stand.

## Context
The deck's heatmap (slides 12-13) is hottest along the door-to-door circulation spine.
That answers "where do people pass", not "where should a figure be drawn". Stationary
occupation concentrates at edges and anchors (edge effect, Gehl; Alexander), seated
figures sit on furniture, and figures should not block doors. Affordance is relational
(Norman, slide 4): suitability depends on the activity.

## Decision
- One field per **activity profile** (walking, standing_conversing, waiting, seated,
  working_at_counter, wheelchair_user) plus evaluation baselines (circulation-only = the
  deck's model, clearance-only, uniform).
- Fields are composed from separately inspectable layers on a 3 7/8" raster:
  clearance, circulation (least-cost door/destination paths), affordance zones, edge band,
  isovist visibility, entrance view, door thresholds (penalty), turning space, room priors.
- `S = mask * prior * max(0, weighted_mean(attractors) - penalties) * prod(gates)`.
  Gates exist so anchor-bound activities cannot leak mass to a weak background term
  (found on the apartment: working_at_counter kitchen mass 33% -> 87% with a gate).
- Deterministic baselines first; weights are priors to be fitted on annotations (M4)
  with an interpretable model before any learned model is considered.

## Consequences
- Every hot cell is explainable (per-layer breakdown) - the basis for the M3 workbench.
- Raster artefacts at 3 7/8" are acceptable: rotation (30 deg) correlation > 0.9 and
  3 7/8" vs 7 7/8" grid correlation > 0.85 are enforced by tests.
- Vector geometry remains canonical in PlanModel; rasters are derived and disposable.

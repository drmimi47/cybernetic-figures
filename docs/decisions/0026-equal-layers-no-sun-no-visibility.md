# 0026 Every layer alike: shown layers are averaged; Sun and Visibility removed

Status: accepted (2026-10-19). Supersedes 0023 (combine by role), the Visibility half of 0024 and the
Sun layer of 0025. Restores Wheelchair turning space (0008) as an ordinary layer. Amended by 0045: Populate samples every layer, weighted by the influence sliders (equal by default); showing a layer is the view only.

## Context
ADR 0023 gave layers roles: Wall clearance a "fit" constraint that multiplied, Wheelchair turning space a
"check" view that was shown alone and never combined or populated, the rest averaged attractors. ADR 0024
added Visibility (isovist area) and 0025 a Sun layer with a plan site. After trying them in the workbench
the author decided:
- layers should all be treated the same, with no FIT / CHECK status;
- Wheelchair turning space should behave as before 0023: combinable and populated like any other layer;
- Visibility and Sun were good experiments but not what the author was looking for.

## Decision
- **No roles.** `LayerDef.role` is removed (it was also dropped from `/api/meta`, the CLI listing and
  the workbench tags). `compose.combine` is the unweighted mean of the shown layers: `compose` with equal
  weights and no gates. The workbench filter, the inspector's "mean" row and Populate use it.
  No layer can rule a spot out. Populate still places bodies only where they fit (`floor_mask`, ADR 0020).
- **Reason layers keep `base` 0.** A mean already keeps "no reason" from blacking a spot out (ADR 0023's
  measurement of the lift under a mean still holds).
- **Visibility and Sun are removed** with what only they used: `field/solar.py`, `PlanModel.site`, the
  IFC IfcSite / TrueNorth reading, `PlanSpec.site`, and plan-level param overrides
  (`load_layer_params` is back to defaults <- layers.yaml <- overrides).
- **Kept from 0024:** Entrance sightline stays retired, and the entrance counts as two rooms in
  Circulation flow (`entrance_weight` 2). **Kept from 0025:** the finding that the Swiss Dwellings frame
  is not north-up (ingest docstring and SourceInfo note).

## Consequences
- Layers: Wall clearance, Circulation flow, View out, Wheelchair turning space. Only View out gives
  headings; the others give random stable ones.
- Wall clearance is now one voice in the mean. A tight spot between walls dims a selection instead of
  zeroing it; where the body does not fit at all, Populate still never places it.
- Weights remain hypotheses. Changing the mean to anything weighted needs annotated evidence (M4).

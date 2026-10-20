# 0045 Influence sliders; visibility is the view only

Status: accepted (2026-10-20). Amends 0018 (layer filter) and 0026 (every layer alike): Populate now
samples every layer, weighted by influence, whichever layers are shown.

## Context
Populate sampled the mean of the layers the filter selected, so hiding a layer also took it out of
Populate. The author asked for Populate to always use Circulation flow and View out together, for a
slider under each layer that sets its strength on Populate and its opacity on the plan, and for the
filter toggle to become an eye that only hides the heatmap.

## Decision
- **Populate samples every layer.** Its value is the layers' mean weighted by influence,
  Σ wᵢ Lᵢ / Σ wᵢ (`compose.combine(layers, influence)`, the existing `compose` formula with no gates).
  Then it is sampled by max(value, 0.05) ^ tolerance as before (ADR 0016, 0021). At the default (every
  influence 100%) this is the plain mean of ADR 0026.
  - Only the ratio matters: both layers at 50% sample like both at 100%.
  - A layer at 0% has no say.
  - With every layer at 0%, no layer guides Populate and every spot a body fits is equally likely.
- **Influence slider** under each layer: 0–100% in 5% steps, default 100%.
  - **Opacity.** The visible layers are drawn as sheets with opacity wᵢ: the heatmap's opacity is
    1 − Π(1 − wᵢ). Their colours mix by weight (the same weighted mean), so no layer covers another.
    A single visible layer fades with its slider. With both visible, lowering one shifts the picture
    toward the other.
  - The Display opacity slider was removed (2026-10-20): the influence sliders set the heatmap's opacity.
- **Eye toggle** replaces the filter funnel. It shows or hides the layer's heatmap and does not change
  Populate. Clicking a layer's name still shows it alone. The plan opens with every layer shown (amended
  2026-10-20; it first kept the bare-plan start).
  Populate no longer needs a shown layer.
- **Headings** come from the most influential layer that has a facing field (View out). A layer at 0%
  gives none.
- **API.** `/api/populate` takes `influence: {layer: 0-1}` (missing = 1; outside 0–1 or for a layer not
  being populated = 422) and echoes it. The workbench sends every layer as `layer` + `blend`.
  - The Population card lists each layer with the influence its arrangement was drawn with.
  - The Cell inspector's "Populate" row is the weighted value at the hovered cell.
- Changing influence keeps the placed people. The card records the influences they were drawn with,
  as changing the shown layers did before.

## Consequences
- Influence is workbench state, not a tunable. It is not in `layers.yaml` or Copy YAML. `ke field`'s
  profile weights (`compose.compose`) are unchanged.
- Weighting is now in the workbench, which CLAUDE.md had ruled out while layers are tuned. The author
  requested it; the default is still equal weights.

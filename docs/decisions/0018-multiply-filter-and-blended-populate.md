# 0018 Layer filter: several layers multiplied, in the view and in Populate

Status: accepted (2026-10-19). Amends 0010 (heatmap-driven placement) and 0016 (focus). Amended by 0023 (combine by role) and 0026: shown layers are averaged, not multiplied. Amended by 0045: the filter is an eye (view only); Populate samples every layer by influence. The all-layers view was removed by 0047.
Amended by 0021: reason layers start at `base` grey, so a multiply no longer goes mostly black; focus is now `tolerance`.

## Context
The workbench showed one layer at a time. The author asked to see several layers through each
other (like a Photoshop blend, one mode chosen for them, no mode picker) and then for Populate
to place people by what that view shows, not by the displayed layer alone.

## Decision
- **Multiply.** Every layer is grey on one absolute scale (black 0 = unsuitable, white 1 =
  suitable), so the cell-wise product keeps each layer's dark floor visible through the others and
  stays white only where every chosen layer is. Darken (minimum) hides all but the darkest layer
  at a cell; screen and overlay lighten or add contrast that no layer has.
- **Workbench filter.** Each layer row has a filter toggle that adds or removes it from the
  selection (empty = the bare floor plan, Populate disabled); clicking a layer's name selects it alone, and every selected row is
  marked the same. The first selected layer is the reference (its facing field gives headings).
  The viewport draws the product (`colormap.multiplyLayers`), the inspector adds a "× multiply" row.
- **Populate samples the same product.** `placement_field(..., blend=[...])` multiplies the blended
  layers into the displayed one before the unchanged rule max(value, 0.05) ^ focus (0016) and the
  unchanged sampler; `Placement.value` is the product. Headings come from the displayed layer's
  facing field. `/api/populate` takes `blend` (unknown names 422, repeats dropped).
- Unweighted and not the field composite: `field/compose.py` and profiles are untouched.

## Consequences
- Products darken quickly: with three or more layers much of the floor is near black, so focus 2
  concentrates people on the few cells bright in every layer. Lower focus spreads them.
- A layer with no true zeros (circulation) only scales the others; a layer with zeros vetoes
  nothing outright (black still counts as 0.05 in the weights, ADR 0016).

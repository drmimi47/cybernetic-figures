# 0111 Populate's Weights tab: a spider chart per mannequin (placeholder)

Status: proposed (2026-10-28). Amends 0096 (Populate's tabs). Interface only: the weights are read by
nothing (not Generate, not the reports, not the backend).

## Context
The author wants each mannequin to carry its own weighting of the plan's layers, its relationship to the
plan, set by hand on a spider chart. For now this is to try the interaction, not to wire it in.

## Decision
- **Populate's tabs are Configuration, Results and Weights** (`PanelTabs`' `tabs`; Parse keeps two). A seed
  picked on the plan opens Results only from Configuration, so Weights stays open while seeds are picked.
- **Weights** (`WeightsPanel.tsx`) is an SVG spider chart:
  - a vertex per Syntax layer: the Monochromatic heatmap's layers (Path Activity, Exterior Visibility) and
    the three to come (Focal points, Approach axes, Refuge edges; `plannedLayers.ts`, now shared with
    Syntax's placeholders, 0109);
  - five grid rings at 0.2 steps, the names at the vertices, and the seed's name ("Adult 2") above;
  - the selected mannequin's weights (0 to 1) as a polygon in its field-of-view colour, with a handle at
    each vertex, and the values listed under the chart.
- **The mannequin shown** is the viewer's (one of those selected), else the first seed selected.
  - A plain seed (no participant type), or none selected, shows the chart without a polygon.
- **Dragging a vertex** sets that weight to the pointer's distance along its axis, in steps of 0.01.
- **Defaults:** a mannequin's weights start at the heatmaps' values where it stands, and 0.5 for the layers
  to come.
- **Storage:** weights are kept per seed for the arrangement Generate drew, and a new Generate clears them.
  They are outside the arrangement's edits and its undo history (0107), and do not follow a seed deleted
  and renumbered.
- No text says it is a placeholder.

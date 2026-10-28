# 0108 Syntax's Layers: the Monochromatic heatmap and spatial syntax to come

Status: proposed (2026-10-28). Amends 0076 (the Syntax step's panel) and 0102 (what scrolls over the Cell
inspector). Placeholders only: the backend is unchanged, and no new layer is computed. The three placeholders are
replaced (0109).

## Context
The Syntax panel held one card, Heatmap layers (Path Activity and Exterior Visibility), with the heatmap's
0.0 to 1.0 scale as a separate box under it. More kinds of spatial syntax are planned, and not all of them
are heatmaps. The author asked for:
- a Layers title over them;
- the heatmap card renamed Monochromatic heatmap;
- the scale set to match the layers' influence sliders;
- three placeholder groups under Layers, after Space Syntax but not necessarily heatmaps, one of them for
  places where people wait standing rather than move.

A new heatmap would join the Monochromatic heatmap's layers; the groups are for other kinds of reading.

## Decision
- **Layers** heads the Configuration tab (the Populate headings' style, 0096). Its line on what it holds
  was later removed (0109).
- **Monochromatic heatmap** (was Heatmap layers, also in Populate's mix) opens with the scale, then the
  layers.
  - The scale is a row like an influence slider: the eyebrow "value", the gradient, and 0.0 and 1.0 under
    its ends. The note on what the values mean follows it.
  - The scale and the influence sliders share one grid (a 72 px eyebrow, the track, a 34 px readout) and
    one track: a 6 px rounded bar (the sliders' was a 1 px line). Their tracks start and end together.
- **Three placeholders**, each a card marked "coming later" with what it will show and what it draws (the
  line on what it draws was later removed, 0109):
  - **Waiting spots** (points): where someone could stand still and wait rather than walk, out of Path
    Activity's routes, with a wall or an edge at their back and a view of the room or the entrance.
  - **Axial lines** (lines): the fewest and longest straight lines of sight and movement that reach every
    room, as in an axial map, each ranked by how few turns it is from all the others (integration).
  - **Access graph** (graph): the rooms as nodes and their doorways as links, laid out from the entrance (a
    justified graph): how deep each room lies, which rooms are passed through and which are dead ends.
- Each will need its own decision when built: what it reads from the PlanModel, its parameters (in
  `layers.yaml` or its own file), and whether and how it guides Generate. The rules for layers (plan
  geometry only, no activity inference, ADR 0003, 0015) apply to them too.

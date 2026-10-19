# 0014 Doorway clearance: doorways always, door swings only where the plan records them

Status: accepted (2026-10-18); layer removed by 0022. Supersedes the zone shape of 0007 (wall-bounded zones, ignoring
other units' doors, and polarity stand).

## Context
Review of the door swing clearance layer (ADR 0007) on the 50 Swiss plans (scripts and output in
`runs/threshold_review/`):
- Neither source recorded a swing. Swiss Dwellings stores a door as its gap rectangle only, and
  IFC ingestion did not read swings. So every door got a semicircle one door width deep on
  **both** sides. Median 32% of each plan's floor read < 0.5 (90th percentile 57%). The doorway
  alone (gap + body radius + half the fade) is 7.6%, so about three quarters of the zone was
  guessed swing.
- The guesses fell where swings are rare. Room doors normally open into the room, not into the
  hall, and balcony doors in European housing open inward. Yet halls and balconies held 37% of
  the zone:
  - halls: median 94% blocked, 9 of 57 with no floor above 0.05;
  - balconies: median 61% blocked, 9 of 54 fully blocked.
- Across all rooms, 29 of 154 under 4 m2 had no floor left. 37% of the zone was floor fully
  clear of walls, and 13% was floor with almost no traffic.
- 51 of 404 "doors" are wider than 1.1 m (double doors or doorless openings). Each was treated as
  one leaf as wide as the opening.
- A doorway and a swing are different things. A figure in a doorway blocks it every time, while
  a swing conflicts only while the door moves. 0007 treated both as a hard 0.

The pipeline is being trained on Revit plans without furniture, so the swing should come from
the Revit export, not from conventions.

## Decision
- **Label "Doorway clearance"** (id `threshold` unchanged).
- **Doorway**: every door's gap is kept clear. The value is 0 where a body overlaps the gap,
  returning to 1 over `fade` (1'-0").
- **Swing only from recorded data** (`Opening.swing`, filled by IFC ingestion):
  - The operation type is read from `IfcDoorType` / `IfcDoorStyle`, falling back to
    `IfcDoor.OperationType`. It is stored as `Opening.operation`.
  - The side and hinge come from the door's placement. Per IFC, swinging panels open toward
    the door's local +y, and left/right hinge is judged looking along +y.
  - Each leaf sweeps a quarter disc from its jamb, as long as the gap is wide; two-panel doors
    get half each. Sliding, folding, rolling, lifting and revolving doors sweep nothing.
  - Not read: panel widths (`IfcDoorPanelProperties`), and the panel-to-face assignment of
    `..._OPPOSITE_...` double doors (both faces are kept).
- **A swing is soft**: a body overlapping a recorded swing gets `swing_value` = 0.5 rather than 0.
- **Doors without a recorded swing** (all Swiss doors, Revit doors without an operation) keep
  only the doorway clear. Ingestion warns with the count. Swings are never inferred from
  conventions or room types.
- **No activity**: the layer describes where a drawn figure would block a door. It does not
  decide what the figure is doing.
- The workbench draws recorded swings on the plan, so Revit exports can be checked by eye.

## Consequences
50 Swiss plans (doorway only, since the dataset has no swings), before -> after:
| | 0007 | 0014 |
|---|---|---|
| plan floor < 0.5 (p10 / median / p90) | 22 / 32 / 57% | 5 / 8 / 12% |
| halls: median blocked; fully blocked | 94%; 19 of 57 | 26%; 0 |
| balconies | 61%; 9 of 54 | 11%; 0 |
| baths / storage | 56% / 91% | 11% / 24% |
| rooms < 4 m2: median blocked; fully blocked | 65%; 29 of 154 | 14%; 0 |
| blocked floor where circulation >= 0.5 | 60% | 92% |
On the synthetic IFC fixtures, swings land on the stated side and hinge (tested). The sliding
closet door gets no swing, and a double door gets two half leaves.

Swings must be verified on the first real Revit export. Revit derives the operation type from
the swing arc in the door family's plan symbol (the arc's centre must sit at the hinge), so
families without an arc export no operation. See docs/revit-export-checklist.md.

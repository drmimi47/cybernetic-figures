# 0019 Body size: 19" (1'-7") shoulder width

Status: accepted (2026-10-19). Amends 0005 (body radius) and 0013 (`open_edge`). Slider F / M bands and ticks removed (2026-10-20).

## Context
ADR 0005 set the body radius to 9 1/4", half the 470 mm (1'-6 1/2") 50th-percentile adult male
shoulder (bideltoid) breadth from *Bodyspace*. The author's research gives adult male shoulder
width as 18-20" and adult female as 17-19", and asked for 1'-7" as the default. The workbench
slider was labelled "body radius" though the figure people reason about is the shoulder width.

## Decision
- **Shoulder width 19" (1'-7", 483 mm), body radius 9 1/2" (0.2413 m)**: the middle of the male
  range. `compose.ADULT_BODY_RADIUS` and the standing profiles in `profiles.yaml` use it.
- **Everything sized as one shoulder breadth follows**: `open_edge` (outlook, arrival) 0.47 -> 0.483 m.
- **The workbench slider sets shoulder width** (2 × radius, 14"-24", 1/2" steps; the layers recompute when it is let go) and marks the
  female 17-19" and male 18-20" bands. The API and every layer still take a radius.

## Consequences
- The radius grows 1/4": the floor a body fits on shrinks by 1/4" along every wall, and clearance,
  circulation, doorway clearance and Populate read slightly tighter. Turning space is independent
  of the body radius (ADR 0017).
- Earlier results and audits (docs/results/, ADR 0006, 0012) were measured at 9 1/4".

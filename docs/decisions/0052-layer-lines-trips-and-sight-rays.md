# 0052 Layers draw the geometry behind their values: trips and sight rays

Status: accepted (2026-10-20).

## Context
The heatmaps show a layer's result but not how it was computed. The author asked for a toggle in each
layer's expanded panel to draw that computation as lines: Path Activity's routes as thin black centre
lines, and Exterior Visibility's isovist-like lines from the windows into the plan. Both had to come from
the layers' own calculations, not be drawn to look plausible.

## Decision
- **`LayerDef.lines`** (optional): `(ctx, radius, params, count, seed) -> polylines` in plan metres. It is
  display only and never feeds a value. `lines_label` names its toggle, and `lines_count` is the
  default number when the viewer chooses it (0 = fixed). `/api/meta` ships both. `POST /api/lines`
  returns a layer's lines for a plan, body radius and parameter overrides.
- **Path Activity: sampled trips.** The layer sums trips: one per room pair and `outside` per room to the
  entrance (ADR 0046), with ends uniform over the rooms' floor. `lines` draws `count` of them, picked in
  that proportion with a fixed seed.
  - Each trip is traced down the destination's own travel-cost field (the same fast marching, walking
    costs and closed doors) along each cell's D-infinity descent direction, the direction the layer's
    traffic flows (`descent`, from `downhill`).
  - It is then continued to the end point along the destination room's own fan, traced from the end point
    the other way. The layer counts a trip's route and its in-room fans the same way.
  - Lines are routes before the lanes spread them (`spread`, `room_spread`), so they run along the
    middle of the bright lanes.
  - A start that cannot reach the destination is skipped, since the layer counts no such route.
  - The number (default 40, steps of 10, at most 500) is the viewer's choice.
- **Exterior Visibility: sight rays.** The layer's own sources (exterior windows, entrances, open edges)
  are thinned to `SOURCE_GAP` 0.5 m apart. Every `rays / RAYS_SHOWN`-th of the layer's own rays (every
  5° at the default 720) is drawn from the source to where the layer's ray march stops, across the same
  sight mask with every door open (`sight.march_rays`). One source's ray ends outline its isovist.
  - Rays shorter than 0.3 m, which end in the window's own reveal or the wall beside it, are left out.
  - Nothing is sampled, so there is no number to choose.
- **Workbench.** Each layer's expanded panel has a "Show Path Activity" / "Show Exterior Visibility" row
  with an on / off switch. Path Activity has a second row, "Path Count", with − / + for the number of
  trips. The lines are drawn over the plan whether or not the heatmap is shown. Trips are thin black;
  sight rays are thin translucent accent blue, so both can be shown at once.
- The thinning and display constants are module constants marked display only. Layer values do not
  depend on them.

## Consequences
- Each heatmap can be checked against the computation that produced it: a lane without trips, or light
  without rays, would show a mismatch.
- Tests check that the trips run on the layer's walk floor from a room to another room or the entrance,
  over brighter floor than average, and repeat for the same seed. They also check that each ray starts
  at a layer source and crosses see-through cells up to where it stops.

# 0050 Doors touching no room are ignored, and shown so; walkable floor display

Status: accepted (2026-10-20). Amends the walkable region (validate.walkable_region; ADR 0005 closed its
hairline gaps).

## Context
A door gap that touches no space is a drawing edge case: a neighbouring unit's door in Swiss Dwellings,
or a door drawn outside the rooms (swiss_fb524e2ebf, door-2, 0.38 m below its nearest room). Such
doors were already "no room" in `Context.door_status`, so no route used them. But the walkable region
still added every door gap, so the stray door became a small island of floor where every layer is 0.
The heatmap drew it black, the colour of walls, so it looked like a piece of wall. 11 of the 50 Swiss
plans have such doors (14 in all).

## Decision
- **Ignored for real.** `validate.room_doors` keeps the doors within `DOOR_TOUCH` of a space. The
  walkable region, the "no room" status and the display wall fill all use it. Other doors are not
  walkable floor, not in any layer's domain and not painted. Validation says the door is ignored.
  - The grid extent still covers every door, so ignored ones stay on the canvas.
- **Shown, not silent.** The workbench always draws ignored doors with a grey hatch (not a
  material-ID colour), with a tooltip saying why, whatever the Display chips say.
- **Display > walkable.** The plan response carries the walkable floor (`walkable`: rooms and the gaps
  of the doors that touch them, minus walls), the floor the layers are computed on. Its chip fills it
  translucent in a dealt material-ID colour (the debug palette's in debug view), with the number of
  separate parts in the tooltip. Gaps, islands and missing rooms show where a plan is incomplete.

## Consequences
- On the 11 plans, only the ignored doors' cells leave the floor. Grid, layers elsewhere and Populate
  are bit-identical (compared old against new on all 11 plans).
- Layer stats (mean, >0 over room floor) no longer count those cells, which always scored 0.
- A door 5–10 cm from a room used to be joined to it by the gap closing (CLOSE_GAP) while already
  being "no room"; now it is left out consistently.

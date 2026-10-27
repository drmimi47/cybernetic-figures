# 0100 The tool dock without Multi-select or dividers

Status: proposed (2026-10-27). Amends 0099 (the tool dock's buttons). The backend is unchanged.

## Context
The tool dock (0099) held Select, Multi-select, Measure, Copy pose and Delete, with dividers ("|") between
the groups. Multi-select repeated what Select already does with Shift, Ctrl or Cmd held, or with a drag box.
The author asked for the Multi-select button and the dividers to be removed.

## Decision
- The dock holds **Select, Measure**, then (once seeds are on the plan) **Copy pose and Delete**, in one row
  with no dividers.
- **Multi-select is removed** (the `multi` tool, its icon and the selection count beside it). Select adds to
  the selection with Shift / Ctrl / Cmd held, and a drag box selects several, as before (0082).
- Delete's tooltip still names how many seeds it deletes.
- Copy pose returns to Select when no seeds are on the plan, as before (0097, 0099).

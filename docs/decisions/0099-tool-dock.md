# 0099 A tool dock at the bottom of the canvas

Status: proposed (2026-10-27). Replaces the seed toolbar under the selection (0078, 0097) and the canvas
bar's ruler (0078). The backend is unchanged. Multi-select and the dividers are removed (0100).
Every tool always shows, dimmed where it does not apply (0103).

## Context
The canvas's tools were in two places. A toolbar floated under the selected seeds, with Delete,
Multi-select and Copy pose, and appeared only while seeds were selected. The Measure ruler sat in the canvas
bar beside the zoom, where it read as a view setting rather than a tool. Asked where Measure should go, the
author chose a Figma-style dock at the bottom of the canvas holding every tool, and no toolbar floating
under a seed or mannequin.

## Decision
- **The tool dock** (`ToolDock.tsx`) sits at the bottom centre of the canvas, 16 px from its edge, in every
  step. In order, with dividers between the groups:
  - **Select** (V, new arrow icon) and **Multi-select**, which shows the count with several seeds selected;
  - **Measure** (R);
  - **Copy pose** and **Delete**.
- Multi-select, Copy pose and Delete show only once seeds are on the plan, so Parse and Syntax show Select
  and Measure only. A tool button switches its tool on, and again back to Select. Delete deletes the
  selected seeds and is disabled with none selected. Copy pose is disabled unless one mannequin is
  selected (0097).
- **Multi-select can be on with nothing selected**, to click seeds into a selection. Before, it belonged to
  the floating toolbar and returned to Select once the selection emptied. Now Multi-select and Copy pose
  return to Select only when no seeds are on the plan, and Copy pose still does when the selection is not
  one mannequin.
- **Removed:** the floating seed toolbar (`SeedToolbar`, its placement under the selection), the canvas
  bar's ruler, and their styles. The canvas bar keeps the zoom only.
- The fitted plan keeps 76 px clear at the bottom (was 32 px), so Fit does not put the plan under the
  dock.
- The gumball still appears on the selection, to move and turn it (0083).

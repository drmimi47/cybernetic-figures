# 0048 View tools: select by default; Pan, Zoom and Fit in a bottom toolbar

Status: accepted (2026-10-20). Supersedes the pointer controls of 0041 (drag always panned; Shift-drag
selected; double-click fitted). Keeps its wheel and trackpad handling.

## Context
A plain drag panned the plan, so selecting people took Shift, and the cursor was a hand even over the
dots. The author asked for:
- the Populate toolbar at the top;
- a bottom toolbar with Fit, Pan, Zoom and Measure;
- the select tool by default, with the page's own cursor, so dots read as clickable and a drag selects;
- panning by the Pan tool or Space + drag;
- Fit in place of double-click;
- a drag to zoom with the Zoom tool;
- Measure as a placeholder.

## Decision
- **Toolbars.** The Populate toolbar (people, tolerance, Populate, dice, Copy YAML) moves to the top
  centre. A bottom toolbar in the same pill holds one row of buttons, in this order: Select, Pan, Zoom, Fit,
  Measure (no divider; reordered 2026-10-20). The active tool is in ink.
  - A Select button was added to the four asked for, so there is a visible way back from Pan or Zoom.
    Clicking the active tool also returns to Select.
  - The fitted plan stays clear of both bars.

| Input | Does |
|---|---|
| **Select** (default, V), drag | box select; Shift / Ctrl / Cmd adds |
| **Select**, click | a person: select (Shift / Ctrl / Cmd adds or removes); empty floor: clear |
| **Pan** (H), drag | moves the plan |
| **Zoom** (Z), drag | up / right zooms in at the press point, down / left out (115 px = 2×) |
| **Zoom**, click / Alt-click | zoom in / out 2× at the point |
| Space + drag, middle-button drag | pan with any tool |
| Wheel, pinch, two-finger scroll | zoom / zoom / pan, as in 0041 |
| **Fit** button, Shift + 1 | fit the plan to the screen |
| Esc | clear the selection; with none, back to Select |
| Delete / Backspace | delete the selection |

- **Measure** is a disabled button ("coming soon").
- **Cursors.**
  - Select: the page's default arrow, and a pointer over people.
  - Pan: a hand while Pan is picked or Space is held; it grabs while dragging.
  - Zoom: a magnifier, which shows zoom-out while Alt is held.
  - Box select: a crosshair while drawing.
- **Space** pans only when the page itself has focus. On a focused button or checkbox, Space still
  presses it.
- **Double-click** no longer fits the plan. Right-drag no longer pans; a right-click opens no menu.

## Consequences
- Before Populate, a plain drag with Select does nothing, as there is nobody to select. Pan with Space,
  the Pan tool or the trackpad.
- The tunables (`ZOOM_DRAG_RATE`, `ZOOM_CLICK`) sit with the wheel constants at the top of `Viewport.tsx`.

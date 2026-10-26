# 0083 A gumball on the plan's selected seeds, in place of the Move button

Status: proposed (2026-10-26), on branch `ui-ux-updates`. Amends 0064 (the Move tool), 0078 (the seed
toolbar's Move button) and 0082 (the Move tool's cursor). Seeds still go only where their bodies fit, by
0064's rule. The backend is unchanged.

## Context
Moving seeds took a separate tool: Move on the seed toolbar (or M), then a drag on a seed. The author asked
for a 2D gumball on the plan, like the mannequin viewer's (0079), to make repositioning seeds and mannequins
more direct. With it, the Move button goes.

## Decision
- **The gumball** (`Viewport.tsx`) sits at the middle of the selected seeds. It shows with Select and
  Multi-select, not with Measure, and not while a box is drawn or the view pans. It is drawn as the seeds are,
  in colour with a white halo and dark edges, in the viewer gumball's colours (`rings.ts`, shared with
  `poser.ts`). Its size is in screen pixels at every zoom. It has:
  - **a white centre square:** a drag moves the selected seeds anywhere, as 0064's Move did (each walks over
    the floor where its body fits, sliding along walls);
  - **a red arrow (x) and a green arrow (y):** a drag moves them along the plan's x or y only, straight until
    a wall or the floor's edge (`move.ts` `along`), rather than sliding off the line;
  - **a blue ring about the vertical,** shown when a selected seed is drawn as its mannequin: a drag turns
    each selected seed in place by the angle swept about the centre, so it faces another way. Shift turns
    in 15° steps. A plain seed (a dot) shows no facing, so the ring is left out when only dots are selected.
  - A handle thickens under the cursor and while held. The cursor stays the arrow (0082).
- **A seed itself** is dragged with Select or Multi-select, as it was with Move: a press on a seed not
  selected selects it, and the drag moves it (or the selected ones with it when Shift / Ctrl / Cmd is held).
  A click without a drag picks as before. A drag from empty floor still draws a selection box.
- **Removed:** the seed toolbar's Move button, the M key, the `move` tool and its cursor. The toolbar keeps
  Delete and Multi-select. It sits below the gumball.
- **The toolbar is icons only,** at the author's request: a bin for Delete and the Multi-select icon, named
  by their tooltips and `aria-label`s. With several seeds selected, their count stays beside the
  Multi-select icon.
- A move or turn reaches the arrangement as Move's did (`App.moveSeeds`): each seed is valued anew where it
  stands, and a turn sets its facing (`heading`). Its field of view follows.

Checked in the browser, on a Swiss plan with 5 adult seeds:
- Selecting a figure showed the gumball (ring, both arrows, centre square), and the toolbar read Delete,
  Multi-select.
- A diagonal drag on the red arrow changed only the seed's x (−1.16 to −0.20 m). A drag on the green arrow
  changed only its y.
- A long drag on the red arrow stopped the seed against a wall at x 2.05 m.
- A quarter drag round the ring with Shift turned the figure by exactly 90°.
- A drag on unselected seeds selected and moved them, and the moves stayed after release.
- The console showed no errors.
- The test tab was hidden, so the browser throttled its timers. In the first try at dragging an unselected
  seed it was selected but did not move. Two later tries moved it, and the cause was not found.

## Consequences
- Every move starts on the plan itself, with no tool to switch on.
- Facing can be set by hand. It replaces the layer's facing for that seed until the next Generate.
- With several seeds selected, the ring turns each in place, not the group about its middle.

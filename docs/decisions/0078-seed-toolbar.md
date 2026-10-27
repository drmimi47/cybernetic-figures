# 0078 Seed toolbar in place of the tool rail

Status: proposed (2026-10-26), on branch `ui-ux-updates`. Replaces the tools of 0048 (Select, Move, Pan, Zoom,
Fit, Measure) and the tool rail of 0076. Move keeps the behaviour of 0064 and Measure the behaviour of 0075.
The backend is unchanged. A drag now boxes seeds, and only Space-drag pans, with an arrow cursor (0082).
The Move button is removed: the selection's gumball and a drag on a seed move seeds (0083).
The seed toolbar and the canvas bar's ruler are replaced by a tool dock at the bottom of the canvas (0099).

## Context
The canvas had a vertical tool rail on its left with six buttons. The author found it cluttered, and
found that editing seeds through a mode picked far from them was not intuitive. They asked for the rail to
go. In its place, a horizontal toolbar should appear below a seed or mannequin once it is clicked, with
the actions that edit it: Move, Delete and Multi-select.

## Decision
- **No tool rail.** The view is moved without tools:
  - A drag on the plan pans, as on a map. So do the middle button and Space-drag, as before.
  - The wheel zooms, and the canvas bar's − / % / + zooms and fits. Shift + 1 also fits.
  - The Pan and Zoom tools, their keys (H, Z), and the zoom tool's drag and Alt-click are gone.
- **Seed toolbar** (`SeedToolbar` in `Viewport.tsx`). It shows while seeds are selected, whether from the
  plan or the Seed list.
  - It sits horizontally, centred under the selected seeds, 10 px below the lowest body. It follows them
    when the view pans or zooms, and hides while a drag is under way.
  - **Move**: while on, a drag on a selected seed moves the selection, kept where the bodies fit, as in
    0064. A drag elsewhere still pans. M also switches it on when seeds are selected.
  - **Delete**: deletes the selected seeds, as the Delete key does.
  - **Multi-select**: while on, a click adds or removes a seed, and a drag from empty floor boxes several.
    A count shows once two or more are selected. Shift, Ctrl or Cmd still add with any tool.
  - Pressing Move or Multi-select again goes back to Select. When the selection empties, the toolbar
    goes and the tool returns to Select.
- **Measure** has no rail to sit in, so a ruler button in the canvas bar, beside the zoom, switches it on
  and off. R also switches it on, and Esc clears it as before.
- `Tool` is now `'select' | 'multi' | 'move' | 'measure'`, in `tools.ts`. Cursors: a hand where a drag
  pans, a pointer over seeds (four arrows with Move), and a crosshair for Measure and while boxing.
- With no rail, the fitted plan's left margin is back to 32 px, the same as the other sides.

Checked in the browser:
- Clicking a mannequin showed the toolbar under it.
- Multi-select, then a click on a second seed, showed a count of 2. Delete then removed both: 5 seeds
  became 3, and the toolbar went.
- With Move on, dragging a seed moved it, and the toolbar followed it.
- A drag on empty floor panned the view.

## Consequences
- Selecting a seed and panning are now the same gesture, a press, told apart by whether the pointer moves
  (4 px). A box selection needs Multi-select or a held Shift.
- Multi-select is only reached from the toolbar, so after at least one seed is selected, or by holding
  Shift.

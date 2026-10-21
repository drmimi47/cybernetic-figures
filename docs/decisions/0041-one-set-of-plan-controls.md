# 0041 One set of plan controls, before and after Populate

Status: accepted (2026-10-20). Supersedes the panning of 0036 and 0039 (left drag selected while people
were shown; right / Space drag panned). The bottom-right hint and zoom readout were removed on 2026-10-20 to make room for the Cell inspector; the controls are unchanged. Pointer controls superseded by 0048 (select tool by default, Pan / Zoom / Fit toolbar); the wheel and trackpad handling stays.

## Context
Left drag panned an empty plan, but drew a selection box once people were placed. Panning then moved to
right drag or Space. The mouse wheel and a trackpad's two-finger scroll both zoomed. The bottom-right
hint was a long run-on line. The author asked for controls that feel the same before and after
generation, modelled on popular apps, and a concise hint.

## Decision
The controls follow the common pattern of map and canvas apps: Google Maps and Miro for drag to pan,
Figma for the trackpad, the keys and Shift-drag to box select.

| Action | Does |
|---|---|
| Drag (left, right / two-finger click, middle) | pan, always |
| Two-finger scroll (trackpad) | pan |
| Pinch (trackpad), mouse wheel | zoom at the cursor |
| Click a person | select; Shift / Ctrl / Cmd-click adds or removes one |
| Click empty floor | clear the selection |
| Shift-drag | box select; with Ctrl / Cmd it adds to the selection |
| Double-click empty floor, Shift + 1 | fit the plan |
| Esc / Delete or Backspace | clear / delete the selection |

- **Wheel versus trackpad**: browsers send a pinch as Ctrl + wheel. Otherwise a gesture's first event
  decides how it is read: sideways or under 40 px means a trackpad (pan), whole notches mean a mouse
  wheel (zoom). That reading holds until the events pause for 200 ms, so a fast flick doesn't switch to
  zooming partway. The tunables are constants at the top of `Viewport.tsx`.
- **A click is a press that moves at most 4 px.** Anything longer pans, so a click on a person never
  nudges the view, and a pan that starts on a person doesn't select them.
- **Cursor**: grab, grabbing while panning, a crosshair while Shift is held (the next drag draws a box),
  and a pointer over people.
- **Hint**: "Drag pan · Pinch / wheel zoom · Double-click fit". Once people are placed it adds
  "Click select · Shift-drag box select". Its tooltip lists the rest: two-finger scroll, right-drag,
  Shift + 1, Esc and Delete.
- Pressing on the plan takes focus away from a field, so the keys reach it. A double-click no longer
  selects page text.

## Consequences
- The Space + drag pan is gone; plain drag already pans.
- A mouse with a free-spinning or hi-res wheel that sends small deltas reads as a trackpad and pans.
  Pinch, or Ctrl + wheel, still zooms.

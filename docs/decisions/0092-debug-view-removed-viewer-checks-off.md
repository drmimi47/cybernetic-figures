# 0092 Debug view removed; the viewer's checks start off but Biological constraints

Status: proposed (2026-10-27). Removes debug view (0057, and what 0067 and 0076 kept of it). Changes the
defaults of Show camera (0084, 0085) and Show view (0086). The backend is unchanged.

## Context
ADR 0076 took away debug view's last control and kept `OverlayOptions.debug` "for later use". Nothing set
it again, so everything it switched was unreachable, and one part of it still cost time: every typed seed's
plan figure was drawn twice, in the colouring shown and in debug view's material-ID colours, so that turning
debug view on would recolour the mannequins at once (0067). Each draw takes about 150 ms on the GPU, and the
second one was never shown. The author asked for debug view to be removed.

The author also asked that, by default, the only box ticked under the mannequin viewer be Biological
constraints. Show camera and Show view started ticked.

## Decision
- **Debug view is removed**, with everything only it used:
  - `OverlayOptions.debug` and its palette (`materialIdPalette`, `DebugPalette`), and the people's colour
    taken from that palette;
  - in the plan: the wall-corner dots, doors and windows drawn whatever their chips, and doors no route
    uses drawn dashed red (the ignored doors' grey hatch, 0050, stays: it does not depend on debug view);
  - the mannequin's material-ID look (`'ids'` in `figure.ts`) and the second drawing of each plan figure;
    a plan figure is drawn once, in the Arctic look;
  - the CSS for all of it (`--door-unused`, `--joint`, `.door.unused`, `.wall-vertex`).
- **The viewer's checks start off except Biological constraints**: Show camera and Show view now start
  unticked, like Inverse kinematics and Show what blocks the view. Each is still kept for the page once
  changed.
- Kept: material-ID colours for the fields of view (`materialIdHues`, 0060) and the colours the Display
  chips deal (`dealHue`).

## Checked
- `npx tsc -b`, `npx oxlint src` and Prettier pass; `uv run pytest -q` passes (the backend is unchanged).
- In the browser, on a Swiss plan with five adults generated: one is selected and its viewer shows
  Biological constraints ticked and Inverse kinematics, Show camera, Show view and Show what blocks the view
  unticked. Show camera and Show view still switch on and off, the plan figures draw, and nothing from
  debug view is left in the page. The console showed no errors.

## Consequences
- Each typed seed's plan figure is drawn once, not twice: half the GPU work when seeds are generated or
  posed.
- The viewer opens on the figure alone; the plan camera and the field of view are a tick away.
- A plan's features can no longer be shown each in its own colour; the Parse step's Results (0076, 0080)
  are the way to look at them.

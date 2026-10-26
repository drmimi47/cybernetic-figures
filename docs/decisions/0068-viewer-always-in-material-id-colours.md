# 0068 The mannequin viewer always shows material-ID colours

Status: accepted (2026-10-21). Amends 0057 (the viewer coloured only in debug view). The plan figures
and the backend are unchanged. Superseded for the viewer: it is white with black joints (0081).

## Context
The author asked for the mannequin in the Seeds card's viewer to always be in its material-ID colours.
The debug chip should change only the figures drawn on the plan, which otherwise stay white.

## Decision
- **Viewer.** The viewer's mannequin is always made in material-ID colours (`createFigure(type, true)`),
  with its ball joints black. Its parts read apart while it is posed.
  - The debug chip no longer reaches the viewer: `MannequinView` lost its `debug` prop and the stage
    its `colours()`.
- **Plan figures.** These are unchanged. They are white (the Arctic look) and turn material-ID coloured
  only in debug view (ADR 0057). Both colourings are drawn ahead (ADR 0067).

## Consequences
- Outside debug view, the viewer and the plan show the same seed in different colours. The parts and
  their colours are the same in both, so in debug view they match.

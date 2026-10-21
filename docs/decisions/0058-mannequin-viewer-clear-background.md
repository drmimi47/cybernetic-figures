# 0058 Mannequin viewer on a clear canvas

Status: accepted (2026-10-20). Amends 0056 (viewer background). The API and the backend are unchanged.

## Context
ADR 0056 gave the viewer the background #EBEBE9, taken to be the Seeds panel's colour. The panel reads
white on screen (its translucent white over the white page), so the viewer showed as a grey box. The
author asked that its background be the panel's white, keeping the light grey border.

## Decision
- The viewer's canvas is clear (`alpha: true`, clear alpha 0, no scene background) and its box has no
  background of its own, so the panel shows through it: its colour exactly, whatever it is.
- White can't be reached by solving the neutral tone mapping backwards (it only approaches 1), and a very
  bright background would spoil the figure's antialiased edges, which are resolved before tone mapping.
  The clear canvas avoids both. `untoneMapped` and `ARCTIC_BACKGROUND` are removed.
- The 1px `--line` border is unchanged.

## Consequences
- The figure is composited over the panel with its antialiased edges in alpha; read back in Chrome, the
  canvas outside the figure is 0, 0, 0, 0.

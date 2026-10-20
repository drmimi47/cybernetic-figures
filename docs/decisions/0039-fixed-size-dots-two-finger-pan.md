# 0039 People as fixed-size dots; two-finger drag pans

Status: accepted (2026-10-19). Amends 0038 (dot size, debug T removed) and 0036 (panning).

## Context
The author asked for the dots to keep one size at every zoom, for the debug T to go, and for a
two-finger click and drag (a trackpad's right-button drag) to pan.

## Decision
- **Dots are 5 px in radius on screen** at every zoom (10 px across), converted into plan units from the
  viewport's current scale. They mark where a person stands, not their footprint. Body size is read in
  Layers > Entourage, the Population card and the dot's tooltip, which now starts with the shoulder width.
- **No facing T** in debug view. Facing is still in the tooltip.
- **Right drag (two-finger click and drag), middle drag or Space + drag always pans.** The plan never
  opens the context menu, and middle-click autoscroll is suppressed. Left drag still selects while
  people are shown, and pans when there are none.

## Consequences
- Overlapping people (a type wider than the spacing Populate used) are still marked red, but the dots
  no longer show how far the bodies overlap.

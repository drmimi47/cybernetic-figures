# 0072 The Seeds panel is named Participant type; two labels removed

Status: accepted (2026-10-21). Amends 0049 (the panel's name) and 0071 (the line above the pose row).
The backend is unchanged. The chip row is gone (0079).

## Context
The author asked for:
- the Seeds panel renamed "Participant type";
- the PARTICIPANT TYPE label above its dropdown removed;
- the "drag a part to pose" prompt removed.

## Decision
- **Panel title.** "Participant type". The panel's code names (`population-card`, `SeedSettings`) are
  unchanged.
- **Dropdown.** It has no visible label, since the panel title names it. It keeps the accessible name
  "Participant type" (`aria-label`) and its tooltip.
- **Pose line.** The line above the turn / bend / tilt row shows only while a part is grabbed (its
  name) or a pose is set ("reset pose"). It is gone otherwise, so the row sits right under the viewer.
  How to pose is in the viewer's tooltip.

## Consequences
- The row of turn, bend and tilt chips moves down by one line while a part is grabbed or a pose is set.
- The docs and ADRs still call the panel "the Seeds card" for its history.

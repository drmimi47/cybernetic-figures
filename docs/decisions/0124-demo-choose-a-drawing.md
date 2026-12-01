# 0124 Demo: the first step chooses the drawing

Status: proposed (2026-11-10). Amends 0115 (the first step, "Cybernetic Figures") and 0123.

## Context
With the title sheet showing the project's name (0122) and the plan opened behind it (0123), the first
step repeated the title and showed nothing being done. The author asked for it to be about choosing the
drawing: the cursor opening the plan menu and picking the plan, though it is already open.

## Decision
- The first step is **Choose a drawing**: "A floor plan goes in; figures that perceive it come out. It all
  starts from a drawing: here a Swiss Dwellings flat of 147 m² with four bedrooms. Four steps follow:
  Parse, Syntax, Populate and Umwelt."
- Its cursor rings the plan menu, opens it and picks `swiss_8af7d4bf82`, already open, for show.
- **A drawn menu.** A `<select>`'s list cannot be opened by a script, so the demo's `choose` gesture opens a
  stand-in under the menu (`.demo-menu`), drawn as the workbench draws its menus: white, a hairline, 8 px
  corners. It shows nine of the real options around the one wanted (▲ / ▼ when there are more), the current
  one ticked. The row under the cursor lights in ink as the cursor moves down to the option, and the stand-in
  closes on the click. Every pick from a menu in the demo goes through it. A step left early (0121) skips
  the menu.

## Consequences
- The first step shows the start of the pipeline, a drawing chosen, instead of a second title.
- Its expected time is 4.5 s; the step id is now `drawing`, so its timing is learned afresh.

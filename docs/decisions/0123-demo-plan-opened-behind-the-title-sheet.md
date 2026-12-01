# 0123 Demo: the plan opened behind the title sheet

Status: proposed (2026-11-10). Amends 0115 and 0122 (the first step opened the demo's plan with the cursor).

## Context
The first step picked the demo's plan from the plan menu with the cursor once Begin was clicked. Its
layers were preloaded (0115), but the plan still had to be fetched, drawn and fitted while the audience
watched: the title sheet faded onto another plan, which then changed under the first card.

## Decision
- As soon as the title sheet (0122) opens, the demo resets the workbench to its start and opens
  `swiss_8af7d4bf82` behind the blur, at once and without the cursor (`DemoApp.openPlan`).
- The sheet's footer shows a dotted green ring and "Loading the plan…" until the plan and its layers are in,
  then a solid green dot and "Plan ready · Enter to begin · Esc to leave". Begin is never disabled: clicked
  early, the first step waits for the plan as before.
- The first step then finds the plan open and only fits the view.

## Consequences
- Measured: from another plan, the demo's was ready behind the sheet in 3.4 s, and the first step was
  done 1.2 s after Begin (the 0.65 s fade and the view's fit) with no plan menu picked.
- Opening Demo changes the plan open, even if the sheet is left with Esc.

## Amendment (2026-11-11)
The title page's status line ("Loading the plan…" / "Plan ready · Enter to begin · Esc to leave", with its ring) is
replaced, at the author's request, by an **Esc** button drawn as the pages' Back button, which leaves the demo as
the Esc key does. The plan's loading is still announced to assistive tech (a visually hidden live region), not
shown; Begin works whether or not the plan is ready, as before.

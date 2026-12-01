# 0119 Demo: the household placed where its author put it

Status: proposed (2026-11-10). Amends 0115 and 0117 (the demo's brief step). Automatic Populate outside the
demo is unchanged: it draws its people from the layers.

## Context
Drawn from the layers, the demo's five people land somewhere new on every run (each Generate takes the next
seed), so the presenter cannot plan what the audience will see, and a draw can put two people in one corner.
The author placed the five by hand in the workbench (moved and turned on the plan, after the brief step's
Generate) and asked for the demo to use those positions.

## Decision
- The positions are read from the plan (each figure's centre and facing) and kept in the demo script,
  `HOUSEHOLD_AT` in `web/src/demo/script.ts`, in the order the brief names the people: a parent cooking (by
  the kitchen counters), a parent on the phone (in a bedroom), the teenager heading to their room, the child
  playing (in the bathroom) and the grandparent reading (the last three in the living-dining room).
- Before clicking Automatic Populate's Generate, the demo hands them to App (`DemoApp.placeNext`), and
  Generate puts the people read there instead of where it drew them; their types and poses come from the
  brief as before. The handle is cleared once the household is placed, so a Generate clicked by hand
  afterwards draws as usual. Only a brief reading as many people as positions takes them.
- `HOUSEHOLD_AT = null` goes back to drawing.

## Consequences
- Every run of the demo shows the same arrangement, the one the author chose; the step's text still
  describes how Generate places people when not in the demo (the layers' mix).
- To change the arrangement: place the five by hand after the brief step, read their positions (the plan
  figures' `transform`: translate(x, -y), rotate(90° - facing)) and replace the five lines.

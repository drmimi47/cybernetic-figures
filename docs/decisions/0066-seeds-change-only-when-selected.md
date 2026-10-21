# 0066 Seeds change only when selected; a wider body moves only seeds it no longer fits; FOV needs a mannequin

Status: accepted (2026-10-21). Amends 0035 (a type or width redraws the placed people), 0036, 0040,
0043 (the aid with no seed selected redraws everyone) and 0060 (FOV chip). Supersedes the last
consequence of 0064. The backend is unchanged.

## Context
The author reported three problems:
- With no seed selected, choosing a participant type changed every seed on the plan. The type should
  change a seed only when it is selected.
- FOV could be switched on with no mannequin on the plan.
- Turning on "Uses a mobility aid" recalculated every seed's position. It should move only the seeds
  the wider body no longer fits, by the least distance, and leave the others as they are.

## Decision
- **Selected seeds only.** With seeds selected, the Seeds card edits those seeds (type, width, aid).
  With none selected, it sets up the next Generate and leaves the seeds on the plan as they are.
  - The participant type, the body width and the mobility aid all follow this rule. The width and aid
    used to redraw the whole arrangement (0035, 0043).
  - An arrangement keeps the type and aid it was generated with (`drawn.type`, `drawn.aidFrom`).
  - The arrangement now belongs only to the layer parameters it was drawn with. A new body width no
    longer hides it or redraws it, and the heatmap shows the next Generate's body. The live preview
    and redraw (`changeRadius`, `previewRadius`, `carrying`) are gone.
- **A wider body moves only the seeds it no longer fits** (`fitSeeds`, `move.ts` `clearSpot`). After a
  type, width or aid change to the selected seeds, each one that no longer fits moves; every other seed
  stays.
  - A seed no longer fits when its body overlaps a wall, leaves the floor where it fits (Populate's
    rule, `/api/fits`, ADR 0064), or overlaps another shown seed.
  - It moves to the nearest spot where it fits clear of walls and of the other seeds.
  - That spot is searched only on the floor the seed can walk to from where it stands, never past a
    wall, and within 3 m.
  - The seeds are settled one at a time, so each is checked against the others' places so far. A seed
    with no such spot within reach stays, marked red if it overlaps.
  - The moves are made like the Move tool's: each seed keeps its facing, and its value is recomputed
    where it lands.
- **FOV** is greyed out and cannot be switched on until a shown seed has a participant type. It also
  turns off while there is none.

Checked in the browser, on 12 seeds of swiss_4325cb2849:
- With none selected, choosing Adult left all 12 seeds exactly as they were, and FOV stayed disabled.
- Generate then placed 12 adults, and FOV became clickable.
- All 12 were selected and the aid was turned on. The circles grew from 19" to 30". 4 seeds moved,
  9–20 cm each; 8 stayed exactly in place, and none overlapped.

## Consequences
- To restyle the seeds already placed, select them; Ctrl / Shift in the Seed list selects ranges.
- Unchecking the aid shrinks the seeds where they stand. They do not move back.
- Making a seed smaller never moves it, unless it already overlapped.

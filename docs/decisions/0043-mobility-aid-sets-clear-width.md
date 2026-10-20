# 0043 A mobility aid sets a person's clear width (ADA 305.3)

Status: accepted (2026-10-20). Amends 0035 and 0037 (Population panel).

## Context
With the Wheelchair turning space layer gone (ADR 0042), the author asked for mobility-aid use to be a
checkbox in the Population panel. Checking it should change the selected people's width so they comply
with ADA.

## Decision
- **"Uses a mobility aid"** checkbox under User type. A checked person is sized by the ADA 2010 305.3
  clear floor space for a wheelchair: **30" wide**. They show as "· mobility aid" in Layers > Entourage
  and in the dot's tooltip, and the Population card counts them.
- **Width only.** Populate's bodies are circles. 305.3's 48" length is not modelled, and neither is the 60"
  turning space (304.3). A 48" or 60" circle would bar the person from 36" routes (403.5.1) and 32" doors
  (404.2.3), which ADA allows them to use. The 30" width passes both.
- **Who it applies to** follows the user type (ADR 0037):
  - With people selected, it redraws them at 30" where they stand. Overlaps are marked red as for
    re-typing. Unchecking returns each person to the width they had before (or their type's width,
    if the type changed meanwhile).
  - With nobody selected, it applies to the arrangement and the next Populate. Everyone is placed again
    for a 30" body, so they fit the floor. Unchecking places them again at the previous width.
- **The width is locked while the aid is on.** The slider reads "clear width 2'-6"" and is disabled.
  Changing the user type keeps the aid; dragging the shoulder width of a mixed selection turns the aid off
  for those people. The checkbox shows a dash when the selected people differ.
- `AID_WIDTH` / `AID_RADIUS` live in `web/src/userTypes.ts`.

## Consequences
- A selected person given an aid where they stand is not checked against walls. A 30" body at a spot
  chosen for 19" shoulders can reach into a wall. Placing mobility-aid people at their own width (and
  possibly near a turning space, ADR 0042) is left for a later step.

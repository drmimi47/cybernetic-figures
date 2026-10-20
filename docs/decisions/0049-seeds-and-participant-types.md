# 0049 Seeds, participant types and Generate

Status: accepted (2026-10-20). Renames workbench wording from 0035–0048 and splits 0037's Layers panel.
The API and the backend are unchanged.

## Context
The workbench called every placed dot a "person" from the moment Populate ran. An untyped dot is only
a place where a figure could be; it may later become something else, such as an animal. "User type"
and the "Population" panel also suggested statistics about people that the panel does not show. The
author asked for one consistent vocabulary.

## Decision
| Term | Means | Where |
|---|---|---|
| **seed** | any dot placed on the plan, typed or not | dock stepper "seeds", Seed list rows, counts, tooltips, aria labels |
| **Seed** | the name of a seed with no participant type (was "Unspecified") | Seed list rows; the dropdown's "Seed (no type)" |
| **participant type** | Child, Teenager, Adult or Elderly; a seed given one becomes that participant (was "user type") | right panel eyebrow and tooltips |
| **Seeds** panel | the right HUD card with participant type, mobility aid, body width and the placed count (was "Population") | right HUD stack |
| **Generate** | the action that places seeds (was "Populate"; "Generating…" while busy) | top toolbar; layer, inspector and warning tooltips |
| **body width** | a seed's width (was "shoulder width"); "clear width" with a mobility aid | right panel slider, dot tooltip |
| **combined** | the influence-weighted value Generate samples (was the inspector's "Populate" row) | Cell inspector |

- **Two left panels.** The Layers panel's Heatmap and Entourage sections become two panels:
  - **Heatmap layers**: each layer with its eye, influence slider and settings; sized to its content.
  - **Seed list**: one row per seed; it takes the remaining height and scrolls. ("Entourage" is no
    longer a UI label; it stays the project name.)
- **Body width slider** is laid out like the influence sliders: eyebrow, track, then the readout on the
  right (shared `.slider-row`). It dims while a mobility aid locks it.
- Participant types still state their shoulder widths, since that is what a type sets.
- **Unchanged:**
  - Code identifiers (`UserTypeId`, `USER_TYPES`, `userTypes.ts`, `populate`, `PopulationStats`), except
    the list component (`EntourageList` -> `SeedList`, `.seed-row`).
  - The `/api/populate` endpoint and backend `seeds/populate.py`.
  - Earlier ADRs.

## Consequences
- The UI wording no longer matches some code names. ADRs before this one say "Populate", "people" and
  "user type" for the same things.
- Renaming the code can follow if the vocabulary holds.

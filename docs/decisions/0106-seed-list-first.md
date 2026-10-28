# 0106 The Seed list first in Populate's Results, Participant type under it

Status: superseded by 0112 (2026-10-28); proposed 2026-10-27. Supersedes 0104 (the Seed list in the panel's footer); amends 0094 and 0096
(the Results tab's order). The backend is unchanged. The list's cap is a quarter of the window (0107).

## Context
Anchored in the footer (0104), the Seed list felt out of place: a footer suits a readout (the Cell
inspector, Sense's Display), not a list worked in. Of the options weighed (a Seeds tab, the editor folded
into the list, a floating layers panel on the canvas, one list shared with Sense's Reports), the author
chose the list first with the editor under it, as in Figma's layers over the properties of the selection,
and as Parse's Results and Sense's Reports lead with their lists.

## Decision
- Populate's Results show the **Seed list first, then Participant type**, which edits the seeds selected
  (with none selected, it sets up the next Generate, 0066). The footer is removed from Populate.
- The Seed list's rows scroll on their own past **40% of the window's height**, so a long list keeps
  Participant type and the mannequin viewer near.
- **The first seed selected scrolls into view within the list**, selected on the plan or in the list. Only
  the list scrolls, not the panel, so posing from the viewer is not interrupted.
- 0094 put Participant type above the settings for placing seeds; those settings are now on the
  Configuration tab (0096), so the Seed list above it does not undo that.

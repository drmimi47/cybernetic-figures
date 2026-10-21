# 0063 Every seed shows its body circle; the mobility aid is a participant's

Status: accepted (2026-10-21). Amends 0038 (seed dots), 0043 (mobility aid) and 0053 (plan figures).
The API and the backend are unchanged.

## Context
The author asked for two changes:
- every seed should show the circle that keeps it from getting too close to other seeds and to walls;
- "Uses a mobility aid" should be offered only when a participant type other than Seed (no type) is
  chosen.

## Decision
- **Body circle** (PeopleLayer, index.css `.figure-ring`). Every seed, dot or mannequin, draws its body
  circle at true size, as a thin outline in the seeds' colour.
  - Its radius is the seed's: half its body width, or with a mobility aid half the aid's 30" clear
    width, drawn dashed.
  - Generate keeps body centres at least this far from walls (Populate places them only where the body
    fits). It keeps two seeds at least two radii apart, so their circles may touch but not overlap.
  - The circle was already the ring for hover, selection and overlap on mannequins. Plain seeds now get
    the same ring, so hovering, selecting and the overlap red read alike for both. The screen-sized dot
    stays at the centre.
- **Mobility aid.** The checkbox shows only while every seed it would apply to has a participant type:
  the chosen type when no seed is selected, or each selected seed's.
  - Choosing Seed (no type) drops a mobility aid and returns the seed, or the next Generate, to the
    width it had before the aid.

## Consequences
- Dense arrangements show many touching circles, which is the spacing Generate enforces.
- A plain seed can no longer have a mobility aid, so ADA clear-width checks apply to participants only.

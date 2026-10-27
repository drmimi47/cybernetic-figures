# 0105 Display moves to Sense: field of view or vision z-buffer, and body circles

Status: proposed (2026-10-27). Amends 0095 (Populate's Display card), 0091 (Vision z-buffer as a Display
option) and 0101, 0103 (which fields Sense draws). The backend is unchanged.

## Context
After 0101, Populate's Display card held only Vision z-buffer and Body circles, while the field of view was
drawn in Sense. The author asked for those settings to sit at the bottom of Sense's Reports, with a switch
from the field of view to the vision z-buffer, and for Populate's card to go, as it would repeat them.

## Decision
- **Sense's Display card** sits under the Reports list in the panel's footer (`.panel-foot`, 0102). It has:
  - a two-way switch, **Field of view | Vision z-buffer**, for how the participant hovered or selected
    (0101, 0103) is drawn: its field of view, or the floor it sees ranked by nearness (0091), not both;
  - the **Body circles** checkbox card (0095), for every seed on the plan.
- **Populate's Display card is removed.** The settings still hold in every step: body circles set in Sense
  stay off in Populate, for instance.
- The fields of view are cast only in Sense. The vision z-buffer is drawn only for the participant hovered
  or selected, as the field of view is. The fields' colours are no longer dealt afresh when the z-buffer is
  switched on: they start from hue 0, as the reports' tags do.

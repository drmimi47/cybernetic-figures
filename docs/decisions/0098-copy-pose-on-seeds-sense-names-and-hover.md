# 0098 Copy pose on plain seeds; Sense names participants on the plan and follows the pointer

Status: proposed (2026-10-27). Amends 0097 (what Copy pose does to a plain seed) and 0087 (the Sense step's
plan and Reports list). The backend is unchanged.

## Context
The author asked for three things:
- Copy pose (0097) should work on plain seeds too, not only on mannequins.
- In Sense, the Reports list should mark and scroll to the participant under the pointer on the drawing, as
  Parse's Results do (0093).
- In Sense, each participant's name ("Adult 3", "Teenager 5") should show on the plan.

## Decision
- **Copy pose on a plain seed.** A plain seed has no body to pose, so it becomes the selected mannequin's
  participant: type, height, body width and mobility aid, in its pose. Like a type changed in the
  Participant type card, it moves, if need be, the least distance to where the wider body fits. The pose is
  one undo step of the viewer's; undo gives back the pose, not the plain seed. The source must still be one
  mannequin.
- **Names on the plan in Sense.** Each participant with a field of view has a tab above their body circle
  with their name. The name is their type and their seed's number (placement index + 1), as their report
  card's tag gives it (`participantName`). The tab is drawn over everything, walls included, in a darker
  shade (60%) of their field-of-view colour, so the white name reads on every hue. Plain seeds and hidden
  seeds have none. The tab is Parse's (`PlanTab`, from `Marks.tsx`), not cut short or set in capitals here.
- **Reports follow the pointer.** In Sense, the seed under the pointer on the plan marks its report card in
  its colour, and the card scrolls into view. Hovering a card marks it the same way; the list scrolls only
  for the plan.

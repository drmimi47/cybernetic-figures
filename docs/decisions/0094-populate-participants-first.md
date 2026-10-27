# 0094 Populate: the participants first, placing seeds by hand under them

Status: proposed (2026-10-27). Amends 0076 (the Populate panel's order). The backend is unchanged.
Seed placement moves to a Configuration tab, and the participants lead a Results tab (0096).

## Context
The Populate panel opened with its options (seeds, tolerance, the heatmap layers' mix, Generate and Roll),
and the Participant type card with the mannequin viewer came after them. The author explained where the step
is going: the application is to guess the participants itself from what Parse found and what the user tells
it about the building (what it is, where it is). Setting the number of seeds and generating them by hand
becomes the user's refinement of that guess. The guessing comes later; for now the panel should be laid out
with it in mind.

## Decision
- **The Participant type card is first** in the Populate panel, with the mannequin viewer in full view.
- **Seed placement follows it**: the number of seeds, tolerance, the heatmap layers' live mix, and Generate
  and Roll, unchanged in behaviour. Their heading is now "Seed placement" (was "Populate options"), with the
  line "Refine by hand: how many seeds to place and where they lean, then click Generate."
- The Seed list and Display cards stay below, in that order.
- Nothing is inferred yet. No participant types are guessed from the plan or a brief; this is layout only.

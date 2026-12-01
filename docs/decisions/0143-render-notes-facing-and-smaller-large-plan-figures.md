# 0143 Render: a figure's own note, facing and arms in the prompt; smaller figures on a large plan

Status: proposed (2026-11-11). Amends 0140 (appearance from the type and one style line only), 0141/0142 (the
household's renders) and 0130/0131 (the hospital's figures).

## Context
Of the household's first five renders, the author kept two and asked for three again: perceptants 1 (reaching)
and 4 (crouching) faced the bottom of the image, and perceptant 2's raised, bent arm was drawn raised over the
head. The author also wanted perceptant 1 to be a Black person, said in the prompt only if there were no other
way. And the hospital step drew its hundred plan figures one after another for about 38 s (each a 2048 px WebGL
draw saved twice as a PNG); the author asked for them a little smaller, not drawn in the background.

## Decision
- **Facing.** The prompt's viewpoint paragraph now has its own *Facing* paragraph: the person faces the top edge
  as the mannequin does; face, chest, knees, toes and any hands held in front point to the top edge, the back of
  the head and the heels to the bottom; never turned to the bottom or the camera.
- **Arms.** The workbench now also measures each elbow's position and the head's (`refs.ts`), and each arm's
  phrase says where its upper arm goes from the shoulder and at what height its elbow is ("upper arm angled forward
  and down from the shoulder, elbow at chest height"), so a bent arm is not read as a raised one. A hand within
  0.11 of the height of the head's centre reads "raised beside the head, by the ear". An older client's summary,
  without these, reads as before.
- **A figure's own note.** Each Render panel row has a small *note* link (shown on hover) opening one line for that
  figure's appearance, in the user's words; the prompt then says "Appearance: <note>; otherwise neutral." There is
  no reliable way to set how a person looks without saying it, so the note is the user's sentence, not a
  category the workbench assigns: appearance is still never inferred (ADR 0015). The note is in the cache key only
  when there is one, so figures without one keep their keys. The demo gives perceptant 1 the note "a Black person"
  (`DEMO_NOTES`).
- **The prompt version is not bumped** for these refinements, on purpose: the approved renders (perceptants 3 and
  5) keep their cache entries; perceptants 2 and 4 were made again (↻), perceptant 1 anew under its note.
- **Smaller figures on a large plan.** A plan whose floor needs a grid coarser than the finest (`isLargePlan`, the
  hospital ward; no Swiss flat) draws its plan figures at 768 px instead of 1024 (`LARGE_FIGURE_PX`): about half
  the pixels per draw, still drawn when Generate places them, not ahead of time.

## Consequences
- Three calls made the household whole again; a demo run still makes none (0142).
- On the hospital the figures are a little softer when zoomed in close.

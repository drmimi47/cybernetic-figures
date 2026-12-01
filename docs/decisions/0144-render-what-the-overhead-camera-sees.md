# 0144 Render: what the overhead camera sees, where each part is, a side view in profile

Status: proposed (2026-11-11). Amends 0140 (the references and the prompt) and 0143.

## Context
Set against their mannequin references, perceptants 3 and 5 matched almost exactly, but 1, 2 and 4 did not. Their
people were drawn as if seen from above and behind: the whole back as a long surface below the head, legs and
feet below the body. Seen from directly overhead, those parts are hidden under the head and shoulders. That
moved the figure's outline, and the registration (by bounding box) moved and scaled the cutout with it.
Perceptant 2's render also showed the face, which only the front three-quarter reference had shown it. The
prompt asked for the person "centred", where the mannequin sits off the square's centre. The author reads
perceptant 4's low crouch as a boy sitting down.

## Decision
- **Where each part is, and what is hidden.** The workbench measures, in the overhead reference, where the head,
  hands, elbows, knees and feet land (% across, % down; head, hands and feet at the middle of their own shapes,
  so a nodding head is not placed at its pivot). It also tests whether the camera straight above sees each one:
  a small ring of rays straight down round the joint, and a part is seen if any ray reaches it within 0.1 m
  (`refs.ts` `marks`). The prompt lists the seen parts' positions, names the hidden ones ("so they do not
  show") and says when the hands are nearer the top edge than the head (in front of the person). Without this,
  a bowed head and low hands turned perceptant 4 round to face the bottom.
- **A paragraph on what a plan view shows**: the top of the head, the shoulders and what reaches beyond them;
  "not a view from behind and above"; the person's outline covers the mannequin's, part for part.
- **Framing not re-centred**: the person stays where the mannequin is in the square.
- **The second reference is the mannequin's right side, in profile** (it faces the image's right), not its front:
  it shows how high and how far forward each limb reaches without a face to copy.
- **Phrases**: a pelvis below 0.3 of the height reads "sitting down low on the floor, knees deeply bent and drawn
  up"; low hands held forward read "held low, out in front" (not "down by the side"); a bowed head says its
  crown points to the top edge.
- **What the model was given is kept beside each render** (`<key>.prompt.txt`, `<key>.ref1.png`,
  `<key>.ref2.png` in the gitignored `data/renders/`), so a render can be compared with its references. Never the
  key.
- Perceptant 4 has the note "a boy" (`DEMO_NOTES`, ADR 0143). The prompt version is again not bumped: 3 and 5 keep
  their renders.

## Consequences
- Four calls: perceptants 1 and 2 again (↻), 4 twice under its new note (the first faced the bottom; the
  relation of hands to head was added after it).
- The outline of a render now follows the mannequin's, so the registration places it where the mannequin was.

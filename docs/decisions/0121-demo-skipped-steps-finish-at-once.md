# 0121 Demo: a step left early finishes at once

Status: proposed (2026-11-10). Amends 0115 (Next, Back or Replay stopped a step where it was).

## Context
Next, Back and Replay stopped the step playing where it was. The step opened then had to bring the workbench
to its own start with the cursor at full pace (typing the brief, clicking Generate, opening steps), so a
presenter who clicked ahead found the demo trailing behind: the card said one thing while the cursor was
still doing the last. The author asked for a step left before it is done to finish immediately, going
forward or back.

## Decision
- Leaving a step before it is done (Next, Back, Replay, the keys too) **hurries** it instead of stopping it
  (`makeCtx`'s `hurry` signal): from then on the cursor jumps instead of gliding, pauses and the
  choreography's waits take no time, typing puts the whole text at once, a slider or a sweep goes straight to
  its end, a drag goes through its path a frame a point (so the mannequin viewer's poser still follows it),
  and a panel scrolls without easing. What the workbench is itself doing (a plan loading, the layers,
  Generate, the Umwelt reports) is still waited on, polled faster.
- The step opened plays once the one left has finished (the runs are chained), so it starts from the state
  it expects. Clicking ahead several times hurries each step in turn.
- A hurried step's time is not kept as its pace, and an error in it is not shown (its card is gone); the
  next step plays anyway.
- **Close** (× or Esc) still stops every step where it is.
- Each opening of a step is its own run, so a step come back to is not shown done because an earlier run of
  it was (a bug the chaining made visible).

## Consequences
- Measured: six Nexts 0.3 s apart from the start reached "adjust by hand" done in 18 s, the household
  placed; Back during the brief's typing filled the brief and placed the household at once, and the step
  before was playing within a second.
- How long a hurried step still takes is the workbench's own work: leaving Umwelt before its reports are
  in waits for them.

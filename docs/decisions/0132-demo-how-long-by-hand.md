# 0132 Demo: how long by hand? An estimate against the measured time

Status: proposed (2026-11-10). Amends 0115 (a step with a chart beside the card).

## Context
The author asked for a step comparing how long populating a drawing of the hospital's scale would take by
hand, in a conventional CAD / BIM workflow, with how long the tool took. No measured data on drafting entourage
was at hand, so the by-hand side has to be a model whose assumptions are stated, not a fact.

## Decision
- **The step** "How long by hand?", after the hospital (0131). A white sheet beside the card
  (`demo/ByHand.tsx`: hairline, 8px corners, Inter with mono labels) shows, on one log time axis from 0.1 s to
  10 h: the by-hand estimate (ink bar to its median, a whisker over its 10th-90th percentiles) and Automatic
  Populate's measured time (the card's green), the speed-up (median ÷ measured, with the range's), the
  figures and the floor. The cursor points at both bars and opens **Assumptions**.
- **The model** (`demo/manualEstimate.ts`, named constants): per figure, minutes low / likely / high: find and
  insert a block 0.25 / 0.5 / 1.5, position 0.15 / 0.3 / 0.75, orient 0.1 / 0.2 / 0.5, pose or swap its
  variant 0.25 / 1 / 3; set-up once 5 / 10 / 20. 4,000 simulated drafters (fixed seed): each draws one time per
  task from its triangular distribution and takes it for all N figures (a slow drafter is slow on every figure,
  so the range does not narrow with N), plus the set-up. For 100 figures: median 4.9 h, 3.6-6.5 h; every task
  at its likely value 3.5 h.
- **Labelled**: "estimate from stated assumptions, not a measurement" under the chart; Assumptions lists the
  table, the model and what the measured time covers (Generate click to every figure drawn) and leaves out
  (writing the brief). The minutes are the demo author's assumptions, cited to nothing.
- **The measured side** is this run's (0131); if the hospital step did not run on this page, the browser's last
  measured run, else the value measured while building the demo (0.85 s), each labelled as such.

## Consequences
- With 0.8 s measured the speed-up reads about 22,000× (16,000-29,000×); a replay's 0.2 s gives ~80,000×. The
  factor is dominated by the assumptions; the chart is meant to show orders of magnitude.
- The assumptions change in one file, with tests that keep them ordered and the estimate deterministic.

## Amendment (2026-11-11)
The **Assumptions** toggle and its table are removed from the chart at the author's request (unnecessary on
screen). The note under the chart now reads "an estimate from assumed times per figure, not a measurement"; the
assumptions themselves stay in `manualEstimate.ts` and this ADR. The step's cursor points at both bars and then at
the speed-up instead of opening the table, and the card no longer mentions the assumptions.

## Removed (2026-11-11)
The author removed the step altogether: the demo no longer shows a by-hand estimate. Its step, its chart
(`ByHand.tsx`), the estimate (`manualEstimate.ts`) and the measured Generate time it read (`timing.ts`) are deleted;
the hospital step still waits until every figure is drawn. The walkthrough has 11 steps.

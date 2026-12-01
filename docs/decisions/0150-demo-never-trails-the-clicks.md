# 0150 Demo: never trails the clicks, never stalls on its own work

Status: proposed (2026-11-11). Amends 0121 (a step left early finishes at once; the runs chained), 0115 (the
preload, the ring) and 0142 (the renders' playback). UI only; the API, the field and Populate are unchanged, and
nothing the demo shows changes.

## Context
The author reported the walkthrough glitching, pausing or freezing both when clicking through fast and when
left to play. Driven in a separate headless Chrome (real GPU, React dev build as `ke dev` serves it) with a
long-task / long-animation-frame observer, per-run User Timing marks and CPU profiles, on a second workbench:

- **Clicks ahead queued.** Every opening of a step was chained after the one before, and each one left before
  it had even started was still played, hurried. Eleven Nexts 0.1 s apart reached the last card at once, but it
  said "playing…" for 25 s while the skipped steps' workbench work (both Generates, the hospital, the household
  brought back, the Umwelt reports) ran one after the other.
- **A hurried step waited on its card.** "How long by hand?" looks for its chart, which Demo.tsx shows only while
  that step's card is up: left early, its run waited out `find`'s 15 s for an element that no longer existed.
  Next every 4 s took 18 s to get past it.
- **The renders' playback was waited on.** Left during Render, the run still waited for the playback's 1.1-1.8 s
  "rendering…" moments (3.5 s after the click).
- **Rings fought and piled up.** Each run had its own ring loop, stopped only by Close: a ring left on by one
  step kept being drawn (a layout read every frame) under the next step's, and could switch the next one off
  when its own element went. Replays added a loop each.
- **Main-thread blocks** while the cursor played (each a frozen cursor and plan): opening the hospital plan
  0.7-0.9 s (`parsePlan` asked every room about every door again: 300-450 ms a call, twice in a dev render);
  the first Generate 0.9 s (three caches each building the household's mannequins) plus 0.6 s for the first
  plan figure (its WebGL context and shaders); at page load a single 1.3 s idle callback (the viewer's
  mannequins, all in one).
- **An update loop warning** (React "Maximum update depth exceeded") on long glides back to the fit over the
  hospital: the Viewport told App the zoom from an effect, a second render each frame.
- A hidden or covered tab holds frames back: a run's glides, and a hurried run's drags, stopped until it was
  shown again.

## Decision
- **A run left before its turn is skipped** (`engine.turnAfter`): only the run under way finishes (hurried, as
  0121), and the step opened last plays right after it. Safe because every run brings the workbench to its own
  start (script.ts, CLAUDE.md). Back and Replay alike.
- **A hurried step looks for an element for at most `HURRIED_FIND` (1.5 s)**; what the workbench itself is
  doing is still waited on in full (`until`). The view's glide back to the fit is not waited on once the step is
  left.
- **What the workbench plays for the demo ends with the hurry**: `DemoApp.hurry` ends the renders' playback
  pauses (`useRenders` `hurryDemo`), called as a step is left and while a hurried step waits; turning the
  playback off ends them too.
- **One ring and one caption timer for the page** (engine module state, as the cursor's position): the run that
  spots last owns the ring; Close clears it.
- **The cursor waits at most `FRAME_LATE` (100 ms) for a frame**, then moves on by the clock; a hurried drag in a
  hidden tab goes through its stroke at once. A run the tab was hidden during is not kept as the step's pace.
- **Main thread**: `parsePlan` finds each opening's rooms once, a room's box ruling it out first (same
  results; the hospital 300-450 ms to 9-17 ms). Opening the demo builds, one piece per idle moment behind the
  title sheet, the household's mannequins for their postures and their plan figures and both plan-figure
  painters (`preparePosture`, `preparePlanFigure`). The heatmap image is drawn only in the Syntax step. The
  Viewport tells the zoom in the same batch as the view.
- **Every run is on the browser's performance timeline** (`demo <step>`, `(hurried)`), and a step left early
  that stopped on an error says so in the console (its card is gone).
- `web/vite.config.ts` reads `KE_UI_PORT` / `KE_API_PORT` (defaults 5173 / 8000), for a second workbench.

## Consequences
- Measured, warm server, same machine: eleven Nexts 30-100 ms apart reach the last card done in 2.3-2.6 s
  (was 26.4 s); Next every 4 s through every step finishes each left step within 0.6 s (by-hand was 15 s, Render
  3.5 s); Replay twice mid-step on every step leaves each in its own end state; Back/Next alternation, Replay
  and arrow-key bursts on the hospital, Esc mid-step and reopening, dragging the card while a step plays, Demo
  clicked as the page loads: no errors, nothing left running once closed. Played hands-off, no step has a
  main-thread block over 100 ms any more (was 0.4-0.9 s in the brief, the hospital and adjust); the title sheet
  takes the preparation, 100-300 ms per idle moment.
- Still waited on: the server. On a cold server the hospital step waits ~50 s for its layers if run straight
  away (0131); open the demo once before presenting.
- Left as is: the mix step's influence slider re-encodes the heatmap each value (~30-50 ms a frame, the app's
  own heatmap path); a ~0.6 s presentation stall every ~11 s seen only in headless Chrome on this machine (no
  script runs in it; it recurs on an idle page).
- A step left early may now stop short of its last gestures (its chart's hovers); the step after brings the
  workbench where it needs it, as before.

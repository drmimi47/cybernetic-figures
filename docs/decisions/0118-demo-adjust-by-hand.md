# 0118 Demo: adjusting a perceptant by hand

Status: proposed (2026-11-10). Amends 0115 (the walkthrough's steps). UI and demo only; the viewer's posing
and the Weights tab are unchanged.

## Context
With Automatic Populate placing, typing and posing the household (0117), the demo's "Populate ·
perceptants" step only clicked through the Seed list. The author asked for it to show editing instead: a
mannequin clicked on the plan, its limbs turned a little in the viewer, then the Weights tab.

## Decision
- The step is **Populate · adjust by hand**. The cursor clicks the teenager on the plan (Results shows its
  mannequin), clicks its right upper arm in the viewer and drags the arm's x ring to lift it out to the side,
  then the head's to tilt it, and opens **Weights** and drags one layer's vertex along the spider chart.
- The viewer is a WebGL canvas, so the cursor cannot find its parts in the DOM. While it shows a figure, the
  viewer publishes a **probe** (`mannequin/probe.ts`, no three.js): where on screen a part is (the middle of
  its mesh, or a point along a bone) and, for the selected part, a point to take a ring by (on its near half,
  clear of the other rings) and where that point goes as the part turns. The cursor drags along that arc;
  the poser turns the part toward it as it does for a real pointer (`poser.ringPoint`).
- The engine gains two gestures for points with no element of their own: `clickAt` and `drag` (button held
  along a path, eased as one stroke).
- A part already selected is let go of first (Escape in the viewer): a part near it, the head beside a
  shoulder, would otherwise fall inside its rings.
- Replayed, the step first puts the teenager back in the pose the brief gave it (`DemoApp.briefPose`), so
  the arm does not turn further each time, and opens Results, where the viewer is.

## Consequences
- The poses the brief gives are shown to be a starting point, not a result.
- Measured: about 21 s once the household is placed.
- The Weights chart is still not read by Populate (0111); the step shows it being set.

## Amendment (2026-11-11): no Weights tab
At the author's request the step (step 8 of the walkthrough) no longer opens the Weights tab or drags its spider
chart; its card no longer mentions Weights. The author will say later where in the walkthrough the Weights tab is
shown. The step ends on the mannequin viewer after the head turns; its expected time is 21 s (was 25 s).

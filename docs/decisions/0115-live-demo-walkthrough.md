# 0115 A live demo walkthrough

Status: proposed (2026-11-10). UI only; the API, the field and Populate are unchanged. Since 0117 the
brief step types a brief naming what each person is doing and clicks Automatic Populate's Generate, which
places, types and poses the household; the Roll and casting steps are gone (nine steps). Since 0118 the step
after it adjusts a perceptant by hand: a limb turned in the viewer, then the Weights tab. Since 0131 and 0132
a hospital floor is populated with a hundred and timed after the brief, and compared with an estimate by hand.

## Context
The workbench is to be presented live, in under five minutes. Clicking through it by hand while talking is
slow and error-prone: the steps have to be added in order, the plan picked from fifty, layers shown and hidden,
seeds placed and typed one by one. A recording would be smooth but would not be the app, and could not answer
"what if" in front of the audience.

## Decision
- A **Demo** button before Parse in the top bar (a dotted green circle, the step shown's green) opens a card
  over the canvas: the step's title and two or three sentences, **Back**, **Replay** and **Next** (→ / ← and
  PageDown / PageUp, a presenter's clicker; Esc closes). The card is square (a sheet over the plan) and its
  three buttons share the Populate step's Generate / Roll style (one height, 8px corners, Next solid ink).
  It drags from anywhere but its buttons, kept inside the canvas, while a step plays too: only the real
  pointer moves it (the fake cursor's untrusted events are ignored), and the cursor still hovers whatever lies
  under it.
- Each step, as it opens, is **played by a fake cursor on the real workbench** (`web/src/demo/engine.ts`): it
  glides to the controls and works them with real DOM events (hovers, clicks, Ctrl-clicks, typing, menus,
  slider drags), and a dotted green ring marks what it is pointing at. Close stops a step where
  it is; Next, Back or Replay before it is done make it finish at once (0121).
- The walkthrough is **one list** (`web/src/demo/script.ts`): ten steps, each a title, a text and an async
  `run`. A run starts from any state (a step skipped or returned to) and first brings the workbench to what it
  shows, so steps can be reordered, cut or added without the others breaking.
- The demo opens **`swiss_8af7d4bf82`** (147 m², four bedrooms, two baths, a living-dining room, a balcony)
  and, for its household, **two adults, a teenager, a child and an elderly grandparent**: one person per
  bedroom, and every perceptant type shown. Automatic Populate is shown being given a brief naming them; it
  does not read the brief yet (ADR 0096), so the card says so and the cursor places five seeds with Roll and
  types them in the Seed list.
- **The view is restored before every step** (Next, Back, Replay): whatever the presenter zoomed, panned or
  picked meanwhile, the Select tool returns and the plan **glides** back to its fit (`Viewport` `glideKey`),
  eased over 0.3 to 0.7 s by how far it strayed, the centre in a line and the scale geometrically
  (`ease.ts viewBetween`), at once if it is already there. The step plays once it lands, so the cursor's
  sweeps over the plan and the ring land where they were written for. A pan or zoom during the glide takes over.
- **A progress bar per step** along the card's top: it fills over the step's expected time while the cursor
  plays (light green, "playing…"), holds at 94% if the step runs long, and turns solid green ("✓ ready", Next
  pulses once) the moment the step is done, red if it stopped on an error. The expected time is the script's
  guess (`ms`) until the step has run once in full, then its last full run, kept in this browser.
- **Preloaded** (`demo/preload.ts`, `prefetch.ts`): computing the demo plan's layers takes ~15 s cold and
  Path Activity's trips ~4 s on every ask (the server keeps the layers, not the trips). Once the plan opened
  with has its layers, the demo plan's layers and every layer's lines are fetched in the background and kept
  in the client by request, and `useLayerData` / `useLayerLines` take them at once; the mannequin viewer's code
  and the cast's figures load too. Measured: the switch to the demo plan in step 1 went from up to ~15 s to
  under 2 s, and the whole walkthrough's cursor time from ~102 s to ~71 s. The cost: right after the page loads,
  the server is busy with the demo plan for a few seconds (up to ~20 s on a cold server), which can delay the
  first actions on another plan.
- The sidebar starts **collapsed** (more room for the plan), and the demo's first step collapses it again.
- What the cursor need not click (lines off, the start state) the script sets through a small `DemoApp`
  handle App builds on every render; it also reads App's state from it to wait on (plan loaded, seeds placed,
  reports in).

## Consequences
- The demo exercises the app itself: a regression in a control the demo uses shows up as a stalled step with
  its error on the card.
- Copy and choreography change in one file. The step texts are kept short (tests: at most 45 words each,
  under three minutes read aloud in all).
- When Automatic Populate is wired, the brief step's text and the Roll / cast steps change to let it place
  and type the household.

## Amendment (2026-11-11): the Umwelt step on the plan
At the author's request the Umwelt step (step 10 of 11) is played on the plan, not on the report cards. The cursor
first sets Display to Field of view and, if any perceptant is selected, clicks empty floor beside the household to
clear it. It then hovers each perceptant's figure on the plan in order (about 1 s each), so each one's field of view
and report card show while it is under the cursor, and clicks **Perceptant 3 (the Teenager)**, whose field of view
the author likes best, found by its name and type, not by position. Next it drags a selection box over the plan
round the whole household (the Select tool's existing box select, ADR 0082), so every perceptant is selected and
every field of view drawn, and last it sets Display to **Vision z-buffer**. The card text is unchanged. Measured
about 21 s (was 15 s), and the same when replayed or reached with Back.

## Amendment (2026-11-11): no click in the Umwelt step; the mix step is Adjustable Weights
At the author's request the Umwelt step no longer clicks Perceptant 3: after hovering each perceptant it goes
straight to the selection box round the whole household, then Vision z-buffer. Measured about 18 s (was 21 s).
The mix step (step 5 of 11, `id: 'mix'`) is retitled **Adjustable Weights**, and its card names the calculation
as the code does it: the layers combine as a weighted arithmetic mean (`compose.combine`, ADR 0026, 0045), each
influence slider a linear 0-100% weight. Nothing in it is logarithmic; the one non-linear curve, Populate's
max(value, 0.05) ^ tolerance (ADR 0021, 0047), is a power curve and belongs to Populate, not to this step.

## Amendment (2026-11-11): step titles and cards for a live audience
At the author's request the step titles are renamed, in order: Upload or choose a drawing; Drawing data extraction;
Spatial analysis (1): Path Activity; Spatial analysis (2): Exterior Visibility; Drawings have adjustable weights;
Populate automatically or manually; EXAMPLE: Populating a hospital floor; User refinement along every step; Pick
your render style; Figures generate individual reports; Demo complete. Each card's text is shortened to match,
for an audience reading while the author presents; what the cards claim is unchanged (the mix card still names a
weighted average, not a logarithm). The workbench has no upload yet: the first step still picks a plan from the
menu.
Later the same day the render card drops "Renders are saved, so a replay costs nothing." and the Umwelt card drops
"Hover one to preview its field of view, or select all to compare.", and the fake cursor carries a soft green glow
round its tip at all times (`.demo-cursor::after`), in the highlight ring's green, so the audience can follow it.

## Amendment (2026-11-11): Parse shown on the plan, not in the list

Step 2 (Drawing data extraction) no longer walks the Results list. The cursor hovers the bathtub on the plan
(furniture), then the living-dining room, then clicks the corridor (shown alone, its card picked in the
Results) and clicks the canvas beside the plan to let it go, back to every element highlighted. The points
are found by asking the workbench's own plan picking (`DemoApp.parsedAt`, i.e. `elementAt`) over a screen
grid, so each hover lands where the plan really names that element at the current fit; the step selects
nothing left over first, so it runs from any state. About 10.5 s (was 16 s).

## Amendment (2026-11-11): sight along a walk, two steps before the end
Two steps go between the Umwelt step and *Demo complete* (ADR 0151): *EXAMPLE: What this figure can't see*
(an elderly patient with simulated peripheral field loss walks a hospital corridor; what it sees too late is
marked, then the nurse at the desk's view of the route) and *Perception feeds back into the design* (the
nurse's post dragged to the corridor junction and turned; the check runs again). Thirteen steps. A step may now
keep the view the step before left (`keepView`: no glide back to the fit first), as the second does. The
walks are fetched ahead after the hospital's layers. The Umwelt step's pauses are 2 s shorter (16 s).

## Amendment (2026-11-11): the nurse station example, the drawing revised
The two steps before *Demo complete* are now ADR 0152's: *EXAMPLE: Can the nurse station see its patients?*
(the nurse's field of view, the patient's routes grey and dotted, a ghost walking one; no narrowed field, no
panel) and *Perception feeds back into the design* (the plan drawing changes on screen: a wall comes out, the
desk becomes an L, the nurse moves to its corner and sees the patient's way). Both work from any state: each
puts the scene back first, the drawing as it was. Their `ms` are 16000 and 19500 from measurement.

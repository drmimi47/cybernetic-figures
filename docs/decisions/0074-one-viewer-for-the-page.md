# 0074 One mannequin viewer for the page; turn by default; plan list ungrouped

Status: accepted (2026-10-21). Amends 0054 (the viewer made per selection, bend the default axis) and
0070. The backend is unchanged.

## Context
The author asked for:
- turn to be the rotate axis chosen by default, not bend;
- less delay between selecting a mannequin (one or several) and the Participant type panel showing its
  viewer;
- the bold "swiss" heading removed from the plan list.

The viewer was made and thrown away with each selection, and each time it:
- made a WebGL context, composer and ambient-occlusion pass (~65 ms), then compiled their shaders on
  the first frame;
- built the mannequin (~240 ms: mannequin.js, normals, head and fitting).

That is over 300 ms per selection, and React's development mode mounts twice, so it ran twice.

## Decision
- **One viewer, kept** (`mannequin/viewer.ts`, `sharedStage`). The stage is made on first use and never
  disposed.
  - `MannequinView` moves its canvas into its box when shown and out when hidden, with
    `stage.attach()` / `detach()`. Detached, it stops drawing and keeps its size.
  - Its callbacks are routed to the viewer shown.
- **Mannequins cached** in the stage by type and height (the 6 latest, `FIGURES`). `show` swaps the
  figure on stage and sets its posture, or the default one; it no longer builds a figure it already
  has.
- **Built ahead.** When participants are on the plan, App asks for their (type, height) mannequins
  (`prepareMannequins`, up to 6). They are built one per idle moment, so the first selection of each
  finds its figure ready. The first one built also renders once, off screen, to compile the shaders.
- **Turn by default.** The rotate axis starts on turn (y) in the viewer, the stage and the poser.
- **Plan list.** The plan dropdown lists the plans without their source's group heading (`optgroup`).
  The workbench serves Swiss plans only (ADR 0065), so the heading said nothing.

Measured in the browser (development mode, 5 adults):
- Selecting a seed from an empty selection put its figure in the viewer 27 to 53 ms after the click.
  `show` itself took 1 to 6 ms.
- Before, the same selection took about 65 ms to make the stage and 210 to 285 ms in `show`, each
  twice.

## Consequences
- The viewer's GPU context and up to 6 mannequins stay in memory for the page.
- Building ahead still takes ~240 ms of main-thread time per new mannequin. It runs in idle moments
  after Generate or a type or height change, not when a seed is selected.
- With more than 6 distinct types and heights, a selection may still build its figure once.

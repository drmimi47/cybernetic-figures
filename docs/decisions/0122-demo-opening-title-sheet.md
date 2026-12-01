# 0122 Demo: an opening title sheet

Status: proposed (2026-11-10). Amends 0115 (the Demo button opened the first step at once). UI only.

## Context
The demo is presented at a review. The author asked for the Demo button to open first on the workbench
blurred, with the presenter, the occasion and the program set in the project's manner: "Patrick
Rodriguez, Review 2, CDP GSAPP", and a Begin button that fades the blur out.

## Decision
- **Demo opens on a title sheet** (`web/src/demo/Intro.tsx`) over the whole window: the workbench behind it
  blurred (14 px) and washed white, with the canvas's dot grid laid over the wash.
- **The sheet follows the workbench's own drawing.** It is square-cornered like the demo card, with hairline
  borders, and has two registration ticks at its corners like a drawing sheet. On it:
  - the Demo button's dotted green mark and a mono eyebrow, "Live demo · workbench";
  - the title and subtitle (`brand.ts`), in Inter set tight;
  - the four steps (Parse, Syntax, Populate, Umwelt) drawn as the top bar draws them: numbered circles on a
    dashed line;
  - a **title block** like a drawing's, three cells under an ink rule with mono labels: Presented by
    *Patrick Rodriguez*, Occasion *Review 2*, Program *CDP GSAPP* (`PRESENTER`, `OCCASION`, `PROGRAM`);
  - **Begin →**, styled as Populate's Generate button (40 px, solid ink, 8 px corners), with the keys beside it.
- The sheet rises in and the steps follow one by one. **Begin** (or Enter, Space, →, PageDown) fades the blur,
  the wash and the sheet out together over 0.65 s. The walkthrough's first step plays only then: the
  cursor does not move under the blur. Esc leaves the demo from the sheet as from any step.
- Reduced motion: no rise or fade, Begin starts at once.

## Consequences
- The opening is static text, so it shows at once, while the demo plan preloads behind it.
- The presenter, occasion and program are three constants in `Intro.tsx`, changed there for another review.

## Amendment (2026-11-11)
The two registration ticks at the sheet's corners are removed, at the author's request: the sheet is a plain box.

## Amendment (2026-11-11): the title block as one line
The title block's mono labels (Presented by, Occasion, Program) are removed at the author's request, and its
table is gone: one line, *Patrick Rodriguez · Review 2 · CDP GSAPP*, under the steps.
The eyebrow is now just "Live demo" (no "workbench").
The title page is spaced as the text pages: the steps start flush with the title and are drawn a little larger
(30 px dots, 12 px labels); the title page takes the first text page's height (that page laid unseen in the same
cell), so the presenter's line, set as the pages' text, sits exactly where Project Brief's last line does; the
spare height is shared evenly above the steps and above that line.

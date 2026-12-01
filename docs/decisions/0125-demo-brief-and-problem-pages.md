# 0125 Demo: the project brief and the problem on the title sheet

Status: proposed (2026-11-10). Amends 0122 (Begin left the title sheet at once).

## Context
After the title (0122), the author wants the talk framed before the workbench is shown: the project brief,
then the problem, on the same floating sheet while the workbench is still blurred behind it.

## Decision
- **Begin →** no longer fades the sheet out: it turns it to **Project brief**, and **Next →** to
  **The problem**. Each page is a mono eyebrow ("Before the demo · 1 of 2"), a title and a paragraph or two
  (`PAGES` in `web/src/demo/Intro.tsx`; placeholder lorem ipsum until written).
- **One sheet.** The sheet keeps the title page's size; only its content changes, sliding in over 0.32 s.
  Back sits at its bottom left, Next at its bottom right, in the Begin button's style.
- Next on the last page fades the blur and the sheet out as Begin did, and the walkthrough's first step,
  Choose a drawing (0124), plays. Keys: Enter, Space, → or PageDown turn on; ← or PageUp turn back; Esc leaves.
- The walkthrough's cards are unchanged: the brief and the problem are not steps.

## Consequences
- The plan keeps loading behind the sheet (0123) while the brief and the problem are read; the status shows
  on the title page only.
- The pages' texts are not under the script's word limits (the cards'); they are read at the presenter's pace.

## Amendment (2026-11-11)
The sheet now has four pages after the title: **Project Brief**, **The Problem and Research Question** (replacing
**The problem**), **Why This Is Important to Me** and **Project Scope**, in the author's own words (only
capitalization and punctuation touched), titles in title case. A
paragraph may set a phrase in bold (`**...**`, used sparingly), and a paragraph wholly in backticks is one mono
line: the scope page's loop, `environment → human → figure ⇄ figure → environment → human → …`.
The sheet no longer keeps the title page's height: it takes its tallest page's height on every page, the title
included (each text page laid unseen in the same grid cell as the page shown), so it never changes size as the
pages turn. Page titles are 30 px so the longest stays on one line.

## Amendment (2026-11-11): the workflow image page
A fifth page follows **Project Brief**: the author's workflow diagram alone (`web/src/demo/workflow.png`, a copy of
`image-archive/webflow-midterm-LIVE.png`), no title or eyebrow; its name ("The workflow") is read by assistive tech only and the
image carries a full alt text. While it is up the sheet widens (`.intro-sheet.wide`, width transitioned over
0.42 s) to as large as the window allows at the image's proportion (at most 1400 px), and narrows back to the
text pages' size when the page is left either way. The image is fetched on mount so the widened sheet never
waits on it. The text pages still share one height (only text pages are laid as sizers); the image page's
height follows its width. The intro is now the title plus five pages: six Begin / Next presses to the first step.

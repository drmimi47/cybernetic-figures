# 0126 Demo: the card in green

Status: proposed (2026-11-10). Amends 0115 (the card was white, as the workbench's panels).

## Context
The walkthrough's card was white with a hairline, like the workbench's own panels, and read as one of them.
The author wants it primarily green, so it stands out as the demo's and not the app's.

## Decision
- The card is filled with the Demo button's green (`#37b24d`, between its ring and its tick) with a darker
  green hairline (`#2f9e44`).
- Over it the workbench's ink, lines and muted greys are retinted, on the card only, to a deep green-black
  (`#0c2a13`, its lines and greys as its translucencies): the title, the text, the count and "✓ ready".
  The text is about 7:1 against the green.
- **Next** stays solid ink with white text; **Back** and **Replay** are outlined over a lighter green
  (white at 22%, 40% on hover). Next's pulse as a step finishes is white.
- The progress bar fills white at half strength while the cursor plays and solid white once the step is
  done; the dots are white for steps seen and ink for the step shown. Errors are a deep red, bold. Focus rings
  are ink.
- The title sheet before the walkthrough (0122, 0125) stays white.

## Consequences
- The card no longer looks like a workbench panel; the cursor's dotted green ring and the Demo button share its
  green.

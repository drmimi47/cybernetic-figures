# 0109 Sense shown as Umwelt; placeholders for positioning mannequins

Status: proposed (2026-10-28). Amends 0087 (the Sense step's name in the workbench) and 0108 (Syntax's
placeholders). Labels and placeholders only: the backend, the API and the code's names are unchanged. The placeholders
get disabled influence sliders (0112).

## Context
- **The step's name.** The author asked for a name for the Sense step that says the mannequins see the
  spaces they stand in, after cybernetics: objects in the system that inform it. Of the names weighed, the
  author chose **Umwelt**. Von Uexküll's term names the world as one creature perceives it, which is what
  each participant's report is: its own world, fed back to the system.
- **The placeholders.** 0108's placeholders (Waiting spots, Axial lines, Access graph) were readings of the
  plan, not aids to placing figures. The author asked instead for layers that give a mannequin what the
  heatmaps do not, and chose three:
  - Focal points;
  - Approach axes;
  - Wall edges, renamed to sound computed rather than plain geometry. Not every edge qualifies: only those
    a body would sensibly lean on.

## Decision
- **Umwelt** is the step's label in the top bar, its Add step entry, the Reports list's heading
  ("Umwelt reports") and the Markdown export's title.
  - The code, the API, the backend, ADRs and comments keep `sense` and "the Sense step", as 0049 kept code
    names when labels changed.
- **Syntax's placeholders under Layers**, each a card marked "coming later":
  - **Focal points** (points and arrows) give a **facing**. They mark what each room's geometry points at:
    its windows' centres, the doorway opposite, the far end of its long axis. Each seed in the room is
    turned toward one of them. Today only Exterior Visibility gives headings, and only toward views out.
  - **Approach axes** (short lines at doorways) give **a spot and a facing at thresholds**. Each is the line
    straight out from a doorway or the entrance, where someone about to pass through stands facing the
    opening. Path Activity only brightens there.
  - **Refuge edges** (ranked wall segments) give **something to lean on**, after Appleton's prospect and
    refuge. They are stretches of wall worth leaning on: long enough for a body, clear of doors, corners and
    narrow passages, and with a good view of the room's middle. Each is scored, so a threshold (a slider,
    when built) keeps only the best.
- Each card holds only its description. The "draws …, not a heatmap" line and Layers' line on what it
  holds are removed.
- When built, each needs its own decision on what it reads from the PlanModel and its parameters (no
  tunable constants inside `compute`). The rules for layers apply: plan geometry only, and no activity
  inference (ADR 0003, 0015). Leaning and facing are offered as poses a body could take there, not as
  guesses at what anyone is doing.

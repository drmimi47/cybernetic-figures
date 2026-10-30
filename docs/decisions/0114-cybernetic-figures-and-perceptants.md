# 0114 Cybernetic Figures, and perceptants

Status: proposed (2026-10-30). Amends 0049 (participant types: the UI's term) and 0098 (participants' names).
Labels only: the API, the backend's computations and the code's names are unchanged.

## Context
The author named the project **Cybernetic Figures**, with the subtitle **Perceptants in an Architecture of
Intention**, and asked for the workbench to call its figures perceptants: Perceptant 1, Perceptant 2, and so
on. It follows 0109's Umwelt: a figure placed in the plan perceives the space it stands in and reports it
back to the system. The workbench called such a figure a participant and named it by its type and seed
number (Adult 3).

## Decision
- **Title and subtitle.** The sidebar shows Cybernetic Figures with the subtitle under it (`web/src/brand.ts`
  holds both). The page title, the page's description, `kinematic_entourage.TITLE` and `SUBTITLE` (read by the
  API's title and `ke --help`), `pyproject.toml`'s description, `workbench.cmd`'s window title and CLAUDE.md
  repeat them. The root README holds only the two, until the author writes the rest.
- **Perceptant N.** A seed with a participant type is named Perceptant and its number among the seeds with a
  type, in placement order, e.g. Perceptant 3, on its tab on the plan in Umwelt and in the Weights tab. Plain
  seeds don't count, so the only perceptant among five seeds is Perceptant 1, whichever seed it is (the author's
  correction, 2026-10-30; the number was the placement index + 1). Hidden perceptants do count, so showing or
  hiding one renames no other. Its Seed list row adds its type (Perceptant 3 · Adult), as do its report card and
  the Markdown reports (Perceptant 3 (Adult)); the JSON reports give the name beside the type. A plain seed (no
  type) stays a Seed: it has no eyes and reports nothing.
- **Perceptant in the UI's text.** The Participant type card is the Perceptant type card, and the hints,
  tooltips, the Reports count and the steps' hints say perceptant(s).
- The code, the API, comments and earlier ADRs keep "participant", as 0049 and 0109 kept code names when
  labels changed. The package keeps the name kinematic-entourage.

## Consequences
- A name no longer says the figure's type; the type stays beside it in the Seed list and on the report
  card, and in the Perceptant type card.
- The author renamed the repository and its folder cybernetic-figures (2026-10-30). Renaming the package or the
  code's "participant" would be a separate decision.

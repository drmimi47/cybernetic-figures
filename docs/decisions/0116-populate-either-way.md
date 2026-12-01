# 0116 Populate: automatic or manual, either way

Status: proposed (2026-11-10). UI only; Populate's placement is unchanged. Automatic Populate's Generate
now reads the brief (0117): the placeholder below is replaced.

## Context
Populate's Configuration tab stacks Automatic Populate (a brief, ADR 0096) over Manual Populate (seeds,
tolerance, the layers' mix, Generate and Roll). Only the manual part had a Generate, so the brief read as a
note to the manual options rather than a way of populating on its own.

## Decision
- Automatic Populate gets its own **Generate**, the same button as Manual Populate's (full width, 40 px, solid
  ink, 8px corners), directly under the brief.
- A bold **- OR -** stands between the two sections: two ways to populate, pick one.
- Automatic Populate still doesn't read the brief (ADR 0096). Until it does, its Generate is a placeholder,
  as the planned layers and the Weights chart are (ADR 0111, 0112): a click says so in a toast and points to
  Manual Populate's Generate (with no brief written yet, it asks for one and focuses the field).

## Consequences
- The panel shows the intended choice now; wiring the brief later changes only what the button does.
- The demo (ADR 0115) clicks Manual Populate's Generate and Roll, scoped to that section.

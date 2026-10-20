# 0035 User type sets the shoulder width

Status: accepted (2026-10-19). Builds on 0019 (shoulder width 19"). Placed people can be typed individually since 0036; the default is Unspecified since 0037.

## Context
The author asked for a User type choice in the workbench's Population panel (Child, Teenager,
Adult, Elderly) that sets the shoulder width of the people each Populate places, keeping it
straightforward and without further assumptions for now.

## Decision
- A **user type** dropdown in the Population panel (always shown once a plan is loaded). Each type is
  one shoulder width, and choosing it sets the body radius (half the width) exactly as the shoulder
  width slider does: the layers are recomputed for that body and any placed people are redrawn.
- Widths (`web/src/userTypes.ts`), rounded typical values, one per type:

  | type | shoulder width |
  |---|---|
  | Child | 12" |
  | Teenager | 16" |
  | Adult | 19" (ADR 0019, the default) |
  | Elderly | 18" |

- Only the width changes. No height, pace, posture, activity or placement rule differs by type
  (ADR 0015 still holds: no activity or body-type classification of where people go).
- The slider stays; a width that matches no type shows as Custom. Its range starts at 10" (was 14")
  so a child fits on it. The Population card lists the user type of the last Populate.

## Consequences
- Narrower bodies fit more floor: a child reaches gaps and doors an adult does not, and the
  circulation and turning layers are recomputed for that body radius.
- One type per Populate: a mixed crowd needs separate runs. The widths are placeholders to replace
  with a cited anthropometric table (age bands, sexes) when the user types are refined.

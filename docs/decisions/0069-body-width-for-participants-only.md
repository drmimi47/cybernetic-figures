# 0069 Body width only for participants; a plain seed takes the default body

Status: accepted (2026-10-21). Amends 0037 and 0049 (a plain seed sized by the body width alone) and
0063 (the mobility aid a participant's). The backend is unchanged.

## Context
The author asked for the Body width slider to show only once a participant type other than the default
"Seed (no type)" is chosen.

Until now the slider made a seed plain: letting go of it set the selected seeds, or the next Generate, to
Seed (no type) at that width. Hidden for plain seeds, it would have vanished under the pointer the first
time it was used.

## Decision
- **Shown for participants only.** The slider follows the mobility aid's rule (ADR 0063).
  - It shows while every selected seed has a participant type, or, with none selected, while the next
    Generate's type is one.
  - The aid and the slider share that test (`forParticipants`).
- **The width keeps the type.** Letting go of the slider gives the selected participants that width and
  keeps their type; with none selected, the next Generate's participants get it.
  - It drops a mobility aid, as before; with the aid on, the slider stays locked at the aid's clear width.
  - A selected seed that no longer fits moves the least distance (ADR 0066).
- **A plain seed takes the default body** (the server's `body_radius`, 19" wide).
  - Choosing Seed (no type) gives the selected seeds, or the next Generate, that body. It drops the
    aid as before, and drops any width set.
  - Choosing a type still sets that type's shoulder width.

## Consequences
- A plain seed's width can no longer be set. To place seeds of another width, give them a type.
- A participant's width sets their body circle, the clearance Generate and Move keep. Their mannequin
  stays fitted to their type's mean shoulder width (ADR 0053), so a width far from the type's draws the
  circle wider or narrower than the figure.

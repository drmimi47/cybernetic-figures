# 0104 The Seed list anchored at the foot of Populate's Results

Status: superseded by 0106 (2026-10-27). Amended 0096 (Populate's Results tab). The backend is unchanged.

## Context
Populate's Results tab scrolled as one column: Participant type (with the mannequin viewer and the body
controls), the Seed list, then Display. The Participant type card is tall, so the Seed list was often out
of view. The author asked for the Seed list to be anchored at the bottom, as Syntax's Cell inspector is
(0102).

## Decision
- In Results, the panel's body holds Participant type and Display and scrolls on its own. The **Seed list
  sits under it in the same footer as the Cell inspector** (`.panel-foot`, ruled off at the top).
- The footer is at most half the panel's height, and the list scrolls inside it past that, so a long list
  of seeds cannot squeeze out the cards above.
- Display now follows Participant type directly. Configuration has no footer.

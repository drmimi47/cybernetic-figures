# 0103 A selected report keeps its field of view; the tool dock always shows every tool

Status: proposed (2026-10-27). Amends 0101 (which fields of view Sense draws) and 0099 (which tools the dock
shows). The backend is unchanged.

## Context
Sense drew a participant's field of view only while it was hovered (0101). Clicking a report selected the
participant, but its field disappeared as soon as the pointer left the card. The tool dock hid Copy pose and
Delete until seeds were on the plan, so it changed width between steps. The author asked for a clicked
report to keep its field on the drawing, and for every tool to stay in the dock, dimmed when it does not
apply.

## Decision
- **Sense draws the fields of the participant hovered and of every participant selected.** Clicking a
  report card (or the participant on the plan) selects it and keeps its field drawn; clicking the card
  again, or empty floor, deselects it and the field goes. Selecting several keeps all their fields.
- **The tool dock always shows Select, Measure, Copy pose and Delete**, in every step. A tool that does not
  apply is disabled and dimmed (the buttons' disabled style). Copy pose applies with one mannequin selected
  (0097), and Delete with seeds selected. Its tooltip still says what it needs.

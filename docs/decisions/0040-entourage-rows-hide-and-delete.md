# 0040 Entourage rows: hide and delete people

Status: accepted (2026-10-20). Amends 0037 (Entourage list rows).

## Context
The author asked for a visibility button and a delete button on each person in Layers > Entourage,
and for the shoulder width and layer value to be removed from the rows.

## Decision
- **Rows** show the number and user type, then an eye and a bin. Clicking the row still selects
  (click / Ctrl / Shift, ADR 0037). The buttons act on their own row only and don't change the selection.
  Shoulder width and layer value are left off the rows; they stay in the dot's tooltip and the
  Population card.
- **Hide** takes a person off the plan: they aren't drawn, a drag box doesn't pick them, and they
  don't count for overlaps. Their row is dimmed with a struck-through eye. Selected in the list, they can
  still be edited in the Population panel. The Population card counts them ("· N hidden"). Hiding
  belongs to one arrangement, and a new Populate starts with everyone shown.
- **Delete** removes the person from the arrangement in the browser. The rest keep their type, size,
  selection and visibility, renumbered. The arrangement's requested count drops with it, so a
  shoulder-width redraw places the remaining number. There is no undo: Populate again to start over.

## Consequences
- Deleting and hiding exist only in the workbench. The server's placements don't change, and nothing is
  exported yet.

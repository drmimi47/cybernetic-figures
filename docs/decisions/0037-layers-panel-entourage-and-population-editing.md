# 0037 Layers panel with Entourage; the Population panel edits the selection

Status: accepted (2026-10-19). Amends 0035 (user type default) and 0036 (selection, assignment).

## Context
The author asked to rename the Heatmap layers panel to Layers, holding two sections: Heatmap (the
layers) and Entourage (the people placed); people can be selected there one at a time or several, and
customised in the Population panel; the shoulder width slider moves into the Population panel; and by
default no user type is chosen, the size coming from the shoulder width alone.

## Decision
- **Layers** panel: *Heatmap* (the layer list, unchanged) and *Entourage*: one row per placed person
  with its user type, shoulder width and layer value. Click selects one, Ctrl / Cmd-click adds or
  removes one, Shift-click selects a range from the last row clicked. It is the same selection as on
  the plan (click, drag box, ADR 0036); the panel shows "N of M" selected.
- **Population** panel holds the User type dropdown and the Shoulder width slider (moved from the
  plan card). Both edit the selected people when any are selected (a note says "editing N selected");
  otherwise the whole arrangement and the next Populate, as before.
  - A type sets the person's shoulder width to that type's (ADR 0035). The slider sets a width and
    makes the type Unspecified (a custom width). With people selected, only they change, in place.
- **Unspecified** is the default user type: the shoulder width alone sizes people (19" by default,
  ADR 0019). A matching width no longer labels people as a type; only choosing one does.
- Customisations belong to one arrangement, as in 0036: a new Populate, dice roll or arrangement-wide
  width starts everyone at the arrangement's type and width.

## Consequences
- Overlaps after enlarging people in place are marked red, as in 0036; wall clearance is not checked.
- Large arrangements make a long Entourage list (up to 500 rows); the panel scrolls.

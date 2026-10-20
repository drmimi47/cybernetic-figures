# 0036 Assign user types to placed people

Status: accepted (2026-10-19). Amends 0035 (one user type per Populate). Entourage list and panel editing in 0037.

## Context
The author asked to click a placed person, or drag a box over several, and assign them a user type,
so one arrangement can mix children, teenagers, adults and elderly people.

## Decision
- **Selecting**, while people are on the plan: click a person to select them; drag a box on the plan
  to select everyone inside it; Shift / Ctrl / Cmd adds to the selection (Shift-click toggles one);
  a click on empty floor clears it. Selected people are outlined in orange.
- **Panning** moves off the left button while people are shown: right- or middle-drag, or Space +
  drag (scroll zoom and double-click fit are unchanged). Without people, left-drag pans as before.
  The hint in the corner says which applies.
- **Assigning**: with people selected, the Population panel's User type dropdown ("N selected",
  Mixed when they differ) assigns the chosen type to them; each is redrawn at that type's shoulder
  width (ADR 0035) where they stand. With nobody selected it sets the type of the next Populate, as
  in 0035. The panel lists the mix ("Child 4 · Adult 6").
- Assignments belong to one arrangement, in the workbench only: a new Populate, a dice roll or a new
  shoulder width starts untyped. The server is not asked; positions are not resampled.

## Consequences
- A larger type assigned in place may overlap a neighbour: those people turn red and the panel says
  how many (checked from positions and each person's width). Populate again to respace.
- Not checked: whether a larger body still clears the walls where it stands (Populate's fit test ran
  for the arrangement's body). Typing someone up in a tight spot can push their outline into a wall.
- Mixed-type sampling by the server (each type's own fit mask and spacing) is left for when the user
  types are refined.

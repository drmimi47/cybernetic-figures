# 0093 Parse: every result highlighted, named on hover, isolated when selected; Silent results

Status: proposed (2026-10-27). Amends 0076 (which results Parse highlights, and what the tab says). The
backend is unchanged.

## Context
Parse used to tint only the result hovered or selected (0076). The author had found that a plan with every
feature coloured, as debug view did, made it hard to tell which element a result stood for. The author has
now asked for the opposite default:
- every highlight shown when a plan loads, so the drawing reads as colourful and parsed;
- a result's name shown once the pointer is over it;
- a click on a result hiding every other highlight, so that one stands alone;
- a result that draws nothing on the plan saying so in its tag. Otherwise a card with no highlight looks like
  a display bug.

Isolating the selected result keeps what 0076 was after: it stays clear which element a result stands for.

## Decision
- **Every result is highlighted by default** in its kind's colour (0080). Highlights are drawn in a fixed
  order, the first underneath (`parsed.ts` `markOrder`): the walkable floor, the rooms, the walls, then the
  furniture, text, windows, doors, entrances and warnings. Small and thin elements stay visible over large
  ones.
- **Hovering names a result.** Hovering its card, or the element itself on the plan (the same pick as a
  click: a door, window or text within 6 px, else furniture, a wall, a room), makes its highlight stronger
  and puts its name (the card's title) on the tab. Before, the tab gave its kind. A name longer than
  40 characters is cut short with an ellipsis. Its card is marked in its kind's colour (border and a
  light tint). When the element is hovered on the plan, its card also scrolls into view; a card hovered in
  the list leaves the list where it is.
- **Selecting isolates a result.** A selected result is the only highlight on the plan, named. Hovering
  others adds nothing while one is selected. Clicking the card again, or on empty plan, shows them all
  again.
- **Silent results.** A result with no geometry (the source, or a warning that names no door or window) is
  tagged "Source (Silent)" or "Warning (Silent)" (`isSilent`), with a tooltip saying there is nothing to show on
  the drawing. The Markdown and JSON views are unchanged.
- `Marks` is memoised: with every result drawn, it only re-renders when the highlights or the zoom change.

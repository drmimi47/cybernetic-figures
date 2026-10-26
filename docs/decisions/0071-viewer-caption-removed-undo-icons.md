# 0071 Viewer caption removed; undo and redo as icon chips beside the axes

Status: accepted (2026-10-21). Amends 0053 (the viewer's caption), 0061 (undo / redo links) and 0070.
The backend is unchanged. The axis chips are gone; undo and redo sit in the posing head line (0079).

## Context
The caption under the mannequin viewer repeated what the Seeds card shows, for example
`Adult 5'-6" tall · 19″ wide` and `1 of 5 selected`: the participant type above it, and the height and
width sliders below. The author asked for:
- the caption removed;
- the ROTATE label removed;
- undo and redo moved onto the row of turn, bend and tilt chips, as icons that fit in with them.

## Decision
- **No caption.** `MannequinView` lost its caption and its `of` prop. When several seeds are selected,
  the viewer still shows one of them, picked at random (ADR 0054).
- **One row.** The chips row now holds turn, bend and tilt, then undo and redo.
  - Undo and redo are round chips 28 px wide, set a little apart from the axes. They show `UndoIcon` and
    `RedoIcon` (`icons.tsx`: an arrow curving back, an arrow curving on).
  - They are dimmed while there is nothing to step to. Their tooltips name the keys.
  - The three axis chips share the rest of the width.
- **Above the row.** The ROTATE label is gone. What remains is the part grabbed (or "drag a part to
  pose") on the left, and "reset pose" on the right while a pose is set.

## Consequences
- How many seeds are selected is now shown only by the Seed list.

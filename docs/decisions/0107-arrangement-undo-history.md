# 0107 One undo history for the arrangement; History button removed; a shorter Seed list

Status: proposed (2026-10-27). Extends 0061 (undo and redo for posing) to every edit of the arrangement;
amends 0076 and 0096 (the panel tabs' History placeholder) and 0106 (the Seed list's height). The backend is
unchanged.

## Context
Only posing could be undone (0061), from the mannequin viewer's chips or Ctrl / Cmd + Z while the viewer
showed. Moving seeds, Copy pose and deleting seeds could not be taken back. The panel tabs carried a
History button that did nothing ("coming later"). The author asked for:
- the History button to go;
- undo and redo that work silently in the background, until they get a button of their own, for what the
  user does to the seeds and mannequins: moving them, Copy pose, deleting them and the like;
- at most 50 steps, so the history does not slow the page;
- a Seed list that takes less room, so the mannequin viewer under it does not seem about to be cut off.

## Decision
- **One history for the arrangement** (App's `History`). Each step is a snapshot of the arrangement and
  its edits (`Population` and `Edits`: placements, participants, poses, shown or hidden, selection) as they
  were before an action. Snapshots share what did not change, so a step is cheap. At most **50 steps** are
  kept (`HISTORY`); a new action clears what was left to redo.
- **What is recorded:**
  - seeds moved by hand (a drag or the gumball), each drop;
  - seeds deleted (a row's bin, the dock's Delete, the Delete key);
  - Copy pose, each click;
  - a pose set in the viewer, each drag or Reset pose;
  - seeds shown or hidden in the Seed list;
  - a participant changed for the selected seeds: type, mobility aid, body width or height.

  A seed refitted after its body widens is part of the step that widened it.
- **One step per pointer gesture.** A drag that changes the arrangement as it goes (posing, an eye dragged
  over rows) records the state before it once. A key, or an action after the pointer is up, records each
  time.
- **Not recorded:** selection alone, the next Generate's settings, and Syntax's layers. A new Generate (or
  roll) starts a new history: undo does not bring back an earlier arrangement.
- **Keys:** Ctrl / Cmd + Z undoes, and Ctrl / Cmd + Shift + Z or Ctrl + Y redoes, in every step, except
  while typing in a field. The viewer's undo and redo chips step through the same history (they were the
  posing history's). There is no other button yet.
- **History button removed** from the panel tabs, with its icon and style.
- **The Seed list's rows scroll past a quarter of the window** (was 40%, 0106).

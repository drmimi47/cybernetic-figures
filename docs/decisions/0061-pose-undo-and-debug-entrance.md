# 0061 Undo and redo for posing; debug view leaves the entrance arrow to its chip

Status: accepted (2026-10-21). Adds to 0055 (posing seeds in the viewer). Display only for the
entrance arrow. The API and the backend are unchanged. The posing history became the arrangement's (0107).

## Context
The author asked for two fixes:
- an undo and redo history of up to 50 actions for editing the mannequin in the Seeds card's viewer;
- debug view should no longer show the entrance triangle, since it has its own Display chip.

## Decision
- **Undo history** (App `PoseLog`, MannequinView). One step is one drag on the mannequin, or one
  reset pose. A step records the seeds it posed (the selected ones with a participant type), their
  postures before it, and the posture it gave them.
  - The viewer reports postures a few times a second while a drag goes on. The first opens the step,
    and the later ones update it. The stage marks the report at the drag's end as final, which closes
    the step, so a drag never makes more than one step.
  - Undo puts the step's seeds back in their postures from before it. Redo gives them its posture
    again. The plan figures and the viewer follow either way.
  - Up to 50 steps (`POSE_HISTORY`) are kept; the oldest goes first. A new pose after an undo clears
    the redo steps.
  - The history belongs to the arrangement, as the seeds' other edits do. Generate or deleting seeds
    clears it.
- **Controls.** `undo` and `redo` links sit beside `reset pose` in the viewer. They are greyed out
  when there is nothing to step to. While the viewer is shown, Ctrl / Cmd + Z undoes, and Ctrl / Cmd +
  Shift + Z or Ctrl + Y redoes, except while typing in a field.
- **Debug view** draws doors and windows whatever their chips say, but no longer the entrance arrow.
  The arrow shows only with its own `entrance` chip, in debug view too, in its debug colour there.

Checked in the browser:
- Two drags, then undo, undo, redo and the three shortcuts: each step returned both selected seeds'
  plan figures to the pixel-identical earlier image.
- After 58 drags, exactly 50 undos and 50 redos were possible.
- A drag after an undo cleared redo.
- With debug view on there were 0 entrance arrows, and 1 once the entrance chip was on.

## Consequences
- The history covers posing only. A change of type, width, visibility or selection is not a step.
- Undo restores the seeds a step posed, even if the selection has changed since.

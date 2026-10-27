# 0095 Display: the chips removed; Body circles a checkbox card

Status: proposed (2026-10-27). Amends 0065 (the `circles` chip), 0050 (the walkable chip) and the Display
chips for labels, windows, doors and the entrance arrow. The backend is unchanged. The Field of view card
is removed; Sense draws the field of the participant hovered (0101). The card moves to Sense (0105).

## Context
The Populate panel's Display card had two kinds of control: checkbox cards for Field of view and Vision
z-buffer, and a row of pill-shaped chips (labels, windows, doors, entrance, walkable, circles). The author
asked for the circles chip to be a checkbox card like the other two, and for the other chips to be removed.

## Decision
- **Body circles is a checkbox card** under Field of view and Vision z-buffer. Its name is "Body circles",
  its line "Each seed's clearance at true size, dashed.", and its tooltip is the chip's. It is never
  disabled: plain seeds have body circles too. It still starts ticked, and hover, selection and overlaps
  still show a circle when it is off.
- **The chips are removed**: labels, windows, doors, entrance and walkable. Each started off, so those plan
  features (room labels, windows and doors drawn in a dealt colour, the entrance arrow, the walkable floor
  fill) are no longer shown in any step. Parse's Results still highlight every one of them (0093). The
  `.chips` styles and the chips' checkbox styles are removed; `.chip` stays for the mannequin's undo and
  redo.
- Kept, now unreachable: the `OverlayOptions` fields `labels`, `doors`, `windows`, `entrance` and `walkable`,
  and the drawing code behind them (`PlanOverlay`, `SpaceLabels`, the dealt feature hues). Removing them, or
  bringing a feature back another way, is a later decision.

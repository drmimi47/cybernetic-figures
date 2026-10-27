# 0101 Sense draws the field of view of the participant hovered

Status: proposed (2026-10-27). Amends 0095 (Populate's Display card), 0087 and 0098 (the Sense step's plan).
The backend is unchanged. Those selected keep their fields drawn too (0103). Display moves to Sense (0105).

## Context
Populate's Display card had a Field of view checkbox that drew every mannequin's field of view (0060), and
Sense drew all of them at once. With several participants, the fields overlapped and no one field could be
read against its report. The author asked for Sense to show a mannequin's field of view when its report is
hovered, and for the Field of view checkbox to go, since the field of view now belongs to Sense.

## Decision
- **In Sense, one field of view at a time:** the participant hovered, on its report card or on the plan
  (the same hover that marks the card, 0098), has its field of view drawn in its colour. With none
  hovered, none is drawn. The fields are still cast for every participant on entering Sense, so a hover
  draws at once.
- **The Field of view checkbox is removed** from Populate's Display card (and `OverlayOptions.fov`). Vision
  z-buffer and Body circles stay. Vision z-buffer now deals the fields' colours each time it is switched
  on, as Field of view did.
- Populate draws no field of view; the mannequin viewer's Show view checkbox (0086) is unchanged.

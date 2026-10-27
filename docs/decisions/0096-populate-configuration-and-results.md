# 0096 Populate: Configuration and Results tabs; instructions (not wired)

Status: proposed (2026-10-27). Amends 0094 (where Seed placement sits) and 0076 (Populate's single
Participants tab). The backend is unchanged. Later renamed: Instructions is "Automatic Populate", without
the line on what Populate will do with it, and Seed placement is "Manual Populate", both in one heading style.
The Seed list is anchored at the foot of Results (0104).

## Context
The author asked for Populate to have a Configuration and a Results tab, as Parse has, and for
Configuration to have an Instructions box. In that box the user gives the program more context: what the
building is, where it is, who uses it. From that, Populate is to choose the best number of seeds and the
participants. Only the interface is wanted for now; nothing reads the text yet.

Asked where the panel's existing cards should go, the author chose inputs in Configuration and outputs in
Results.

## Decision
- **Shared tabs** (`PanelTabs`): Configuration and Results, with History (not wired) at the end, for Parse
  and Populate. Populate shows its roll count in History's place while Roll plays.
- **Configuration** has:
  - **Instructions** (Optional, `PopulateInstructions`): a line asking for the building and the people in it
    (what it is, where it is, when it is busy, who comes), and a resizable text box with an example
    placeholder. The text is kept while the page is open. It is not sent anywhere or read by Generate.
  - **Seed placement** under it, unchanged: seeds, tolerance, the heatmap layers' mix, Generate and Roll.
- **Results** has the Participant type card first (0094), then the Seed list and Display. The Seed list's
  empty hint now says to generate in Configuration.
- Populate opens on Configuration. Picking a seed on the plan switches to Results, as a pick on the plan
  does in Parse.
- The Participant type card still sets the type for the next Generate when no seed is selected. It is now
  in Results while Generate is in Configuration. Choosing a type before generating means visiting Results
  first, until the instructions choose the participants.

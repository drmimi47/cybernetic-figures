# 0076 Pipeline shell: sidebar, steps, canvas beside a panel; Parse results

Status: proposed (2026-10-25), on branch `ui-ux-updates`. Amends 0048 (the bottom toolbar, the top dock)
and the floating HUD layout of the workbench. The backend is unchanged. The Results tags take a colour per kind (0080).
A fourth step, Sense, follows Populate (0087). Debug view, kept here for later use, is removed (0092).
Every result is now highlighted by default, named on hover and shown alone when selected; a result with
nothing to draw is tagged Silent (0093). Populate's panel puts the Participant type card first (0094).

## Context
The author asked to explore a new layout, modelled on unstructured.io's document-parsing page and sketched
over the workbench:
- a collapsible dark sidebar on the left, for pages to come (home, support, sign-in);
- the plan on a canvas taking about half the screen, not the full window;
- a panel on the right whose content depends on the step of the pipeline the user is in;
- the pipeline itself shown as steps, since placing and posing figures is a sequence: parse the plan,
  compute its heatmap layers (Syntax), then populate it.

This first pass covers the shell and the Parse step: the plan loaded and parsed, with what was found listed on the right to check and adjust. The mannequin step is redesigned next.

## Decision
- **Shell.**
  - Sidebar (`Sidebar`, 208 px, 56 px collapsed): the name, Home (not wired yet), Build (this workbench:
    the steps below), and Support at the foot. It opens on
    every load; collapsing it lasts until the page is reloaded.
    (not wired yet).
  - Top bar (`TopBar`): breadcrumb (Build / step), the steps in the middle, Get Code on the right. Get Code
    copies the changed layer parameters as layers.yaml (the former Copy YAML).
  - Under it, the canvas and the step's panel side by side, about 60 / 40 (`.split`).
- **Steps** (`stages.ts`), in order:
  - Parse: the plan read.
  - Syntax: the heatmap layers on it.
  - Populate: seeds and participants.

  Each step shows a check once it has a result: the plan loaded, the layers computed, seeds placed.
  "Add step" adds the next one and switches to it, and each step's button switches back to it.
- **Canvas.**
  - A bar over the canvas names the plan and its file type (the plan menu moved here; the source is in
    Results), with − / 100% / +. The zoom is relative to the plan fitted to the canvas, and a click on the % fits it.
  - The tool rail was a column at the canvas's left edge, as in 0048 but vertical. ADR 0078 replaces it
    with a toolbar under the selected seeds.
  - The paper is dotted.
- **Parse panel.** Two tabs, Configuration and Results, and History (not wired yet).
  - **Configuration** (`ParseOptions`) holds Parse options, as the reference does:
    - A Profile, picked from two cards.
      - Balanced (Default): typical floor plans of one dwelling, quickly.
      - Best (Highest quality): large or complex drawings, such as whole floors and dense plans, and later
        sections and elevations; slower.
    - The profile is kept for when Parse reads drawings of other sizes and kinds differently. It changes
      nothing yet.
    - There are no Display options in Parse. An Advanced Options card with the Display chips was tried
      and removed. Its debug chip overrode the others' colours. The rest repeated what Results already
      shows: hovering a card tints its element on the plan. Debug view is off, and FOV is a
      Populate option.
  - **Results** (`ResultsPanel`, `parsed.ts`) lists what the parser found, read from the PlanModel and the
    layers' door status:
    - each room (type, area in sq ft, doors);
    - each door (the rooms it joins, width, swing, status: walkable, entrance, ignored or too narrow);
    - each window (room, width, side);
    - the entrance, the walls (segments, footprint, outline corners) and the walkable floor (area, parts);
    - the drawing's text and its furniture (ADR 0077);
    - warnings, and the source with its conversion notes.

    Each card is tagged with its kind in its plan feature's colour (a Display chip's, or the
    default).
  - Formatted shows the cards. Markdown and JSON give the same results as text, to copy or download.
  - Hovering a card tints its element on the plan. Doors and windows get a rounded box along their
    longest side, so in a plan drawn at an angle the box lies along the wall, not square to the screen.
  - Selecting a card adds a tab with its kind, as the reference tags parsed elements. The tab is sized to
    its text, centred on the element (its parts' centroids weighted by area), and kept upright.
  - Clicking the plan with Select (on no seed) selects the door or window there (within 6 px), else the
    wall, else the room, and scrolls to its card.
  - A room is renamed by double-clicking its title. The new name shows in the plan's labels and the Cell
    inspector only; the layers are unchanged.
- **Every step shows the plain plan**, without debug colours or the entrance arrow.
  - At first, Parse switched debug view on, every feature in its own colour. The author found that this
    made it hard to tell which element a result stood for.
  - Now Parse colours only the result hovered or selected, so it is clear what was parsed. Each Results
    tag takes its feature's default colour.
  - Populate's Display chips switch the plan's features on.
  - Debug view has no control left; `OverlayOptions.debug` stays for later use.
- **Syntax panel**, under one Configuration tab:
  - the Heatmap layers (eyes, influence, settings, lines), unchanged;
  - the heatmap's 0.0 to 1.0 scale, under the layers it reads. A line under it says what the values
    mean: how likely a figure is to stand in each spot, from 0.0 (black) to 1.0 (white). Generate places
    seeds by every layer's value, weighted by its influence;
  - the Cell inspector, live while the cursor is on the plan. The last cell read stays, greyed, when the
    cursor leaves it.
- **The Syntax analysis shows in the Syntax step only.** Parse and Populate draw the bare plan (rooms on
  white paper), without the heatmap or its layers' lines. Populate's Generate still
  samples every layer by its influence (ADR 0045), as before. The layers are still computed during Parse, since its results read the entrances
  and the doors' status from them.
- **Populate panel.** Populate options, Participant type, the Seed list, then Display.
  - Populate options (`PopulateBar`), set as Parse options are: Seeds and Tolerance, each named with a
    line on what it does, in one card. Under them, Generate spans the panel as the step's action, with
    Roll beside it. Before the first Generate the button is ringed and a note says to click it to
    populate the plan. Afterwards it reads "Generate again" and the note gives the number of seeds placed.
  - The card's third row, Heatmap layers, lists each layer's influence as the Syntax step sets it now,
    with a link back to Syntax. This is what Generate samples, whether the layers are shown or hidden.
    The heatmap isn't drawn in Populate, so this row is how the user sees what Generate follows.
  - The arrangement records the mix it was drawn with. If an influence changes afterwards, the seeds
    stay but the note warns that the layers changed and asks for Generate again. Changing a layer's
    parameters still hides the seeds, as before.
  - Checked: Generate sent Path Activity 100% and Exterior Visibility 75%. After Path Activity was set to
    40% in Syntax, Populate showed 40% and the out-of-date note, and the next Generate sent 0.4.
  - Display starts with a Field of view option card, enabled once a mannequin is on the plan (formerly
    the FOV chip), then the Display chips.
  - The mannequin viewer in Participant type is large here (56% of the window's height, 360 to 620 px, the
    panel's full width), to pose by.
  - Until a participant is selected, its place says how to fill it: generate seeds with a type, or select
    one on the plan or in the Seed list.

Checked in the browser on swiss_59b1b403a4:
- The panel listed 38 elements, including 11 rooms.
- A room clicked on the plan was tinted, tagged ROOM, and its card selected and scrolled to. A door was
  boxed and tagged DOOR.
- At first, a door's rooms were found from its corners, which also reached rooms past the wall's end
  ("Room ↔ Corridor ↔ Kitchen"). They are now found from its two faces, and each door lists two rooms (or
  one and the outside).
- The steps added in order: Syntax, whose panel holds the Heatmap layers, then Populate. In Populate,
  Generate placed 5 adults, and selecting one showed the mannequin viewer.
- Markdown and JSON rendered, and a room renamed in its card kept the new name.

## Consequences
- Only the room names can be edited. Editing the geometry or the parser's findings (moving a door,
  marking one ignored) would need the API to take an edited PlanModel. It is not built yet.
- Support, History and Home are placeholders.
- The canvas is narrower, so the fitted plan is smaller than in the full-window layout.
- Animating the sidebar's width made every frame redraw the plan, so it collapses at once.

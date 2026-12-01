# 0077 Drawing text in the PlanModel; text and furniture in the Parse results

Status: proposed (2026-10-25), on branch `ui-ux-updates`. Extends 0001 (IFC ingestion) and 0076 (Parse
results). The layers and Populate are unchanged. Furniture and text tags take the colours of 0080. Furniture is
outlined on every step since 0120.

## Context
The Parse step's Results (0076) list what the parser found, so the author can check it before the layers
run. The author asked that everything a drawing carries be listed this way, each in its own kind. Text in
particular should be tagged "text" and show the text that was read. Until now the PlanModel had no place
for text, so a drawing's notes and labels were dropped at ingestion without a note. The furniture was read,
but the workbench strips it (the layers read furniture-free plans), so the Results did not show it either.

## Decision
- **PlanModel.** `Level.texts: list[Text]`, where each `Text` has:
  - `text`: the content;
  - `geometry`: its box on the plan, a Polygon whose first corner starts the baseline and whose second
    ends it;
  - `height`: the character height, or None when the source does not give one;
  - `source_ids`.

  Nothing downstream of ingestion uses it. `content_hash` leaves out an empty `texts`, so plans without
  text keep the hash they had before this change (runs/ cites those hashes).
- **IFC ingestion.**
  - The `IfcTextLiteral` items of `IfcAnnotation`s become texts, on the annotation's storey.
  - The box comes from `IfcTextLiteralWithExtent`'s extent and box alignment. Without an extent, it is
    built from the text style's font size (else `TEXT_HEIGHT`, 0.25 m, 2.5 mm at 1:100) and the text's
    length (`CHAR_WIDTH`, 0.6 of the height per character).
  - The losses are recorded in `SourceInfo.notes`: font families, leaders and multi-line layout are not
    read.
- **Swiss Dwellings.** The dataset records no text, and a note says so.
- **Synthetic fixtures.** `TextSpec` writes an `IfcAnnotation` with an extent and a text style. The
  apartment has two notes: "UNIT 2B", and "CLEAR 3'-0\"" turned 90°. `test_texts_match_spec` checks each
  note's content, height, anchor and angle.
- **API.** `/api/plans/{id}` also sends `furniture`, the obstacles of the first level that it removed.
  They are display only; the plan the layers read stays furniture-free.
- **Parse results** gain two kinds:
  - **Text** (teal tag). The title is the text itself, with rows for the text in quotes, the room it
    stands in, its height and its angle.
  - **Furniture** (ochre tag). The title is the item's name or category, with rows for its category,
    room and height, and its status: left out, because the layers read the plan without furniture.

  Hovering or selecting either tints its shape, as for the other kinds. A click on the plan finds a text
  within 6 px, like a door or window, and furniture under the cursor before the walls and rooms.
- **On the plan**:
  - The drawing's text is drawn in every step (`PlanTexts`), along its baseline and fitted to its box.
    Browsers misdraw a font a fraction of a unit high, so it is set at 100 units and scaled down.
  - Parse outlines the furniture in thin grey (`FurnitureOutlines`), as drawn, so the plan reads as the
    drawing that was parsed. Syntax and Populate leave the furniture out, as the layers do.

Checked in the browser:
- On swiss_00eb01f465, the Results listed 8 furniture items (e.g. "Kitchen", counter, in the Kitchen).
- The workbench serves only Swiss plans (0065), and they have no text. So a note was added to that plan's
  response in a test tab. It was listed as a Text card ("NOTE: VERIFY IN FIELD", Kitchen, 5 7/8", 0°),
  drawn on the plan filling its box, and tagged TEXT when selected.

## Consequences
- Text on drawings ingested later (sections, elevations, scanned plans) has a place in the model. Any
  new reader fills `Level.texts` and the Results list it.
- Dimension strings, tags and leaders exported as other IFC representations (e.g. `IfcMappedItem`,
  annotation curves) are not read yet.
- Revit does not export text notes to IFC by default, so most Revit plans will show no text until that
  is set up in the export.

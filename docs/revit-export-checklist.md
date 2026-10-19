# Revit modelling + IFC export checklist

Goal: three controlled plans whose IFC exports ingest cleanly
(`uv run ke ingest file.ifc` shows no errors/warnings beyond info lines).

## Plans to model
1. **studio_apartment**: one main room + bath + entry; sofa, bed, dining table + chairs, kitchen counter run.
2. **two_bed_apartment**: replica of slide 12 (bedrooms, bath, closet, kitchen, hall, living; doors 6-10).
   `fixtures/synthetic/apartment.ifc` has the same layout: compare the two ingestions.
3. **clinic_waiting**: waiting room with reception desk, perimeter + back-to-back seating, entrance,
   exam-corridor door, an accessible WC.
4. Optional: one level of the shipped **Snowdon Towers Sample Architectural.rvt** (Revit 2024+).

## Modelling rules
- Walls: use real wall types with thickness; join corners. Doors and windows hosted in walls
  (not floating families).
- **Rooms**: place a Room in every enclosed space; set **Name** (e.g. "Living Room", "Bath",
  "Waiting"): the name drives the room type. Use **Room Separation Lines** for open-plan
  boundaries (hall | living, kitchen | living).
- Heights matter for the view layers (ADR 0013): model half walls, railings and parapets as walls
  with their real top height (not full-height walls), set window sill / head heights, and model
  interior windows as windows. Glazed doors are not detected: they count as opaque unless they open
  onto a balcony.
- Door swings (ADR 0014): the exporter takes each door's operation (single / double swing, left / right,
  sliding) from the swing arc in the family's plan symbol, with the arc centred on the hinge. Use door
  families that draw their swing arc (sliding / pocket families: no arc), place doors opening to the
  side they really open to, and check `ke ingest` for a "without a usable operation type" warning.
- Doors: set the type parameter **Function = Exterior** for entrance doors (exported as
  `Pset_DoorCommon.IsExternal`).
- Furniture: use Furniture / Casework / Plumbing Fixtures / Specialty Equipment categories
  with descriptive family names (sofa, chair, table, desk, counter/base cabinet, bed, sink,
  toilet, tub, reception). Names drive categories (`ingest/classify.py`); avoid generic
  "Family1". Place everything on the level it belongs to.
- Keep each test plan on one level for now.

## Export (File > Export > IFC)
Option names below follow recent Revit IFC exporter versions; labels can differ slightly by release.

- IFC version: **IFC4 Reference View** (or IFC4 Design Transfer View); IFC2x3 Coordination View 2.0 also works.
- Setup > General: Space boundaries **1st level**; Split walls/columns by level: off.
- Setup > Additional content: **Export rooms in 3D views / Export Rooms** on;
  "Export only elements visible in view" off (or export from a 3D view showing everything).
- Setup > Property sets: Export IFC common property sets **on**; Base quantities on.
- Setup > Level of detail: Medium (furniture geometry should be solids, not 2D symbols).
- Save as `fixtures/revit/<plan>.ifc`, and keep the `.rvt` alongside (not in git if large).

## Verify
```sh
uv run ke ingest fixtures/revit/two_bed_apartment.ifc
uv run ke field fixtures/revit/two_bed_apartment.ifc --profile walking standing_conversing
```
Check: room count/names, door count with one exterior door, obstacle categories (no large
`other` count), walkable region connected. Report any warning text back so the ingestion
rules can be adjusted.

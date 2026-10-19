# 0001 IFC as the Revit ingestion boundary

Status: accepted (2026-10-17)

## Context
The deck's STATIC loop (slide 10) proposes ingesting Revit drawings through image
recognition / LLM / agent swarm. Revit already holds semantic walls, doors, rooms and
furniture; rasterising and re-recognising them throws that information away
(cf. Floorplan AI, which must learn room polygons from images because it has no BIM).

## Decision
- Revit -> **IFC4** via Revit's built-in, open-source exporter (Autodesk/revit-ifc, LGPLv2).
- Parse with **IfcOpenShell** (LGPL-3.0, 0.9.x) into a source-independent `PlanModel`.
- Plan rules: walls are mesh-*sectioned* at 11 3/4" and 3'-11 1/4" above the level and unioned
  (door gaps open, sill windows closed); rooms are IfcSpace footprints (fallback: wall
  enclosures, with a warning); door gaps are the filled IfcOpeningElement outside rooms;
  obstacles are elements intersecting the body band [0.05, 1.8] m, projected to plan;
  `IsExternal` comes from Pset_DoorCommon, geometry only as fallback.
- Every adapter records losses in `SourceInfo.notes`.

## Consequences
- Works offline, without a live Revit session or Autodesk cloud credentials.
- Quality depends on modelling discipline -> `docs/revit-export-checklist.md`.
- Known losses: door swing direction, custom Revit parameters unless mapped to Psets,
  furniture *type* becomes free text (mapped by `ingest/classify.py`).
- Alternatives kept open: pyRevit / Revit API JSON exporter if IFC loses something
  essential; Revit MCP servers (community, draft) for scripted export; web-ifc for
  in-browser parsing later.

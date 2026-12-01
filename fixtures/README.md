# Fixtures

## synthetic/ (generated, ground truth)
Nine controlled plans written to IFC4 by `uv run ke fixtures` from
`backend/src/kinematic_entourage/synthetic/specs.py`, structured like a Revit export
(walls voided by openings, IfcDoor/IfcWindow fills with `Pset_DoorCommon.IsExternal`, doors with an
IFC `OperationType` and a placement whose +y is the side they open to,
IfcSpace with Name = number and LongName = name, furniture as IfcFurniture /
IfcSanitaryTerminal). Room polygons derived from the spec are the test ground truth.

| file | purpose |
|---|---|
| corridor | Path Activity must peak on the centre line |
| single_room, l_room | empty-room behaviour, concave geometry |
| furnished_room | seats (seated mask), tables and shelves as obstacles |
| two_rooms | interior vs exterior doors |
| apartment | replica of the deck's slide-12 two-bedroom plan |
| clinic_waiting | waiting room: entrance, reception, perimeter and back-to-back seating (slides 14, 17) |
| view_flat | view layers (ADR 0013): half wall, interior window, windowless bath, railed balcony |
| hospital_ward | 96 x 30 m ward floor, 71 rooms (ADR 0130): the live demo's very large plan; served by the workbench with its revision |
| hospital_ward_open | the ward with the wall between Cross corridor 1 and Nurse station B taken out and the station's desk an L (ADR 0152): the demo's revised drawing |

## swiss/ (real apartments, CC BY 4.0)
50 apartments from **Swiss Dwellings v3.0.0** (Archilyse AG), licensed CC BY 4.0,
https://zenodo.org/records/7788422 (doi:10.5281/zenodo.7788422). Converted to PlanModel
JSON by `scripts/extract_swiss_subset.py` (deterministic: md5 prefix sample, stratified by
habitable-room count). `index.json` lists source apartment ids and validation notes.
The dataset contains walls, doors, windows, room types and fixed features (kitchens,
sanitary fixtures, stairs) but **no loose furniture**.

## revit/ (to be added)
Plans modelled in Revit and exported with `docs/revit-export-checklist.md`.

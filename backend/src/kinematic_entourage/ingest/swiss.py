"""Swiss Dwellings (Archilyse, CC BY 4.0, https://zenodo.org/records/7788422) -> PlanModel.

One PlanModel per apartment. Rows carry WKT polygons in a site-local metric frame (metres), not
north-up: fitted to the dataset's per-room sun simulations, +y bearings cluster near 0 and near
150-210 deg (ADR 0025); no location is recorded. Losses at this boundary: no furniture (only fixed features such
as kitchens and sanitary fixtures), no door swing, no element heights beyond
`elevation` / `height` columns (kept as `Wall.height` and window `sill_height` / `head_height`;
in the dataset these are uniform defaults: walls 2.6 m, railings 1.0 m, windows 0.5-2.4 m).
"""

from __future__ import annotations

from collections.abc import Iterable

from shapely import wkt
from shapely.ops import unary_union

from ..geometry import long_side, polygons_of
from ..model import (
    Level,
    Obstacle,
    Opening,
    PlanModel,
    SourceInfo,
    Space,
    Wall,
    shape,
    to_geojson,
)
from ..model import ObstacleCategory as OC
from ..model import SpaceType as ST

AREA_TYPES: dict[str, ST | None] = {
    "LIVING_ROOM": ST.living,
    "LIVING_DINING": ST.living,
    "ROOM": ST.bedroom,
    "BEDROOM": ST.bedroom,
    "KITCHEN": ST.kitchen,
    "KITCHEN_DINING": ST.kitchen,
    "DINING": ST.dining,
    "BATHROOM": ST.bath,
    "CORRIDOR": ST.corridor,
    "STOREROOM": ST.storage,
    "BASEMENT_COMPARTMENT": ST.storage,
    "BALCONY": ST.outdoor,
    "LOGGIA": ST.outdoor,
    "WINTERGARTEN": ST.living,
    "OFFICE": ST.office,
    # not walkable for entourage purposes
    "SHAFT": None,
    "VOID": None,
    "ELEVATOR": None,
    "STAIRCASE": None,
}

FEATURE_TYPES: dict[str, OC | None] = {
    "KITCHEN": OC.counter,
    "SINK": OC.sink,
    "TOILET": OC.toilet,
    "BATHTUB": OC.bathtub,
    "SHOWER": OC.shower,
    "STAIRS": OC.stair,
    "ELEVATOR": None,
}

NOTES = [
    "Swiss Dwellings contains no loose furniture (plans are used furniture-free).",
    "Windows are flagged exterior (IsExternal is not encoded); view layers find the outside from geometry instead.",
    "Element heights are the dataset's uniform defaults (walls 2.6 m, railings 1.0 m, windows 0.5-2.4 m), not surveyed.",
    "Door operation and swing are not encoded (Opening.operation / swing = None).",
    "No site location or true north; the plan frame is not north-up (ADR 0025).",
    "Room subtype 'ROOM' is mapped to bedroom.",
    "No text: the dataset records none (room names come from its area types).",
]


def _num(v) -> float | None:
    """A positive number from a CSV cell, else None."""
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return round(x, 3) if x > 0 else None


def plan_from_rows(apartment_id: str, rows: Iterable[dict], name: str | None = None) -> PlanModel:
    rows = list(rows)
    if not rows:
        raise ValueError("no rows")
    warnings: list[str] = []
    elevations = sorted({float(r["elevation"]) for r in rows if r["entity_type"] == "area"})
    if len(elevations) > 1:
        warnings.append(f"apartment spans {len(elevations)} elevations; only the lowest is used")
    elev = elevations[0] if elevations else 0.0
    rows = [r for r in rows if abs(float(r["elevation"]) - elev) < 1.0 or r["entity_type"] == "opening"]

    spaces, walls, openings, obstacles = [], [], [], []
    skipped: dict[str, int] = {}
    for r in rows:
        try:
            g = wkt.loads(r["geometry"])
        except Exception:
            warnings.append(f"bad WKT in {r['entity_type']}/{r['entity_subtype']}")
            continue
        if not g.is_valid:
            g = g.buffer(0)
        if g.is_empty:
            continue
        et, sub = r["entity_type"], r["entity_subtype"]
        if et == "area":
            st = AREA_TYPES.get(sub, ST.other)
            if st is None:
                skipped[sub] = skipped.get(sub, 0) + 1
                continue
            spaces.append(
                Space(
                    id=f"space-{len(spaces)}",
                    name=sub.replace("_", " ").title(),
                    space_type=st,
                    geometry=to_geojson(g),
                    source_ids=[r["area_id"]],
                )
            )
        elif et == "separator":
            walls.append(
                Wall(id=f"wall-{len(walls)}", geometry=to_geojson(g), height=_num(r.get("height")), source_ids=[sub])
            )
        elif et == "opening":
            if abs(float(r["elevation"]) - elev) > 1.5 and sub != "WINDOW":
                continue
            kind = "window" if sub == "WINDOW" else "door"
            sill = max(float(r["elevation"]) - elev, 0.0) if kind == "window" else 0.0
            height = _num(r.get("height"))
            openings.append(
                Opening(
                    id=f"{kind}-{len(openings)}",
                    kind=kind,
                    geometry=to_geojson(g),
                    width=round(long_side(g), 3),
                    exterior=sub in ("ENTRANCE_DOOR", "WINDOW"),
                    sill_height=round(sill, 3),
                    head_height=round(sill + height, 3) if height else None,
                    source_ids=[sub],
                )
            )
        elif et == "feature":
            cat = FEATURE_TYPES.get(sub, OC.other)
            if cat is None:
                continue
            obstacles.append(
                Obstacle(
                    id=f"obs-{len(obstacles)}",
                    category=cat,
                    geometry=to_geojson(g),
                    height=float(r["height"] or 0) or None,
                    name=sub.title(),
                    source_ids=[sub],
                )
            )
    if skipped:
        warnings.append(f"skipped non-walkable areas: {skipped}")

    # Archilyse door polygons cover the wall gap; make sure walls don't cover it
    door_union = unary_union([shape(o.geometry) for o in openings if o.kind == "door"])
    if not door_union.is_empty:
        cut = []
        for w in walls:
            g = shape(w.geometry).difference(door_union.buffer(0.01))
            for p in polygons_of(g):
                cut.append(
                    Wall(id=f"wall-{len(cut)}", geometry=to_geojson(p), height=w.height, source_ids=w.source_ids)
                )
        walls = cut

    first = rows[0]
    level = Level(
        id=str(first.get("floor_id", "0")),
        name=f"floor {first.get('floor_id', '')}",
        elevation=elev,
        spaces=spaces,
        walls=walls,
        openings=openings,
        obstacles=obstacles,
    )
    return PlanModel(
        name=name or f"swiss_{apartment_id[:10]}",
        source=SourceInfo(
            kind="swiss-dwellings",
            path=f"swiss-dwellings-v3.0.0/geometries.csv#apartment_id={apartment_id}",
            notes=[*NOTES, "Data: Swiss Dwellings v3.0.0, Archilyse AG, CC BY 4.0, doi:10.5281/zenodo.7788422"],
        ),
        levels=[level],
        warnings=warnings,
    )

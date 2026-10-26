"""PlanModel: the normalized, source-independent floorplan representation.

Every ingestion adapter (IFC, Swiss Dwellings, ...) produces a PlanModel. Everything
downstream (fields, sampling, rigs) consumes only a PlanModel, never a source file.

Conventions
- Units are metres. Plan coordinates are XY of the source's world frame.
- Geometry is stored as GeoJSON-like dicts (Polygon / MultiPolygon) so the model is
  plain JSON; use `shape()` / `to_geojson()` to convert to and from Shapely.
- `source_ids` keep element identifiers (e.g. IFC GlobalIds) for traceability back
  to the authoring tool.
"""

from __future__ import annotations

import hashlib
import json
from enum import StrEnum
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field
from shapely.geometry import mapping
from shapely.geometry import shape as _shape
from shapely.geometry.base import BaseGeometry

Geometry = dict[str, Any]


def shape(geom: Geometry) -> BaseGeometry:
    return _shape(geom)


def to_geojson(geom: BaseGeometry, ndigits: int = 4) -> Geometry:
    """Shapely -> GeoJSON dict with rounded coordinates (stable, compact JSON)."""

    def rnd(obj):
        if isinstance(obj, (list, tuple)):
            return [rnd(o) for o in obj]
        if isinstance(obj, float):
            return round(obj, ndigits)
        return obj

    m = mapping(geom)
    return {"type": m["type"], "coordinates": rnd(m["coordinates"])}


class SpaceType(StrEnum):
    living = "living"
    bedroom = "bedroom"
    kitchen = "kitchen"
    dining = "dining"
    bath = "bath"
    corridor = "corridor"
    entrance = "entrance"
    office = "office"
    waiting = "waiting"
    storage = "storage"
    outdoor = "outdoor"
    other = "other"


class ObstacleCategory(StrEnum):
    # seating (also the placement surface for seated figures)
    sofa = "sofa"
    chair = "chair"
    bench = "bench"
    # surfaces
    table = "table"
    desk = "desk"
    counter = "counter"
    reception = "reception"
    # sleeping / storage
    bed = "bed"
    cabinet = "cabinet"
    shelf = "shelf"
    # appliances / sanitary
    appliance = "appliance"
    sink = "sink"
    toilet = "toilet"
    bathtub = "bathtub"
    shower = "shower"
    # building
    column = "column"
    stair = "stair"
    railing = "railing"
    plant = "plant"
    other = "other"


SEAT_CATEGORIES = {ObstacleCategory.sofa, ObstacleCategory.chair, ObstacleCategory.bench}


class Space(BaseModel):
    id: str
    name: str = ""
    space_type: SpaceType = SpaceType.other
    geometry: Geometry
    source_ids: list[str] = Field(default_factory=list)


class Wall(BaseModel):
    id: str
    geometry: Geometry
    height: float | None = None
    """Top above the level, metres (None if unknown: treated as full height, blocking sight).
    Low walls (railings, half walls, parapets) block walking but not a standing person's view."""
    source_ids: list[str] = Field(default_factory=list)


class Opening(BaseModel):
    id: str
    kind: Literal["door", "window"]
    geometry: Geometry
    """Footprint of the gap in the wall (wall thickness x opening width)."""
    width: float
    exterior: bool = False
    sill_height: float | None = None
    """Bottom of the opening above the level, metres (None if unknown; 0 for doors)."""
    head_height: float | None = None
    """Top of the opening above the level, metres (None if unknown)."""
    operation: str | None = None
    """Door operation as the source states it (IFC IfcDoorTypeOperationEnum, e.g. SINGLE_SWING_LEFT,
    SLIDING_TO_LEFT); None if the source does not say."""
    swing: Geometry | None = None
    """Floor swept by the door leaves (quarter discs on the side they open to), from `operation` and the
    door's placement. None when nothing swings (sliding, folding, no leaf) or the operation is unknown."""
    source_ids: list[str] = Field(default_factory=list)


class Obstacle(BaseModel):
    id: str
    category: ObstacleCategory = ObstacleCategory.other
    geometry: Geometry
    height: float | None = None
    """Top of the element above the level, metres (None if unknown)."""
    name: str = ""
    source_ids: list[str] = Field(default_factory=list)


class Text(BaseModel):
    """Text placed on the drawing (a note, a label, a dimension's value), as read. Nothing downstream of
    ingestion uses it; the workbench lists it with the parsed elements (ADR 0077)."""

    id: str
    text: str
    geometry: Geometry
    """The text's box on the plan (Polygon) along its baseline: from its extent when the source gives one,
    else estimated from its character height and length (SourceInfo.notes)."""
    height: float | None = None
    """Character height, metres (None if the source does not say)."""
    source_ids: list[str] = Field(default_factory=list)


class Level(BaseModel):
    id: str
    name: str = ""
    elevation: float = 0.0
    spaces: list[Space] = Field(default_factory=list)
    walls: list[Wall] = Field(default_factory=list)
    openings: list[Opening] = Field(default_factory=list)
    obstacles: list[Obstacle] = Field(default_factory=list)
    texts: list[Text] = Field(default_factory=list)


class SourceInfo(BaseModel):
    kind: Literal["ifc", "swiss-dwellings", "synthetic", "other"]
    path: str = ""
    sha256: str = ""
    schema_: str = Field("", alias="schema")
    authoring_app: str = ""
    notes: list[str] = Field(default_factory=list)
    """Known information losses at the conversion boundary."""

    model_config = {"populate_by_name": True}


class PlanModel(BaseModel):
    format_version: Literal[1] = 1
    name: str
    source: SourceInfo
    levels: list[Level]
    warnings: list[str] = Field(default_factory=list)

    def level(self, level_id: str | None = None) -> Level:
        if level_id is None:
            return self.levels[0]
        for lv in self.levels:
            if lv.id == level_id or lv.name == level_id:
                return lv
        raise KeyError(f"level {level_id!r} not found; have {[lv.name for lv in self.levels]}")

    # --- serialization -------------------------------------------------------
    def to_json(self) -> str:
        return self.model_dump_json(indent=1, by_alias=True)

    def save(self, path: str | Path) -> None:
        Path(path).write_text(self.to_json(), encoding="utf-8")

    @classmethod
    def load(cls, path: str | Path) -> PlanModel:
        return cls.model_validate_json(Path(path).read_text(encoding="utf-8"))

    def content_hash(self) -> str:
        """Hash of the geometry/semantics only (excludes provenance paths)."""
        payload = self.model_dump(mode="json", by_alias=True, exclude={"source": {"path"}})
        # a level without text hashes as before texts were read, so earlier runs' plan hashes still match
        for lv in payload["levels"]:
            if not lv["texts"]:
                del lv["texts"]
        return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def file_sha256(path: str | Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()

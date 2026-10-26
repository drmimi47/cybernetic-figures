"""IFC -> PlanModel.

Plan rules (see docs/decisions/0001-ifc-ingestion-boundary.md):
- Walls (incl. curtain walls) are *cut* at two body heights (0.3 m and 1.2 m above the
  level) and the cuts are unioned: door gaps stay open, windows with sills stay closed.
  Each wall keeps its top above the level (`Wall.height`): low walls block walking, not sight.
- Spaces come from IfcSpace footprints. If there are none, rooms are derived as the
  enclosed regions of walls + closed openings (warning emitted).
- Doors/windows: the gap is the filled IfcOpeningElement footprint outside rooms; its vertical
  extent gives `sill_height` / `head_height`.
- Door swing: the operation type (IfcDoorType / IfcDoorStyle, else IfcDoor.OperationType) and
  the door's placement. IFC: swinging panels open toward the door's local +y; left / right hinge
  as seen looking along +y. Each leaf sweeps a quarter disc from its jamb on that face, as long
  as the gap is wide (half each for two-panel doors).
- Obstacles: furniture, sanitary, appliances, columns, stairs, railings, proxies whose
  vertical extent intersects the body band [level+0.05, level+1.8] -> projected footprint.
- Text: the IfcTextLiteral items of IfcAnnotations -> its content and its box on the plan (from the
  literal's extent and box alignment, else its font size and length), on the annotation's storey.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.util.element
import ifcopenshell.util.placement
import ifcopenshell.util.unit
import numpy as np
from shapely.geometry import Polygon
from shapely.geometry.base import BaseGeometry
from shapely.ops import unary_union

from ..geometry import EMPTY, long_side, polygons_of, projected_footprint, section
from ..model import (
    Level,
    Obstacle,
    Opening,
    PlanModel,
    SourceInfo,
    Space,
    Text,
    Wall,
    file_sha256,
    shape,
    to_geojson,
)
from .classify import classify_obstacle, classify_space

WALL_CLASSES = ("IfcWall", "IfcWallStandardCase", "IfcCurtainWall", "IfcPlate")
OBSTACLE_CLASSES = (
    "IfcFurnishingElement",
    "IfcFurniture",
    "IfcSystemFurnitureElement",
    "IfcSanitaryTerminal",
    "IfcFlowTerminal",
    "IfcElectricAppliance",
    "IfcBuildingElementProxy",
    "IfcColumn",
    "IfcStair",
    "IfcStairFlight",
    "IfcRamp",
    "IfcRampFlight",
    "IfcRailing",
)
WALL_CUTS = (0.3, 1.2)
# leaves per IFC door operation (IfcDoorTypeOperationEnum; IFC2x3 IfcDoorStyleOperationEnum uses the
# same names): (hinge jamb along the door's local x: -1 left, +1 right, looking along +y; face the leaf
# opens to along local y; leaf length as a share of the gap width). Panel widths
# (IfcDoorPanelProperties) are not read: two panels are taken as halves. For the OPPOSITE double doors
# the panel-to-face assignment is not resolved, so both faces are kept.
_HALVES_BOTH_FACES = [(-1, 1, 0.5), (-1, -1, 0.5), (1, 1, 0.5), (1, -1, 0.5)]
DOOR_LEAVES = {
    "SINGLE_SWING_LEFT": [(-1, 1, 1.0)],
    "SINGLE_SWING_RIGHT": [(1, 1, 1.0)],
    "DOUBLE_SWING_LEFT": [(-1, 1, 1.0), (-1, -1, 1.0)],
    "DOUBLE_SWING_RIGHT": [(1, 1, 1.0), (1, -1, 1.0)],
    "DOUBLE_DOOR_SINGLE_SWING": [(-1, 1, 0.5), (1, 1, 0.5)],
    "DOUBLE_DOOR_SINGLE_SWING_OPPOSITE_LEFT": _HALVES_BOTH_FACES,
    "DOUBLE_DOOR_SINGLE_SWING_OPPOSITE_RIGHT": _HALVES_BOTH_FACES,
    "DOUBLE_DOOR_DOUBLE_SWING": _HALVES_BOTH_FACES,
    "SWING_FIXED_LEFT": [(-1, 1, 0.5)],
    "SWING_FIXED_RIGHT": [(1, 1, 0.5)],
}
# operations whose panels sweep no floor in plan (sliding, folding, rolling, lifting, revolving)
DOOR_NO_SWING = ("SLIDING", "FOLDING", "ROLLINGUP", "LIFTING", "REVOLVING")
BODY_BAND = (0.05, 1.8)
# a text's box when the source gives no extent: its character height (m) when the source gives none either
# (2.5 mm at 1:100), and the width of a character as a share of the height
TEXT_HEIGHT = 0.25
CHAR_WIDTH = 0.6
# IfcBoxAlignment -> the share of the box's width and height its placement sits at
_ALIGN_X = {"left": 0.0, "middle": 0.5, "center": 0.5, "right": 1.0}
_ALIGN_Y = {"bottom": 0.0, "middle": 0.5, "center": 0.5, "top": 1.0}


@dataclass
class _Mesh:
    element: ifcopenshell.entity_instance
    verts: np.ndarray
    faces: np.ndarray

    @property
    def zmin(self) -> float:
        return float(self.verts[:, 2].min())

    @property
    def zmax(self) -> float:
        return float(self.verts[:, 2].max())


@dataclass
class _LevelAcc:
    storey: ifcopenshell.entity_instance | None
    elevation: float
    walls: list[tuple[str, BaseGeometry, float]] = field(default_factory=list)
    spaces: list[Space] = field(default_factory=list)
    openings: list[tuple[ifcopenshell.entity_instance, BaseGeometry, float, float]] = field(default_factory=list)
    obstacles: list[Obstacle] = field(default_factory=list)
    texts: list[Text] = field(default_factory=list)


def _iter_meshes(f: ifcopenshell.file, elements: list) -> dict[int, _Mesh]:
    settings = ifcopenshell.geom.settings()
    settings.set("use-world-coords", True)
    out: dict[int, _Mesh] = {}
    if not elements:
        return out
    it = ifcopenshell.geom.iterator(settings, f, 1, include=elements)
    if not it.initialize():
        return out
    while True:
        shp = it.get()
        g = shp.geometry
        verts = np.asarray(g.verts, dtype=float).reshape(-1, 3)
        faces = np.asarray(g.faces, dtype=np.int64).reshape(-1, 3)
        if len(faces):
            out[shp.id] = _Mesh(f.by_id(shp.id), verts, faces)
        if not it.next():
            break
    return out


def _storey_of(el) -> ifcopenshell.entity_instance | None:
    seen = 0
    cur = el
    while cur is not None and seen < 10:
        if cur.is_a("IfcBuildingStorey"):
            return cur
        nxt = ifcopenshell.util.element.get_container(cur)
        if nxt is None:
            nxt = ifcopenshell.util.element.get_aggregate(cur)
        if nxt is None and cur.is_a("IfcOpeningElement") and cur.VoidsElements:
            nxt = cur.VoidsElements[0].RelatingBuildingElement
        if nxt is None and getattr(cur, "FillsVoids", None):
            nxt = cur.FillsVoids[0].RelatingOpeningElement
        cur = nxt
        seen += 1
    return None


def _storey_elevation(storey, scale: float) -> float:
    try:
        m = ifcopenshell.util.placement.get_local_placement(storey.ObjectPlacement)
        return float(m[2][3]) * scale
    except Exception:
        return float(storey.Elevation or 0.0) * scale


def _type_name(el) -> str:
    t = ifcopenshell.util.element.get_type(el)
    return (t.Name or "") if t is not None else ""


def ingest_ifc(path: str | Path) -> PlanModel:
    path = Path(path)
    f = ifcopenshell.open(str(path))
    scale = ifcopenshell.util.unit.calculate_unit_scale(f)
    warnings: list[str] = []
    notes = [
        "Door swing comes from each door's operation type and placement (IFC convention: panels open toward local +y). "
        "Leaf length = gap width (halves for two panels); panel widths are not read. Doors without an operation type "
        "keep only their doorway clear.",
        "Obstacle categories are inferred from IFC predefined types and names (see ingest/classify.py).",
        "Only elements intersecting the body band [0.05, 1.8] m above each level become obstacles.",
        "Glazing of doors and walls is not read: doors are treated as opaque for sight unless they open onto open-air floor.",
        "Text: only IfcAnnotation text literals are read (content, position, box, font size). Font families, "
        "leaders and multi-line layout are not; a text with no extent is boxed from its font size "
        f"(else {TEXT_HEIGHT} m) and its length.",
    ]

    storeys = list(f.by_type("IfcBuildingStorey"))
    levels: dict[int, _LevelAcc] = {}
    for st in storeys:
        levels[st.id()] = _LevelAcc(st, _storey_elevation(st, scale))
    if not levels:
        levels[0] = _LevelAcc(None, 0.0)
        warnings.append("No IfcBuildingStorey found; everything assigned to a single level at z=0.")
    by_elevation = sorted(levels.values(), key=lambda lv: lv.elevation)

    def level_for(el, zmin: float) -> _LevelAcc:
        st = _storey_of(el)
        if st is not None and st.id() in levels:
            return levels[st.id()]
        # fallback: highest level whose elevation is below the element
        best = by_elevation[0]
        for lv in by_elevation:
            if lv.elevation <= zmin + 0.1:
                best = lv
        return best

    walls = [e for c in WALL_CLASSES for e in f.by_type(c, include_subtypes=False)]
    spaces = list(f.by_type("IfcSpace"))
    doors = list(f.by_type("IfcDoor")) + list(f.by_type("IfcWindow"))
    openings = [d.FillsVoids[0].RelatingOpeningElement for d in doors if d.FillsVoids]
    obstacles = []
    seen_ids = set()
    for c in OBSTACLE_CLASSES:
        for e in f.by_type(c):
            if e.id() not in seen_ids:
                seen_ids.add(e.id())
                obstacles.append(e)

    meshes = _iter_meshes(f, walls + spaces + doors + openings + obstacles)

    # --- walls --------------------------------------------------------------
    for w in walls:
        m = meshes.get(w.id())
        if m is None:
            continue
        lv = level_for(w, m.zmin)
        cut = unary_union([section(m.verts, m.faces, lv.elevation + h) for h in WALL_CUTS])
        if cut.is_empty and m.zmin < lv.elevation + WALL_CUTS[-1] < m.zmax:
            cut = projected_footprint(m.verts, m.faces)
            warnings.append(f"Wall {w.GlobalId}: section failed (open mesh?), used projected footprint.")
        if not cut.is_empty:
            lv.walls.append((w.GlobalId, cut, round(m.zmax - lv.elevation, 3)))

    # --- spaces -------------------------------------------------------------
    for sp in spaces:
        m = meshes.get(sp.id())
        if m is None:
            warnings.append(f"IfcSpace {sp.GlobalId} ({sp.LongName or sp.Name}) has no body geometry; skipped.")
            continue
        lv = level_for(sp, m.zmin)
        fp = projected_footprint(m.verts, m.faces)
        if fp.is_empty:
            continue
        name = sp.LongName or sp.Name or ""
        st = classify_space(
            sp.LongName, sp.Name, sp.ObjectType, getattr(sp, "PredefinedType", None) and str(sp.PredefinedType)
        )
        lv.spaces.append(
            Space(
                id=f"space-{len(lv.spaces)}",
                name=name,
                space_type=st,
                geometry=to_geojson(fp),
                source_ids=[sp.GlobalId],
            )
        )

    # --- openings -----------------------------------------------------------
    for d in doors:
        op = d.FillsVoids[0].RelatingOpeningElement if d.FillsVoids else None
        m = meshes.get(op.id()) if op is not None else None
        md = meshes.get(d.id())
        if m is not None:
            fp = projected_footprint(m.verts, m.faces)
            lv = level_for(d, m.zmin)
            z = (m.zmin, m.zmax)
        elif md is not None:
            fp = projected_footprint(md.verts, md.faces).minimum_rotated_rectangle.buffer(0.05, join_style="mitre")
            lv = level_for(d, md.zmin)
            warnings.append(f"{d.is_a()} {d.GlobalId}: no opening element; gap approximated from leaf footprint.")
            z = (md.zmin, md.zmax)
        else:
            continue
        lv.openings.append((d, fp, round(max(z[0] - lv.elevation, 0.0), 3), round(z[1] - lv.elevation, 3)))

    # --- obstacles ----------------------------------------------------------
    unclassified = 0
    for e in obstacles:
        m = meshes.get(e.id())
        if m is None:
            continue
        lv = level_for(e, m.zmin)
        lo, hi = lv.elevation + BODY_BAND[0], lv.elevation + BODY_BAND[1]
        if m.zmax < lo or m.zmin > hi:
            continue
        fp = projected_footprint(m.verts, m.faces)
        if fp.is_empty:
            continue
        cat = classify_obstacle(
            e.is_a(), str(getattr(e, "PredefinedType", "") or ""), e.ObjectType, e.Name, _type_name(e)
        )
        if cat.value == "other":
            unclassified += 1
        lv.obstacles.append(
            Obstacle(
                id=f"obs-{len(lv.obstacles)}",
                category=cat,
                geometry=to_geojson(fp),
                height=round(m.zmax - lv.elevation, 3),
                name=e.Name or "",
                source_ids=[e.GlobalId],
            )
        )
    if unclassified:
        warnings.append(f"{unclassified} obstacle(s) could not be categorised and were kept as 'other'.")

    # --- text ---------------------------------------------------------------
    for ann in f.by_type("IfcAnnotation"):
        for item in _text_literals(ann):
            box, z, height = _text_box(ann, item, scale)
            lv = level_for(ann, z)
            lv.texts.append(
                Text(
                    id=f"text-{len(lv.texts)}",
                    text=item.Literal,
                    geometry=to_geojson(box),
                    height=round(height, 3) if height is not None else None,
                    source_ids=[ann.GlobalId],
                )
            )

    # --- assemble levels ----------------------------------------------------
    out_levels: list[Level] = []
    unknown_swing = 0
    for acc in sorted(levels.values(), key=lambda a: a.elevation):
        if not (acc.walls or acc.spaces):
            continue
        name = acc.storey.Name if acc.storey is not None else "Level"
        lid = acc.storey.GlobalId if acc.storey is not None else "level-0"
        wall_union = unary_union([g for _, g, _ in acc.walls]) if acc.walls else EMPTY
        if not acc.spaces:
            acc.spaces = _derive_spaces(wall_union, [g for _, g, _, _ in acc.openings])
            warnings.append(
                f"Level {name}: no IfcSpace; rooms derived from wall enclosures (export Rooms for better results)."
            )
        space_union = unary_union([shape(s.geometry) for s in acc.spaces])
        ops: list[Opening] = []
        for d, fp, sill, head in acc.openings:
            gap = fp.difference(space_union)
            gap = gap if gap.area > 0.25 * fp.area else fp
            width = d.OverallWidth * scale if getattr(d, "OverallWidth", None) else long_side(gap)
            kind = "door" if d.is_a("IfcDoor") else "window"
            is_ext = _is_external(d)
            if is_ext is None:
                touching = sum(1 for s in acc.spaces if shape(s.geometry).distance(gap) < 0.05)
                is_ext = touching <= 1
            operation = _operation(d) if kind == "door" else None
            swing = None
            if operation is not None:
                swing = _swing(gap, operation, d.ObjectPlacement)
                if swing is None and not operation.startswith(DOOR_NO_SWING):
                    unknown_swing += 1
            elif kind == "door":
                unknown_swing += 1
            ops.append(
                Opening(
                    id=f"{kind}-{len(ops)}",
                    kind=kind,
                    geometry=to_geojson(gap),
                    width=round(float(width), 3),
                    exterior=is_ext,
                    sill_height=sill,
                    head_height=head,
                    operation=operation,
                    swing=to_geojson(swing) if swing is not None else None,
                    source_ids=[d.GlobalId],
                )
            )
        out_levels.append(
            Level(
                id=lid,
                name=name or "",
                elevation=round(acc.elevation, 4),
                spaces=acc.spaces,
                walls=[
                    Wall(id=f"wall-{i}", geometry=to_geojson(g), height=h, source_ids=[gid])
                    for i, (gid, g, h) in enumerate(acc.walls)
                ],
                openings=ops,
                obstacles=acc.obstacles,
                texts=acc.texts,
            )
        )
    if unknown_swing:
        warnings.append(
            f"{unknown_swing} door(s) without a usable operation type or placement: only their doorway is kept "
            "clear (set the door families' swing in Revit, docs/revit-export-checklist.md)."
        )
    if not out_levels:
        raise ValueError(f"{path}: no levels with walls or spaces found")

    apps = f.by_type("IfcApplication")
    app = (apps[0].ApplicationFullName or "") if apps else ""
    return PlanModel(
        name=path.stem,
        source=SourceInfo(
            kind="ifc", path=str(path), sha256=file_sha256(path), schema=f.schema, authoring_app=app, notes=notes
        ),
        levels=out_levels,
        warnings=warnings,
    )


def _text_literals(ann) -> list:
    """The text literals among an annotation's representation items (non-empty ones only)."""
    if ann.Representation is None:
        return []
    return [
        it
        for rep in ann.Representation.Representations
        for it in rep.Items
        if it.is_a("IfcTextLiteral") and (it.Literal or "").strip()
    ]


def _font_size(item, scale: float) -> float | None:
    """A text literal's font size (m) from its text style, if it is a length."""
    for styled in getattr(item, "StyledByItem", None) or []:
        for s in styled.Styles or []:
            # IFC2x3 wraps styles in an IfcPresentationStyleAssignment
            for st in s.Styles if s.is_a("IfcPresentationStyleAssignment") else [s]:
                font = st.TextFontStyle if st.is_a("IfcTextStyle") else None
                size = getattr(font, "FontSize", None)
                if size is not None and size.is_a("IfcLengthMeasure") and size.wrappedValue > 0:
                    return float(size.wrappedValue) * scale
    return None


def _text_box(ann, item, scale: float) -> tuple[BaseGeometry, float, float | None]:
    """A text literal's box on the plan, the height (m, world) it is placed at, and its character height."""
    m = (
        ifcopenshell.util.placement.get_local_placement(ann.ObjectPlacement)
        if ann.ObjectPlacement is not None
        else np.eye(4)
    ) @ ifcopenshell.util.placement.get_axis2placement(item.Placement)
    height = _font_size(item, scale)
    extent = getattr(item, "Extent", None)
    if extent is not None:
        w, h = extent.SizeInX * scale, extent.SizeInY * scale
        height = height if height is not None else h
        y_side, _, x_side = (item.BoxAlignment or "bottom-left").partition("-")
        ax, ay = _ALIGN_X.get(x_side or y_side, 0.0), _ALIGN_Y.get(y_side, 0.0)
    else:
        h = height if height is not None else TEXT_HEIGHT
        w, ax, ay = CHAR_WIDTH * h * len(item.Literal), 0.0, 0.0
    corners = [(x - ax * w, y - ay * h) for x, y in ((0, 0), (w, 0), (w, h), (0, h))]
    # the placement's axes turn the box; its origin is in model units
    pts = [m[:2, 0] * x + m[:2, 1] * y + m[:2, 3] * scale for x, y in corners]
    return Polygon(pts), float(m[2, 3] * scale), height


def _is_external(el) -> bool | None:
    """Pset_DoorCommon / Pset_WindowCommon IsExternal (Revit maps the Function parameter here)."""
    psets = ifcopenshell.util.element.get_psets(el)
    for name in ("Pset_DoorCommon", "Pset_WindowCommon"):
        v = psets.get(name, {}).get("IsExternal")
        if v is not None:
            return bool(v)
    return None


def _operation(d) -> str | None:
    """IfcDoorType / IfcDoorStyle OperationType, else IfcDoor.OperationType (IFC4); None if absent."""
    t = ifcopenshell.util.element.get_type(d)
    op = getattr(t, "OperationType", None) if t is not None else None
    op = op or getattr(d, "OperationType", None)
    return str(op) if op else None


def _swing(gap: BaseGeometry, operation: str, placement) -> BaseGeometry | None:
    """Floor swept by the door's leaves (DOOR_LEAVES), or None if nothing swings or the placement
    does not line up with the gap."""
    leaves = DOOR_LEAVES.get(operation)
    if not leaves or placement is None or gap.is_empty:
        return None
    m = ifcopenshell.util.placement.get_local_placement(placement)
    x, y = m[:2, 0], m[:2, 1]
    pts = np.asarray(gap.minimum_rotated_rectangle.exterior.coords)[:3]
    e1, e2 = pts[1] - pts[0], pts[2] - pts[1]
    along, across = (e1, e2) if np.hypot(*e1) >= np.hypot(*e2) else (e2, e1)
    width, depth = float(np.hypot(*along)), float(np.hypot(*across))
    if width <= 0 or depth <= 0 or np.hypot(*x) < 1e-6 or np.hypot(*y) < 1e-6:
        return None
    a, n = along / width, across / depth
    if abs(a @ x) / np.hypot(*x) < 0.9:  # local x must run along the gap (IFC: door profile in xz)
        return None
    a = a if a @ x > 0 else -a
    n = n if n @ y > 0 else -n
    c = np.asarray(gap.minimum_rotated_rectangle.centroid.coords[0])
    t = np.linspace(0, np.pi / 2, 17)[:, None]
    polys = []
    for hinge, face, share in leaves:
        h = c + a * hinge * width / 2 + n * face * depth / 2  # the jamb, on the face the leaf opens to
        closed, opened = -a * hinge, n * face  # leaf along the gap when closed, square to the wall when open
        arc = h + share * width * (np.cos(t) * closed + np.sin(t) * opened)
        polys.append(Polygon([tuple(h), *map(tuple, arc)]))
    return unary_union(polys)


def _derive_spaces(walls: BaseGeometry, openings: list[BaseGeometry]) -> list[Space]:
    closed = unary_union([walls, *openings])
    rooms: list[Polygon] = []
    for poly in polygons_of(closed):
        rooms += [Polygon(r) for r in poly.interiors if Polygon(r).area > 1.0]
    return [
        Space(id=f"space-{i}", name=f"Derived {i}", geometry=to_geojson(r), source_ids=[])
        for i, r in enumerate(sorted(rooms, key=lambda p: (-p.area, p.centroid.x)))
    ]

"""Write a PlanSpec to IFC4, structured the way Revit's exporter structures a plan.

- IfcWall with extruded footprint, voided by IfcOpeningElement, filled by IfcDoor/IfcWindow
- IfcSpace (Name = room number, LongName = room name) aggregated under the storey
- Furniture as IfcFurniture / IfcSanitaryTerminal / IfcElectricAppliance; plants as IfcBuildingElementProxy
- Text notes as IfcAnnotation with an IfcTextLiteralWithExtent and a text style giving its font size
"""

from __future__ import annotations

from pathlib import Path

import ifcopenshell.api.aggregate
import ifcopenshell.api.context
import ifcopenshell.api.feature
import ifcopenshell.api.geometry
import ifcopenshell.api.project
import ifcopenshell.api.pset
import ifcopenshell.api.root
import ifcopenshell.api.spatial
import ifcopenshell.api.unit
import numpy as np
from ifcopenshell.util.shape_builder import ShapeBuilder
from shapely.geometry import Polygon

from .specs import PlanSpec, derived_rooms, furniture_polygon, opening_polygon, wall_frame, wall_polygon

# category -> (IFC class, PredefinedType)
_FURNITURE_CLASS = {
    "sofa": ("IfcFurniture", "SOFA"),
    "chair": ("IfcFurniture", "CHAIR"),
    "bench": ("IfcFurniture", "CHAIR"),
    "table": ("IfcFurniture", "TABLE"),
    "desk": ("IfcFurniture", "DESK"),
    "counter": ("IfcFurniture", "USERDEFINED"),
    "reception": ("IfcFurniture", "DESK"),
    "bed": ("IfcFurniture", "BED"),
    "cabinet": ("IfcFurniture", "FILECABINET"),
    "shelf": ("IfcFurniture", "SHELF"),
    "appliance": ("IfcElectricAppliance", "REFRIGERATOR"),
    "sink": ("IfcSanitaryTerminal", "WASHHANDBASIN"),
    "toilet": ("IfcSanitaryTerminal", "TOILETPAN"),
    "bathtub": ("IfcSanitaryTerminal", "BATH"),
    "shower": ("IfcSanitaryTerminal", "SHOWER"),
    "plant": ("IfcBuildingElementProxy", None),
}


def _ring(poly: Polygon) -> list[tuple[float, float]]:
    coords = list(poly.exterior.coords)[:-1]
    return [(float(x), float(y)) for x, y in coords]


def write_ifc(spec: PlanSpec, path: str | Path) -> Path:
    path = Path(path)
    f = ifcopenshell.api.project.create_file(version="IFC4")
    project = ifcopenshell.api.root.create_entity(f, ifc_class="IfcProject", name=f"Synthetic {spec.name}")
    project.Description = spec.description
    ifcopenshell.api.unit.assign_unit(f, units=[ifcopenshell.api.unit.add_si_unit(f, unit_type="LENGTHUNIT")])
    model = ifcopenshell.api.context.add_context(f, context_type="Model")
    body = ifcopenshell.api.context.add_context(
        f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=model
    )

    site = ifcopenshell.api.root.create_entity(f, ifc_class="IfcSite", name="Site")
    building = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuilding", name="Building")
    storey = ifcopenshell.api.root.create_entity(f, ifc_class="IfcBuildingStorey", name="Level 1")
    storey.Elevation = 0.0
    ifcopenshell.api.aggregate.assign_object(f, products=[site], relating_object=project)
    ifcopenshell.api.aggregate.assign_object(f, products=[building], relating_object=site)
    ifcopenshell.api.aggregate.assign_object(f, products=[storey], relating_object=building)
    for p in (site, building, storey):
        ifcopenshell.api.geometry.edit_object_placement(f, product=p)

    sb = ShapeBuilder(f)

    def give_shape(product, poly: Polygon, z0: float, height: float):
        curve = sb.polyline(_ring(poly), closed=True)
        solid = sb.extrude(curve, magnitude=height, position=(0.0, 0.0, z0))
        rep = sb.get_representation(body, [solid])
        ifcopenshell.api.geometry.assign_representation(f, product=product, representation=rep)
        ifcopenshell.api.geometry.edit_object_placement(f, product=product)

    contained = []

    walls = []
    for i, w in enumerate(spec.walls):
        wall = ifcopenshell.api.root.create_entity(f, ifc_class="IfcWall", name=f"Wall {i}")
        give_shape(wall, wall_polygon(w), 0.0, w.h)
        walls.append(wall)
        contained.append(wall)

    for i, o in enumerate(spec.openings):
        host = walls[o.wall]
        op = ifcopenshell.api.root.create_entity(f, ifc_class="IfcOpeningElement", name=f"Opening {i}")
        give_shape(op, opening_polygon(spec, o, extra_depth=0.05), o.sill, o.head - o.sill)
        ifcopenshell.api.feature.add_feature(f, feature=op, element=host)
        if o.kind == "door":
            el = ifcopenshell.api.root.create_entity(f, ifc_class="IfcDoor", name=f"Door {i}")
            el.OverallWidth, el.OverallHeight = o.width, o.head
            el.OperationType = o.operation
            # IFC door placement: local x along the width, +y the side the panels open to, z up
            (ax, ay), (ux, uy), (nx, ny), _ = wall_frame(spec.walls[o.wall])
            s = o.swing
            m = np.array(
                [[s * ux, s * nx, 0, ax + ux * o.at], [s * uy, s * ny, 0, ay + uy * o.at], [0, 0, 1, 0], [0, 0, 0, 1]],
                float,
            )
            t = spec.walls[o.wall].t
            curve = sb.polyline(
                [(-o.width / 2, -t / 2), (o.width / 2, -t / 2), (o.width / 2, t / 2), (-o.width / 2, t / 2)],
                closed=True,
            )
            rep = sb.get_representation(body, [sb.extrude(curve, magnitude=o.head)])
            ifcopenshell.api.geometry.assign_representation(f, product=el, representation=rep)
            ifcopenshell.api.geometry.edit_object_placement(f, product=el, matrix=m)
        else:
            el = ifcopenshell.api.root.create_entity(f, ifc_class="IfcWindow", name=f"Window {i}")
            el.OverallWidth, el.OverallHeight = o.width, o.head - o.sill
            give_shape(el, opening_polygon(spec, o), o.sill, o.head - o.sill)
        pset = ifcopenshell.api.pset.add_pset(
            f, product=el, name="Pset_DoorCommon" if o.kind == "door" else "Pset_WindowCommon"
        )
        ifcopenshell.api.pset.edit_pset(f, pset=pset, properties={"IsExternal": bool(o.exterior)})
        ifcopenshell.api.feature.add_filling(f, opening=op, element=el)
        contained.append(el)

    rooms = derived_rooms(spec)
    spaces = []
    for r in spec.rooms:
        sp = ifcopenshell.api.root.create_entity(f, ifc_class="IfcSpace", name=r.number or r.name)
        sp.LongName = r.name
        sp.ObjectType = r.space_type
        give_shape(sp, rooms[r.name], 0.0, 2.6)
        spaces.append(sp)
    if spaces:
        ifcopenshell.api.aggregate.assign_object(f, products=spaces, relating_object=storey)

    for fu in spec.furniture:
        cls, ptype = _FURNITURE_CLASS.get(fu.category, ("IfcBuildingElementProxy", None))
        el = ifcopenshell.api.root.create_entity(f, ifc_class=cls, predefined_type=ptype, name=fu.name or fu.category)
        el.ObjectType = fu.category if ptype in (None, "USERDEFINED") else el.ObjectType
        give_shape(el, furniture_polygon(fu), 0.0, fu.height)
        contained.append(el)

    if spec.texts:
        plan = ifcopenshell.api.context.add_context(f, context_type="Plan")
        notes = ifcopenshell.api.context.add_context(
            f, context_type="Plan", context_identifier="Annotation", target_view="PLAN_VIEW", parent=plan
        )
    for t in spec.texts:
        ann = ifcopenshell.api.root.create_entity(f, ifc_class="IfcAnnotation", name="Text Note")
        a = np.radians(t.angle)
        place = f.createIfcAxis2Placement3D(
            f.createIfcCartesianPoint((float(t.at[0]), float(t.at[1]), 0.0)),
            f.createIfcDirection((0.0, 0.0, 1.0)),
            f.createIfcDirection((float(np.cos(a)), float(np.sin(a)), 0.0)),
        )
        width = 0.6 * t.height * len(t.text)
        lit = f.createIfcTextLiteralWithExtent(
            t.text, place, "RIGHT", f.createIfcPlanarExtent(width, t.height), "bottom-left"
        )
        font = f.createIfcTextStyleFontModel("Arial", ["Arial"], None, None, None, f.createIfcLengthMeasure(t.height))
        f.createIfcStyledItem(lit, [f.createIfcTextStyle("Text Note", None, None, font, False)], None)
        rep = f.createIfcShapeRepresentation(notes, "Annotation", "Annotation2D", [lit])
        ann.Representation = f.createIfcProductDefinitionShape(None, None, [rep])
        ifcopenshell.api.geometry.edit_object_placement(f, product=ann)
        contained.append(ann)

    ifcopenshell.api.spatial.assign_container(f, products=contained, relating_structure=storey)
    path.parent.mkdir(parents=True, exist_ok=True)
    f.write(str(path))
    return path

"""Controlled floorplan specifications with known geometry.

Each spec is the single source of truth for one synthetic fixture: it is written to
IFC (to exercise the real ingestion path) and its derived Shapely geometry is the
ground truth that tests compare the ingested PlanModel against.

Coordinates are metres. Walls are centre-line segments with a thickness.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Literal

from shapely.affinity import rotate
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, unary_union

XY = tuple[float, float]


@dataclass
class WallSpec:
    a: XY
    b: XY
    t: float = 0.15
    h: float = 2.7


@dataclass
class OpeningSpec:
    wall: int
    at: float
    """Distance along the wall from `a` to the opening centre."""
    width: float = 0.9
    kind: Literal["door", "window"] = "door"
    exterior: bool = False
    sill: float = 0.0
    head: float = 2.1
    operation: str = "SINGLE_SWING_LEFT"
    """IFC door operation (IfcDoorTypeOperationEnum); hinge left / right as seen looking toward the swing side."""
    swing: int = 1
    """Side the door opens to: +1 = the wall's left normal (walking from a to b), -1 = its right."""


@dataclass
class RoomSpec:
    name: str
    space_type: str
    seed: XY
    number: str = ""


@dataclass
class FurnitureSpec:
    category: str
    center: XY
    size: XY
    """(width along local x, depth along local y) before rotation."""
    rot: float = 0.0
    height: float = 0.8
    name: str = ""
    round: bool = False
    outline: tuple[XY, ...] | None = None
    """A footprint other than a rectangle (an L-shaped desk), plan m; `center` and `size` are then its box's."""


@dataclass
class TextSpec:
    """Text on the drawing, its box's bottom-left corner at `at`, along `angle` (degrees)."""

    text: str
    at: XY
    height: float = 0.25
    angle: float = 0.0


@dataclass
class PlanSpec:
    name: str
    description: str
    walls: list[WallSpec]
    openings: list[OpeningSpec]
    rooms: list[RoomSpec]
    furniture: list[FurnitureSpec] = field(default_factory=list)
    separators: list[tuple[XY, XY]] = field(default_factory=list)
    """Room separation lines (zero-thickness), like Revit's Room Separation Lines."""
    texts: list[TextSpec] = field(default_factory=list)
    """Text notes on the drawing (IfcAnnotation text literals)."""


# ---------------------------------------------------------------------------
# Derived geometry (ground truth)
# ---------------------------------------------------------------------------


def wall_polygon(w: WallSpec) -> Polygon:
    return LineString([w.a, w.b]).buffer(w.t / 2, cap_style="square", join_style="mitre")


def wall_frame(w: WallSpec):
    """(start, unit vector along the wall, its left normal, length)."""
    (ax, ay), (bx, by) = w.a, w.b
    length = math.hypot(bx - ax, by - ay)
    ux, uy = (bx - ax) / length, (by - ay) / length
    return (ax, ay), (ux, uy), (-uy, ux), length


def opening_polygon(spec: PlanSpec, o: OpeningSpec, extra_depth: float = 0.0) -> Polygon:
    w = spec.walls[o.wall]
    (ax, ay), (ux, uy), (nx, ny), _ = wall_frame(w)
    cx, cy = ax + ux * o.at, ay + uy * o.at
    hw, hd = o.width / 2, w.t / 2 + extra_depth
    pts = [
        (cx - ux * hw - nx * hd, cy - uy * hw - ny * hd),
        (cx + ux * hw - nx * hd, cy + uy * hw - ny * hd),
        (cx + ux * hw + nx * hd, cy + uy * hw + ny * hd),
        (cx - ux * hw + nx * hd, cy - uy * hw + ny * hd),
    ]
    return Polygon(pts)


def furniture_polygon(f: FurnitureSpec) -> Polygon:
    cx, cy = f.center
    if f.outline:
        return Polygon(f.outline)
    if f.round:
        return Point(cx, cy).buffer(min(f.size) / 2, quad_segs=8)
    w, d = f.size
    poly = box(cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2)
    return rotate(poly, f.rot, origin=(cx, cy)) if f.rot else poly


def derived_rooms(spec: PlanSpec) -> dict[str, Polygon]:
    """Room polygons = enclosed regions of the (unvoided) wall union, split by separators."""
    walls = unary_union([wall_polygon(w) for w in spec.walls])
    parts = list(getattr(walls, "geoms", [walls]))
    holes = [Polygon(r) for g in parts for r in g.interiors]
    lines = [h.exterior for h in holes]
    # walls standing free inside another's hole (a core ringed by corridors): their outline bounds rooms too
    lines += [g.exterior for g in parts if any(h.contains(g) for h in holes)]
    lines += [LineString([a, b]) for a, b in spec.separators]
    faces = [f for f in polygonize(unary_union(lines)) if f.area > 1e-6]
    hole_union = unary_union(holes)
    faces = [f for f in faces if hole_union.contains(f.representative_point())]
    rooms: dict[str, Polygon] = {}
    for r in spec.rooms:
        hits = [f for f in faces if f.contains(Point(r.seed))]
        if len(hits) != 1:
            raise ValueError(f"{spec.name}: room {r.name!r} seed {r.seed} hits {len(hits)} faces")
        rooms[r.name] = hits[0]
    return rooms


# ---------------------------------------------------------------------------
# Fixture library
# ---------------------------------------------------------------------------


def _rect_walls(x0, y0, x1, y1, t=0.3, h=2.7) -> list[WallSpec]:
    """Exterior rectangle as S, E, N, W segments (counter-clockwise)."""
    return [
        WallSpec((x0, y0), (x1, y0), t, h),
        WallSpec((x1, y0), (x1, y1), t, h),
        WallSpec((x1, y1), (x0, y1), t, h),
        WallSpec((x0, y1), (x0, y0), t, h),
    ]


def corridor() -> PlanSpec:
    walls = _rect_walls(0, 0, 12, 1.8, t=0.2)
    return PlanSpec(
        name="corridor",
        description="12 m x 1.6 m clear corridor, a door at each end. Path Activity should peak on the centre line.",
        walls=walls,
        openings=[
            OpeningSpec(wall=1, at=0.9, width=1.0, exterior=True),  # east end
            OpeningSpec(wall=3, at=0.9, width=1.0, exterior=True),  # west end
        ],
        rooms=[RoomSpec("Corridor", "corridor", (6, 0.9), "C01")],
    )


def single_room() -> PlanSpec:
    return PlanSpec(
        name="single_room",
        description="Empty 4 x 5 m room, one door, one window.",
        walls=_rect_walls(0, 0, 4, 5, t=0.2),
        openings=[
            OpeningSpec(wall=0, at=1.0, width=0.9, exterior=True),
            OpeningSpec(wall=2, at=2.0, width=1.5, kind="window", sill=0.9, exterior=True),
        ],
        rooms=[RoomSpec("Room", "office", (2, 2.5), "101")],
    )


def l_room() -> PlanSpec:
    pts = [(0, 0), (8, 0), (8, 4), (4, 4), (4, 8), (0, 8)]
    walls = [WallSpec(pts[i], pts[(i + 1) % len(pts)], 0.2) for i in range(len(pts))]
    return PlanSpec(
        name="l_room",
        description="L-shaped empty room with doors at the end of each wing.",
        walls=walls,
        openings=[
            OpeningSpec(wall=1, at=2.0, width=0.9, exterior=True),  # east end of south wing
            OpeningSpec(wall=4, at=2.0, width=0.9, exterior=True),  # north end of west wing
        ],
        rooms=[RoomSpec("L Room", "living", (2, 2), "101")],
    )


def furnished_room() -> PlanSpec:
    return PlanSpec(
        name="furnished_room",
        description="6 x 5 m living room: sofa on the north wall, coffee table, dining set, shelf, plant.",
        walls=_rect_walls(0, 0, 6, 5, t=0.2),
        openings=[
            OpeningSpec(wall=0, at=5.0, width=0.9, exterior=True),
            OpeningSpec(wall=3, at=2.5, width=1.6, kind="window", sill=0.9, exterior=True),
        ],
        rooms=[RoomSpec("Living", "living", (3, 2.5), "101")],
        furniture=[
            FurnitureSpec("sofa", (3.0, 4.45), (2.2, 0.9), height=0.8, name="Sofa 3-seat"),
            FurnitureSpec("table", (3.0, 3.3), (1.2, 0.6), height=0.45, name="Coffee table"),
            FurnitureSpec("table", (1.4, 1.4), (1.4, 0.9), height=0.75, name="Dining table"),
            FurnitureSpec("chair", (1.05, 0.7), (0.45, 0.45), name="Dining chair"),
            FurnitureSpec("chair", (1.75, 0.7), (0.45, 0.45), name="Dining chair"),
            FurnitureSpec("chair", (1.05, 2.1), (0.45, 0.45), rot=180, name="Dining chair"),
            FurnitureSpec("chair", (1.75, 2.1), (0.45, 0.45), rot=180, name="Dining chair"),
            FurnitureSpec("shelf", (5.72, 2.6), (0.35, 1.8), height=2.0, name="Bookshelf"),
            FurnitureSpec("plant", (0.45, 4.55), (0.5, 0.5), height=1.2, round=True, name="Plant"),
        ],
    )


def two_rooms() -> PlanSpec:
    walls = [*_rect_walls(0, 0, 9, 5, t=0.25), WallSpec((4.5, 0), (4.5, 5), 0.15)]
    return PlanSpec(
        name="two_rooms",
        description="Office + meeting room connected by an interior door; exterior door into the office.",
        walls=walls,
        openings=[
            OpeningSpec(wall=0, at=1.5, width=1.0, exterior=True),
            OpeningSpec(wall=4, at=2.5, width=0.9),
            OpeningSpec(wall=1, at=2.5, width=2.0, kind="window", sill=0.9, exterior=True),
        ],
        rooms=[RoomSpec("Office", "office", (2.2, 2.5), "101"), RoomSpec("Meeting", "office", (6.7, 2.5), "102")],
        furniture=[
            FurnitureSpec("desk", (0.6, 3.8), (0.7, 1.4), height=0.75, name="Desk"),
            FurnitureSpec("chair", (1.25, 3.8), (0.5, 0.5), name="Office chair"),
            FurnitureSpec("cabinet", (3.9, 4.6), (1.0, 0.45), height=1.1, name="Filing cabinet"),
            FurnitureSpec("table", (6.75, 2.5), (2.4, 1.0), height=0.75, name="Meeting table"),
            *[FurnitureSpec("chair", (x, 1.65), (0.45, 0.45), name="Chair") for x in (6.0, 6.75, 7.5)],
            *[FurnitureSpec("chair", (x, 3.35), (0.45, 0.45), rot=180, name="Chair") for x in (6.0, 6.75, 7.5)],
        ],
    )


def apartment() -> PlanSpec:
    """Replica of the 2-bedroom plan used on slides 12-13 of the project deck."""
    walls = [
        *_rect_walls(0, 0, 11, 8, t=0.3),
        WallSpec((4.0, 0), (4.0, 8)),  # 4  bedrooms | hall
        WallSpec((0, 4.2), (4.0, 4.2)),  # 5  bedroom | bedroom
        WallSpec((4.0, 5.6), (6.6, 5.6)),  # 6  bath south
        WallSpec((6.6, 4.6), (6.6, 8)),  # 7  bath | kitchen
        WallSpec((4.0, 1.8), (5.6, 1.8)),  # 8  closet north
        WallSpec((5.6, 0), (5.6, 1.8)),  # 9  closet east
        WallSpec((6.6, 4.6), (7.4, 4.6)),  # 10 kitchen stub
        WallSpec((9.8, 4.6), (11, 4.6)),  # 11 kitchen stub
    ]
    return PlanSpec(
        name="apartment",
        description="Two-bedroom apartment replicating the deck's heatmap example (doors 6-10).",
        walls=walls,
        openings=[
            OpeningSpec(wall=4, at=5.0, width=0.9),  # door 6 -> bedroom 1
            OpeningSpec(wall=4, at=3.4, width=0.9),  # door 7 -> bedroom 2
            OpeningSpec(wall=6, at=1.3, width=0.8),  # door 8 -> bath
            OpeningSpec(wall=8, at=0.8, width=0.8, operation="SLIDING_TO_LEFT"),  # door 9 -> closet
            OpeningSpec(wall=2, at=2.4, width=1.6, exterior=True, operation="DOUBLE_DOOR_SINGLE_SWING"),  # door 10
            OpeningSpec(wall=3, at=2.0, width=1.2, kind="window", sill=0.9, exterior=True),
            OpeningSpec(wall=3, at=6.0, width=1.2, kind="window", sill=0.9, exterior=True),
            OpeningSpec(wall=0, at=8.3, width=2.4, kind="window", sill=0.9, exterior=True),
            OpeningSpec(wall=1, at=2.3, width=1.5, kind="window", sill=0.9, exterior=True),
            OpeningSpec(wall=1, at=6.3, width=1.2, kind="window", sill=0.9, exterior=True),
        ],
        rooms=[
            RoomSpec("Bedroom 1", "bedroom", (2, 6), "101"),
            RoomSpec("Bedroom 2", "bedroom", (2, 2), "102"),
            RoomSpec("Bath", "bath", (5.3, 6.8), "103"),
            RoomSpec("Closet", "storage", (4.8, 0.9), "104"),
            RoomSpec("Kitchen", "kitchen", (8.8, 6.3), "105"),
            RoomSpec("Hall", "corridor", (5.0, 3.5), "106"),
            RoomSpec("Living Room", "living", (8.3, 2.3), "107"),
        ],
        separators=[
            ((6.6, 1.7), (6.6, 4.7)),  # hall | living
            ((5.5, 1.8), (6.6, 1.8)),  # hall | living (south)
            ((7.3, 4.6), (9.9, 4.6)),  # kitchen | living
        ],
        texts=[
            TextSpec("UNIT 2B", (7.4, 3.0), height=0.3),
            TextSpec("CLEAR 3'-0\"", (4.45, 2.2), height=0.12, angle=90),
        ],
        furniture=[
            # bedroom 1
            FurnitureSpec("bed", (1.15, 6.1), (2.0, 1.6), height=0.55, name="Double bed"),
            FurnitureSpec("cabinet", (0.45, 7.45), (0.45, 0.45), height=0.55, name="Nightstand"),
            FurnitureSpec("cabinet", (3.05, 7.52), (1.4, 0.6), height=2.1, name="Wardrobe"),
            # bedroom 2
            FurnitureSpec("bed", (1.15, 2.2), (2.0, 1.4), height=0.55, name="Bed"),
            FurnitureSpec("desk", (3.1, 0.48), (1.2, 0.6), height=0.75, name="Desk"),
            FurnitureSpec("chair", (3.1, 1.05), (0.45, 0.45), rot=180, name="Desk chair"),
            # bath
            FurnitureSpec("bathtub", (5.05, 7.45), (1.7, 0.75), height=0.55, name="Bathtub"),
            FurnitureSpec("toilet", (6.2, 6.25), (0.4, 0.65), height=0.8, name="Toilet"),
            FurnitureSpec("sink", (4.33, 6.4), (0.45, 0.6), height=0.85, name="Lavatory"),
            # closet
            FurnitureSpec("shelf", (4.8, 0.33), (1.4, 0.35), height=2.0, name="Closet shelf"),
            # kitchen
            FurnitureSpec("counter", (10.53, 6.35), (0.6, 2.7), height=0.9, name="Base cabinet run"),
            FurnitureSpec("counter", (7.25, 7.53), (1.1, 0.6), height=0.9, name="Base cabinet"),
            FurnitureSpec("appliance", (6.98, 6.6), (0.6, 0.65), height=1.9, name="Refrigerator"),
            FurnitureSpec("table", (8.6, 6.0), (1.2, 0.8), height=0.75, name="Kitchen table"),
            FurnitureSpec("chair", (8.3, 5.35), (0.42, 0.42), name="Chair"),
            FurnitureSpec("chair", (8.9, 5.35), (0.42, 0.42), name="Chair"),
            # living
            FurnitureSpec("sofa", (8.3, 0.6), (2.2, 0.9), height=0.8, name="Sofa"),
            FurnitureSpec("table", (8.3, 1.65), (1.1, 0.6), height=0.45, name="Coffee table"),
            FurnitureSpec("chair", (10.3, 1.7), (0.8, 0.8), rot=90, name="Armchair"),
            FurnitureSpec("shelf", (10.67, 3.4), (0.35, 1.6), height=1.8, name="Shelf"),
            FurnitureSpec("plant", (6.2, 0.55), (0.5, 0.5), height=1.2, round=True, name="Plant"),
        ],
    )


def clinic_waiting() -> PlanSpec:
    """Small clinic waiting room: entrance, reception and perimeter seating (slides 14 and 17)."""
    west_chairs = [
        FurnitureSpec("chair", (0.48, y), (0.5, 0.5), rot=-90, name="Waiting chair")
        for y in (1.4, 1.95, 2.5, 3.05, 3.6)
    ]
    east_chairs = [
        FurnitureSpec("chair", (8.52, y), (0.5, 0.5), rot=90, name="Waiting chair") for y in (1.4, 1.95, 2.5, 3.05, 3.6)
    ]
    mid_s = [FurnitureSpec("chair", (x, 3.3), (0.5, 0.5), name="Waiting chair") for x in (3.6, 4.15, 4.7, 5.25)]
    mid_n = [
        FurnitureSpec("chair", (x, 3.8), (0.5, 0.5), rot=180, name="Waiting chair") for x in (3.6, 4.15, 4.7, 5.25)
    ]
    return PlanSpec(
        name="clinic_waiting",
        description="9 x 7 m waiting room: entrance south, exam door north-east, reception desk, perimeter and back-to-back seating.",
        walls=_rect_walls(0, 0, 9, 7, t=0.3),
        openings=[
            OpeningSpec(wall=0, at=4.5, width=1.0, exterior=True, operation="DOUBLE_DOOR_SINGLE_SWING"),
            OpeningSpec(wall=2, at=1.5, width=1.0),  # to exam corridor (north wall runs east->west)
            OpeningSpec(wall=1, at=3.5, width=2.4, kind="window", sill=0.9, exterior=True),
        ],
        rooms=[RoomSpec("Waiting", "waiting", (4.5, 3.5), "001")],
        furniture=[
            FurnitureSpec("reception", (2.2, 5.7), (2.4, 0.8), height=1.05, name="Reception desk"),
            FurnitureSpec("chair", (2.2, 6.4), (0.5, 0.5), rot=180, name="Staff chair"),
            *west_chairs,
            *east_chairs,
            *mid_s,
            *mid_n,
            FurnitureSpec("table", (0.5, 4.4), (0.5, 0.5), height=0.5, name="Side table"),
            FurnitureSpec("plant", (8.45, 0.55), (0.5, 0.5), height=1.2, round=True, name="Plant"),
            FurnitureSpec("plant", (0.55, 0.55), (0.5, 0.5), height=1.2, round=True, name="Plant"),
        ],
    )


def view_flat() -> PlanSpec:
    """Views without flags or room types: interior window, half walls, a railed balcony (ADR 0013)."""
    walls = [
        *_rect_walls(0, 0, 10, 6, t=0.3),
        WallSpec((6, 0), (6, 6)),  # 4 living | study and bath
        WallSpec((6, 3), (10, 3)),  # 5 study | bath
        WallSpec((0.15, 3.0), (2.2, 3.0), t=0.1, h=1.1),  # 6 half wall inside the living room
        WallSpec((3, 6), (3, 7.6), t=0.05, h=1.0),  # 7 balcony railing west
        WallSpec((3, 7.6), (6, 7.6), t=0.05, h=1.0),  # 8 balcony railing north
        WallSpec((6, 7.6), (6, 6), t=0.05, h=1.0),  # 9 balcony railing east
    ]
    return PlanSpec(
        name="view_flat",
        description="Living room with a south window and a free-standing half wall; study lit only through an "
        "interior window; windowless bath; balcony behind 1.0 m railings, reached by a door.",
        walls=walls,
        openings=[
            OpeningSpec(wall=3, at=1.0, width=0.9, exterior=True),  # entrance (west wall runs north -> south)
            OpeningSpec(wall=0, at=3.0, width=2.0, kind="window", sill=0.9, exterior=True),  # living, south
            OpeningSpec(wall=4, at=4.0, width=1.2, kind="window", sill=0.9),  # interior window living | study
            OpeningSpec(wall=4, at=5.3, width=0.8, swing=-1),  # living -> study, opens into the study
            OpeningSpec(
                wall=4, at=1.5, width=0.8, operation="SINGLE_SWING_RIGHT", swing=-1
            ),  # living -> bath, into the bath
            OpeningSpec(wall=2, at=5.5, width=0.9),  # living -> balcony (north wall runs east -> west)
        ],
        rooms=[
            RoomSpec("Living", "living", (2, 1.5), "01"),
            RoomSpec("Study", "office", (8, 4.5), "02"),
            RoomSpec("Bath", "bath", (8, 1.5), "03"),
            RoomSpec("Balcony", "outdoor", (4.5, 6.8), "04"),
        ],
    )


def hospital_ward(open_station: bool = False) -> PlanSpec:
    """A hospital ward floor, 96 x 30 m (ADR 0130): the live demo's very large plan, made to be populated
    with about a hundred perceptants. A racetrack plan: a lobby at the west end with the entrance, two
    corridors running east from it, single patient rooms along both long facades, and a windowless core
    between the corridors (nurse stations and waiting areas open to their corridor, support rooms behind
    doors), crossed by two cross corridors. Beds, desks and benches are drawn for reading only (the
    workbench strips furniture).

    `open_station`: the live demo's revision of it (`hospital_ward_open`, ADR 0152): the wall between Cross
    corridor 1 and Nurse station B taken out (the Day room's side of it stays), the two rooms kept apart by a
    separator, and the station's straight desk made an L, a leg running south from its west end."""
    W, D = 96.0, 30.0  # footprint, m
    LOBBY = 14.0  # the lobby block's width, west end
    ROOMS_Y, CORR = 6.0, 2.4  # patient room depth, corridor width
    CORE = (ROOMS_Y + CORR, D - ROOMS_Y - CORR)  # the core's south and north faces (8.4, 21.6)
    MID = sum(CORE) / 2  # the core's dividing wall (15.0)
    BAYS = 20  # patient rooms on each facade
    BAY = (W - LOBBY) / BAYS  # 4.1 m
    T_EXT, T_CORR, T_PART = 0.3, 0.2, 0.15

    walls = _rect_walls(0, 0, W, D, t=T_EXT)  # 0 S, 1 E, 2 N (east -> west), 3 W (north -> south)
    openings: list[OpeningSpec] = []
    rooms: list[RoomSpec] = []
    separators: list[tuple[XY, XY]] = []
    furniture: list[FurnitureSpec] = []

    def wall(a: XY, b: XY, t: float = T_PART) -> int:
        walls.append(WallSpec(a, b, t))
        return len(walls) - 1

    def door(w: int, at: float, width: float = 0.9, **kw) -> None:
        openings.append(OpeningSpec(wall=w, at=at, width=width, **kw))

    def window(w: int, at: float, width: float = 1.8) -> None:
        openings.append(OpeningSpec(wall=w, at=at, width=width, kind="window", sill=0.9, exterior=True))

    # the long corridor walls on the facade side: the patient rooms' and the lobby corner rooms' doors
    south_corr = wall((0, ROOMS_Y), (W, ROOMS_Y), T_CORR)
    north_corr = wall((0, D - ROOMS_Y), (W, D - ROOMS_Y), T_CORR)

    # --- the lobby block (west): the entrance, admissions and a cafe in its corners
    door(3, D / 2, 2.0, exterior=True, operation="DOUBLE_DOOR_SINGLE_SWING")  # the entrance
    for y in (D / 2 - 4.5, D / 2 + 4.5):
        window(3, D - y, 2.4)
    wall((LOBBY, CORE[0]), (LOBBY, CORE[1]), T_CORR)  # lobby | core
    separators += [((LOBBY, ROOMS_Y), (LOBBY, CORE[0])), ((LOBBY, CORE[1]), (LOBBY, D - ROOMS_Y))]
    rooms.append(RoomSpec("Lobby", "lobby", (LOBBY / 2, D / 2), "000"))
    furniture.append(FurnitureSpec("reception", (4.0, 19.5), (3.6, 0.8), height=1.05, name="Reception desk"))
    furniture += [
        FurnitureSpec("bench", (x, y), (2.0, 0.5), height=0.45, name="Waiting bench")
        for x in (6.5, 10.0)
        for y in (10.0, 12.0)
    ]
    corners = (("Admissions", "office", 0.0, ROOMS_Y, "001"), ("Cafe", "kitchen", D - ROOMS_Y, D, "002"))
    for name, typ, y0, y1, num in corners:
        south = y0 == 0
        wall((LOBBY, y0), (LOBBY, y1))
        rooms.append(RoomSpec(name, typ, (LOBBY / 2, (y0 + y1) / 2), num))
        door(south_corr if south else north_corr, LOBBY / 2, 1.2)
        window(0 if south else 2, LOBBY / 2 if south else W - LOBBY / 2, 3.0)
        window(3, D - (y0 + y1) / 2, 2.4)

    # --- patient rooms along both facades: a door off the corridor, a bed, a window
    for side, (y0, y1) in (("S", (0.0, ROOMS_Y)), ("N", (D - ROOMS_Y, D))):
        south = side == "S"
        for k in range(BAYS):
            x0 = LOBBY + k * BAY
            if k:
                wall((x0, y0), (x0, y1))
            cx = x0 + BAY / 2
            num = f"{side}{k + 1:02d}"
            rooms.append(RoomSpec(f"Patient room {num}", "bedroom", (cx, (y0 + y1) / 2), num))
            # the door by the room's west wall (a bed's width clear), the window centred on the facade
            door(south_corr if south else north_corr, x0 + 1.0, 1.2)
            window(0 if south else 2, cx if south else W - cx)
            bed = (x0 + BAY - 1.0, 2.6 if south else D - 2.6)
            furniture.append(FurnitureSpec("bed", bed, (1.0, 2.1), height=0.6, name="Hospital bed"))
    window(1, ROOMS_Y / 2)  # the corner rooms see east too
    window(1, D - ROOMS_Y / 2)

    # --- the corridors, and the cross corridors through the core
    rooms.append(RoomSpec("South corridor", "corridor", (60.0, ROOMS_Y + CORR / 2), "C01"))
    rooms.append(RoomSpec("North corridor", "corridor", (60.0, D - ROOMS_Y - CORR / 2), "C02"))
    window(1, ROOMS_Y + CORR / 2, 1.6)  # each corridor ends in a window
    window(1, D - ROOMS_Y - CORR / 2, 1.6)
    crossings = [(38.0, 40.4), (70.0, 72.4)]
    for n, (xa, xb) in enumerate(crossings, start=1):
        wall((xa, CORE[0]), (xa, CORE[1]), T_CORR)
        if open_station and n == 1:  # Nurse station B open to the cross corridor; the Day room's side walled
            wall((xb, CORE[0]), (xb, MID), T_CORR)
            separators.append(((xb, MID), (xb, CORE[1])))
        else:
            wall((xb, CORE[0]), (xb, CORE[1]), T_CORR)
        separators += [((xa, CORE[0]), (xb, CORE[0])), ((xa, CORE[1]), (xb, CORE[1]))]
        rooms.append(RoomSpec(f"Cross corridor {n}", "corridor", ((xa + xb) / 2, MID), f"C0{n + 2}"))

    # --- the core: three blocks between the lobby, the cross corridors and the east facade, each split by a
    # wall into a south half (off the south corridor) and a north half (off the north one). A room open to
    # its corridor is bounded there by a separator; the others have a door. (name, type, width m, open)
    blocks = [
        (
            (LOBBY, crossings[0][0]),
            [
                ("Nurse station A", "office", 8.0, True),
                ("Medication room A", "storage", 4.0, False),
                ("Clean utility", "storage", 4.0, False),
                ("Consult room 1", "office", 4.0, False),
                ("Consult room 2", "office", 4.0, False),
            ],
            [
                ("Waiting area A", "waiting", 10.0, True),
                ("Staff room", "living", 6.0, False),
                ("Dirty utility", "storage", 4.0, False),
                ("Visitor WC", "bath", 4.0, False),
            ],
        ),
        (
            (crossings[0][1], crossings[1][0]),
            [
                ("Day room", "living", 9.6, True),
                ("Treatment room", "office", 6.0, False),
                ("Linen store", "storage", 4.0, False),
                ("Ward office", "office", 10.0, False),
            ],
            [
                ("Nurse station B", "office", 7.6, True),
                ("Medication room B", "storage", 4.0, False),
                ("Waiting area B", "waiting", 10.0, True),
                ("Family room", "living", 8.0, False),
            ],
        ),
        (
            (crossings[1][1], W),
            [
                ("Physiotherapy", "office", 9.6, False),
                ("Staff changing", "storage", 6.0, False),
                ("Seminar room", "office", 8.0, False),
            ],
            [
                ("Waiting area C", "waiting", 7.6, True),
                ("Equipment store", "storage", 6.0, False),
                ("Pantry", "kitchen", 5.0, False),
                ("Charge nurse office", "office", 5.0, False),
            ],
        ),
    ]
    number = 100
    for (xa, xb), south_half, north_half in blocks:
        wall((xa, MID), (xb, MID))
        for half, y_corr in ((south_half, CORE[0]), (north_half, CORE[1])):
            assert abs(sum(r[2] for r in half) - (xb - xa)) < 1e-6, (half, xb - xa)
            inward = 1 if y_corr < MID else -1  # from the corridor toward the dividing wall
            x0 = xa
            for i, (name, typ, width, open_) in enumerate(half):
                x1 = x0 + width
                if i:
                    wall((x0, y_corr), (x0, MID))
                if open_:
                    separators.append(((x0, y_corr), (x1, y_corr)))
                else:
                    door(wall((x0, y_corr), (x1, y_corr), T_CORR), width / 2, 1.2 if width >= 6 else 0.9)
                number += 1
                rooms.append(RoomSpec(name, typ, ((x0 + x1) / 2, (y_corr + MID) / 2), str(number)))
                if name.startswith("Nurse station"):
                    at = ((x0 + x1) / 2, y_corr + inward * 1.6)
                    if open_station and name == "Nurse station B":
                        furniture.append(l_desk(at, (4.0, 0.7), leg=(0.7, MID + 1.5)))
                    else:
                        furniture.append(FurnitureSpec("desk", at, (4.0, 0.7), height=1.05, name="Nurse station desk"))
                if name.startswith("Waiting area"):
                    furniture += [
                        FurnitureSpec(
                            "bench", (x0 + f * width, MID - inward * 1.2), (2.0, 0.5), height=0.45, name="Waiting bench"
                        )
                        for f in (0.3, 0.7)
                    ]
                x0 = x1
        if xb == W:  # the east block's rooms see out of the east facade
            window(1, (CORE[0] + MID) / 2, 2.4)
            window(1, (MID + CORE[1]) / 2, 2.4)

    return PlanSpec(
        name="hospital_ward_open" if open_station else "hospital_ward",
        description="Hospital ward floor, 96 x 30 m: a lobby with the entrance (west), two corridors, 40 single "
        "patient rooms on the facades, a core of nurse stations, waiting areas and support rooms, two cross "
        "corridors." + (" Revised: Nurse station B open to Cross corridor 1, its desk an L." if open_station else ""),
        walls=walls,
        openings=openings,
        rooms=rooms,
        furniture=furniture,
        separators=separators,
    )


def l_desk(at: XY, run: XY, leg: XY) -> FurnitureSpec:
    """A nurse station's desk as an L (ADR 0152): its `run` (width, depth) centred at `at` along the corridor,
    and a leg `leg[0]` wide down from the run's west end, outside it, to y = `leg[1]`."""
    (cx, cy), (w, d), (lw, y_end) = at, run, leg
    x0, x1, y0, y1 = cx - w / 2, cx + w / 2, cy - d / 2, cy + d / 2
    pts = ((x0 - lw, y_end), (x0, y_end), (x0, y0), (x1, y0), (x1, y1), (x0 - lw, y1))
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    box_at = ((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2)
    size = (max(xs) - min(xs), max(ys) - min(ys))
    return FurnitureSpec("desk", box_at, size, height=1.05, name="Nurse station desk", outline=pts)


def hospital_ward_open() -> PlanSpec:
    """The hospital ward as the live demo revises it (ADR 0152): `hospital_ward(open_station=True)`."""
    return hospital_ward(open_station=True)


ALL_SPECS = {
    s.name: s
    for s in (
        f()
        for f in (
            corridor,
            single_room,
            l_room,
            furnished_room,
            two_rooms,
            apartment,
            clinic_waiting,
            view_flat,
            hospital_ward,
            hospital_ward_open,
        )
    )
}

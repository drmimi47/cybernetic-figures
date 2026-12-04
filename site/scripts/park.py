"""The opening's second drawing, M-A, the Bend: a riverfront at a river's outer bend through a dense city, a drawn
proposal made for the site (no source: not a real site, not surveyed). On the outer bank a hard quay, with seating
steps at the apex facing south over the water, a square with a grid of trees, a market hall and a floating pool along
it; a footbridge to the inner bank, where a sand beach, a backwater lagoon and meadows with groves lie on the point
bar; a road bridge to the west with broad pavements; city blocks on both sides.

`design()` draws it and returns two plans v1 reads: the whole riverfront, and the road bridge's deck alone (its two
pavements, joined at each head by the zebra crossing where the riverside walk crosses the road: a selection, as a
designer would select an area and populate it). `plan_model()` writes either as a v1 PlanModel (format 1): the ground
people may stand on as spaces, the buildings and the bridges' railings as walls, the buildings' doors and the edges of
the drawing as doors (exterior: their far side is not drawn), and the benches, tables, play equipment and the trunks
standing in those spaces as obstacles. export_park.py runs v1's Populate on both. Plan metres, y up (north).

Ported from the spike that first drew it (scratchpad districts/opt_bend.py, 2026-12-03, option A of five), with the
road bridge and the footbridge railed, the two crossings at the road bridge's heads
added, and its place names left out: the drawing carries no text.
"""

from __future__ import annotations

import itertools
import math
import random

import numpy as np
import shapely
from shapely import affinity
from shapely.geometry import LineString, Point, Polygon, box, mapping
from shapely.ops import substring, unary_union
from shapely.prepared import prep

NOTE = "Drawn proposal: a riverfront at a river's bend through a city, no source."
EXTENT = (0.0, 0.0, 760.0, 480.0)
# m: the bridges' railings (a standing eye, 1.55 m, sees over them: v1 counts the water beyond as a view)
RAIL_H = 1.1
# m: the water's surface below the quays and decks (the drawing's ground is 0)
WATER_Y = -1.0

# ------------------------------------------------------------------------------------------------------------ basics


def parts(g) -> list[Polygon]:
    if g is None or g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    return [q for p in getattr(g, "geoms", []) for q in parts(p)]


def lines_of(g) -> list[LineString]:
    if g is None or g.is_empty:
        return []
    if isinstance(g, LineString):
        return [g]
    out = []
    for p in getattr(g, "geoms", []):
        out += lines_of(p)
    return out


def U(gs) -> Polygon:
    gs = [g for g in gs if g is not None and not g.is_empty]
    return unary_union(gs) if gs else Polygon()


def cr(pts, n=10, closed=False) -> list[tuple[float, float]]:
    """A Catmull-Rom curve through pts."""
    P = np.asarray(pts, float)
    P = np.vstack([P[-1], P, P[0], P[1]]) if closed else np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(
                0.5
                * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
            )
    if not closed:
        out.append(P[-2])
    return [(float(x), float(y)) for x, y in out]


def curve(pts, n=10) -> LineString:
    return LineString(cr(pts, n))


def band(pts, w, cap="flat") -> Polygon:
    line = LineString(cr(pts) if len(pts) > 2 else pts)
    return line.buffer(w / 2, cap_style=cap, join_style="round", quad_segs=6)


def lband(line: LineString, w, cap="flat") -> Polygon:
    return line.buffer(w / 2, cap_style=cap, join_style="round", quad_segs=6)


def organic(pts, n=10) -> Polygon:
    """A closed smooth shape through pts."""
    return Polygon(cr(pts, n, closed=True)).buffer(0)


def blob(cx, cy, rx, ry, seed, amp=0.12, rot=0.0, n=96) -> Polygon:
    r = random.Random(seed)
    h = [(k, r.uniform(-amp, amp) / k**0.6, r.uniform(0, 2 * math.pi)) for k in (2, 3, 4, 5)]
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        m = 1 + sum(A * math.cos(k * a + ph) for k, A, ph in h)
        x, y = rx * m * math.cos(a), ry * m * math.sin(a)
        c, s = math.cos(rot), math.sin(rot)
        pts.append((cx + x * c - y * s, cy + x * s + y * c))
    return Polygon(pts).buffer(0)


def rrect(cx, cy, w, h, ang_deg=0.0) -> Polygon:
    return affinity.rotate(box(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2), ang_deg, origin=(cx, cy))


def door_rect(c, along, width, thick=0.3) -> Polygon:
    """A door gap's footprint centred on c, its width along `along` (unit), `thick` across."""
    ux, uy = along
    nx, ny = -uy, ux
    hw, ht = width / 2, thick / 2
    x, y = c
    return Polygon(
        [
            (x - ux * hw - nx * ht, y - uy * hw - ny * ht),
            (x + ux * hw - nx * ht, y + uy * hw - ny * ht),
            (x + ux * hw + nx * ht, y + uy * hw + ny * ht),
            (x - ux * hw + nx * ht, y - uy * hw + ny * ht),
        ]
    )


def tangent(line: LineString, t: float) -> tuple[float, float]:
    a = line.interpolate(max(0.0, t - 0.5))
    b = line.interpolate(min(line.length, t + 0.5))
    d = math.hypot(b.x - a.x, b.y - a.y) or 1.0
    return (b.x - a.x) / d, (b.y - a.y) / d


def side(big, line, pt):
    """The piece of `big` cut by `line` that holds pt."""
    return U([p for p in parts(big.difference(lband(line, 0.6))) if p.buffer(0.5).contains(Point(pt))])


# ------------------------------------------------------------------------------------------------------- line sets


def hatch(poly, spacing, ang_deg) -> list[LineString]:
    """Parallel lines at `ang_deg` (direction of the lines), `spacing` apart, clipped to poly."""
    if poly.is_empty:
        return []
    c = poly.centroid
    R = math.hypot(*(np.subtract(poly.bounds[2:], poly.bounds[:2]))) / 2 + spacing
    a = math.radians(ang_deg)
    ux, uy = math.cos(a), math.sin(a)
    nx, ny = -uy, ux
    out = []
    for k in np.arange(-R, R, spacing):
        p0 = (c.x + nx * k - ux * R, c.y + ny * k - uy * R)
        p1 = (c.x + nx * k + ux * R, c.y + ny * k + uy * R)
        out += lines_of(LineString([p0, p1]).intersection(poly))
    return out


def treads(poly, edge: LineString, step) -> list[LineString]:
    """Seating-step treads in `poly`: offsets of `edge` every `step`, clipped to poly."""
    if poly.is_empty:
        return []
    depth = max(max(edge.distance(Point(c)) for p in parts(poly) for c in p.exterior.coords), step)
    out = []
    for i in range(1, int(depth / step) + 1):
        for s in (1, -1):
            o = edge.offset_curve(s * i * step, join_style="round").intersection(poly)
            out += [ln for ln in lines_of(o) if ln.length > 1.0]
    return out


# ------------------------------------------------------------------------------------------------------------ trees


def scatter(poly, spacing, seed, rmin, rmax, avoid=None, edge=0.0) -> list[tuple[float, float, float]]:
    """Trees scattered in poly, no two closer than `spacing` (dart throwing), crowns rmin..rmax."""
    if poly.is_empty:
        return []
    rng = random.Random(seed)
    inner = poly.buffer(-edge) if edge else poly
    if inner.is_empty:
        return []
    x0, y0, x1, y1 = inner.bounds
    pts: list[tuple[float, float, float]] = []
    tries = int((x1 - x0) * (y1 - y0) / (spacing * spacing) * 4) + 50
    pin = prep(inner)
    pav = prep(avoid) if avoid is not None and not avoid.is_empty else None
    for _ in range(tries):
        x, y = rng.uniform(x0, x1), rng.uniform(y0, y1)
        if not pin.contains(Point(x, y)):
            continue
        if pav is not None and pav.contains(Point(x, y)):
            continue
        if any((x - a) ** 2 + (y - b) ** 2 < spacing * spacing for a, b, _ in pts):
            continue
        pts.append((x, y, rng.uniform(rmin, rmax)))
    return pts


def row(line: LineString, spacing, r, seed=0, avoid=None) -> list[tuple[float, float, float]]:
    rng = random.Random(seed)
    out = []
    for t in np.arange(spacing / 2, line.length, spacing):
        p = line.interpolate(t)
        if avoid is not None and avoid.contains(p):
            continue
        out.append((p.x, p.y, r * rng.uniform(0.9, 1.1)))
    return out


def grid_trees(poly, spacing, ang_deg, r) -> list[tuple[float, float, float]]:
    if poly.is_empty:
        return []
    x0, y0, x1, y1 = poly.bounds
    c = ((x0 + x1) / 2, (y0 + y1) / 2)
    R = math.hypot(x1 - x0, y1 - y0) / 2 + spacing
    a = math.radians(ang_deg)
    out = []
    for i in np.arange(-R, R, spacing):
        for j in np.arange(-R, R, spacing):
            x = c[0] + i * math.cos(a) - j * math.sin(a)
            y = c[1] + i * math.sin(a) + j * math.cos(a)
            if poly.contains(Point(x, y)):
                out.append((x, y, r))
    return out


# ------------------------------------------------------------------------------------------------------ city fabric


def streets(specs) -> tuple[Polygon, list[tuple[LineString, float]]]:
    """specs: [(pts, carriageway width, smooth)] -> (carriageways, [(centreline, width)])."""
    cls = [(LineString(cr(pts) if sm and len(pts) > 2 else pts), w) for pts, w, sm in specs]
    return U([lband(cl, w, cap="square") for cl, w in cls]), cls


def grid_specs(ang_deg, xs, ys, w, reach) -> list:
    """Straight street centrelines of a rotated grid: lines x = xs (running along local y) and y = ys."""
    a = math.radians(ang_deg)
    ux, uy = math.cos(a), math.sin(a)
    vx, vy = -uy, ux
    out = []
    for x in xs:
        out.append(([(ux * x - vx * reach, uy * x - vy * reach), (ux * x + vx * reach, uy * x + vy * reach)], w, False))
    for y in ys:
        out.append(([(vx * y - ux * reach, vy * y - uy * reach), (vx * y + ux * reach, vy * y + uy * reach)], w, False))
    return out


def crossings(cls, extent_poly, keep=None, gap=2.5, width=4.0, min_angle=25) -> list[tuple[Polygon, float]]:
    """Zebra crossings on each leg of each junction: (polygon, traffic direction in degrees)."""
    out = []
    for i, (a, wa) in enumerate(cls):
        for j, (b, wb) in enumerate(cls):
            if j <= i:
                continue
            x = a.intersection(b)
            pts = [x] if isinstance(x, Point) else [g for g in getattr(x, "geoms", []) if isinstance(g, Point)]
            for p in pts:
                if not extent_poly.contains(p):
                    continue
                ta, tb = tangent(a, a.project(p)), tangent(b, b.project(p))
                ang = math.degrees(math.acos(min(1, abs(ta[0] * tb[0] + ta[1] * tb[1]))))
                if ang < min_angle:
                    continue
                s = 1 / max(math.sin(math.radians(ang)), 0.4)
                for line, w_self, w_other in ((a, wa, wb), (b, wb, wa)):
                    t0 = line.project(p)
                    for sgn in (1, -1):
                        t = t0 + sgn * (w_other / 2 * s + gap + width / 2)
                        if t <= 0 or t >= line.length:
                            continue
                        q = line.interpolate(t)
                        if keep is not None and not keep.contains(q):
                            continue
                        tx, ty = tangent(line, t)
                        poly = rrect(q.x, q.y, width, w_self + 0.6, math.degrees(math.atan2(ty, tx)))
                        out.append((poly, math.degrees(math.atan2(ty, tx))))
    return out


def blocks(land, sw=4.0, depth=14.0, min_court=700.0):
    """City blocks -> (sidewalk bands, buildings, courtyards). A block deep enough gets a courtyard."""
    side_, bld, court = [], [], []
    for b in parts(land):
        if b.area < 150:
            side_.append(b)
            continue
        core = b.buffer(-sw, join_style="mitre", mitre_limit=3)
        if core.is_empty or core.area < 80:
            side_.append(b)
            continue
        side_.append(b.difference(core))
        cc = [p for p in parts(core.buffer(-depth, join_style="mitre", mitre_limit=3)) if p.area > min_court]
        if cc:
            bs = parts(core.difference(U(cc)))
            court += cc
        else:
            bs = parts(core)
        for p in bs:
            # a sliver no building fits in is left as paving
            (side_ if p.buffer(-3.5).is_empty else bld).append(p)
    return side_, bld, court


def slabs(core, depth=12.0, gap=16.0, ang_deg=0.0, min_len=18.0) -> list[Polygon]:
    """Parallel slab buildings `depth` deep, `gap` apart, filling a block's core."""
    out = []
    for ln in hatch(core, depth + gap, ang_deg):
        if ln.length < min_len:
            continue
        s = ln.buffer(depth / 2, cap_style="flat").intersection(core)
        out += [p for p in parts(s) if p.area > 120]
    return out


def facing_doors(buildings, walk, every=40.0, width=2.4, seed=0, max_per=6, min_edge=8.0):
    """One-sided doors on building faces that open onto `walk`: (kind, polygon, width), set on the walk side."""
    rng = random.Random(seed)
    out = []
    for b in buildings:
        coords = list(b.exterior.coords)
        if Polygon(coords).exterior.is_ccw is False:
            coords = coords[::-1]
        n = 0
        for (x0, y0), (x1, y1) in itertools.pairwise(coords):
            L = math.hypot(x1 - x0, y1 - y0)
            if min_edge > L:
                continue
            ux, uy = (x1 - x0) / L, (y1 - y0) / L
            nx, ny = uy, -ux  # outward for a counter-clockwise ring
            k = max(1, int(L / every))
            for i in range(k):
                if n >= max_per:
                    break
                t = (i + 0.5 + rng.uniform(-0.2, 0.2)) * L / k
                cx, cy = x0 + ux * t + nx * 0.16, y0 + uy * t + ny * 0.16
                if not walk.contains(Point(cx + nx * 1.0, cy + ny * 1.0)):
                    continue
                out.append(("door", door_rect((cx, cy), (ux, uy), width), width))
                n += 1
    return out


def edge_exits(walk, extent_poly, min_len=1.8, max_w=4.0):
    """Doors where the walkable ground meets the edge of v1's plan (one-sided: beyond is undrawn)."""
    out = []
    ring = extent_poly.exterior
    for p in parts(walk):
        for seg in lines_of(p.boundary.intersection(ring.buffer(0.05))):
            if seg.length < min_len:
                continue
            m = seg.interpolate(0.5, normalized=True)
            (x0, y0), (x1, y1) = seg.coords[0], seg.coords[-1]
            L = math.hypot(x1 - x0, y1 - y0) or 1
            w = min(max_w, seg.length * 0.8)
            out.append(("exit", door_rect((m.x, m.y), ((x1 - x0) / L, (y1 - y0) / L), w), w))
    return out


def resolve(ordered: list[tuple[str, Polygon]], minus=None) -> list[tuple[str, Polygon]]:
    """Make spaces disjoint: each takes what the ones before it left (and nothing in `minus`)."""

    def fix(g):
        ps = parts(shapely.make_valid(g))
        if not ps:
            return Polygon()
        return U(parts(shapely.set_precision(U(ps), 0.01)))

    taken = Polygon() if minus is None else fix(minus)
    out = []
    for name, g in ordered:
        g = shapely.difference(fix(g), taken, grid_size=0.01)
        g = U([p for p in parts(g) if p.area > 2.0])
        if not g.is_empty:
            out.append((name, g))
            taken = shapely.union(taken, g, grid_size=0.01)
    return out


def furniture(D: dict, walk) -> list[tuple[str, Polygon, float]]:
    """Obstacles: the benches, tables and play things, and the trunks that stand in the walkable ground."""
    pw = prep(walk)
    obs = [("bench", b, 0.45) for b in D["benches"] if pw.intersects(b)]
    obs += [("table", t, 0.75) for t in D["tables"] if pw.intersects(t)]
    obs += [("other", s, 2.0) for s in D["play"] if pw.intersects(s)]
    obs += [("plant", Point(x, y).buffer(0.3, quad_segs=3), 3.0) for x, y, _r in D["trees"] if pw.contains(Point(x, y))]
    return obs


def rails_of(deck, line: LineString, half: float, ends=0.0) -> list[LineString]:
    """A bridge's railings: its two edges, `half` from its centre line, over `deck` (less `ends` m at each end)."""
    out = []
    for s in (1, -1):
        for seg in lines_of(line.offset_curve(s * half).intersection(deck.buffer(0.05))):
            if seg.length > 2 * ends + 1:
                out.append(substring(seg, ends, seg.length - ends))
    return out


# ----------------------------------------------------------------------------------------------------------- design


def design():
    """The Bend: (D: the drawing's geometry, the riverfront as v1 reads it, the road bridge's deck as v1 reads it).
    Each plan is a dict of spaces [(name, polygon)], walls [(polygon, height)], doors [(kind, polygon, width)] and
    obstacles [(category, polygon, height)]."""
    ext = box(*EXTENT)
    big = box(-80, -80, 840, 560)
    D: dict = {"extent": EXTENT, "block": ext}

    # ---------------------------------------------------------------- the river
    rc = curve(
        [
            (-80, 138),
            (40, 146),
            (160, 186),
            (270, 262),
            (380, 318),
            (476, 334),
            (566, 308),
            (646, 250),
            (716, 212),
            (840, 198),
        ],
        14,
    )
    river0 = lband(rc, 76, cap="square").intersection(big)
    north_edge = max(lines_of(rc.offset_curve(38)), key=lambda ln: ln.length)
    north_half = side(big, rc, (400, 550))
    south_half = side(big, rc, (400, -70))

    # ---------------------------------------------------------------- the streets
    quay_cl = [(-80, 226), (40, 234), (150, 268), (250, 338), (360, 410), (470, 430), (572, 404), (650, 344)]
    quay_cl += [(716, 304), (840, 290)]
    park_cl = [(-80, 50), (60, 54), (180, 74), (300, 118), (420, 146), (530, 140), (630, 108), (720, 84), (840, 72)]
    bridge_cl = [(116, -80), (122, 140), (130, 240), (148, 560)]
    quay_line, park_line, bridge_line = (LineString(cr(c)) for c in (quay_cl, park_cl, bridge_cl))
    north_land = side(big, quay_line, (400, 550))
    south_land = side(big, park_line, (400, -70))
    specs = [(quay_cl, 14, True), (park_cl, 12, True), (bridge_cl, 14, True)]
    g_n = grid_specs(
        8, [40, 112, 184, 256, 328, 400, 472, 544, 616, 688, 760], [200, 264, 330, 396, 462, 528], 12, 1200
    )
    g_s = grid_specs(-5, [20, 104, 188, 272, 356, 440, 524, 608, 692, 776], [-40, 20, 80, 140], 12, 1200)
    for grid, land in ((g_n, north_land), (g_s, south_land)):
        for pts, w, _s in grid:
            for seg in lines_of(LineString(pts).intersection(land.buffer(6))):
                if seg.length > 20:
                    specs.append((list(seg.coords), w, False))
    carriage, cls = streets(specs)
    # the road bridge: a 14 m carriageway between two 4 m pavements, railed over the water; at each head, where the
    # riverside walk meets the road, a zebra crossing joins its two pavements
    road_bridge = lband(bridge_line, 22).intersection(river0.buffer(3))
    bridge_walks = lband(bridge_line, 22).difference(lband(bridge_line, 14)).intersection(river0.buffer(7))
    heads = lband(bridge_line, 14).intersection(river0.buffer(7)).difference(river0.buffer(3))
    road_rails = rails_of(river0.buffer(6.5), bridge_line, 10.9)

    # ---------------------------------------------------------------- the north bank: quay, steps, square, hall, pool
    quay_zone = big.difference(river0).difference(north_land).difference(carriage).intersection(north_half)
    quay_zone = U([p for p in parts(quay_zone) if p.area > 500])
    fan = organic([(398, 346), (424, 404), (476, 420), (540, 408), (566, 360), (542, 326), (470, 340), (414, 326)])
    steps = river0.buffer(20).difference(river0).intersection(fan).intersection(quay_zone)
    steps = U([p for p in parts(steps) if p.area > 200])
    square = quay_zone.intersection(fan.buffer(14)).difference(steps).difference(river0.buffer(20))
    square = U([p for p in parts(square) if p.area > 300])
    quay_walk = river0.buffer(9).difference(river0).intersection(quay_zone).difference(steps.buffer(0.01))
    quay_walk = U([p for p in parts(quay_walk.difference(square)) if p.area > 50])
    hall = rrect(316, 356, 66, 22, 31)
    hall_plaza = rrect(312, 352, 104, 46, 31).intersection(quay_zone).difference(hall).difference(quay_walk)
    t_pool = north_edge.project(Point(612, 330))
    q = north_edge.interpolate(t_pool)
    tx, ty = tangent(north_edge, t_pool)
    nx, ny = ty, -tx  # toward the river (the edge runs west to east, the river on its right)
    ang_pool = math.degrees(math.atan2(ty, tx))
    pc = (q.x + nx * 15, q.y + ny * 15)
    pool_deck = rrect(pc[0], pc[1], 46, 14, ang_pool)
    pool_water = rrect(pc[0], pc[1], 32, 7, ang_pool)
    gang = U(
        [
            rrect(q.x + nx * 4 - tx * 12, q.y + ny * 4 - ty * 12, 3.2, 10, ang_pool + 90),
            rrect(q.x + nx * 4 + tx * 12, q.y + ny * 4 + ty * 12, 3.2, 10, ang_pool + 90),
        ]
    ).difference(pool_deck)
    quay_paths = []
    for x in (60, 150, 232, 380, 610, 690):
        s = quay_line.interpolate(quay_line.project(Point(x, 600)))
        e = north_edge.interpolate(north_edge.project(Point(x + 10, s.y - 60)))
        quay_paths.append(lband(LineString([(s.x, s.y), (e.x, e.y)]), 3.5, cap="round"))
    quay_paths.append(lband(north_edge.offset_curve(26), 4))
    quay_paths = U(quay_paths).intersection(quay_zone).difference(U([steps, square, quay_walk, hall, hall_plaza]))
    quay_lawn = quay_zone.difference(U([steps, square, quay_walk, hall, hall_plaza, quay_paths]))
    quay_beds = U(
        [blob(236, 318, 18, 6, 3, rot=0.6), blob(664, 306, 16, 6, 5, rot=-0.6), blob(110, 226, 22, 6, 7, rot=0.25)]
    ).intersection(quay_lawn)
    quay_lawn = U([p for p in parts(quay_lawn.difference(quay_beds)) if p.area > 30])

    # ---------------------------------------------------------------- the south bank: beach, lagoon, meadow park
    park_zone = big.difference(river0).difference(south_land).difference(carriage).intersection(south_half)
    park_zone = U([p for p in parts(park_zone) if p.area > 500])
    lagoon = blob(272, 160, 46, 15, 61, amp=0.1, rot=0.42)
    channel = band([(306, 182), (318, 204), (326, 226), (330, 250)], 4.5)
    lagoon = lagoon.union(channel).intersection(park_zone.buffer(2))
    river = river0.union(lagoon)
    beach_shape = organic(
        [
            (338, 254),
            (392, 278),
            (452, 298),
            (520, 296),
            (592, 266),
            (644, 216),
            (612, 196),
            (540, 232),
            (470, 252),
            (404, 236),
        ]
    )
    beach = river0.buffer(34).difference(river0).intersection(beach_shape).intersection(park_zone)
    foot_line = LineString(cr([(476, 424), (468, 372), (456, 326), (442, 270)]))
    bridge = lband(foot_line, 6).intersection(big)
    deck_bridge = bridge.intersection(river0.buffer(0.5))
    bridge_land = bridge.difference(river0).difference(steps).difference(square)
    foot_rails = rails_of(river0.buffer(0.3), foot_line, 2.9)
    rp = max(lines_of(rc.offset_curve(-54)), key=lambda ln: ln.length)
    river_path = lband(rp, 4).intersection(park_zone).difference(beach).difference(lagoon.buffer(2))
    levee = lband(park_line.offset_curve(14), 5).intersection(park_zone)
    mp = [
        [(150, 66), (190, 100), (232, 128), (270, 140), (320, 150)],
        [(320, 150), (350, 190), (384, 214), (420, 228), (446, 262)],
        [(446, 262), (482, 228), (540, 204), (600, 196), (660, 176), (730, 160)],
        [(560, 150), (556, 182), (566, 214)],
        [(380, 150), (392, 182), (404, 210)],
        [(680, 102), (690, 134), (704, 168)],
        [(232, 128), (214, 120), (186, 128), (160, 140)],
    ]
    meadow_paths = U([band(p, 3.5) for p in mp]).intersection(park_zone).difference(beach)
    lagoon_deck = U(
        [meadow_paths.intersection(lagoon), band([(254, 124), (258, 142), (262, 152)], 3), rrect(262, 156, 12, 6, 24)]
    )
    meadow_paths = meadow_paths.difference(lagoon)
    play = blob(588, 152, 21, 13, 11, rot=-0.3).intersection(park_zone).difference(meadow_paths)
    kiosk = rrect(514, 250, 13, 7, -14)
    kiosk_terrace = blob(506, 242, 23, 13, 4, rot=-0.2).intersection(park_zone).difference(kiosk).difference(beach)
    wild = (
        U(
            [
                organic([(-10, 96), (40, 112), (88, 126), (108, 118), (100, 94), (60, 78), (0, 74)]),
                lagoon.buffer(9).difference(lagoon),
                blob(694, 196, 28, 9, 9, rot=-0.45),
            ]
        )
        .intersection(park_zone)
        .difference(meadow_paths)
        .difference(river_path)
        .difference(lagoon_deck)
    )
    groves = (
        U(
            [
                blob(292, 222, 34, 14, 31, rot=0.55),
                blob(430, 196, 34, 16, 32, rot=0.1),
                blob(650, 168, 34, 14, 33, rot=-0.4),
                blob(150, 92, 30, 10, 34, rot=0.2),
                blob(736, 128, 26, 14, 35, rot=-0.2),
                blob(500, 168, 22, 10, 36, rot=-0.1),
                blob(372, 136, 22, 9, 37, rot=0.3),
            ]
        )
        .intersection(park_zone)
        .difference(lagoon.buffer(10))
    )
    meadow = park_zone.difference(
        U(
            [
                beach,
                river_path,
                levee,
                meadow_paths,
                play,
                kiosk,
                kiosk_terrace,
                wild,
                bridge.difference(river0),
                lagoon,
                lagoon_deck,
                bridge_walks,
                heads,
            ]
        )
    )
    p_beds = U([blob(358, 168, 14, 5, 21, rot=0.4), blob(620, 126, 12, 5, 23, rot=-0.3)]).intersection(meadow)
    meadow = U([p for p in parts(meadow.difference(p_beds)) if p.area > 30])
    quay_lawn = U([p for p in parts(quay_lawn.difference(U([bridge_walks, heads]))) if p.area > 30])
    quay_walk = U([p for p in parts(quay_walk.difference(U([bridge_walks, heads]))) if p.area > 30])

    # ---------------------------------------------------------------- city blocks
    sw_n, b_n, court_n = blocks(north_land.difference(carriage), sw=4, depth=13)
    sw_s, _b, _c = blocks(south_land.difference(carriage), sw=4, depth=14)
    b_s, court_s, front_s = [], [], []
    park_edge = big.difference(south_land)
    for blk in parts(south_land.difference(carriage)):
        core = blk.buffer(-4, join_style="mitre", mitre_limit=3)
        if core.is_empty or core.area < 300:
            continue
        sl = slabs(core, 12, 15, 85 if blk.centroid.x % 200 < 100 else -5)
        b_s += sl
        if blk.distance(park_edge) < 20:
            front_s += sl

    # ---------------------------------------------------------------- the plan v1 reads, and which buildings face it
    land = U([quay_zone, park_zone])
    front = [b for b in b_n if b.distance(land) < 26 and b.intersects(ext)] + [b for b in front_s if b.intersects(ext)]
    ctx = [b for b in b_n + b_s if not any(b is f for f in front) and b.intersects(ext)]
    decks = U([deck_bridge, pool_deck, gang, lagoon_deck])
    study = U([land, decks, U(front).buffer(5), bridge_walks, heads]).buffer(1).intersection(ext)

    # ---------------------------------------------------------------- the drawing
    D["streets"] = parts(carriage.difference(river0).intersection(ext.buffer(2))) + parts(
        road_bridge.difference(lband(bridge_line, 22).difference(lband(bridge_line, 14)))
    )
    # the main streets' centre lines, over the road bridge too
    D["centre"] = [
        ln for c, w in cls if w >= 12 for ln in lines_of(c.intersection(ext).difference(river0)) if ln.length > 1
    ] + lines_of(bridge_line.intersection(road_bridge))
    D["water"] = list(
        parts(river.difference(U([pool_deck, deck_bridge, road_bridge, gang, lagoon_deck])).intersection(ext))
    )
    D["river"] = river.intersection(ext)
    D["pool"] = [pool_water]
    D["buildings"] = [*front, hall, kiosk]
    D["context"] = ctx
    D["paths"] = (
        parts(quay_paths)
        + parts(meadow_paths)
        + parts(river_path)
        + parts(levee)
        + parts(bridge_land)
        + sw_n
        + sw_s
        + parts(bridge_walks)
    )
    D["paving"] = parts(square) + parts(quay_walk) + parts(hall_plaza) + parts(kiosk_terrace)
    D["lawns"] = parts(quay_lawn) + parts(meadow)
    D["beds"] = parts(quay_beds) + parts(p_beds)
    D["yards"] = [c.buffer(-3) for c in court_n + court_s if c.area > 900]
    D["marsh"] = parts(wild)
    D["sand"] = parts(beach)
    D["playground"] = parts(play)
    D["decks"] = [pool_deck.difference(pool_water), *parts(gang), deck_bridge, *parts(lagoon_deck)]
    # the structures standing over the water, drawn with a depth: the bridges, the pool, the lagoon's boardwalk
    D["structures"] = [road_bridge, deck_bridge, pool_deck, *parts(gang), *parts(lagoon_deck)]
    D["steps"] = treads(steps, north_edge, 1.2)
    D["planks"] = (
        hatch(pool_deck.difference(pool_water), 0.9, 50) + hatch(deck_bridge, 1.0, 14) + hatch(lagoon_deck, 0.8, -30)
    )
    D["rails"] = road_rails + foot_rails
    t = []
    avoid_q = U([steps, square, hall_plaza, hall, quay_walk]).buffer(2)
    t += row(quay_line.offset_curve(-12), 9, 4.4, seed=1, avoid=U([steps, hall, hall_plaza]).buffer(2))
    t += row(north_edge.offset_curve(14), 10, 4.8, seed=2, avoid=U([steps, hall, hall_plaza]).buffer(3))
    t += grid_trees(square.difference(river0.buffer(26)).buffer(-2.5), 7.5, -8, 3.4)
    t += row(park_line.offset_curve(9), 10, 4.2, seed=3, avoid=U([play, lagoon]).buffer(2))
    t += row(park_line.offset_curve(19.5), 10, 4.2, seed=4, avoid=U([play, lagoon]).buffer(2))
    t += scatter(groves, 7.5, 4, 4.0, 6.2, edge=1.5)
    t += scatter(
        meadow.difference(groves).difference(meadow_paths.buffer(2)),
        34,
        41,
        5.0,
        8.0,
        avoid=U([kiosk_terrace, play]).buffer(4),
        edge=4,
    )[:40]
    t += scatter(wild, 9, 5, 3.0, 5.0, edge=2)[:70]
    t += scatter(quay_lawn, 15, 6, 3.6, 5.6, avoid=U([quay_paths, avoid_q]).buffer(2), edge=3)[:70]
    for ln, w in cls:
        for s, sd in ((1, 7), (-1, 8)):
            t += row(
                ln.offset_curve(s * (w / 2 + 2.0)), 11, 3.0, seed=sd, avoid=U([river.buffer(4), quay_zone, park_zone])
            )
    for c in court_n + court_s:
        t += scatter(c.buffer(-3), 14, 9, 3.0, 5.0)[:4]
    blob_b = prep(U(D["buildings"] + D["context"]).buffer(1))
    wet = prep(river.buffer(1))
    keep_off = prep(U([bridge_walks, heads, road_bridge]).buffer(1.5))
    D["trees"] = [
        tr
        for tr in t
        if ext.contains(Point(tr[0], tr[1]))
        and not blob_b.contains(Point(tr[0], tr[1]))
        and not wet.contains(Point(tr[0], tr[1]))
        and not keep_off.contains(Point(tr[0], tr[1]))
    ]
    benches = []
    for s in lines_of(north_edge.offset_curve(10.5)):
        for k in range(0, int(s.length), 13):
            p = s.interpolate(k)
            if quay_walk.buffer(1.5).contains(p) and not steps.buffer(3).contains(p):
                a = s.interpolate(k + 1)
                benches.append(rrect(p.x, p.y, 2.0, 0.55, math.degrees(math.atan2(a.y - p.y, a.x - p.x))))
    for s in lines_of(rp.offset_curve(3.2)):
        for k in range(0, int(s.length), 24):
            p = s.interpolate(k)
            if park_zone.contains(p) and not beach.buffer(2).contains(p):
                a = s.interpolate(k + 1)
                benches.append(rrect(p.x, p.y, 2.0, 0.55, math.degrees(math.atan2(a.y - p.y, a.x - p.x))))
    D["benches"] = [b for b in benches if ext.contains(b)]
    tables = [Point(x, y).buffer(0.45) for x, y, _ in grid_trees(kiosk_terrace.buffer(-2.5), 3.4, -14, 0)]
    tables += [
        Point(x, y).buffer(0.45)
        for x, y, _ in grid_trees(hall_plaza.buffer(-2.5), 4.0, 31, 0)
        if Point(x, y).distance(hall) < 12
    ]
    D["tables"] = tables
    D["play"] = [
        rrect(580, 150, 4, 3, 10),
        rrect(594, 158, 3, 3, 0),
        Point(574, 160).buffer(1.6),
        rrect(600, 144, 5, 1.2, -20),
    ]

    # ---------------------------------------------------------------- the riverfront v1 reads: spaces, walls, doors
    walk_streets = U([*sw_n, *sw_s])
    xw = [(p, a) for p, a in crossings(cls, ext, keep=study) if not p.intersects(river0)]
    # the crossings at the road bridge's heads, the traffic running along the bridge
    for h in parts(heads):
        c = h.centroid
        tx_, ty_ = tangent(bridge_line, bridge_line.project(c))
        xw.append((h, math.degrees(math.atan2(ty_, tx_))))
    D["crosswalks"] = [p for p, a in xw]
    D["crossdirs"] = [a for p, a in xw]
    xings = U([p for p, a in xw])
    order = [
        ("Road bridge", bridge_walks.union(heads)),
        ("Footbridge", deck_bridge.union(bridge_land)),
        ("Pool deck", pool_deck.difference(pool_water).union(gang)),
        ("Lagoon deck", lagoon_deck),
        ("Seating steps", steps),
        ("Bend square", square),
        ("Quay walk", quay_walk),
        ("Market plaza", hall_plaza),
        ("Kiosk terrace", kiosk_terrace),
        ("Beach", beach),
        ("Playground", play),
        ("Riverside path", river_path),
        ("Levee walk", levee),
        ("Quay paths", quay_paths),
        ("Meadow paths", meadow_paths),
        ("Quay lawns", quay_lawn),
        ("Meadows", meadow),
        ("Streets north", walk_streets.union(xings).intersection(north_half).intersection(study)),
        ("Streets south", walk_streets.union(xings).intersection(south_half).intersection(study)),
    ]
    order = [(n, g.intersection(study)) for n, g in order]
    blds = [*front, hall, kiosk]
    minus = U(blds).union(river.difference(decks.union(road_bridge))).union(U(D["beds"])).union(wild).union(pool_water)
    spaces = resolve(order, minus=minus)
    walk = U([g for _, g in spaces])
    rail_walls = [(lband(r, 0.2), RAIL_H) for r in D["rails"]]
    walls = [(b, 15.0) for b in front] + [(hall, 9.0), (kiosk, 3.5)] + rail_walls
    doors = facing_doors(front, walk, every=36, seed=3, max_per=4)
    doors += facing_doors([hall, kiosk], walk, every=12, seed=4, max_per=6, min_edge=5)
    doors += edge_exits(walk, ext)
    main = {"spaces": spaces, "walls": walls, "doors": doors, "obstacles": furniture(D, walk)}

    # ---------------------------------------------------------------- the road bridge's deck alone, as v1 reads it
    sel = bridge_walks.union(heads)

    def west(p) -> bool:
        return p.centroid.x < bridge_line.interpolate(bridge_line.project(p.centroid)).x

    b_spaces = resolve(
        [(f"Bridge pavement {'west' if west(p) else 'east'}", p) for p in parts(bridge_walks)]
        + [(f"Bridge head {'north' if h.centroid.y > 172 else 'south'}", h) for h in parts(heads)]
    )
    b_doors = []
    # where each pavement runs on off the bridge: onto the quay walk to the north, the meadow to the south
    rim = river0.buffer(7).exterior
    for p in parts(bridge_walks):
        for seg in lines_of(p.boundary.intersection(rim.buffer(0.05))):
            if seg.length < 1.8:
                continue
            m = seg.interpolate(0.5, normalized=True)
            (x0, y0), (x1, y1) = seg.coords[0], seg.coords[-1]
            L = math.hypot(x1 - x0, y1 - y0) or 1
            b_doors.append(("exit", door_rect((m.x, m.y), ((x1 - x0) / L, (y1 - y0) / L), 4.0), 4.0))
    bridge = {
        "spaces": b_spaces,
        "walls": rail_walls[: len(road_rails)],
        "doors": b_doors,
        "obstacles": [],
        "area": sel,
    }
    D["bridge"] = sel
    return D, main, bridge


def plan_model(name: str, plan: dict) -> dict:
    """A plan as a v1 PlanModel (format 1)."""
    lv = {
        "id": "ground",
        "name": "Ground",
        "elevation": 0.0,
        "spaces": [
            {"id": f"space-{i}", "name": n, "space_type": "outdoor", "geometry": mapping(g)}
            for i, (n, g) in enumerate(plan["spaces"])
            if not g.is_empty
        ],
        "walls": [
            {"id": f"wall-{i}", "geometry": mapping(g), "height": h}
            for i, (g, h) in enumerate(plan["walls"])
            if not g.is_empty
        ],
        "openings": [
            {
                "id": f"door-{i}",
                "kind": "door",
                "geometry": mapping(g),
                "width": float(w),
                "exterior": True,
                "sill_height": 0.0,
                "head_height": 2.1,
            }
            for i, (_n, g, w) in enumerate(plan["doors"])
        ],
        "obstacles": [
            {"id": f"obs-{i}", "category": c, "geometry": mapping(g), "height": h, "name": c}
            for i, (c, g, h) in enumerate(plan["obstacles"])
        ],
    }
    return {
        "format_version": 1,
        "name": name,
        "source": {"kind": "other", "path": "site/scripts/park.py", "notes": [NOTE]},
        "levels": [lv],
        "warnings": [],
    }

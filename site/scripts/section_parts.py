"""Architectural parts for section_sheet.Sheet: what the cut passes through (poche) and what is seen beyond
(elevations in fine line), and a book held in a posed figure's hands. Dimensions in metres; x along the section, y up,
depth beyond the cut.

Ported from the opening spike's parts.py and the book prop of its common.py (2026-12-02), unchanged but for the
backend they draw on. The drawings made with them are drawn proposals.
"""

from __future__ import annotations

import math
import random
from itertools import pairwise

import numpy as np
from section_sheet import LW1, LW2, LW3, rect
from shapely.geometry import Polygon

# ---------------------------------------------------------------------------------------------------- cut (poche)


def wall_cut(S, x0, x1, y0, y1, openings=()):
    """a wall cut from y0 to y1 between x0 and x1, less its openings [(ya, yb), ...]"""
    g = rect(x0, y0, x1, y1)
    for ya, yb in openings:
        g = g.difference(rect(x0 - 1, ya, x1 + 1, yb))
    S.poche(g)


def window_cut(
    S, x0, x1, sill, head, frame_at=0.5, frame=0.07, ext_sill=0.06, board=True, transoms=(), depth_glass=0.012
):
    """a window in a wall cut x0..x1 (the outside at x0 if ext_sill > 0, else at x1): the frame cut at `frame_at` of
    the wall's thickness, double glazing as two hairlines, an outer sill and an inner board"""
    t = x1 - x0
    fx = x0 + t * frame_at - frame / 2
    S.poche(rect(fx, sill, fx + frame, sill + 0.065), rect(fx, head - 0.065, fx + frame, head))
    for y in transoms:
        S.poche(rect(fx, y - 0.03, fx + frame, y + 0.03))
    cx = fx + frame / 2
    S.line([(cx - depth_glass, sill + 0.065), (cx - depth_glass, head - 0.065)], -0.5, lw=LW3, layer="front")
    S.line([(cx + depth_glass, sill + 0.065), (cx + depth_glass, head - 0.065)], -0.5, lw=LW3, layer="front")
    out_left = ext_sill > 0
    if out_left:
        S.poche(
            Polygon(
                [
                    (fx, sill + 0.01),
                    (fx, sill - 0.05),
                    (x0 - abs(ext_sill), sill - 0.08),
                    (x0 - abs(ext_sill), sill - 0.04),
                ]
            )
        )
        if board:
            S.poche(rect(fx + frame, sill - 0.025, x1 + 0.03, sill + 0.005))
    else:
        S.poche(
            Polygon(
                [
                    (fx + frame, sill + 0.01),
                    (fx + frame, sill - 0.05),
                    (x1 + abs(ext_sill), sill - 0.08),
                    (x1 + abs(ext_sill), sill - 0.04),
                ]
            )
        )
        if board:
            S.poche(rect(x0 - 0.03, sill - 0.025, fx, sill + 0.005))


def door_cut(S, x0, x1, y0, head, frame_at=0.5, frame=0.07, leaf_open=False):
    t = x1 - x0
    fx = x0 + t * frame_at - frame / 2
    S.poche(rect(fx, head - 0.07, fx + frame, head))
    S.poche(rect(fx - 0.01, y0 - 0.01, fx + frame + 0.01, y0 + 0.015))  # threshold
    if not leaf_open:
        S.poche(
            rect(fx + 0.005, y0 + 0.015, fx + frame - 0.005, head - 0.07).difference(
                rect(fx + 0.02, y0 + 0.2, fx + frame - 0.02, head - 0.3)
            )
        )


def slab(S, x0, x1, top, thick):
    S.poche(rect(x0, top - thick, x1, top))


def flight_cut(S, x_start, y_start, risers, riser, going, direction=1, waist=0.15, landing_to=None, landing_thick=0.2):
    """a stair flight cut along its length: its steps and its soffit, solid. Starts at the foot of its first riser
    (x_start, y_start) and climbs toward +x (direction 1) or -x (-1). Returns the treads [(x_a, x_b, y)]."""
    d = direction
    pts, treads, top = _steps(x_start, y_start, risers, riser, going, d)
    x_n, y_top = top
    ang = math.atan2(riser, going)
    drop = waist / math.cos(ang)
    slope = riser / going
    # the soffit: parallel to the line through the steps' roots, `waist` below it (square to it)
    x_L = landing_to if landing_to is not None else x_n + d * 0.04
    t_l = landing_thick
    # where the soffit meets the landing's underside, and the floor at the foot
    x_top_soffit = x_start + d * (y_top - t_l - y_start + drop) / slope
    x_foot = x_start + d * drop / slope
    pts += [(x_L, y_top), (x_L, y_top - t_l), (x_top_soffit, y_top - t_l), (x_foot, y_start)]
    S.poche(Polygon(pts).buffer(0))
    return treads, top


def _steps(x_start, y_start, risers, riser, going, d):
    pts = [(x_start, y_start)]
    treads = []
    x, y = x_start, y_start
    for i in range(risers):
        y += riser
        pts.append((x, y))
        if i < risers - 1:
            treads.append((min(x, x + d * going), max(x, x + d * going), y))
            x += d * going
            pts.append((x, y))
    return pts, treads, (x, y)


def flight_elev(S, x_start, y_start, risers, riser, going, direction=1, depth=1.5, string=0.26, lw=LW2, fill=True):
    """a stair flight seen beyond, from its side: its stepped profile over an open string, the soffit below"""
    d = direction
    pts, treads, (x_n, y_top) = _steps(x_start, y_start, risers, riser, going, d)
    slope = riser / going
    drop = string / math.cos(math.atan2(riser, going))
    x_foot = x_start + d * drop / slope
    outline = [*pts, (x_n + d * 0.03, y_top), (x_n + d * 0.03, y_top - drop * 0.8), (x_foot, y_start)]
    S.shape(Polygon(outline).buffer(0), depth, lw=lw, fill="white" if fill else None)
    return treads, (x_n, y_top)


def balustrade(S, x_a, y_a, x_b, y_b, depth=1.0, h=0.9, every=0.25, base_y=None, lw_rail=LW1, top_ext=0.0):
    """a handrail h above the pitch line from (x_a, y_a) to (x_b, y_b), its balusters down to the pitch line"""
    S.line([(x_a, y_a + h), (x_b, y_b + h)], depth, lw=lw_rail, cap="round")
    n = max(1, int(abs(x_b - x_a) / every))
    for i in range(n + 1):
        t = i / n
        x = x_a + (x_b - x_a) * t
        y = y_a + (y_b - y_a) * t
        S.line([(x, y), (x, y + h)], depth + 0.001, lw=LW3)


# ---------------------------------------------------------------------------------------------------- beyond (fine line)


def base_units(S, x0, x1, depth, h=0.9, plinth=0.1, top=0.04, doors=None, handles=True, sink=None, hob=None, oven=None):
    S.box(x0, plinth, x1, h - top, depth)
    S.box(x0 - 0.02, h - top, x1 + 0.02, h, depth - 0.02, lw=LW1)
    S.line([(x0 + 0.03, 0), (x0 + 0.03, plinth), (x1 - 0.03, plinth), (x1 - 0.03, 0)], depth, lw=LW3)
    n = doors or max(1, round((x1 - x0) / 0.6))
    w = (x1 - x0) / n
    for i in range(n):
        a, b = x0 + i * w, x0 + (i + 1) * w
        S.box(a + 0.006, plinth + 0.006, b - 0.006, h - top - 0.006, depth - 0.005, lw=LW3)
        if oven is not None and i == oven:
            S.box(a + 0.04, plinth + 0.08, b - 0.04, h - top - 0.16, depth - 0.006, lw=LW3)
            S.line([(a + 0.08, h - top - 0.1), (b - 0.08, h - top - 0.1)], depth - 0.007, lw=LW2)
        elif handles:
            S.line([(a + 0.12, h - top - 0.05), (b - 0.12, h - top - 0.05)], depth - 0.007, lw=LW2, cap="round")
    if hob is not None:
        a, b = hob
        S.line([(a, h + 0.012), (b, h + 0.012)], depth - 0.03, lw=LW1)
    if sink is not None:
        a, b = sink
        S.line([(a + 0.1, h), (a + 0.1, h + 0.22), (a + 0.2, h + 0.27), (a + 0.24, h + 0.22)], depth - 0.03, lw=LW2)


def wall_units(S, x0, x1, y0, y1, depth, doors=None):
    S.box(x0, y0, x1, y1, depth)
    n = doors or max(1, round((x1 - x0) / 0.5))
    w = (x1 - x0) / n
    for i in range(n):
        a, b = x0 + i * w, x0 + (i + 1) * w
        S.box(a + 0.006, y0 + 0.006, b - 0.006, y1 - 0.006, depth - 0.005, lw=LW3)
        S.line([(a + 0.1, y0 + 0.05), (b - 0.1, y0 + 0.05)], depth - 0.006, lw=LW2, cap="round")


def shelf(S, x0, x1, y, depth, things="jars", seed=1, t=0.03):
    S.box(x0, y - t, x1, y, depth, lw=LW2)
    rng = random.Random(seed)
    x = x0 + 0.05
    while x < x1 - 0.12:
        if things == "jars":
            w = rng.uniform(0.07, 0.12)
            h = rng.uniform(0.1, 0.22)
            S.shape(_jar(x, y, w, h), depth + 0.05, lw=LW3)
            x += w + rng.uniform(0.02, 0.08)
        elif things == "books":
            x = _books(S, x, min(x1 - 0.05, x + rng.uniform(0.3, 0.6)), y, depth + 0.05, rng)
            x += rng.uniform(0.06, 0.2)
        elif things == "bowls":
            w = rng.uniform(0.12, 0.2)
            S.shape(
                Polygon([(x, y + 0.07), (x + w, y + 0.07), (x + w * 0.8, y), (x + w * 0.2, y)]), depth + 0.05, lw=LW3
            )
            x += w + rng.uniform(0.04, 0.1)


def _jar(x, y, w, h):
    return Polygon(
        [
            (x, y),
            (x + w, y),
            (x + w, y + h * 0.85),
            (x + w * 0.8, y + h * 0.88),
            (x + w * 0.8, y + h),
            (x + w * 0.2, y + h),
            (x + w * 0.2, y + h * 0.88),
            (x, y + h * 0.85),
        ]
    )


def _books(S, x0, x1, y, depth, rng, hmax=0.3):
    x = x0
    while x < x1:
        w = rng.uniform(0.018, 0.045)
        h = rng.uniform(0.17, hmax)
        if rng.random() < 0.08 and x + 0.2 < x1:
            # one leaning
            a = math.radians(rng.uniform(12, 22))
            pts = [
                (x, y),
                (x + w / math.cos(a), y),
                (x + w / math.cos(a) + h * math.sin(a), y + h * math.cos(a)),
                (x + h * math.sin(a), y + h * math.cos(a)),
            ]
            S.shape(Polygon(pts), depth, lw=LW3)
            x += w / math.cos(a) + h * math.sin(a) + 0.005
            break
        S.box(x, y, x + w, y + h, depth, lw=LW3)
        if rng.random() < 0.3:
            S.line([(x, y + h * 0.82), (x + w, y + h * 0.82)], depth - 0.001, lw=LW3)
        x += w
    return x


def bookcase(S, x0, x1, y0, y1, depth, shelves=5, seed=3, plinth=0.08):
    S.box(x0, y0, x1, y1, depth + 0.02, lw=LW1)
    S.box(x0 + 0.03, y0 + plinth, x1 - 0.03, y1 - 0.03, depth + 0.01, lw=LW3)
    rng = random.Random(seed)
    hs = np.linspace(y0 + plinth, y1 - 0.03, shelves + 1)
    bays = max(1, round((x1 - x0) / 0.8))
    bw = (x1 - x0 - 0.06) / bays
    for b in range(1, bays):
        xb = x0 + 0.03 + b * bw
        S.box(xb - 0.012, y0 + plinth, xb + 0.012, y1 - 0.03, depth, lw=LW3)
    for i, yy in enumerate(hs[:-1]):
        if i > 0:
            S.box(x0 + 0.03, yy - 0.02, x1 - 0.03, yy, depth, lw=LW3)
        for b in range(bays):
            a = x0 + 0.05 + b * bw
            e = a + bw - 0.05
            x = a + rng.uniform(0.0, 0.15)
            while x < e - 0.1:
                x = _books(
                    S,
                    x,
                    min(e - 0.02, x + rng.uniform(0.2, 0.55)),
                    yy,
                    depth - 0.005,
                    rng,
                    hmax=min(0.32, hs[i + 1] - yy - 0.05),
                )
                x += rng.uniform(0.05, 0.25)


def door_elev(S, x0, x1, y0, head, depth, leaf=True, handle_side="right", panels=False):
    S.box(x0 - 0.05, y0, x1 + 0.05, head + 0.05, depth + 0.01, lw=LW2)
    S.box(x0, y0, x1, head, depth, lw=LW2)
    if leaf:
        hx = x1 - 0.08 if handle_side == "right" else x0 + 0.08
        S.line(
            [(hx, y0 + 1.0), (hx + (-0.1 if handle_side == "right" else 0.1), y0 + 1.0)],
            depth - 0.01,
            lw=LW1,
            cap="round",
        )
        if panels:
            S.box(x0 + 0.1, y0 + 1.15, x1 - 0.1, head - 0.12, depth - 0.005, lw=LW3)
            S.box(x0 + 0.1, y0 + 0.12, x1 - 0.1, y0 + 0.9, depth - 0.005, lw=LW3)


def window_elev(S, x0, x1, sill, head, depth, mullions=1, transom=None, frame=0.06):
    S.box(x0, sill, x1, head, depth, lw=LW2)
    S.box(x0 + frame, sill + frame, x1 - frame, head - frame, depth - 0.005, lw=LW3)
    for i in range(1, mullions + 1):
        x = x0 + (x1 - x0) * i / (mullions + 1)
        S.box(x - 0.025, sill + frame, x + 0.025, head - frame, depth - 0.006, lw=LW3)
    if transom:
        S.box(x0 + frame, transom - 0.025, x1 - frame, transom + 0.025, depth - 0.006, lw=LW3)
    S.box(x0 - 0.03, sill - 0.03, x1 + 0.03, sill, depth - 0.01, lw=LW2)


def sofa_front(S, x0, x1, depth, seat=0.43, back=0.82, arm=0.62, feet=0.08, cushions=3):
    """a sofa against the wall beyond, seen from its front"""
    aw = 0.18
    S.box(x0 + aw - 0.02, seat - 0.02, x1 - aw + 0.02, back, depth + 0.15, lw=LW2)  # back
    w = (x1 - x0 - 2 * aw) / cushions
    for i in range(cushions):
        a = x0 + aw + i * w
        S.shape(_round_rect(a + 0.005, seat + 0.02, a + w - 0.005, back - 0.03, 0.04), depth + 0.08, lw=LW3)
    S.box(x0 + aw, feet + 0.08, x1 - aw, seat - 0.12, depth, lw=LW2)  # base
    for i in range(cushions):
        a = x0 + aw + i * w
        S.shape(_round_rect(a + 0.005, seat - 0.12, a + w - 0.005, seat, 0.03), depth - 0.01, lw=LW2)
    for a in (x0, x1 - aw):
        S.shape(_round_rect(a, feet, a + aw, arm, 0.05), depth - 0.02, lw=LW2)
    for a in (x0 + 0.06, x1 - 0.1):
        S.box(a, 0, a + 0.04, feet, depth, lw=LW3)


def sofa_side(S, x_back, depth, facing=1, seat=0.43, back=0.82, arm=0.62, d=0.92, feet=0.08):
    """a sofa seen from its end: its arm in front of its seat and back"""
    f = facing
    xb, xf = x_back, x_back + f * d
    S.shape(_round_rect(min(xb, xb + f * 0.24), feet, max(xb, xb + f * 0.24), back, 0.05), depth + 0.1, lw=LW2)
    S.shape(_round_rect(min(xb, xf), feet + 0.06, max(xb, xf), seat, 0.04), depth + 0.05, lw=LW2)
    S.shape(_round_rect(min(xb, xf), feet, max(xb, xf), arm, 0.06), depth, lw=LW2)
    for x in (xb + f * 0.06, xf - f * 0.08):
        S.box(x - 0.02, 0, x + 0.02, feet, depth, lw=LW3)


def armchair_side(S, x_back, depth, facing=1, seat=0.44, back=0.95, arm=0.62, d=0.82):
    sofa_side(S, x_back, depth, facing, seat, back, arm, d)


def bed_side(S, x_head, x_foot, depth, base=0.3, mattress=0.22, head_h=1.0, duvet=True, pillow=True):
    a, b = min(x_head, x_foot), max(x_head, x_foot)
    f = 1 if x_foot > x_head else -1
    S.box(x_head - f * 0.06, 0, x_head, head_h, depth + 0.05, lw=LW2)
    S.box(a, 0.08, b, base, depth, lw=LW2)
    for x in (a + 0.05, b - 0.09):
        S.box(x, 0, x + 0.04, 0.08, depth, lw=LW3)
    S.shape(_round_rect(a + 0.01, base, b, base + mattress, 0.04), depth - 0.01, lw=LW2)
    if pillow:
        px = x_head + f * 0.05
        S.shape(
            _round_rect(
                min(px, px + f * 0.55), base + mattress - 0.02, max(px, px + f * 0.55), base + mattress + 0.13, 0.06
            ),
            depth - 0.03,
            lw=LW3,
        )
    if duvet:
        dx = x_head + f * 0.62
        pts = [
            (dx, base + mattress + 0.06),
            (x_foot + f * 0.02, base + mattress + 0.05),
            (x_foot + f * 0.03, base + 0.05),
            (dx + f * 0.1, base + 0.05),
        ]
        S.shape(Polygon(pts).buffer(0.015), depth - 0.04, lw=LW3)


def table_side(S, x0, x1, depth, h=0.75, top=0.035, legs=True):
    S.box(x0, h - top, x1, h, depth, lw=LW2)
    if legs:
        for x in (x0 + 0.05, x1 - 0.09):
            S.box(x, 0, x + 0.04, h - top, depth + 0.01, lw=LW3)


def chair_side(S, x, depth, facing=1, seat=0.45, back=0.86, d=0.42):
    f = facing
    xb, xf = x, x + f * d
    S.box(min(xb, xf), seat - 0.03, max(xb, xf), seat, depth, lw=LW2)
    S.line([(xb, 0), (xb, back)], depth, lw=LW2)
    S.line([(xf, 0), (xf, seat - 0.03)], depth, lw=LW2)
    S.line([(xb, back - 0.18), (xb + f * 0.02, back)], depth, lw=LW2)


def radiator(S, x0, x1, y0, y1, depth):
    S.box(x0, y0, x1, y1, depth, lw=LW2)
    x = x0 + 0.035
    while x < x1 - 0.02:
        S.line([(x, y0 + 0.02), (x, y1 - 0.02)], depth - 0.001, lw=LW3)
        x += 0.05


def picture(S, x0, x1, y0, y1, depth, kind="frame"):
    S.box(x0, y0, x1, y1, depth, lw=LW2)
    S.box(x0 + 0.04, y0 + 0.04, x1 - 0.04, y1 - 0.04, depth - 0.001, lw=LW3)


def lamp_floor(S, x, depth, h=1.55, shade_w=0.36):
    S.line([(x, 0.02), (x, h - 0.1)], depth, lw=LW2)
    S.box(x - 0.13, 0, x + 0.13, 0.025, depth, lw=LW3)
    S.shape(
        Polygon([(x - shade_w / 2, h - 0.25), (x + shade_w / 2, h - 0.25), (x + shade_w / 3, h), (x - shade_w / 3, h)]),
        depth - 0.01,
        lw=LW2,
    )


def pendant(S, x, y_ceiling, drop, depth, w=0.34):
    S.line([(x, y_ceiling), (x, y_ceiling - drop)], depth, lw=LW3)
    yb = y_ceiling - drop
    S.shape(
        Polygon([(x - w / 2, yb - 0.16), (x + w / 2, yb - 0.16), (x + 0.04, yb), (x - 0.04, yb)]), depth - 0.01, lw=LW2
    )


def plant(S, x, y, depth, h=0.9, pot=0.3, seed=2):
    rng = random.Random(seed)
    S.shape(
        Polygon([(x - pot / 2, y + pot), (x + pot / 2, y + pot), (x + pot * 0.38, y), (x - pot * 0.38, y)]),
        depth,
        lw=LW2,
    )
    for _ in range(9):
        a = math.radians(rng.uniform(-60, 60))
        L = rng.uniform(0.35, 0.65) * h
        x1 = x + math.sin(a) * L
        y1 = y + pot + math.cos(a) * L
        mx = x + math.sin(a) * L * 0.5 + rng.uniform(-0.05, 0.05)
        S.line(
            [(x + rng.uniform(-0.03, 0.03), y + pot), (mx, y + pot + math.cos(a) * L * 0.55), (x1, y1)],
            depth + 0.02,
            lw=LW3,
        )
        leaf = Polygon([(x1, y1), (x1 + 0.05, y1 + 0.09), (x1, y1 + 0.17), (x1 - 0.05, y1 + 0.09)])
        S.shape(leaf, depth + 0.01, lw=LW3)


def bath_front(S, x0, x1, depth, h=0.55):
    S.box(x0, 0, x1, h, depth, lw=LW2)
    S.box(x0 - 0.02, h - 0.04, x1 + 0.02, h, depth - 0.01, lw=LW2)
    S.box(x0 + 0.03, 0.03, x1 - 0.03, h - 0.07, depth - 0.005, lw=LW3)


def basin(S, x, y, depth, w=0.5):
    S.shape(
        Polygon([(x - w / 2, y), (x + w / 2, y), (x + w * 0.42, y - 0.16), (x - w * 0.42, y - 0.16)]), depth, lw=LW2
    )
    S.line([(x, y - 0.16), (x, y - 0.75)], depth + 0.05, lw=LW2)
    S.line([(x - 0.02, y), (x - 0.02, y + 0.14), (x + 0.08, y + 0.16)], depth + 0.02, lw=LW2)
    S.box(x - w / 2 + 0.03, y + 0.3, x + w / 2 - 0.03, y + 1.0, depth + 0.1, lw=LW2)  # mirror


def hood(S, x0, x1, y0, y_ceiling, depth):
    S.shape(Polygon([(x0, y0), (x1, y0), (x1 - 0.12, y0 + 0.18), (x0 + 0.12, y0 + 0.18)]), depth, lw=LW2)
    xm = (x0 + x1) / 2
    S.box(xm - 0.12, y0 + 0.18, xm + 0.12, y_ceiling, depth, lw=LW2)


def fridge(S, x0, x1, depth, h=1.95):
    S.box(x0, 0.0, x1, h, depth, lw=LW2)
    S.line([(x0, h * 0.62), (x1, h * 0.62)], depth - 0.001, lw=LW3)
    S.line([(x0 + 0.05, h * 0.66), (x0 + 0.05, h * 0.8)], depth - 0.002, lw=LW1, cap="round")
    S.line([(x0 + 0.05, h * 0.45), (x0 + 0.05, h * 0.58)], depth - 0.002, lw=LW1, cap="round")


def _round_rect(x0, y0, x1, y1, r):
    return rect(x0 + r, y0 + r, x1 - r, y1 - r).buffer(r, quad_segs=6)


def round_rect(x0, y0, x1, y1, r):
    return _round_rect(x0, y0, x1, y1, r)


def spiral_stair(S, xc, zc, y0, risers, riser, R=0.75, turn_deg=24, start_deg=0, rail=0.9):
    """a spiral stair seen beyond: a pole, wedge treads turning about it (each at its own depth, so the near ones
    pass in front of the pole), balusters at their outer ends and the handrail's helix"""
    S.line([(xc, y0), (xc, y0 + risers * riser + rail)], zc, lw=LW1)
    half = math.radians(11)
    rail_pts = []
    for i in range(1, risers + 1):
        th = math.radians(start_deg + (i - 1) * turn_deg)
        y = y0 + i * riser
        a, b = th - half, th + half
        pa = (xc + R * math.cos(a), R * math.sin(a))
        pb = (xc + R * math.cos(b), R * math.sin(b))
        xs = [xc, pa[0], pb[0]]
        dz = (pa[1] + pb[1]) / 2 * 0.6
        poly = Polygon([(min(xs), y - 0.04), (max(xs), y - 0.04), (max(xs), y), (min(xs), y)]).buffer(0)
        if poly.area > 1e-5:
            S.shape(poly, zc + dz, lw=LW2)
        xo = xc + R * math.cos(th)
        S.line([(xo, y), (xo, y + rail)], zc + R * math.sin(th) - 0.01, lw=LW3)
        rail_pts.append((xo, y + rail, zc + R * math.sin(th)))
    # the handrail, sampled finely and drawn in pieces at their own depths
    fine = []
    for k in range(len(rail_pts) * 6):
        t = k / 6
        th = math.radians(start_deg + t * turn_deg)
        fine.append((xc + R * math.cos(th), y0 + (1 + t) * riser + rail, zc + R * math.sin(th)))
    for p, q in pairwise(fine):
        S.line([(p[0], p[1]), (q[0], q[1])], (p[2] + q[2]) / 2 - 0.02, lw=LW1, cap="round")


def break_line(S, x, y0, y1, amp=0.08):
    """a break line across a cut that goes on beyond the drawing"""
    ym = (y0 + y1) / 2
    pts = [(x, y0 - 0.15), (x, ym - 0.1), (x - amp, ym - 0.03), (x + amp, ym + 0.03), (x, ym + 0.1), (x, y1 + 0.15)]
    S.line(pts, -4.1, lw=LW2, layer="front")


def break_line_h(S, y, x0, x1, amp=0.08):
    """a break line across a wall cut that goes on above or below the drawing"""
    xm = (x0 + x1) / 2
    pts = [(x0 - 0.15, y), (xm - 0.06, y), (xm - 0.02, y + amp), (xm + 0.02, y - amp), (xm + 0.06, y), (x1 + 0.15, y)]
    S.line(pts, -4.1, lw=LW2, layer="front")


# ---------------------------------------------------------------------------------------------------- props (front)


def book(S, cx, cy, ang_deg, w=0.2, t=0.03, depth=-0.2, open_=False):
    """a book held in the hands, drawn over the figure (its own little prop)"""
    a = math.radians(ang_deg)
    d = np.array([math.cos(a), math.sin(a)])
    n = np.array([-d[1], d[0]])
    c = np.array([cx, cy])
    if open_:
        p = [c - d * w / 2, c + n * 0.025, c + d * w / 2, c + d * w / 2 - n * t, c - n * t * 0.3, c - d * w / 2 - n * t]
    else:
        p = [c - d * w / 2, c + d * w / 2, c + d * w / 2 - n * t, c - d * w / 2 - n * t]
    S.shape(Polygon([tuple(q) for q in p]), depth, lw=LW2, layer="front")


def book_between(S, eff, size=0.17, depth=-0.3, open_=True, lift=0.0):
    """a book held in both hands, square to the reader's line of sight (a drawn prop: the rig has none). `eff` is one
    posed figure's effectors (name -> [x, y, z] in section metres): its handL, handR and eye."""
    hl, hr, eye = eff["handL"], eff["handR"], eff["eye"]
    cx, cy = (hl[0] + hr[0]) / 2, (hl[1] + hr[1]) / 2 + lift
    ang = math.degrees(math.atan2(eye[1] - cy, eye[0] - cx)) + 90
    book(S, cx, cy, ang, w=size, depth=depth, open_=open_)

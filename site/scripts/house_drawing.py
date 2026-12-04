"""The opening's drawing R-B, a loft with a mezzanine: a section across a loft flat in a concrete-framed block, a
mezzanine over the kitchen open to a double-height living room and its steel window wall, a spiral stair beyond. A
drawn proposal: an original design, not a real building.

`svgs(effs)` draws it as two SVG layers (section_sheet.Sheet): the linework beyond, and the near things and the poche
over them. It carries no annotations (no dimensions, room names, level marks or title block). The site draws its posed mannequins in 3D between the two; `effs` (each posed
figure's effectors, keyed by figure id, as posed.json has them) puts the book in the reading teenager's hands (B3),
in its own <g class="prop" data-fig="B3"> in the front file.
Run as a script to write house-back.svg and house-front.svg from a posed.json:

    python site/scripts/house_drawing.py <posed.json> <out dir>

Ported from the opening spike's rb.py (2026-12-02); its figures are the site's, so none is drawn here.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import section_parts as P
from section_sheet import LW2, LW3, Sheet, rect

MZ = 2.85  # the mezzanine's floor
EDGE = 4.0  # its edge
CEIL = 5.8  # the ceiling (the slab above)
XW, XG = 0.25, 8.1  # the inner face of the corridor wall; the window wall's inner line
FAR = 4.2  # the far wall
RAIL_TOP = MZ + 1.05

# the views (x0, x1, y0, y1 in section metres, y up): the drawing whole (what is drawn spans x -0.40..9.85, y
# -0.83..6.83; 0.4 m round it), and closer on the figures. Until the annotations were taken off (2026-12-02) the whole
# was (-0.95, 10.95, -1.75, 7.0), room made for the title block below, the level marks to the right and the
# dimensions above. The close view: the three figures (x 3.2..7.3, the mezzanine's adult's head at 4.53) and the whole
# sofa, from the floor slab's underside up to 0.4 m clear of that head, so that with the box's top margin the picture
# is cut through the blank wall between the mezzanine's picture (top 4.9) and the ceiling (5.8), not through the
# picture or just short of the ceiling (decided 2026-12-02; it was (2.55, 8.75, -0.35, 4.6), the head at the top
# edge). Where the box is wide, the site centres it on the drawing (house.ts `closeRegion`).
FULL = (-0.8, 10.25, -1.25, 7.25)
ZOOM = (2.6, 8.2, -0.3, 4.95)
NAME = "house-section"  # the files' root class and id prefix


def draw(S):
    # ------------------------------------------------------------ the cut
    # the slabs: this flat's floor (the ceiling below) and the one above, going on past the drawing
    P.slab(S, -0.32, 8.45, 0.0, 0.3)
    P.slab(S, -0.32, 8.45, CEIL + 0.3, 0.3)
    S.poche(rect(8.45, -0.27, 9.85, 0.0))  # the balcony
    for y0, y1 in ((-0.3, 0.0), (CEIL, CEIL + 0.3)):
        P.break_line(S, -0.32, y0, y1)
    for x0, x1 in ((0.0, XW), (8.1, 8.45)):
        for yb in (-0.75, CEIL + 0.95):
            P.break_line_h(S, yb, x0, x1)
    # the corridor wall, with the front door; it goes on above and below
    P.wall_cut(S, 0.0, XW, -0.75, CEIL + 0.95, openings=[(0.0, 2.15)])
    P.door_cut(S, 0.0, XW, 0.0, 2.15, frame_at=0.7)
    # the window wall: a steel window from floor to ceiling, its transoms, a sill at the floor; the flats above and
    # below have theirs
    S.poche(rect(8.1, CEIL - 0.08, 8.45, CEIL), rect(8.1, -0.3, 8.45, 0.0))
    for y0, y1, tr in ((0.0, CEIL - 0.08, (2.4, MZ + 1.55)), (-0.75, -0.3, ()), (CEIL + 0.3, CEIL + 0.95, ())):
        fx = 8.22
        S.poche(
            rect(fx, y0, fx + 0.06, y0 + 0.06) if y0 >= 0 else rect(0, 0, 0, 0),
            rect(fx, y1 - 0.06, fx + 0.06, y1) if y1 < CEIL else rect(0, 0, 0, 0),
        )
        for t in tr:
            S.poche(rect(fx, t - 0.03, fx + 0.06, t + 0.03))
        for gx in (fx + 0.018, fx + 0.042):
            S.line(
                [(gx, y0 + (0.06 if y0 >= 0 else 0)), (gx, y1 - (0.06 if y1 < CEIL else 0))],
                -0.5,
                lw=LW3,
                layer="front",
            )
    S.poche(rect(8.16, -0.01, 8.36, 0.02))
    # the balcony's railing (cut: its post and top rail)
    for yb in (0.0,):
        S.poche(rect(9.72, yb, 9.77, yb + 1.05), rect(9.66, yb + 1.05, 9.83, yb + 1.1))
        S.line([(9.745, yb + 0.12), (9.745, yb + 1.0)], -0.4, lw=LW3, layer="front")
    # the mezzanine: a timber deck on steel, a deeper beam at its edge, a glass balustrade with a timber rail
    S.poche(rect(XW, MZ - 0.22, EDGE, MZ), rect(EDGE - 0.2, MZ - 0.36, EDGE, MZ))
    S.poche(rect(EDGE - 0.02, MZ, EDGE, RAIL_TOP - 0.05), rect(EDGE - 0.06, RAIL_TOP - 0.05, EDGE + 0.03, RAIL_TOP))

    # ------------------------------------------------------------ beyond
    # under the mezzanine: the kitchen on the far wall
    P.fridge(S, 0.35, 0.95, depth=FAR - 0.6, h=2.1)
    P.base_units(S, 0.95, 3.7, depth=FAR - 0.6, doors=4, sink=(1.15, 1.75), hob=(2.55, 3.15), oven=3)
    P.wall_units(S, 0.95, 2.35, 1.5, 2.25, depth=FAR - 0.32, doors=3)
    P.shelf(S, 2.5, 3.7, 1.6, depth=FAR - 0.25, things="jars", seed=7)
    P.shelf(S, 2.5, 3.7, 2.0, depth=FAR - 0.25, things="bowls", seed=8)
    # the mezzanine: a bed in profile, a low bookshelf with a lamp
    with S.at(y=MZ):
        P.bed_side(S, XW + 0.05, 2.3, depth=1.6, head_h=0.95)
        P.bookcase(S, 2.55, 3.75, 0.0, 1.05, depth=FAR - 0.3, shelves=2, seed=31)
        S.box(2.86, 1.05, 2.9, 1.3, depth=FAR - 0.32, lw=LW3)
        S.shape(rect(2.76, 1.3, 3.0, 1.44).buffer(0.01), depth=FAR - 0.33, lw=LW2)
        P.picture(S, 0.7, 1.9, 1.25, 2.05, depth=FAR - 0.02)
    # the double-height room: the spiral stair, the sofa, a large picture, a pendant, a plant; a low table (in
    # front of the sofa, so drawn over its figure)
    P.spiral_stair(S, 4.78, 3.0, 0.0, 15, MZ / 15, R=0.72, turn_deg=24, start_deg=-156)
    P.sofa_front(S, 5.65, 7.95, depth=FAR - 0.5, seat=0.45, back=0.86, arm=0.64, cushions=3)
    P.picture(S, 5.95, 7.65, 1.55, 2.75, depth=FAR - 0.02)
    P.pendant(S, 6.9, CEIL, 2.75, depth=2.2, w=0.42)
    S.box(6.1, 0.34, 7.25, 0.38, depth=2.4, lw=LW2, layer="front")
    S.box(6.14, 0.0, 6.18, 0.34, depth=2.41, lw=LW3, layer="front")
    S.box(7.17, 0.0, 7.21, 0.34, depth=2.41, lw=LW3, layer="front")
    # the balcony: a plant
    P.plant(S, 9.15, 0.0, depth=0.8, h=0.8, pot=0.3, seed=9)
    # no annotations: the dimensions, room names, level marks and the title block were taken off on 2026-12-02 (the
    # user's mark-up); the page's credit line says what the title block's note said


def props(S, effs):
    """what the figures hold: the teenager's book, open in both hands, square to the line of sight; in the front file
    as <g class="prop" data-fig="B3">, so the page can show it with its figure"""
    with S.prop("B3"):
        P.book_between(S, effs["B3"], size=0.23)


def svgs(effs: dict) -> dict:
    """the drawing as two SVG documents, back (the linework beyond) and front (the near things and the poche), both on
    the full frame's viewBox; and the two views' frames, [x0, x1, y0, y1] in section metres (y up)"""
    S = Sheet(*FULL, name=NAME)
    draw(S)
    props(S, effs)
    return {"back": S.svg("back"), "front": S.svg("front"), "frames": {"full": list(FULL), "zoom": list(ZOOM)}}


def load_effs(path: Path) -> dict:
    """posed.json's figures as {figure id: {effector: [x, y, z]}}"""
    posed = json.loads(path.read_text(encoding="utf-8"))
    figs = posed if isinstance(posed, list) else [{"id": k, **v} for k, v in posed.items()]
    return {f["id"]: f["effs"] for f in figs}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("posed", type=Path, help="the solved figures (posed.json)")
    ap.add_argument("out", type=Path, help="the folder to write house-back.svg and house-front.svg to")
    a = ap.parse_args()
    out = svgs(load_effs(a.posed))
    a.out.mkdir(parents=True, exist_ok=True)
    for layer in ("back", "front"):
        f = a.out / f"house-{layer}.svg"
        f.write_text(out[layer], encoding="utf-8", newline="\n")
        print(f"{f}  {f.stat().st_size / 1024:.1f} KB")


if __name__ == "__main__":
    main()

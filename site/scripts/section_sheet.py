"""A small kit for drawing an architectural section as two SVG layers for the site: what the cut passes through as
solid poche, what is seen beyond as fine lines (hidden lines by painter's order: far first, each shape filled with
paper), hatches, levels, dimension chains, a scale bar and a title block.

Ported from the opening spike's sheet.py (2026-12-02), its matplotlib backend swapped for SVG: the same items (layer
back or front, depth beyond the cut, kind poly / line / text / hatch, style) sorted and composited the same way. The
back file is the linework beyond; the front file is the near things and the annotations, then the poche, then the text
(the spike lifted its text over the poche). The site draws its posed mannequins between the two files. The drawings
made with it are drawn proposals.

SVG conventions: user units are metres, x along the section, svg y = -section y; the viewBox is the sheet's frame and
the files carry no width or height. Strokes are classes (.w1 .w2 .w3 .wg .wt) in px with `vector-effect:
non-scaling-stroke`, so a weight stays the same on screen however the viewBox is zoomed: the spike's pt weights at its
200 DPI render. Text sizes are metres: the spike's pt sizes at its reference scale (1400 px over 11.9 m). The default
rules live in a <style> block as `:where()` selectors scoped to the root's class: zero specificity, so any rule of the
page overrides them, and they reach nothing outside the drawing. Sizes, colours and weights of text are attributes,
which any rule overrides too.
"""

from __future__ import annotations

import math
import re
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from html import escape

import numpy as np
import shapely.affinity as aff
from shapely.geometry import Polygon, box
from shapely.ops import unary_union

# the spike's render: 200 DPI, its full view 1400 px over 11.9 m
DPI = 200
PT_PX = DPI / 72  # px per pt: stroke widths and dash arrays, in screen px
PT_M = PT_PX / (1400 / 11.9)  # metres per pt at that scale (about 0.02361): font sizes, hatch strokes
# line weights (pt): beyond, its details, hairlines; the ground line; a dimension's tick; the poche's own edge
LW1 = 0.55
LW2 = 0.36
LW3 = 0.24
LWG = 1.1
LWT = LW2 * 1.4
LWP = 0.25
INK = "#000000"
SOFT = "#222222"
PAPER = "#f3f1ec"
POCHE = "#141416"
MONO = "var(--mono, ui-monospace, 'SFMono-Regular', Menlo, monospace)"
SANS = "sans"  # the spike set the title's name in a sans; the site sets all of a drawing's text in its mono

WEIGHTS = {LW1: "w1", LW2: "w2", LW3: "w3", LWG: "wg", LWT: "wt"}
# matplotlib's dash patterns (pt per pt of line weight)
DASHES = {"--": (3.7, 1.6), ":": (1.0, 1.65), "-.": (6.4, 1.6, 1.0, 1.6)}
DASHES |= {"dashed": DASHES["--"], "dotted": DASHES[":"], "dashdot": DASHES["-."]}
# where the baseline sits below the alignment point, in em, for each vertical alignment: matplotlib's text box runs
# from the descent of "lp" (0.21 em below the baseline) to the top of its "l" (0.76 em above it)
VA_DY = {"baseline": 0.0, "bottom": -0.21, "center": 0.275, "top": 0.76}
ANCHOR = {"left": "start", "center": "middle", "right": "end"}
NOTE_PITCH = 1.25  # a title block's notes: one line under another, in em


def rect(x0, y0, x1, y1):
    return box(min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1))


def _n(v: float, nd: int = 3) -> str:
    """a number rounded to nd decimals (1 mm), without trailing zeros"""
    s = f"{v:.{nd}f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def _pts(coords) -> list[str]:
    """section points as svg 'x y' pairs (y flipped), rounded, consecutive repeats dropped"""
    out: list[str] = []
    for x, y in coords:
        p = f"{_n(x)} {_n(-y)}"
        if not out or out[-1] != p:
            out.append(p)
    return out


def _polys(geom) -> list[Polygon]:
    if geom.is_empty:
        return []
    if isinstance(geom, Polygon):
        return [geom]
    return [g for g in getattr(geom, "geoms", []) if isinstance(g, Polygon) and not g.is_empty]


def _poly_d(geom) -> str:
    """path data for a polygon's rings (holes included; filled even-odd)"""
    parts = []
    for p in _polys(geom):
        for ring in [p.exterior, *p.interiors]:
            c = list(ring.coords)
            if len(c) < 3:
                continue
            pts = _pts(c[:-1] if c[0] == c[-1] else c)
            if len(pts) >= 2:
                parts.append(f"M{pts[0]}L{' '.join(pts[1:])}Z")
    return "".join(parts)


def _line_d(xy) -> str:
    pts = _pts(np.asarray(xy, float).tolist())
    return f"M{pts[0]}L{' '.join(pts[1:])}" if len(pts) >= 2 else ""


def _weight(lw: float) -> tuple[str, str]:
    """a line weight as its class, or failing one as an inline stroke width in px"""
    for w, cls in WEIGHTS.items():
        if abs(lw - w) < 1e-9:
            return cls, ""
    return "", f"stroke-width:{_n(lw * PT_PX)}px"


def _dash(ls: str, lw: float) -> str:
    pat = DASHES.get(ls)
    return ",".join(_n(v * lw * PT_PX) for v in pat) if pat else ""


def _text_body(s: str) -> str:
    """xml-escaped, a run of spaces kept (svg collapses them): each space after a space becomes a no-break space"""
    return re.sub(r"(?<= ) ", "\N{NO-BREAK SPACE}", escape(s, quote=False))


@dataclass
class Item:
    layer: str  # back | front
    depth: float  # m beyond the cut; drawn far first
    kind: str  # poly | line | text | hatch
    data: object
    style: dict = field(default_factory=dict)
    fig: str = ""  # the figure whose hand-held prop this is, if it is one


class Sheet:
    """a section drawn as items, written as SVG layers; (x0, x1, y0, y1) is its frame in section metres. `name` is the
    root class of both files (the scope of their default rules) and the prefix of their ids."""

    def __init__(self, x0, x1, y0, y1, name="section"):
        self.x0, self.x1, self.y0, self.y1 = x0, x1, y0, y1
        self.name = name
        self.items: list[Item] = []
        self.cut: list = []
        self.off = (0.0, 0.0)
        self.fig = ""

    @contextmanager
    def at(self, x=0.0, y=0.0) -> Iterator[None]:
        """draw what follows with its origin moved (a floor's level, say)"""
        old = self.off
        self.off = (old[0] + x, old[1] + y)
        try:
            yield
        finally:
            self.off = old

    @contextmanager
    def prop(self, fig: str) -> Iterator[None]:
        """what follows is figure `fig`'s hand-held prop: written in its own <g class=\"prop\" data-fig=...>, so the
        page can show it with its figure"""
        old = self.fig
        self.fig = fig
        try:
            yield
        finally:
            self.fig = old

    def _add(self, layer, depth, kind, data, style):
        self.items.append(Item(layer, depth, kind, data, style, self.fig))

    def _t(self, g):
        return aff.translate(g, *self.off) if self.off != (0.0, 0.0) else g

    # ------------------------------------------------------------------ primitives
    def poche(self, *geoms):
        for g in geoms:
            self.cut.append(self._t(g))

    def shape(self, geom, depth=1.0, lw=LW1, fill="white", layer="back", ec=INK, ls="-", z=0):
        self._add(layer, depth, "poly", self._t(geom), {"lw": lw, "fill": fill, "ec": ec, "ls": ls, "z": z})

    def box(self, x0, y0, x1, y1, depth=1.0, **kw):
        self.shape(rect(x0, y0, x1, y1), depth, **kw)

    def line(self, pts, depth=1.0, lw=LW2, layer="back", color=INK, ls="-", z=0, cap="butt"):
        xy = np.asarray(pts, float) + np.array(self.off)
        self._add(layer, depth, "line", xy, {"lw": lw, "color": color, "ls": ls, "z": z, "cap": cap})

    def text(
        self,
        x,
        y,
        s,
        size=6.0,
        ha="left",
        va="baseline",
        family=MONO,
        color=SOFT,
        rot=0,
        weight="normal",
        layer="front",
        cls="",
    ):
        """a line of text; `cls` adds role classes (tx-dim, tx-room, tx-title, tx-note) to its .tx. Every text is set
        in .tx's mono (`family` is kept for the spike's calls)."""
        style = {
            "size": size,
            "ha": ha,
            "va": va,
            "family": family,
            "color": color,
            "rot": rot,
            "weight": weight,
            "cls": cls,
        }
        self._add(layer, -9, "text", (x + self.off[0], y + self.off[1], s), style)

    def hatch(self, region, spacing=0.12, angle=45, lw=LW3, layer="front", depth=-1, color=INK):
        style = {"spacing": spacing, "angle": angle, "lw": lw, "color": color}
        self._add(layer, depth, "hatch", self._t(region), style)

    # ------------------------------------------------------------------ drawing conventions
    def ground(self, x0, x1, y_top, y_bot, exclude=None, spacing=0.16):
        """earth under the ground line: hatched, with the cut foundations left solid"""
        reg = rect(x0, y_bot, x1, y_top)
        if exclude is not None:
            reg = reg.difference(exclude)
        self.hatch(reg, spacing=spacing, angle=45, lw=LW3)

    def level(self, x, y, label, side="left", size=5.4):
        """a level datum: a small open triangle on the floor line and its height"""
        h = 0.11
        tri = Polygon([(x, y), (x - h * 0.6, y + h), (x + h * 0.6, y + h)])
        self.shape(tri, -5, lw=LW2, fill="white", layer="front")
        self.line([(x - 0.35, y), (x + 0.35, y)], -5, lw=LW2, layer="front")
        if side == "left":
            self.text(x - h * 0.9, y + h * 1.1, label, size=size, ha="right", va="bottom", cls="tx-dim")
        else:
            self.text(x + h * 0.9, y + h * 1.1, label, size=size, ha="left", va="bottom", cls="tx-dim")

    def dim_v(self, x, ys, labels=None, tick=0.07, size=5.2, side="left"):
        """a vertical dimension chain with 45-degree ticks"""
        self.line([(x, ys[0] - 0.08), (x, ys[-1] + 0.08)], -5, lw=LW3, layer="front")
        for y in ys:
            self.line([(x - tick, y - tick), (x + tick, y + tick)], -5, lw=LWT, layer="front")
            self.line([(x - 0.12, y), (x + 0.12, y)], -5, lw=LW3, layer="front")
        for i in range(len(ys) - 1):
            lab = labels[i] if labels else f"{ys[i + 1] - ys[i]:.2f}"
            dx = -0.09 if side == "left" else 0.09
            self.text(x + dx, (ys[i] + ys[i + 1]) / 2, lab, size=size, ha="center", va="center", rot=90, cls="tx-dim")

    def dim_h(self, y, xs, labels=None, tick=0.07, size=5.2):
        """a horizontal dimension chain with 45-degree ticks"""
        self.line([(xs[0] - 0.08, y), (xs[-1] + 0.08, y)], -5, lw=LW3, layer="front")
        for x in xs:
            self.line([(x - tick, y - tick), (x + tick, y + tick)], -5, lw=LWT, layer="front")
            self.line([(x, y - 0.12), (x, y + 0.12)], -5, lw=LW3, layer="front")
        for i in range(len(xs) - 1):
            lab = labels[i] if labels else f"{xs[i + 1] - xs[i]:.2f}"
            self.text((xs[i] + xs[i + 1]) / 2, y + 0.07, lab, size=size, ha="center", va="bottom", cls="tx-dim")

    def scalebar(self, x, y, marks=(0, 1, 2, 3, 4, 5), h=0.09, size=5.0):
        for i in range(len(marks) - 1):
            a, b = marks[i], marks[i + 1]
            self.shape(rect(x + a, y, x + b, y + h), -6, lw=LW2, fill=INK if i % 2 == 0 else "white", layer="front")
        for m in marks:
            self.text(x + m, y - 0.07, f"{m}", size=size, ha="center", va="top", cls="tx-dim")
        self.text(x + marks[-1] + 0.18, y - 0.07, "m", size=size, ha="left", va="top", cls="tx-dim")

    def title(self, x, y, ref, name, sub, size=8.0, notes=()):
        """the title block: the drawing's letter over S in a split circle, its name, a line under it and any `notes`
        under that in the same small type"""
        r = 0.26
        circle = Polygon([(x + r * math.cos(a), y + r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 48)])
        self.shape(circle, -6, lw=LW1, layer="front")
        self.line([(x - r, y), (x + r, y)], -6, lw=LW2, layer="front")
        self.text(x, y + 0.04, ref, size=5.6, ha="center", va="bottom", weight="bold", cls="tx-title tx-ref")
        self.text(x, y - 0.04, "S", size=5.0, ha="center", va="top", cls="tx-title tx-ref")
        tx = x + r + 0.15
        self.text(
            tx,
            y + 0.03,
            name,
            size=size,
            ha="left",
            va="bottom",
            family=SANS,
            color=INK,
            weight="bold",
            cls="tx-title tx-name",
        )
        for i, line in enumerate([sub, *notes]):
            self.text(tx, y - 0.05 - i * NOTE_PITCH * 5.6 * PT_M, line, size=5.6, ha="left", va="top", cls="tx-note")

    # ------------------------------------------------------------------ output
    def viewbox(self) -> str:
        return f"{_n(self.x0)} {_n(-self.y1)} {_n(self.x1 - self.x0)} {_n(self.y1 - self.y0)}"

    def _css(self) -> str:
        w = f":where(.{self.name})"
        rules = [
            (":where(.ln,.sh,.poche)", "vector-effect:non-scaling-stroke;stroke-linejoin:miter"),
            (":where(.ln)", f"fill:none;stroke:{INK}"),
            (":where(.sh)", f"stroke:{INK};fill-rule:evenodd"),
            (":where(.paper)", f"fill:{PAPER}"),
            (":where(.ink)", f"fill:{INK}"),
            (":where(.nf)", "fill:none"),
            (":where(.poche)", f"fill:{POCHE};stroke:{POCHE};stroke-width:{_n(LWP * PT_PX)}px;fill-rule:evenodd"),
            *[(f":where(.{c})", f"stroke-width:{_n(lw * PT_PX)}px") for lw, c in WEIGHTS.items()],
            (":where(.rc)", "stroke-linecap:round"),
            (":where(.hatch)", "stroke:none"),
            (":where(.tx)", f"font-family:{MONO};white-space:pre"),
        ]
        note = "/* text roles: .tx-dim .tx-room .tx-title (.tx-ref, .tx-name) .tx-note; size, fill, weight are attributes */"
        return "\n".join([note, *(f"{w} {sel}{{{body}}}" for sel, body in rules)])

    def _shape_el(self, it: Item) -> str:
        s = it.style
        d = _poly_d(it.data)
        if not d:
            return ""
        cls, inline = ["sh"], []
        fill = s["fill"]
        if not fill or fill == "none":
            cls.append("nf")
        elif fill in ("white", "#fff", "#ffffff"):
            cls.append("paper")
        elif fill in (INK, "black", "k"):
            cls.append("ink")
        else:
            inline.append(f"fill:{fill}")
        if s["lw"] > 0:
            wc, wi = _weight(s["lw"])
            if wc:
                cls.append(wc)
            else:
                inline.append(wi)
            if s["ec"] != INK:
                inline.append(f"stroke:{s['ec']}")
            if dash := _dash(s["ls"], s["lw"]):
                inline.append(f"stroke-dasharray:{dash}")
        else:
            inline.append("stroke:none")
        return _el("path", " ".join(c for c in cls if c), d, inline)

    def _line_el(self, it: Item) -> str:
        s = it.style
        d = _line_d(it.data)
        if not d:
            return ""
        wc, wi = _weight(s["lw"])
        cls = ["ln", wc, "rc" if s["cap"] == "round" else ""]
        inline = [wi] if wi else []
        if s["color"] != INK:
            inline.append(f"stroke:{s['color']}")
        if dash := _dash(s["ls"], s["lw"]):
            inline.append(f"stroke-dasharray:{dash}")
        return _el("path", " ".join(c for c in cls if c), d, inline)

    def _hatch_el(self, it: Item, pid: str) -> tuple[str, str]:
        """a hatch as a pattern of lines in metres (its stroke scales with a zoom) and the region it fills"""
        s = it.style
        d = _poly_d(it.data)
        if not d:
            return "", ""
        sp = _n(s["spacing"])
        half = _n(s["spacing"] / 2)
        pattern = (
            f'<pattern id="{pid}" patternUnits="userSpaceOnUse" width="{sp}" height="{sp}" '
            f'patternTransform="rotate({_n(-s["angle"])})"><path d="M0 {half}H{sp}" fill="none" stroke="{s["color"]}" '
            f'stroke-width="{_n(s["lw"] * PT_M, 4)}"/></pattern>'
        )
        return pattern, f'<path class="hatch" d="{d}" fill="url(#{pid})"/>'

    def _text_el(self, it: Item) -> str:
        x, y, t = it.data
        s = it.style
        X, Y = _n(x), _n(-y)
        attrs = [
            f'class="{" ".join(c for c in ("tx", s["cls"]) if c)}"',
            f'x="{X}"',
            f'y="{Y}"',
            f'font-size="{_n(s["size"] * PT_M, 4)}"',
        ]
        if s["ha"] != "left":
            attrs.append(f'text-anchor="{ANCHOR[s["ha"]]}"')
        if dy := VA_DY[s["va"]]:
            attrs.append(f'dy="{_n(dy)}em"')
        if s["weight"] in ("bold", "heavy", 700, 800, 900):
            attrs.append('font-weight="bold"')
        attrs.append(f'fill="{s["color"]}"')
        if s["rot"]:
            # matplotlib turns text counter-clockwise with y up: clockwise-negative here; about its aligned anchor
            attrs.append(f'transform="rotate({_n(-s["rot"])} {X} {Y})"')
        return f"<text {' '.join(attrs)}>{_text_body(t)}</text>"

    def svg(self, layer: str) -> str:
        """one layer as an SVG document: 'back' (the linework beyond) or 'front' (the near things and the annotations,
        then the poche over them, then the text over all: the spike's compositing)"""
        items = sorted((it for it in self.items if it.layer == layer), key=lambda it: (-it.depth, it.style.get("z", 0)))
        drawn, texts, defs = [], [], []
        for it in items:
            if it.kind == "poly":
                drawn.append((it.fig, self._shape_el(it)))
            elif it.kind == "line":
                drawn.append((it.fig, self._line_el(it)))
            elif it.kind == "hatch":
                pattern, el = self._hatch_el(it, f"{self.name}-{layer}-hatch-{len(defs)}")
                if el:
                    defs.append(pattern)
                    drawn.append((it.fig, el))
            elif it.kind == "text":
                texts.append((it.fig, self._text_el(it)))
        out = [
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{self.viewbox()}" class="{self.name} {self.name}-{layer}">'
        ]
        out.append(f"<style>\n{self._css()}\n</style>")
        if defs:
            out += ["<defs>", *defs, "</defs>"]
        out += [f'<g class="{"beyond" if layer == "back" else "near"}">', *_grouped(drawn), "</g>"]
        if layer == "front":
            cut = _poly_d(unary_union([c for c in self.cut if not c.is_empty]))
            if cut:
                out.append(f'<path class="poche" d="{cut}"/>')
        if texts:
            out += ['<g class="text">', *_grouped(texts), "</g>"]
        out.append("</svg>")
        return "\n".join(out) + "\n"


def _grouped(els: list[tuple[str, str]]) -> list[str]:
    """elements in order, each run of one figure's prop wrapped in its <g class=\"prop\" data-fig=...>"""
    out, fig = [], ""
    for f, el in els:
        if not el:
            continue
        if f != fig:
            if fig:
                out.append("</g>")
            if f:
                out.append(f'<g class="prop" data-fig="{escape(f)}">')
            fig = f
        out.append(el)
    if fig:
        out.append("</g>")
    return out


def _el(tag: str, cls: str, d: str, inline: list[str]) -> str:
    style = f' style="{";".join(inline)}"' if inline else ""
    return f'<{tag} class="{cls}" d="{d}"{style}/>'

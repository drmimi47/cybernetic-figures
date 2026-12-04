import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ALONE,
  ATLAS,
  CELLS,
  FIRST_AFTER,
  FIRST_CELL,
  FULL_AT,
  LIBRARY_FIGURES,
  LIBRARY_SEEDS,
  MASS,
  POSTER,
  POSTER_H,
  POSTER_W,
  STYLE,
  STYLES,
  TILES,
  appearAt,
  cellRect,
  libraryPosters,
  luck,
  maxSpan,
  middleFigure,
  nearest,
  panelBoxes,
  poster,
  renderSrc,
  spanAt,
  tileOffset,
} from '../src/library/cells'
import { HUSH_PAD, LIBRARY_COPY, hushBoxes, layoutAt } from '../src/library/copy'
import type { LibraryData } from '../src/library/data'
import { pathOf, shiftOf } from '../src/library/data'
import { HUSH_BOXES, HUSH_TO, fitFrame, sheetAt } from '../src/library/scene'
import { LIBRARY_VH, NIGHT_OFF, SCENES, STAIR_ON, START_SPAN, TURN, TURNS, liftAt, libraryAt, libraryStill } from '../src/library/timeline'
import { outOfLimits } from '../src/three/poses'

/** The library section (sections/Library.tsx): its atlas and poster (library/cells.ts), its scroll (timeline.ts), its
 *  layout (copy.ts, scene.ts), its words, and the poses solved for its five drawings (scripts/export_library.mjs). */

const PUBLIC = resolve(__dirname, '../public')
const data = JSON.parse(readFileSync(resolve(PUBLIC, 'data/library.json'), 'utf8')) as LibraryData
const FORBIDDEN = ['tracked', 'detected', 'estimated', 'exact match', 'centred']
const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n)
const overlap = (a: number[], b: number[]) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]

describe('the atlas', () => {
  it('holds every cell, each style its variants, in order', () => {
    expect(CELLS.length).toBe(STYLES.reduce((n, s) => n + s.variants, 0))
    CELLS.forEach((c, i) => expect(c.index).toBe(i))
    for (const s of STYLES) {
      const first = FIRST_CELL[s.id]
      for (let v = 0; v < s.variants; v++) expect(CELLS[first + v].style).toBe(s.id)
    }
  })

  it('packs cells inside it without overlap', () => {
    const rects = CELLS.map((c) => cellRect(c.index))
    for (const [x, y, w, h] of rects) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(x + w).toBeLessThanOrEqual(ATLAS.size)
      expect(y + h).toBeLessThanOrEqual(ATLAS.size)
    }
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i], rects[j])).toBe(false)
  })

  it('takes its photographs from the project own renders, every one there', () => {
    const photos = CELLS.filter((c) => c.render)
    expect(photos.length).toBe(STYLE.photo.variants + STYLE.photoDrawn.variants)
    for (const c of photos) expect(existsSync(resolve(PUBLIC, renderSrc(c.render!).slice(1)))).toBe(true)
    // the drawn styles are drawn from the mannequin: no picture at all
    expect(CELLS.filter((c) => !c.style.startsWith('photo')).every((c) => !c.render)).toBe(true)
  })
})

describe('the poster', () => {
  const p = poster()

  it('is the same on every load', () => {
    expect(JSON.stringify(poster())).toBe(JSON.stringify(p))
  })

  it('packs panels of many sizes edge to edge, the whole poster, none over another', () => {
    const boxes = panelBoxes()
    expect(boxes.length).toBe(p.panels.length)
    expect(boxes.length).toBeGreaterThanOrEqual(24)
    const area = boxes.reduce((a, b) => a + b.w * b.h, 0)
    // all but the gaps between them
    expect(area / (POSTER_W * POSTER_H)).toBeGreaterThan(0.93)
    expect(area).toBeLessThanOrEqual(POSTER_W * POSTER_H)
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(-POSTER_W / 2 - 1e-6)
      expect(b.y).toBeGreaterThanOrEqual(-POSTER_H / 2 - 1e-6)
      expect(b.x + b.w).toBeLessThanOrEqual(POSTER_W / 2 + 1e-6)
      expect(b.y + b.h).toBeLessThanOrEqual(POSTER_H / 2 + 1e-6)
    }
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]
        const b = boxes[j]
        expect(overlap([a.x, a.y, a.w, a.h], [b.x, b.y, b.w, b.h])).toBe(false)
      }
    // wide strips and big sheets: the largest panel many times the smallest
    const areas = boxes.map((b) => b.w * b.h).sort((a, b) => a - b)
    expect(areas[areas.length - 1] / areas[0]).toBeGreaterThan(8)
    expect(boxes.some((b) => b.w > 3 * b.h || b.h > 3 * b.w)).toBe(true)
    // the panels' figures at three scales, and the gap between panels kept
    expect(new Set(p.panels.map((x) => x.density)).size).toBe(3)
    expect(POSTER.gap).toBeGreaterThan(0)
  })

  it('stands every panel on the night with no ground or rule of its own, a paper drawing turned round to light ink', () => {
    for (const q of p.quads) {
      // nothing but figures: no panel's ground, no hairline round it
      expect(q.kind).toBe('figure')
      expect(q.cell).toBeGreaterThanOrEqual(0)
      // a style drawn for the paper in light ink; a silhouette light
      expect(q.invert).toBe(STYLE[CELLS[q.cell].style].ground === 'paper')
      expect(q.sil).toBeGreaterThan(0.5)
    }
  })

  it('fills its panels with figures from the atlas, each inside its panel', () => {
    const figures = p.quads.filter((q) => q.kind === 'figure')
    expect(figures.length).toBe(p.figures)
    expect(p.figures).toBe(p.panels.reduce((n, x) => n + x.count, 0))
    for (const q of figures) {
      expect(q.cell).toBeGreaterThanOrEqual(0)
      expect(q.cell).toBeLessThan(CELLS.length)
      const panel = p.panels.find((x) => q.x >= x.x && q.x <= x.x + x.w && q.y >= x.y && q.y <= x.y + x.h)
      expect(panel).toBeDefined()
      expect(CELLS[q.cell].style).toBe(panel!.style)
    }
    // every style has a panel
    for (const s of STYLES) expect(p.panels.some((x) => x.style === s.id)).toBe(true)
  })

  it('opens on a clip art panel under its middle', () => {
    const h = p.panels[p.hero]
    expect(h.style).toBe('clip')
    expect(h.x <= 0 && h.x + h.w >= 0 && h.y <= 0 && h.y + h.h >= 0).toBe(true)
    expect(p.panels.filter((x) => x.style === 'clip').length).toBeGreaterThanOrEqual(1)
  })

  it('packs its figures close, as a block library is crammed', () => {
    // a few LU between panels, and the posters' figures most of their area
    expect(POSTER.gap).toBeLessThanOrEqual(12)
    const per = (POSTER_W * POSTER_H) / p.figures
    // LU² a figure: at the old, looser packing a figure had over 3000
    expect(per).toBeLessThan(2600)
  })

  it('tiles without its copies overlapping, nine of them round the middle', () => {
    const [dx, dy] = tileOffset(1, 1)
    expect(dx).toBeGreaterThan(POSTER_W)
    expect(dy).toBeGreaterThan(POSTER_H)
    expect(MASS.hw).toBeCloseTo(dx + POSTER_W / 2, 6)
    expect(MASS.hh).toBeCloseTo(dy + POSTER_H / 2, 6)
    expect(LIBRARY_SEEDS.length).toBe(9)
  })
})

describe('the view pulling out', () => {
  const stages = [
    [390, 844],
    [1440, 900],
    [1487, 812],
    [2276, 1168],
    [2560, 1080],
  ]

  /** the nine posters' figures where the stage lays them, in its order (scene.ts build); the figure at their middle,
   *  where the view looks; and the library cut from them, as the stage cuts it */
  const all = libraryPosters().flatMap((p, t) => {
    const [dx, dy] = tileOffset(...TILES[t])
    return p.quads.map((q) => [q.x + dx, q.y + dy] as [number, number])
  })
  const allXY = new Float32Array(all.flat())
  const [cx, cy] = all[middleFigure(allXY)]
  const { keep, half } = nearest(allXY, cx, cy)
  const figures = Array.from(keep, (i) => all[i])
  /** a figure's distance from the view's middle: the larger of across and down */
  const away = (f: [number, number]) => Math.max(Math.abs(f[0] - cx), Math.abs(f[1] - cy))

  it('holds as many figures as a large firm keeps, the 25,000 nearest its middle, a square of them packed full', () => {
    expect(LIBRARY_FIGURES).toBe(25000)
    expect(keep.length).toBe(LIBRARY_FIGURES)
    expect(all.length).toBeGreaterThan(LIBRARY_FIGURES * 3)
    // in the posters' own order, so a row is still drawn over the one behind it
    for (let i = 1; i < keep.length; i++) expect(keep[i]).toBeGreaterThan(keep[i - 1])
    // every one inside the square, and every one of the posters' inside it kept but a few of its last row
    // (to within single floats: the stage keeps its figures' middles in them)
    for (const f of figures) expect(away(f)).toBeLessThanOrEqual(half + 1e-3)
    const inside = all.filter((f) => away(f) < half - 1e-3).length
    expect(inside).toBeLessThanOrEqual(LIBRARY_FIGURES)
    expect(LIBRARY_FIGURES - inside).toBeLessThan(120)
    // inside the nine posters, with room
    expect(Math.abs(cx) + half).toBeLessThan(MASS.hw * 0.9)
    expect(Math.abs(cy) + half).toBeLessThan(MASS.hh * 0.9)
  })

  it('opens close on the middle and pulls out as far as it may, never so far the library edge shows', () => {
    for (const [w, h] of stages) {
      const max = maxSpan(w, h, half)
      expect(spanAt(0, max, START_SPAN)).toBeCloseTo(START_SPAN, 6)
      expect(spanAt(1, max, START_SPAN)).toBeCloseTo(max, 6)
      // the widest view's half-size, inside the square with room to spare (more than its largest figure is tall)
      const short = Math.min(w, h)
      const reach = Math.max((max * w) / short / 2, (max * h) / short / 2)
      expect(reach).toBeLessThan(half * 0.9)
      expect(half - reach).toBeGreaterThan(300)
      // and wide: it takes most of the way to the square's edge
      expect(reach / half).toBeGreaterThan(0.8)
      // a handful of people first: the widest many times the first
      expect(max / START_SPAN).toBeGreaterThan(8)
      // and at the widest, a crammed crowd: thousands on the stage at once
      const on = figures.filter((f) => Math.abs(f[0] - cx) <= (max * w) / short / 2 && Math.abs(f[1] - cy) <= (max * h) / short / 2).length
      expect(on, `${w} x ${h}`).toBeGreaterThan(6000)
    }
  })

  const xy = new Float32Array(figures.flat())
  const lucks = new Float32Array(figures.map((_, i) => luck(i)))
  const [w, h] = [1440, 900]
  const short = Math.min(w, h)
  const widest = maxSpan(w, h, half)
  const m = appearAt(xy, lucks, w, h, cx, cy, START_SPAN, widest)
  /** whether figure i is in the view at the log-span t */
  const inView = (i: number, t: number) => {
    const s = Math.exp(t)
    return Math.abs(figures[i][0] - cx) <= (s * w) / short / 2 && Math.abs(figures[i][1] - cy) <= (s * h) / short / 2
  }

  it('gives each figure a luck of its own: even over 0..1, and nothing shared by neighbours in a row', () => {
    const n = 20000
    const bins = Array.from({ length: 10 }, () => 0)
    for (let i = 0; i < n; i++) bins[Math.floor(luck(i) * 10)]++
    for (const b of bins) expect(Math.abs(b - n / 10)).toBeLessThan(n / 10 / 8)
    // side by side, one's luck says nothing of the next's (a Weyl step would alternate high and low)
    let same = 0
    for (let i = 0; i < n; i++) if (luck(i) < 0.5 === luck(i + 1) < 0.5) same++
    expect(Math.abs(same / n - 0.5)).toBeLessThan(0.02)
  })

  it('brings people in anywhere in the view at once, an even random share of it, never a ring out from the middle', () => {
    // at a moment part way out, the view cut into a 4 x 4 grid: each part shows about the same share of its people
    for (const z of [0.3, 0.5, 0.7]) {
      const t = Math.log(spanAt(z, widest, START_SPAN))
      const s = Math.exp(t)
      const cells = Array.from({ length: 16 }, () => ({ n: 0, in: 0 }))
      for (let i = 0; i < figures.length; i++) {
        if (!inView(i, t)) continue
        const gx = Math.min(3, Math.floor((((figures[i][0] - cx) / ((s * w) / short / 2) + 1) / 2) * 4))
        const gy = Math.min(3, Math.floor((((figures[i][1] - cy) / ((s * h) / short / 2) + 1) / 2) * 4))
        const c = cells[gy * 4 + gx]
        c.n++
        if (m.appear[i] <= t) c.in++
      }
      const all = cells.reduce((a, c) => ({ n: a.n + c.n, in: a.in + c.in }), { n: 0, in: 0 })
      const share = all.in / all.n
      expect(share).toBeGreaterThan(0.05)
      expect(share).toBeLessThan(0.95)
      for (const c of cells.filter((c) => c.n >= 300)) expect(Math.abs(c.in / c.n - share), `z ${z}`).toBeLessThan(0.06)
    }
    // the middle's people and the far rings' come in at the same moments
    const ring = (lo: number, hi: number) => figures.map((_, i) => i).filter((i) => away(figures[i]) / half >= lo && away(figures[i]) / half < hi)
    const t = Math.log(spanAt(0.5, widest, START_SPAN))
    const shareIn = (ids: number[]) => ids.filter((i) => m.appear[i] <= t).length / ids.length
    expect(Math.abs(shareIn(ring(0, 0.2)) - shareIn(ring(0.6, 0.8)))).toBeLessThan(0.03)
  })

  it('opens on no one, a handful a little way out, then faster and faster, and every one in before the widest view', () => {
    const t0 = Math.log(START_SPAN)
    // the count: those come in and in the view
    const sorted = m.seen.slice().sort()
    const upTo = (v: number) => {
      const k = sorted.findIndex((x) => x > v)
      return k < 0 ? sorted.length : k
    }
    expect(upTo(t0 + FIRST_AFTER - 1e-4)).toBe(0)
    // a tenth of the way out: a handful, one by one
    const few = upTo(Math.log(spanAt(0.1, widest, START_SPAN)))
    expect(few).toBeGreaterThanOrEqual(1)
    expect(few).toBeLessThanOrEqual(20)
    const counts = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85].map((z) => upTo(Math.log(spanAt(z, widest, START_SPAN))))
    for (let i = 2; i < counts.length; i++) expect(counts[i] - counts[i - 1]).toBeGreaterThan(counts[i - 1] - counts[i - 2])
    const full = Math.log(spanAt(FULL_AT, widest, START_SPAN))
    for (let i = 0; i < figures.length; i += 31) {
      // in by FULL_AT of the pull, and counted once both in and in the view
      expect(m.appear[i]).toBeLessThanOrEqual(full + 1e-5)
      expect(m.seen[i]).toBeGreaterThanOrEqual(m.appear[i])
      expect(inView(i, m.seen[i] + 1e-4)).toBe(true)
    }
    // every one in the widest view is in by then, and counted (a few on its very edge either way, in single floats)
    const widestIn = figures.filter((_, i) => inView(i, Math.log(widest))).length
    expect(Math.abs(upTo(Math.log(widest) + 1e-5) - widestIn)).toBeLessThanOrEqual(5)
  })

  it('opens close on the figure at the middle, the first to come in, alone a while before the rest', () => {
    const mid = middleFigure(xy)
    const p = libraryPosters()[0]
    const hero = p.panels[p.hero]
    const [mx, my] = figures[mid]
    // the figure the library was cut round, in the middle poster's hero panel, the nearest of all to its middle
    expect([mx, my]).toEqual([cx, cy])
    expect(mx >= hero.x && mx <= hero.x + hero.w && my >= hero.y && my <= hero.y + hero.h).toBe(true)
    for (let i = 0; i < figures.length; i += 97) expect(Math.hypot(...figures[i])).toBeGreaterThanOrEqual(Math.hypot(mx, my))
    // the view looks at it (scene.ts) and opens close: it stands about half the stage's shorter side
    const q = p.quads[keep[mid]]
    expect(q.h / START_SPAN).toBeGreaterThan(0.35)
    expect(q.h / START_SPAN).toBeLessThan(0.6)
    // first in, counted at once, and no one else until ALONE later
    const on = appearAt(xy, lucks, w, h, mx, my, START_SPAN, maxSpan(w, h, half))
    const first = Math.log(START_SPAN) + FIRST_AFTER
    expect(on.appear[mid]).toBeCloseTo(first, 5)
    expect(on.seen[mid]).toBeCloseTo(first, 5)
    let next = Infinity
    for (let i = 0; i < figures.length; i++) if (i !== mid) next = Math.min(next, on.appear[i])
    expect(next - first).toBeGreaterThanOrEqual(ALONE - 1e-5)
  })
})

describe("the atlas's levels", () => {
  it('halves the atlas level by level into whole cells, so each level can be drawn cell by cell at its size', () => {
    expect(ATLAS.levels).toBeGreaterThanOrEqual(3)
    const s = 1 << (ATLAS.levels - 1)
    for (const v of [ATLAS.size, ATLAS.cellW, ATLAS.cellH]) expect(v % s).toBe(0)
  })
})

describe('the scroll', () => {
  const at = steps(400).map((p) => libraryAt(p))
  /** p at vh of the section's scroll */
  const vh = (n: number) => n / LIBRARY_VH

  it('keeps every share within 0..1', () => {
    for (const s of at) {
      for (const v of [s.library, s.clear, s.dark, s.countOn, s.figure, s.settle, s.answer, ...s.problem, s.cam.zoom, s.cam.free, s.rest])
        expect(v >= 0 && v <= 1).toBe(true)
      for (const id of SCENES) {
        expect(s.draw[id] >= 0 && s.draw[id] <= 1).toBe(true)
        expect(s.cut[id] >= 0 && s.cut[id] <= 1).toBe(true)
      }
      expect(s.sheet >= 0 && s.sheet <= 2).toBe(true)
    }
  })

  it('moves one way: the view pulls out, the people come in, then the library and the night go', () => {
    for (let i = 1; i < at.length; i++) {
      expect(at[i].cam.zoom).toBeGreaterThanOrEqual(at[i - 1].cam.zoom - 1e-9)
      expect(at[i].rest).toBeGreaterThanOrEqual(at[i - 1].rest - 1e-9)
      expect(at[i].library).toBeLessThanOrEqual(at[i - 1].library + 1e-9)
      expect(at[i].dark).toBeLessThanOrEqual(at[i - 1].dark + 1e-9)
      expect(at[i].clear).toBeGreaterThanOrEqual(at[i - 1].clear - 1e-9)
      // the drawing over the whole stage throughout: no card docked beside the library
      expect(at[i].sheet).toBe(2)
    }
    expect(at[0].cam.zoom).toBe(0)
    expect(at[0].dark).toBe(1)
    expect(at[at.length - 1].dark).toBe(0)
    expect(at[at.length - 1].library).toBe(0)
  })

  it('pulls all the way out, and brings the whole library in, before it clears', () => {
    const before = at.filter((s) => s.clear === 0)
    const last = before[before.length - 1]
    expect(last.cam.zoom).toBeGreaterThan(0.99)
    expect(last.rest).toBeGreaterThan(0.99)
    // the view's pull still moving when its lines come in: the library goes on growing under them
    expect(libraryAt(vh(190)).cam.zoom).toBeLessThan(0.93)
  })

  it("takes the night off in one piece, the library on it, at the scroll's pace, between the lines and the answer", () => {
    const [a, b] = NIGHT_OFF.map(vh)
    // none of it gone before its lines and the count are all but gone, all of it before the answer comes
    expect(libraryAt(a).clear).toBe(0)
    expect(libraryAt(b).clear).toBe(1)
    for (const s of at) {
      expect(s.dark).toBeCloseTo(1 - s.clear, 12)
      if (s.clear > 0) {
        expect(Math.max(...s.problem)).toBeLessThan(0.15)
        expect(s.countOn).toBeLessThan(0.05)
      }
      if (s.answer > 0) expect(s.clear).toBe(1)
      // the library goes up with the night, whole: never faded
      expect(s.library).toBe(s.clear < 1 ? 1 : 0)
    }
    // even: equal scroll, equal way, no easing in or out
    const k = (t: number) => libraryAt(a + (b - a) * t).clear
    for (const t of [0, 0.2, 0.45, 0.8]) expect(k(t + 0.1) - k(t)).toBeCloseTo(0.1, 9)
    // in whole px, so the night's foot and the cut of the library on the canvas are one line
    expect(liftAt(0, 900)).toBe(0)
    expect(liftAt(1, 900)).toBe(900)
    expect(liftAt(0.5004, 900)).toBe(450)
    expect(Number.isInteger(liftAt(0.3333, 844))).toBe(true)
  })

  it('draws every edge hard: no gradient, vignette or soft clearing in the section', () => {
    const css = readFileSync(resolve(__dirname, '../src/sections/library.css'), 'utf8')
    expect(css).not.toMatch(/gradient\(|blur\(|box-shadow|filter\s*:/)
    const scene = readFileSync(resolve(__dirname, '../src/library/scene.ts'), 'utf8')
    expect(scene).not.toMatch(/uClear|distance\(iOffset/)
  })

  it('sets the lines over the library with nothing behind them: the figures under each quietened as far as it is shown', () => {
    // no plate, band or panel behind the words
    const tsx = readFileSync(resolve(__dirname, '../src/sections/Library.tsx'), 'utf8')
    const css = readFileSync(resolve(__dirname, '../src/sections/library.css'), 'utf8')
    expect(tsx).not.toMatch(/library__plate|plateOf/)
    expect(css).not.toMatch(/\.library__plate|\.library__copy[^{]*\{[^}]*background/)
    // a box a line, a little past it, only for the lines shown, as far as they are shown, gone up with the night
    const lines = [
      { rect: { x: 64, y: 120, w: 700, h: 52 }, k: 1 },
      { rect: { x: 64, y: 172, w: 300, h: 52 }, k: 0 },
      { rect: { x: 64, y: 172, w: 260, h: 52 }, k: 0.5 },
    ]
    const p = HUSH_PAD
    expect(hushBoxes(lines)).toEqual([
      { box: [64 - p, 120 - p, 764 + p, 172 + p], k: 1, small: false },
      { box: [64 - p, 172 - p, 324 + p, 224 + p], k: 0.5, small: false },
    ])
    expect(hushBoxes(lines, 100)[0].box).toEqual([64 - p, 20 - p, 764 + p, 72 + p])
    expect(hushBoxes(lines, 0, true)[0].small).toBe(true)
    expect(hushBoxes(lines.map((l) => ({ ...l, k: 0 })))).toEqual([])
    // quiet, not gone: the crowd stays a crowd under them, quieter under the small type
    expect(HUSH_TO.line).toBeGreaterThan(0.05)
    expect(HUSH_TO.line).toBeLessThan(0.35)
    expect(HUSH_TO.small).toBeGreaterThan(0)
    expect(HUSH_TO.small).toBeLessThan(HUSH_TO.line)
    // room for every line on a phone: the problem's, the answer's, the count's and its source's
    expect(HUSH_BOXES).toBeGreaterThanOrEqual(12)
  })

  it('starts drawing the stair as the night starts to go up, with no blank pause between', () => {
    const a = vh(NIGHT_OFF[0])
    expect(STAIR_ON[0]).toBe(NIGHT_OFF[0])
    expect(libraryAt(a).draw.stair).toBe(0)
    expect(libraryAt(a + vh(6)).draw.stair).toBeGreaterThan(0.05)
    // drawn by the time the answer's line has come in
    expect(libraryAt(vh(326)).draw.stair).toBe(1)
  })

  it('shows the problem, then the answer, never both', () => {
    for (const s of at) expect(Math.min(Math.max(...s.problem), s.answer)).toBeLessThan(0.01)
    expect(libraryAt(vh(220)).problem).toEqual([1, 1])
    expect(libraryAt(0.95).answer).toBe(1)
  })

  it('takes the drawings in order, the figure posed to each, two drawings at most at once', () => {
    let seen = 0
    for (const s of at) {
      expect(SCENES.filter((id) => s.draw[id] > 0.001).length).toBeLessThanOrEqual(2)
      const k = SCENES.indexOf(s.pose.to)
      expect(k).toBeGreaterThanOrEqual(seen)
      seen = k
    }
    expect(seen).toBe(SCENES.length - 1)
    // each drawing fully drawn once its turn is over
    expect(libraryAt(vh(360)).draw.stair).toBe(1)
    expect(libraryAt(TURNS[0].at + TURN + 0.001).draw.bench).toBe(1)
    expect(libraryAt(1).draw.door).toBe(1)
  })

  it('changes the drawing first, and then the figure answers it', () => {
    for (const turn of TURNS) {
      // the new drawing's poché in and its lines mostly on before the pose has moved
      const mid = libraryAt(turn.at + TURN * 0.45)
      expect(mid.cut[turn.to]).toBe(1)
      expect(mid.pose.to).toBe(turn.to)
      expect(mid.pose.k).toBe(0)
      // and posed to it by the turn's end
      expect(libraryAt(turn.at + TURN).pose.k).toBe(1)
    }
  })

  it('has the answer in before the figure comes', () => {
    for (const s of at) if (s.figure > 0) expect(s.answer).toBe(1)
    // and the stair drawn, the library gone, by then
    const first = at.find((s) => s.figure > 0)!
    expect(first.draw.stair).toBe(1)
    for (const s of at) if (s.figure > 0) expect(s.library).toBe(0)
  })

  it('holds one composed still for less motion', () => {
    const s = libraryStill()
    expect(s.figure).toBe(1)
    expect(s.draw.stair).toBe(1)
    expect(s.library).toBe(1)
    expect(s.rest).toBe(1)
    expect(s.sheet).toBe(1)
    expect(s.problem).toEqual([1, 1])
    expect(s.answer).toBe(1)
  })
})

describe('the stage', () => {
  it('fits the drawing inside its sheet, clear of the padding', () => {
    const r = { x: 100, y: 50, w: 600, h: 400 }
    const pad: [number, number, number, number] = [20, 30, 40, 10]
    const [x0, x1, y0, y1] = fitFrame(data.frame, r, pad)
    const k = r.w / (x1 - x0)
    expect(r.h / (y1 - y0)).toBeCloseTo(k, 6)
    const [fx0, fx1, fy0, fy1] = data.frame
    expect((fx0 - x0) * k).toBeGreaterThanOrEqual(pad[3] - 1e-6)
    expect((x1 - fx1) * k).toBeGreaterThanOrEqual(pad[1] - 1e-6)
    expect((y1 - fy1) * k).toBeGreaterThanOrEqual(pad[0] - 1e-6)
    expect((fy0 - y0) * k).toBeGreaterThanOrEqual(pad[2] - 1e-6)
  })

  for (const [w, h] of [
    [390, 844],
    [1440, 900],
    [2276, 1168],
  ]) {
    it(`lays out a ${w} x ${h} stage`, () => {
      const L = layoutAt(w, h)
      const inside = (r: { x: number; y: number; w: number; h: number }) => r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h
      expect(inside(L.docked)).toBe(true)
      expect(inside(L.free)).toBe(true)
      expect(overlap([L.free.x, L.free.y, L.free.w, L.free.h], [L.docked.x, L.docked.y, L.docked.w, L.docked.h])).toBe(false)
      const off = sheetAt(L, data.frame, 0).rect
      expect(off.x >= w || off.y >= h).toBe(true)
      expect(sheetAt(L, data.frame, 2).rect).toEqual(L.full)
      // the answer drawn larger than the drawing beside the library, the figure inside the stage
      const docked = sheetAt(L, data.frame, 1, data.close)
      const full = sheetAt(L, data.frame, 2, data.close)
      const scale = (x: { rect: { w: number }; region: number[] }) => x.rect.w / (x.region[1] - x.region[0])
      expect(scale(full)).toBeGreaterThan(scale(docked))
      const [x0, x1] = full.region
      expect(x0 < 0 && x1 > 0).toBe(true)
    })
  }

  it('moves each drawing across so the figure stands in one place in all of them', () => {
    for (const s of data.scenes) expect(s.figure.pos[0] + shiftOf(s)).toBe(0)
    // a small move: the drawings were drawn round the same place
    for (const s of data.scenes) expect(Math.abs(shiftOf(s))).toBeLessThan(0.25)
  })

  it('runs the slabs past the stage edges, for the whole stage at its widest', () => {
    for (const [w, h] of [
      [390, 844],
      [1440, 900],
      [2276, 1168],
      [2560, 1080],
    ]) {
      const [x0, x1] = sheetAt(layoutAt(w, h), data.frame, 2, data.close).region
      const xs = data.scenes.find((s) => s.id === 'desk')!.cut.flat().map((pt) => pt[0])
      expect(Math.min(...xs)).toBeLessThan(x0 - 0.3)
      expect(Math.max(...xs)).toBeGreaterThan(x1 + 0.3)
    }
  })
})

describe('the words', () => {
  it('say the problem in one line and the answer in one, in the site own words', () => {
    const all = [...LIBRARY_COPY.problem, LIBRARY_COPY.answer].join(' ').toLowerCase()
    for (const w of FORBIDDEN) expect(all.includes(w)).toBe(false)
    // large firms, not most (the source names one, Arup)
    expect(all).not.toMatch(/\bmost\b|\brain/)
    expect(LIBRARY_COPY.problem.join(' ').length).toBeLessThanOrEqual(80)
    expect(LIBRARY_COPY.answer.length).toBeLessThanOrEqual(40)
    // the problem's last clause sets up the answer: not one ... or one
    expect(LIBRARY_COPY.problem[1].startsWith('Not one')).toBe(true)
    expect(LIBRARY_COPY.answer.startsWith('Or one')).toBe(true)
  })

  it('count the library it shows, and say where its number comes from', () => {
    const posters = libraryPosters()
    expect(posters.length).toBe(LIBRARY_SEEDS.length)
    // each poster its own
    expect(new Set(posters.map((p) => JSON.stringify(p.panels.map((x) => [x.x, x.y])))).size).toBe(posters.length)
    // the line's number is the count's last
    expect(LIBRARY_COPY.problem[0]).toContain(`over ${LIBRARY_FIGURES.toLocaleString('en-GB')}`)
    expect(LIBRARY_COPY.source).toBe('Amelyn Ng, ‘7D Vision’, e-flux Architecture, 2020.')
  })
})

describe('the drawings and the poses solved for them', () => {
  it('has the five drawings, in the order the figure takes them', () => {
    expect(data.scenes.map((s) => s.id)).toEqual([...SCENES])
    for (const s of data.scenes) {
      expect(s.lines.length + s.cut.length).toBeGreaterThan(0)
      expect(pathOf(s.lines)).toMatch(/^M/)
    }
  })

  for (const s of data.scenes) {
    it(`poses the figure to the ${s.id} within its joints' limits`, () => {
      expect(outOfLimits(s.figure.spec, 0.05)).toEqual([])
      expect(s.figure.cost).toBeLessThan(0.25)
    })
  }

  const e = (id: string, k: string) => data.scenes.find((s) => s.id === id)!.figure.effs[k]
  const near = (v: number, to: number, tol: number) => expect(Math.abs(v - to)).toBeLessThanOrEqual(tol)

  it('sits on the third tread with its feet on the stair', () => {
    const t = data.stair.tread
    near(e('stair', 'miny:pelvis')[1], t[2].y, 0.03)
    for (const f of ['heelL', 'heelR', 'toeL', 'toeR']) {
      const [x, y] = e('stair', f)
      // on a tread, or on the floor before the first
      const on = t.some((tr) => x >= tr.x[0] - 0.03 && x <= tr.x[1] + 0.03 && Math.abs(y - tr.y) < 0.03) || Math.abs(y) < 0.03
      expect(on).toBe(true)
    }
  })

  it('sits on the bench and on the chair at the desk, forearms on its top', () => {
    near(e('bench', 'miny:pelvis')[1], data.bench.seat, 0.03)
    const pelvis = e('desk', 'miny:pelvis')
    near(pelvis[1], data.desk.chair, 0.03)
    expect(pelvis[0] >= data.desk.cx0 && pelvis[0] <= data.desk.cx1).toBe(true)
    near(e('desk', 'miny:forearmL')[1], data.desk.top, 0.04)
    for (const f of ['heelL', 'heelR', 'toeL', 'toeR']) near(e('desk', f)[1], 0, 0.03)
  })

  it('stands at the rail with its hands on it, and walks under the door head', () => {
    for (const h of ['handL', 'handR']) {
      near(e('rail', h)[0], data.rail.x, 0.09)
      near(e('rail', h)[1], data.rail.top, 0.08)
    }
    for (const f of ['heelL', 'toeL']) near(e('rail', f)[1], 0, 0.03)
    expect(e('door', 'maxy:head')[1]).toBeLessThan(data.door.head)
  })
})

import { CRIT, TOOLS, US, isAim, val, type Axes, type Tool } from './data'

/** Where it stands' chart, laid out: the plane, its axes and corner names, the dots nudged apart and the names placed
 *  beside them. Pure (text is measured by the caller's `measure`), so the tests can lay out every pair. Ported from
 *  the positioning prototype (v1-plane.html); the names try more spots and, on a crowded pair, a slightly smaller
 *  size. */

/** px wide of `text` set in `family` at `px` and `weight`, without letter-spacing */
export type Measure = (text: string, px: number, family: 'sans' | 'mono', weight: number) => number

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface Dot {
  id: string
  x: number
  y: number
  r: number
}

interface Node extends Dot {
  tx: number
  ty: number
  fixed: boolean
}

export interface Label extends Box {
  id: string
  text: string
  /** placed on the second pass, across the upright axis (drawn with a paper halo) */
  cross: boolean
}

interface Item {
  id: string
  text: string
  /** the product: its name, bold and larger beside the only marigold dot, may sit nearer another dot than its own */
  us: boolean
  x: number
  y: number
  r: number
  w: number
  onAxis: boolean
  n: number
}

export interface TextBlock {
  lines: string[]
  x: number
  /** the first line's baseline */
  y: number
  lh: number
  size: number
  anchor: 'start' | 'middle' | 'end'
}

export interface Layout {
  W: number
  H: number
  phone: boolean
  top: number
  bot: number
  cx: number
  cy: number
  arrows: string[]
  axisEnds: TextBlock[]
  /** in tab order */
  dots: (Dot & { hollow: boolean })[]
  labels: Label[]
  /** the names' size (Figurant's is 1.5 px larger) */
  fl: number
}

/** The tab order of a list of tools: left to right, top to bottom, on the drawing and people pair, whichever pair is
 *  shown. */
export const orderOf = (tools: readonly Tool[]): readonly Tool[] =>
  tools.slice().sort((a, b) => val(a, 'plan') - val(b, 'plan') || val(b, 'people') - val(a, 'people'))

export const ORDER: readonly Tool[] = orderOf(TOOLS)

export const PHONE_W = 560

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
export const hit = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
const circleHit = (c: Dot, r: number, b: Box) => {
  const nx = clamp(c.x, b.x, b.x + b.w)
  const ny = clamp(c.y, b.y, b.y + b.h)
  return (c.x - nx) ** 2 + (c.y - ny) ** 2 < r * r
}

/** Two lines for a phone: break at the space nearest the middle. */
export const split2 = (s: string): string[] => {
  if (s.length <= 10 || !s.includes(' ')) return [s]
  let best = -1
  for (let i = 0; i < s.length; i++)
    if (s[i] === ' ' && (best < 0 || Math.abs(i - s.length / 2) < Math.abs(best - s.length / 2))) best = i
  return [s.slice(0, best), s.slice(best + 1)]
}

/** The chart's frame at a width: its height, the bands for the up and down axis ends, and the readings' span. */
export function geom(W: number) {
  const phone = W < PHONE_W
  const H = Math.round(W >= 900 ? Math.min(540, W * 0.52) : W >= PHONE_W ? W * 0.72 : W * 1.9)
  const band = phone ? 22 : 26 // room above and below for the up / down axis ends
  const px = phone ? 20 : 44
  const py = phone ? 50 : 44 // keeps readings 0 and 10 inside the frame, clear of the corner names
  return { W, H, phone, top: band, bot: H - band, x0: px, x1: W - px, y0: band + py, y1: H - band - py, cx: W / 2, cy: H / 2 }
}

/** Spread dots that would sit on each other, each kept as near its reading as the others allow. */
export function relax(nodes: Node[], bounds: { x0: number; y0: number; x1: number; y1: number }, obstacles: Box[], gap: number) {
  for (let it = 0; it < 240; it++) {
    const spring = it < 200 ? 0.05 : 0
    for (const n of nodes)
      if (!n.fixed) {
        n.x += (n.tx - n.x) * spring
        n.y += (n.ty - n.y) * spring
      }
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i]
        const b = nodes[j]
        let dx = b.x - a.x
        let dy = b.y - a.y
        let d = Math.hypot(dx, dy)
        const min = a.r + b.r + gap
        if (d >= min) continue
        if (d < 1e-6) {
          const ang = (((i * 47 + j * 113) % 360) * Math.PI) / 180
          dx = Math.cos(ang)
          dy = Math.sin(ang)
          d = 1
        }
        const push = (min - d) / d
        const wa = a.fixed ? 0 : b.fixed ? 1 : 0.5
        const wb = b.fixed ? 0 : a.fixed ? 1 : 0.5
        a.x -= dx * push * wa
        a.y -= dy * push * wa
        b.x += dx * push * wb
        b.y += dy * push * wb
      }
    }
    // every dot, Figurant too, steps just clear of the printed names; other dots give way to Figurant
    for (const n of nodes) {
      for (const o of obstacles) {
        const e = { x: o.x - n.r - gap, y: o.y - n.r - gap, w: o.w + 2 * (n.r + gap), h: o.h + 2 * (n.r + gap) }
        if (n.x > e.x && n.x < e.x + e.w && n.y > e.y && n.y < e.y + e.h) {
          const moves = (
            [
              [e.x - n.x, 0],
              [e.x + e.w - n.x, 0],
              [0, e.y - n.y],
              [0, e.y + e.h - n.y],
            ] as [number, number][]
          ).filter(([mx, my]) => {
            const X = n.x + mx
            const Y = n.y + my
            return X >= bounds.x0 + n.r && X <= bounds.x1 - n.r && Y >= bounds.y0 + n.r && Y <= bounds.y1 - n.r
          })
          moves.sort((p, q) => Math.hypot(...p) - Math.hypot(...q))
          if (moves.length) {
            n.x += moves[0][0]
            n.y += moves[0][1]
          }
        }
      }
      n.x = clamp(n.x, bounds.x0 + n.r, bounds.x1 - n.r)
      n.y = clamp(n.y, bounds.y0 + n.r, bounds.y1 - n.r)
    }
  }
}

interface LabelOpts {
  bounds: { x0: number; y0: number; x1: number; y1: number }
  dots: Dot[]
  /** printed text and the arrowheads: no name may touch them */
  boxes: Box[]
  /** the across axis, then the upright one */
  axes: Box[]
  /** a name's line height */
  h: number
}

/** The spots tried for a name, nearest first: right, left, above, below, the four corners, then above and below
 *  slid along (the prototype's twelve); then, added for the site, right and left half a line and more up or down,
 *  above and below slid further, and right and left a little further out. */
function candidates(x: number, y: number, r: number, w: number, h: number): [number, number][] {
  const g = r + 5
  const v = r + 2
  return [
    [x + g, y - h / 2],
    [x - g - w, y - h / 2],
    [x - w / 2, y - v - h],
    [x - w / 2, y + v],
    [x + r + 1, y - r - h + 2],
    [x + r + 1, y + r - 2],
    [x - r - 1 - w, y - r - h + 2],
    [x - r - 1 - w, y + r - 2],
    [x - w * 0.15, y - v - h],
    [x - w * 0.85, y - v - h],
    [x - w * 0.15, y + v],
    [x - w * 0.85, y + v],
    [x + g, y - h * 0.95],
    [x + g, y - h * 0.05],
    [x - g - w, y - h * 0.95],
    [x - g - w, y - h * 0.05],
    [x - w * 0.3, y - v - h],
    [x - w * 0.7, y - v - h],
    [x - w * 0.3, y + v],
    [x - w * 0.7, y + v],
    [x + g + 4, y - h / 2],
    [x - g - 4 - w, y - h / 2],
    [x + g, y - h * 1.3],
    [x + g, y + h * 0.3],
    [x - g - w, y - h * 1.3],
    [x - g - w, y + h * 0.3],
    [x + g + 10, y - h / 2],
    [x - g - 10 - w, y - h / 2],
  ]
}

/** Name each dot where its name touches no dot, name or label and sits nearer its own dot than any other (the
 *  product's excepted); names
 *  first stay clear of the axes, then any left over may cross the upright axis (and run along the other only from a
 *  dot that sits on it). A name that cannot fit is left out. */
export function placeLabels(items: Item[], { bounds, dots, boxes, axes, h }: LabelOpts): Label[] {
  const taken = boxes.slice()
  const out: Label[] = []
  const gap = (b: Box, d: Dot) =>
    Math.hypot(Math.max(b.x - d.x, 0, d.x - b.x - b.w), Math.max(b.y - d.y, 0, d.y - b.y - b.h))
  const put = (it: Item, cross: boolean) => {
    const { x, y, r, w } = it
    let c = candidates(x, y, r, w, h)
    // the product's name may stand further off, out of a crowd round its dot
    if (it.us)
      for (const k of [10, 18, 28])
        c.push([x + r + k, y - h / 2], [x - r - k - w, y - h / 2], [x - w / 2, y - r - k - h], [x - w / 2, y + r + k])
    if (cross && it.onAxis) c = c.slice(2).concat(c.slice(0, 2)) // a dot on the axis: above or below before along it
    for (const [lx, ly] of c) {
      const b = { x: lx, y: ly, w, h }
      if (lx < bounds.x0 || ly < bounds.y0 || lx + w > bounds.x1 || ly + h > bounds.y1) continue
      if (taken.some((o) => hit(b, o)) || axes.some((o, i) => (!cross || (i === 0 && !it.onAxis)) && hit(b, o))) continue
      if (dots.some((d) => circleHit(d, d.r + 2, b))) continue
      const own = gap(b, it)
      if (!it.us && dots.some((d) => d.id !== it.id && gap(b, d) < own + (cross && it.onAxis ? 1 : 5))) continue
      taken.push({ x: lx - 5, y: ly, w: w + 10, h }) // a little air between two names on one line
      out.push({ id: it.id, text: it.text, x: lx, y: ly, w, h, cross })
      return true
    }
    return false
  }
  for (const it of items.filter((it) => !put(it, false))) put(it, true)
  return out
}

/** Try the names in several orders (the crowded first, then shuffled, Figurant always first); keep the fullest. */
export function bestLabels(items: Item[], o: LabelOpts): Label[] {
  let seed = 7
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let best: { res: Label[]; score: number } | null = null
  for (let k = 0; k < 60; k++) {
    let its = items
    if (k) {
      its = items.slice(1)
      for (let i = its.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1))
        ;[its[i], its[j]] = [its[j], its[i]]
      }
      its.unshift(items[0])
    }
    const res = placeLabels(its, o)
    const score = res.length * 100 - res.filter((l) => l.cross).length
    if (!best || score > best.score) best = { res, score }
    if (score === items.length * 100) break
  }
  return best!.res
}

/** A reading (0 to 10) to the chart's px at width W, and back: across on x, up on y. */
export function scales(W: number) {
  const G = geom(W)
  return {
    sx: (v: number) => G.x0 + (v / 10) * (G.x1 - G.x0),
    sy: (v: number) => G.y1 - (v / 10) * (G.y1 - G.y0),
    vx: (x: number) => ((x - G.x0) / (G.x1 - G.x0)) * 10,
    vy: (y: number) => ((G.y1 - y) / (G.y1 - G.y0)) * 10,
    /** the plot area: readings 0 to 10 on both axes */
    box: { x0: G.x0, y0: G.y0, x1: G.x1, y1: G.y1 },
  }
}

/** The whole chart at width W for a pair of axes (the tools default to the data's; the editor passes its own). */
export function layoutChart(W: number, ax: Axes, measure: Measure, tools: readonly Tool[] = TOOLS): Layout {
  const G = geom(W)
  const { H, phone, cx, cy, top, bot } = G
  const X = CRIT[ax.x]
  const Y = CRIT[ax.y]
  const { sx, sy } = scales(W)
  const order = tools === TOOLS ? ORDER : orderOf(tools)
  const boxes: Box[] = []

  // two axes crossing in the middle, arrows at both ends
  const a = 7
  const b = 4.2
  const arrows = [
    `M0 ${cy}l${a} ${-b}v${2 * b}Z`,
    `M${W} ${cy}l${-a} ${-b}v${2 * b}Z`,
    `M${cx} ${top}l${-b} ${a}h${2 * b}Z`,
    `M${cx} ${bot}l${-b} ${-a}h${2 * b}Z`,
  ]
  const axisBoxes = [
    { x: 0, y: cy - 2, w: W, h: 4 },
    { x: cx - 2, y: top, w: 4, h: bot - top },
  ]
  boxes.push(
    { x: 0, y: cy - 7, w: 14, h: 14 },
    { x: W - 14, y: cy - 7, w: 14, h: 14 },
    { x: cx - 7, y: top, w: 14, h: 14 },
    { x: cx - 7, y: bot - 14, w: 14, h: 14 },
  )
  const caps = (s: string, px: number, track: number) => measure(s.toUpperCase(), px, 'mono', 400) + s.length * px * track

  // axis ends
  const fa = phone ? 10 : 11
  const axisEnds: TextBlock[] = []
  const end = (lines: string[], x: number, y: number, anchor: TextBlock['anchor']) => {
    const lh = Math.round(fa * 1.3)
    const w = Math.max(...lines.map((ln) => caps(ln, fa, 0.06)))
    axisEnds.push({ lines, x, y: y - (lines.length - 1) * lh, lh, size: fa, anchor })
    const bx = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x
    boxes.push({ x: bx - 3, y: y - fa - (lines.length - 1) * lh, w: w + 6, h: fa + 4 + (lines.length - 1) * lh })
  }
  end(phone ? split2(X.lo) : [X.lo], 10, cy - 9, 'start')
  end(phone ? split2(X.hi) : [X.hi], W - 10, cy - 9, 'end')
  end([Y.hi], cx, top - 9, 'middle')
  end([Y.lo], cx, bot + fa + 7, 'middle')

  // dots, nudged apart only where they would touch
  const rd = phone ? 4.5 : 5.5
  const ru = phone ? 7.5 : 8
  const nodes: Node[] = order.map((t) => {
    const us = t.id === US
    const tx = sx(val(t, ax.x))
    const ty = sy(val(t, ax.y))
    return { id: t.id, tx, ty, x: tx, y: ty, r: (us ? ru : rd) + 1, fixed: us }
  })
  relax(nodes, { x0: 4, y0: top + 4, x1: W - 4, y1: bot - 4 }, boxes, phone ? 2 : 3)
  const dots = nodes.map((n, i) => {
    const t = order[i]
    return { id: n.id, x: n.x, y: n.y, r: n.r - 1, hollow: isAim(t, ax.x) || isAim(t, ax.y) }
  })

  // names: Figurant first, then the most crowded dots, so the hard ones choose first; a crowded pair takes a slightly
  // smaller size (down 1.5 px wide, 1 px on a phone) only if that names more
  const base = phone ? 10.5 : 12
  let best: { labels: Label[]; fl: number } | null = null
  for (const fl of (phone ? [0, 0.5, 1] : [0, 0.5, 1, 1.5]).map((d) => base - d)) {
    const h = Math.ceil(fl * 1.3)
    const near = (p: Dot) => dots.filter((q) => Math.hypot(q.x - p.x, q.y - p.y) < fl * 6).length
    const items: Item[] = dots
      .map((p, i) => {
        const t = order[i]
        const us = t.id === US
        const text = phone ? t.short : t.label
        const w = measure(text, us ? fl + 1.5 : fl, 'sans', us ? 600 : 400) + 2
        return { id: t.id, text, us, x: p.x, y: p.y, r: p.r, onAxis: Math.abs(p.y - cy) < p.r, w, n: us ? 1e9 : near(p) }
      })
      .sort((p, q) => q.n - p.n || q.w - p.w)
    const labels = bestLabels(items, { bounds: { x0: 2, y0: top + 2, x1: W - 2, y1: bot - 2 }, dots, boxes, axes: axisBoxes, h })
    if (!best || labels.length > best.labels.length) best = { labels, fl }
    if (labels.length === items.length) break
  }

  return { W, H, phone, top, bot, cx, cy, arrows, axisEnds, dots, labels: best!.labels, fl: best!.fl }
}

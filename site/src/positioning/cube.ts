import { CRIT, TOOLS, isAim, val, type Axes3, type Quads } from './data'
import { ORDER, geom, hit, placeDots, quadNames, split2, type Box, type Dot, type Geom, type Label, type Measure, type TextBlock } from './layout'

/** Where it stands as a cube: skill needed across, control up and a third criterion in depth, turned by the reader.
 *  Pure, like layout.ts: an orthographic projection (yaw, then pitch), the box fitted to the plane's frame, its edges,
 *  mid-planes and axis words, and, at rest, the dots and names placed by the plane's own placeDots. Head-on (yaw and
 *  pitch 0) the projection lands every reading on the plane's numbers to the last digit, so the cube opens as the
 *  plane does, with the same names. */

/** The view, in degrees: yaw turns the box about the upright axis (positive brings the left face round), pitch tips it
 *  (positive shows the top). */
export interface View {
  yaw: number
  pitch: number
}

export type Vec3 = readonly [number, number, number]

export const HEAD_ON: View = { yaw: 0, pitch: 0 }
/** pitch stops here either way, so up stays up */
export const PITCH_MAX = 60
/** within this many degrees of head-on the view counts as head-on: corner names show, and a turn that ends here
 *  settles on head-on */
export const NEAR_DEG = 4

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const smooth = (v: number, a: number, b: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** yaw in (-180, 180] */
export function wrapYaw(yaw: number): number {
  const r = ((((yaw + 180) % 360) + 360) % 360) - 180
  return r === -180 ? 180 : r
}

/** A view with its pitch kept within ±PITCH_MAX; yaw turns freely. */
export const clampView = (v: View): View => ({ yaw: v.yaw, pitch: clamp(v.pitch, -PITCH_MAX, PITCH_MAX) })

export const nearHeadOn = (v: View, deg = NEAR_DEG) => Math.abs(wrapYaw(v.yaw)) < deg && Math.abs(v.pitch) < deg

/** A point turned to the view: x right, y up, the third value toward the viewer (its depth). */
export function turn([x, y, z]: Vec3, v: View): Vec3 {
  const a = (v.yaw * Math.PI) / 180
  const b = (v.pitch * Math.PI) / 180
  const ca = Math.cos(a)
  const sa = Math.sin(a)
  const cb = Math.cos(b)
  const sb = Math.sin(b)
  const x1 = x * ca + z * sa
  const z1 = -x * sa + z * ca
  return [x1, y * cb - z1 * sb, y * sb + z1 * cb]
}

/** The box at a width: the plane's frame (geom), the box's half sizes in px (head-on it fills the plane, edge to edge
 *  as the plane's axes run) and the readings' half span inside it. Its depth is the shorter of its width and height. */
export function cubeOf(W: number) {
  const G = geom(W)
  const bx = G.cx - 2
  const by = G.cy - G.top
  const hx = (G.x1 - G.x0) / 2
  const hy = (G.y1 - G.y0) / 2
  const bz = Math.min(bx, by)
  const hz = bz - (bx - hx + (by - hy)) / 2
  return { G, bx, by, bz, hx, hy, hz }
}
export type Cube = ReturnType<typeof cubeOf>

/** Three readings, 0 to 10, as a point in the box (its centre at 0). */
export const toBox = (c: Cube, vx: number, vy: number, vz: number): Vec3 => [
  (vx / 10 - 0.5) * (2 * c.hx),
  (vy / 10 - 0.5) * (2 * c.hy),
  (vz / 10 - 0.5) * (2 * c.hz),
]

const CORNERS = (c: Cube): Vec3[] =>
  [-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [-1, 1].map((k) => [i * c.bx, j * c.by, k * c.bz] as Vec3)))

/** The scale that keeps the turned box inside the plane's frame: 1 head-on, smaller as it turns. */
export function fitScale(c: Cube, v: View): number {
  let mx = 0
  let my = 0
  for (const p of CORNERS(c)) {
    const [x, y] = turn(p, v)
    mx = Math.max(mx, Math.abs(x))
    my = Math.max(my, Math.abs(y))
  }
  return Math.min(1, c.bx / mx, c.by / my)
}

/** A projected point: x right and y down on the page, and its nearness, 0 at the box's far reach and 1 at its near. */
export interface Proj {
  x: number
  y: number
  t: number
}

/** The projection for one view: box point -> page point. */
export function projector(c: Cube, v: View) {
  const s = fitScale(c, v)
  let dm = 0
  for (const p of CORNERS(c)) dm = Math.max(dm, Math.abs(turn(p, v)[2]))
  const at = (p: Vec3): Proj => {
    const [x, y, d] = turn(p, v)
    return { x: c.G.cx + s * x, y: c.G.cy - s * y, t: (d / dm + 1) / 2 }
  }
  return { s, at }
}

export interface Seg {
  x1: number
  y1: number
  x2: number
  y2: number
  /** the segment's middle's nearness */
  t: number
  /** an edge of the box, a mid-plane's line round its faces, or an axis through its centre */
  kind: 'edge' | 'mid' | 'axis'
}

/** The wireframe: 12 edges, the three mid-planes' 12 lines round the faces (the 2 x 2 x 2 cells), the 3 axes. */
export function cubeLines(c: Cube, at: (p: Vec3) => Proj): Seg[] {
  const out: Seg[] = []
  const B = [c.bx, c.by, c.bz]
  const seg = (a: number[], b: number[], kind: Seg['kind']) => {
    const p = at(a as unknown as Vec3)
    const q = at(b as unknown as Vec3)
    const m = at(a.map((v, i) => (v + b[i]) / 2) as unknown as Vec3)
    out.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, t: m.t, kind })
  }
  for (let ax = 0; ax < 3; ax++) {
    const o1 = (ax + 1) % 3
    const o2 = (ax + 2) % 3
    for (const [m1, m2, kind] of [
      [-1, -1, 'edge'],
      [-1, 1, 'edge'],
      [1, -1, 'edge'],
      [1, 1, 'edge'],
      [0, -1, 'mid'],
      [0, 1, 'mid'],
      [-1, 0, 'mid'],
      [1, 0, 'mid'],
      [0, 0, 'axis'],
    ] as const) {
      const a = [0, 0, 0]
      const b = [0, 0, 0]
      a[ax] = -B[ax]
      b[ax] = B[ax]
      a[o1] = b[o1] = m1 * B[o1]
      a[o2] = b[o2] = m2 * B[o2]
      seg(a, b, kind)
    }
  }
  return out
}

/** An axis's end word: which axis and end, and how visible (it fades as its axis turns toward the viewer, and a word
 *  with no room is left out). */
export interface Word extends TextBlock {
  axis: 'x' | 'y' | 'z'
  end: 'lo' | 'hi'
  op: number
}

export interface Frame {
  c: Cube
  G: Geom
  view: View
  s: number
  lines: Seg[]
  /** the corner of the middle plane where both fixed axes are high, washed */
  wash: string
  words: Word[]
  /** corner names: shown only head-on */
  quads: (TextBlock & { corner: keyof Quads })[]
  headOn: boolean
  /** printed text and the axes' ends, which dots step clear of and names avoid */
  boxes: Box[]
  /** the plane's two axes, head-on, which names first stay clear of */
  axisBoxes: Box[]
  /** every tool's reading projected, in ORDER */
  points: (Proj & { id: string })[]
  /** a reading on one of the three axes is an aim */
  aim: boolean
}

/** Everything but the dots' nudging and the names: cheap enough to run on every frame of a turn. */
export function cubeFrame(W: number, ax: Axes3, view: View, measure: Measure): Frame {
  const c = cubeOf(W)
  const { G } = c
  const { phone, cx, cy, top, bot, H } = G
  const { s, at } = projector(c, view)
  const headOn = nearHeadOn(view)
  const caps = (str: string, px: number, track: number) => measure(str.toUpperCase(), px, 'mono', 400) + str.length * px * track

  // the axes' screen directions, and how long a unit of each still looks
  const dir = (u: Vec3) => {
    const [x, y] = turn(u, view)
    const len = Math.hypot(x, y)
    return { ux: len ? x / len : 0, uy: len ? y / len : 0, len }
  }
  const D = { x: dir([1, 0, 0]), y: dir([0, 1, 0]), z: dir([0, 0, 1]) }
  /** of the candidates, the one furthest out along an axis's end */
  const outermost = (cands: Vec3[], d: { ux: number; uy: number }, e: number) => {
    let best = at(cands[0])
    let score = e * ((best.x - cx) * d.ux + (cy - best.y) * d.uy)
    for (const p of cands.slice(1)) {
      const q = at(p)
      const sc = e * ((q.x - cx) * d.ux + (cy - q.y) * d.uy)
      if (sc > score + 0.5) {
        best = q
        score = sc
      }
    }
    return best
  }

  const fa = phone ? 10 : 11
  const lh = Math.round(fa * 1.3)
  const boxes: Box[] = []
  const placed: Box[] = []
  const words: Word[] = []
  const marks: Box[] = []
  const blockBox = (lines: string[], x: number, y: number, anchor: TextBlock['anchor']): Box => {
    const w = Math.max(...lines.map((ln) => caps(ln, fa, 0.06)))
    const bx = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x
    return { x: bx - 3, y: y - fa - (lines.length - 1) * lh, w: w + 6, h: fa + 4 + (lines.length - 1) * lh }
  }
  /** a word at its baseline (the last line's); kept if it clashes with no word before it */
  const add = (axis: Word['axis'], end: Word['end'], lines: string[], x: number, y: number, anchor: TextBlock['anchor'], op: number) => {
    const b = blockBox(lines, x, y, anchor)
    const room = b.x >= 0 && b.x + b.w <= G.W && b.y >= 0 && b.y + b.h <= H && !placed.some((o) => hit(b, o))
    const shown = room ? op : 0
    words.push({ axis, end, lines, x, y: y - (lines.length - 1) * lh, lh, size: fa, anchor, op: shown })
    if (shown > 0.3) placed.push(b)
    return shown > 0.3 ? b : null
  }

  // up: at the middle of the top (bottom) edge furthest up (down), above (below) it
  const Yc = CRIT[ax.y]
  const Xc = CRIT[ax.x]
  const Zc = CRIT[ax.z]
  const yWords: [Word['end'], number, string][] = [
    ['hi', 1, Yc.hi],
    ['lo', -1, Yc.lo],
  ]
  const xWords: [Word['end'], number, string][] = [
    ['lo', -1, Xc.lo],
    ['hi', 1, Xc.hi],
  ]
  // across: at the middle of the side edge furthest out, inside it and just above the middle
  const xs = xWords.map(([end, e, text]) => {
    const a = outermost([[e * c.bx, 0, -c.bz], [e * c.bx, 0, c.bz]], D.x, e)
    return { end, e, text, a }
  })
  const ys = yWords.map(([end, e, text]) => {
    const a = outermost([[0, e * c.by, -c.bz], [0, e * c.by, c.bz]], D.y, e)
    return { end, e, text, a }
  })
  const opX = smooth(D.x.len, 0.3, 0.55)
  const opY = smooth(D.y.len, 0.3, 0.55)
  // the axes' ends, marked as the plane marks its arrowheads: left, right, top, bottom
  for (const { a } of xs.slice().sort((p, q) => p.a.x - q.a.x)) if (opX > 0.3) marks.push({ x: a.x < cx ? a.x - 2 : a.x - 12, y: a.y - 7, w: 14, h: 14 })
  for (const { a } of ys.slice().sort((p, q) => p.a.y - q.a.y)) if (opY > 0.3) marks.push({ x: a.x - 7, y: a.y < cy ? a.y : a.y - 14, w: 14, h: 14 })
  boxes.push(...marks)
  // in the plane's order: left and right, then top and bottom
  const wordBoxes: Box[] = []
  const xLeftFirst = xs.slice().sort((p, q) => p.a.x - q.a.x)
  for (const { end, text, a } of xLeftFirst) {
    const left = a.x < cx
    const b = add('x', end, phone ? split2(text) : [text], left ? a.x + 8 : a.x - 8, a.y - 9, left ? 'start' : 'end', opX)
    if (b) wordBoxes.push(b)
  }
  for (const { end, e, text, a } of ys) {
    const b = add('y', end, [text], a.x, e > 0 ? a.y - 9 : a.y + fa + 7, 'middle', opY)
    if (b) wordBoxes.push(b)
  }
  // keep the plane's order (x words, then y words, top first) for the boxes the dots step clear of
  boxes.push(...wordBoxes)

  // corner names, as the plane draws them, head-on only
  const fq = phone ? 9.5 : 10.5
  const lhq = Math.round(fq * 1.35)
  const Q = quadNames(ax, phone)
  const quads: Frame['quads'] = []
  for (const k of ['tl', 'tr', 'bl', 'br'] as const) {
    const right = k[1] === 'r'
    const bottom = k[0] === 'b'
    const lines = [...Q[k]]
    const x = right ? G.W - 10 : 10
    const y0 = bottom ? bot - 10 - (lines.length - 1) * lhq : top + 10 + fq
    const wmax = Math.max(...lines.map((ln) => caps(ln, fq, 0.07)))
    quads.push({ corner: k, lines, x, y: y0, lh: lhq, size: fq, anchor: right ? 'end' : 'start' })
    if (headOn) boxes.push({ x: (right ? x - wmax : x) - 3, y: y0 - fq - 2, w: wmax + 6, h: (lines.length - 1) * lhq + fq + 6 })
  }

  // depth: along the lowest edge that runs into the page, a word at each of its ends, where it finds room
  const opZ = smooth(D.z.len, 0.22, 0.45)
  let edge: { x: number; y: number; m: Proj; face: number } | null = null
  for (const ex of [-1, 1])
    for (const ey of [-1, 1]) {
      const m = at([ex * c.bx, ey * c.by, 0])
      const face = turn([ex, 0, 0], view)[2]
      if (!edge || m.y > edge.m.y + 0.5 || (Math.abs(m.y - edge.m.y) <= 0.5 && face > edge.face)) edge = { x: ex, y: ey, m, face }
    }
  const zEnds = (['lo', 'hi'] as const).map((end) => at([edge!.x * c.bx, edge!.y * c.by, (end === 'hi' ? 1 : -1) * c.bz]))
  for (const [i, end] of (['lo', 'hi'] as const).entries()) {
    const a = zEnds[i]
    const b = zEnds[1 - i]
    const text = end === 'hi' ? Zc.hi : Zc.lo
    const lines = phone ? split2(text) : [text]
    const n = lines.length
    const away: TextBlock['anchor'] = a.x <= b.x ? 'end' : 'start'
    const toward: TextBlock['anchor'] = away === 'end' ? 'start' : 'end'
    const ax0 = (anc: TextBlock['anchor']) => (anc === 'end' ? a.x + 6 : anc === 'start' ? a.x - 6 : a.x)
    const below = a.y + fa + 7 + (n - 1) * lh
    const above = a.y - 9
    const cands: [TextBlock['anchor'], number][] = [
      [away, below],
      ['middle', below],
      [away, above],
      ['middle', above],
      [toward, below],
      [toward, above],
    ]
    let done = false
    if (opZ > 0)
      for (const [anc, y] of cands) {
        // slid along to stay inside the frame
        let x = ax0(anc)
        const b0 = blockBox(lines, x, y, anc)
        x += Math.max(0, 2 - b0.x) - Math.max(0, b0.x + b0.w - (G.W - 2))
        const bb = blockBox(lines, x, y, anc)
        if (bb.x < 0 || bb.x + bb.w > G.W || bb.y < 0 || bb.y + bb.h > H || placed.some((o) => hit(bb, o))) continue
        add('z', end, lines, x, y, anc, opZ)
        if (opZ > 0.3) boxes.push(bb)
        done = true
        break
      }
    if (!done) words.push({ axis: 'z', end, lines, x: a.x, y: a.y, lh, size: fa, anchor: 'middle', op: 0 })
  }

  // the plane's two axes, for names to keep off at first (head-on only)
  const axisBoxes = headOn
    ? [
        { x: 0, y: cy - 2, w: G.W, h: 4 },
        { x: cx - 2, y: top, w: 4, h: bot - top },
      ]
    : []

  const q = [at([0, 0, 0]), at([c.bx, 0, 0]), at([c.bx, c.by, 0]), at([0, c.by, 0])]
  const wash = q.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')

  const points = ORDER.map((t) => ({ id: t.id, ...at(toBox(c, val(t, ax.x), val(t, ax.y), val(t, ax.z))) }))
  const aim = TOOLS.some((t) => isAim(t, ax.x) || isAim(t, ax.y) || isAim(t, ax.z))
  return { c, G, view, s, lines: cubeLines(c, at), wash, words, quads, headOn, boxes, axisBoxes, points, aim }
}

export interface CubeLayout extends Frame {
  /** in tab order; t is the reading's nearness */
  dots: (Dot & { hollow: boolean; t: number })[]
  labels: Label[]
  fl: number
}

/** The cube at rest: the frame, the dots nudged apart and the names placed, as the plane places them. */
export function layoutCube(W: number, ax: Axes3, view: View, measure: Measure): CubeLayout {
  const F = cubeFrame(W, ax, view, measure)
  const byId = new Map(F.points.map((p) => [p.id, p]))
  const P = placeDots(
    F.G,
    (t) => {
      const p = byId.get(t.id)!
      return [p.x, p.y]
    },
    F.boxes,
    F.axisBoxes,
    measure,
    (t) => isAim(t, ax.x) || isAim(t, ax.y) || isAim(t, ax.z),
  )
  return { ...F, dots: P.dots.map((d) => ({ ...d, t: byId.get(d.id)!.t })), labels: P.labels, fl: P.fl }
}

/** How much depth shows in a view: 0 head-on, 1 once a unit of depth looks half as long as one across. */
export function depthCue(v: View): number {
  const [x, y] = turn([0, 0, 1], v)
  return Math.min(1, Math.hypot(x, y) / 0.5)
}

/** Painter's order: the far first, so the near draw over them. */
export const byDepth = <T extends { t: number }>(pts: readonly T[]): T[] => pts.slice().sort((a, b) => a.t - b.t)

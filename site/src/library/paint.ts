import { BODIES, type Body } from '../three/body'
import { KP, writeKeypoints, type KeypointName } from '../three/keypoints'
import { applyPose, evalPose, POSES, pushPose, walkPose, type PoseSpec } from '../three/poses'
import { Rig } from '../three/rig'
import { ATLAS, CELLS, GROUND, STYLE, cellRect, renderSrc, rng, type Cell, type Ground, type PoseRef } from './cells'

/** Draws the library's atlas (cells.ts) once, on a 2D canvas: every cell a person drawn in one of the ways people are
 *  drawn into drawings, from the site's own mannequin posed in its own poses (the rig's keypoints, three/keypoints.ts,
 *  thickened into a body by fixed widths), and v1's renders for the photographic ones. Drawn a few cells at a time
 *  (`AtlasPainter.step`), so it can run in the page's idle moments without a long task. */

type P = [number, number]

/** a figure flattened: each keypoint on the sheet (m, y up), how near the viewer it is, and its body */
interface Flat {
  p: Record<KeypointName, P>
  /** m toward the viewer (elevation) */
  z: Record<KeypointName, number>
  body: Body
  /** stature's share of the canonical adult's: widths scale with it */
  s: number
  headH: number
  /** 0..1: how much the figure is seen side on (elevation) */
  side: number
  plan: boolean
  wheel: boolean
}

const KEYS = Object.keys(KP) as KeypointName[]
const rigs = new Map<string, Rig>()
const buf = new Float32Array(18 * 3)

function specOf(pose: PoseRef): PoseSpec {
  if (pose.kind === 'walk') return walkPose(pose.phase)
  if (pose.kind === 'push') return pushPose(pose.phase)
  return POSES[pose.name]
}

/** The cell's figure, posed and seen from its view. */
function flatten(c: Cell, plan: boolean): Flat {
  const body = BODIES[c.body]
  let rig = rigs.get(c.body)
  if (!rig) {
    rig = new Rig(body)
    rigs.set(c.body, rig)
  }
  const spec = specOf(c.body === 'wheelchair' && c.pose.kind !== 'push' ? { kind: 'pose', name: 'wheel' } : c.pose)
  rig.j.root.position.set(0, 0, 0)
  // plan figures face up the sheet (-z); elevation ones are turned from facing the viewer (+z)
  rig.j.root.rotation.set(0, ((plan ? 180 : c.view) * Math.PI) / 180, 0)
  applyPose(rig, evalPose(spec, rig))
  rig.update()
  writeKeypoints(rig, buf)
  const p = {} as Record<KeypointName, P>
  const z = {} as Record<KeypointName, number>
  KEYS.forEach((k, i) => {
    const x = buf[i * 3]
    const y = buf[i * 3 + 1]
    const w = buf[i * 3 + 2]
    p[k] = plan ? [x, -w] : [x, y]
    z[k] = plan ? y : w
  })
  return {
    p,
    z,
    body,
    s: body.stature / 1.676,
    headH: body.stature * body.head,
    side: Math.abs(Math.sin((c.view * Math.PI) / 180)),
    plan,
    wheel: c.body === 'wheelchair',
  }
}

// ---- a body from its keypoints -------------------------------------------------------------------------------------

interface Part {
  kind: 'limb' | 'torso' | 'head' | 'hand' | 'neck'
  /** which part of a dressed figure it is */
  cloth: 'skin' | 'top' | 'bottom' | 'shoe'
  pts: P[]
  /** m: its thickness (a limb) or radii (the head) */
  w: number
  depth: number
}

const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]]
const len = (a: P) => Math.hypot(a[0], a[1])

function parts(f: Flat, headScale = 1): Part[] {
  const { p, z, s } = f
  const g = f.body.girth
  const out: Part[] = []
  const limb = (a: KeypointName, b: KeypointName, w: number, cloth: Part['cloth']) =>
    out.push({ kind: 'limb', cloth, pts: [p[a], p[b]], w: w * s * g, depth: (z[a] + z[b]) / 2 })
  for (const side of ['L', 'R'] as const) {
    limb(`hip${side}`, `knee${side}`, 0.15, 'bottom')
    limb(`knee${side}`, `ankle${side}`, 0.105, 'bottom')
    limb(`heel${side}`, `toe${side}`, 0.075, 'shoe')
    limb(`shoulder${side}`, `elbow${side}`, 0.095, 'top')
    limb(`elbow${side}`, `wrist${side}`, 0.078, 'top')
    // the hand, a little past the wrist along the forearm
    const d = sub(p[`wrist${side}`], p[`elbow${side}`])
    const l = len(d) || 1
    const h: P = [p[`wrist${side}`][0] + (d[0] / l) * 0.055 * s, p[`wrist${side}`][1] + (d[1] / l) * 0.055 * s]
    out.push({ kind: 'hand', cloth: 'skin', pts: [p[`wrist${side}`], h], w: 0.07 * s, depth: z[`wrist${side}`] + 0.01 })
  }
  // the trunk: shoulders and hips padded, and a spine as deep as a chest, for a figure seen side on
  const hipM = mid(p.hipL, p.hipR)
  out.push({
    kind: 'torso',
    cloth: 'top',
    pts: [p.shoulderL, p.shoulderR, p.hipR, p.hipL, p.neck, hipM],
    w: 0.24 * s * g,
    depth: (z.shoulderL + z.shoulderR + z.hipL + z.hipR) / 4,
  })
  // the head: its middle a little below the eyes' height on the head's axis
  const hc: P = [p.head[0], p.head[1] - (f.plan ? 0 : 0.08 * f.headH)]
  out.push({ kind: 'neck', cloth: 'skin', pts: [p.neck, hc], w: 0.085 * s, depth: z.neck })
  out.push({ kind: 'head', cloth: 'skin', pts: [hc], w: f.headH * 0.44 * headScale, depth: z.head })
  return out
}

// ---- painting ----------------------------------------------------------------------------------------------------

interface Ink {
  line: string
  fill: string
  soft: string
  ground: string
}

const INK: Record<Ground, Ink> = {
  night: { line: '#dedcd6', fill: '#b9b7b1', soft: '#6f6d69', ground: GROUND.night },
  grey: { line: '#f2f0eb', fill: '#cfccc6', soft: '#8a8884', ground: GROUND.grey },
  paper: { line: '#19191b', fill: '#2b2b2e', soft: '#8d8a84', ground: GROUND.paper },
}

/** px a metre, and the sheet's origin in the cell, so the figure fits */
interface Fit {
  k: number
  ox: number
  oy: number
}

function fit(f: Flat, w: number, h: number): Fit {
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  for (const k of KEYS) {
    const [x, y] = f.p[k]
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  const m = 0.16 * f.s
  x0 -= m
  x1 += m
  y1 += f.plan ? m : 0.14 * f.s
  y0 -= f.plan ? m : 0.02
  if (f.wheel && !f.plan) {
    x0 = Math.min(x0, -0.45)
    x1 = Math.max(x1, 0.45)
    y0 = Math.min(y0, 0)
  }
  if (!f.plan) y0 = Math.min(y0, 0)
  const pad = 3
  const k = Math.min(f.plan ? 118 : 64, (w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0))
  const cx = (x0 + x1) / 2
  return f.plan ? { k, ox: w / 2 - cx * k, oy: h / 2 + ((y0 + y1) / 2) * k } : { k, ox: w / 2 - cx * k, oy: h - pad + y0 * k }
}

class Pen {
  readonly ctx: CanvasRenderingContext2D
  readonly t: Fit
  constructor(ctx: CanvasRenderingContext2D, t: Fit) {
    this.ctx = ctx
    this.t = t
  }
  x = (p: P) => this.t.ox + p[0] * this.t.k
  y = (p: P) => this.t.oy - p[1] * this.t.k
  m = (v: number) => v * this.t.k
  moveTo(p: P) {
    this.ctx.moveTo(this.x(p), this.y(p))
  }
  lineTo(p: P) {
    this.ctx.lineTo(this.x(p), this.y(p))
  }
}

/** The figure's whole silhouette, its parts thickened (grown by `grow` px all round: an outline's width, held as a
 *  line is on the atlas's smaller levels). */
function silhouette(pen: Pen, ps: Part[], color: string, grow = 0) {
  const c = pen.ctx
  if (grow > 0) grow = Math.max(grow, hold)
  c.save()
  c.fillStyle = color
  c.strokeStyle = color
  c.lineCap = 'round'
  c.lineJoin = 'round'
  for (const q of ps) shape(pen, q, grow, 'fill')
  c.restore()
}

/** one part, filled (with its thickness) or outlined */
function shape(pen: Pen, q: Part, grow: number, mode: 'fill' | 'outline') {
  const c = pen.ctx
  if (q.kind === 'head') {
    const [hc] = q.pts
    c.beginPath()
    c.ellipse(pen.x(hc), pen.y(hc), pen.m(q.w * 0.84) + grow, pen.m(q.w * 1.08) + grow, 0, 0, Math.PI * 2)
    if (mode === 'fill') c.fill()
    else c.stroke()
    return
  }
  if (q.kind === 'torso') {
    const [sl, sr, hr, hl, nk, hm] = q.pts
    if (mode === 'fill') {
      c.beginPath()
      pen.moveTo(sl)
      pen.lineTo(sr)
      pen.lineTo(hr)
      pen.lineTo(hl)
      c.closePath()
      c.lineWidth = pen.m(0.11) + grow * 2
      c.fill()
      c.stroke()
      c.beginPath()
      pen.moveTo(nk)
      pen.lineTo(hm)
      c.lineWidth = pen.m(q.w) + grow * 2
      c.stroke()
      // the hips, across
      c.beginPath()
      pen.moveTo(hl)
      pen.lineTo(hr)
      c.lineWidth = pen.m(q.w * 0.8) + grow * 2
      c.stroke()
    } else capsule(pen, [nk, hm], q.w + 0.04, grow)
    return
  }
  if (mode === 'fill') {
    c.beginPath()
    pen.moveTo(q.pts[0])
    pen.lineTo(q.pts[1])
    c.lineWidth = Math.max(1, pen.m(q.w) + grow * 2)
    c.stroke()
  } else capsule(pen, q.pts, q.w, grow)
}

/** a capsule's outline round a segment */
function capsule(pen: Pen, [a, b]: P[], w: number, grow: number) {
  const c = pen.ctx
  const ax = pen.x(a)
  const ay = pen.y(a)
  const bx = pen.x(b)
  const by = pen.y(b)
  const r = pen.m(w) / 2 + grow
  const ang = Math.atan2(by - ay, bx - ax)
  c.beginPath()
  c.arc(bx, by, r, ang - Math.PI / 2, ang + Math.PI / 2)
  c.arc(ax, ay, r, ang + Math.PI / 2, ang + (Math.PI * 3) / 2)
  c.closePath()
  c.stroke()
}

/** device px a cell's px: 1 on the atlas itself, a half, a quarter, an eighth on its smaller levels (AtlasPainter).
 *  Every size the painters use is in a cell's px; the scratch canvases are this many times as large and drawn into
 *  through a scale. */
let SCALE = 1

/** px of a level: the thinnest a line or an outline is drawn on the atlas's smaller levels, however small the level,
 *  so a figure seen small keeps its lines as a pen plotting it at that size would (2026-12-03: until then the levels
 *  were the GPU's average of the atlas, every line thinned to a faint grey, a crowd far off a smudge) */
const HOLD_PX = 1

/** cell px: the thinnest line on the level being drawn (HOLD_PX of its px); none on the atlas itself, drawn as
 *  designed. The patterns a style fills its figure with (hatch, dots) are not held: they go to their tone. */
let hold = 0

/** a cell's own canvas: its lines kept at least `hold` wide, however the painters set them */
const holding = new WeakSet<CanvasRenderingContext2D>()
function holdLines(c: CanvasRenderingContext2D) {
  if (holding.has(c)) return
  holding.add(c)
  const native = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'lineWidth')!
  Object.defineProperty(c, 'lineWidth', {
    configurable: true,
    get: () => native.get!.call(c),
    set: (v: number) => {
      native.set!.call(c, Math.max(v, hold))
    },
  })
}

/** scratch canvases, reused: 0 a cell being drawn (its lines held), 1 a layer of it, 2 its silhouette as a mask, 3 a
 *  small one. `w` and `h` are in a cell's px. */
const scratch: (HTMLCanvasElement | null)[] = [null, null, null, null]
function pad(w: number, h: number, which = 0): CanvasRenderingContext2D {
  let cv = scratch[which]
  if (!cv) {
    cv = document.createElement('canvas')
    scratch[which] = cv
    if (which === 0) holdLines(cv.getContext('2d')!)
  }
  const W = Math.ceil(w * SCALE)
  const H = Math.ceil(h * SCALE)
  if (cv.width !== W || cv.height !== H) {
    cv.width = W
    cv.height = H
  }
  const c = cv.getContext('2d')!
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
  c.clearRect(0, 0, W, H)
  c.setTransform(SCALE, 0, 0, SCALE, 0, 0)
  return c
}

/** a scratch canvas's size in a cell's px */
const sizeOf = (c: CanvasRenderingContext2D): [number, number] => [c.canvas.width / SCALE, c.canvas.height / SCALE]

const byDepth = (ps: Part[]) => [...ps].sort((a, b) => a.depth - b.depth)

/** the wheelchair under a seated wheelchair user, side on or face on */
function chair(pen: Pen, f: Flat, ink: string, fill?: string) {
  const c = pen.ctx
  c.save()
  c.strokeStyle = ink
  c.lineWidth = 1.3
  const hip = mid(f.p.hipL, f.p.hipR)
  if (f.side > 0.5) {
    const dir = Math.sign(f.p.toeL[0] - f.p.heelL[0]) || 1
    const wc: P = [hip[0] - dir * 0.05, 0.3]
    c.beginPath()
    c.arc(pen.x(wc), pen.y(wc), pen.m(0.3), 0, Math.PI * 2)
    if (fill) {
      c.fillStyle = fill
      c.fill()
    }
    c.stroke()
    c.beginPath()
    c.arc(pen.x(wc), pen.y(wc), pen.m(0.26), 0, Math.PI * 2)
    c.stroke()
    const caster: P = [hip[0] + dir * 0.36, 0.06]
    c.beginPath()
    c.arc(pen.x(caster), pen.y(caster), pen.m(0.06), 0, Math.PI * 2)
    c.stroke()
    c.beginPath()
    pen.moveTo([hip[0] - dir * 0.2, 0.92])
    pen.lineTo([hip[0] - dir * 0.2, 0.48])
    pen.lineTo([hip[0] + dir * 0.32, 0.48])
    pen.lineTo(caster)
    c.stroke()
  } else {
    for (const sx of [-0.33, 0.33]) {
      c.beginPath()
      c.rect(pen.x([hip[0] + sx - 0.02, 0]), pen.y([0, 0.6]), pen.m(0.04), pen.m(0.6))
      if (fill) {
        c.fillStyle = fill
        c.fill()
      }
      c.stroke()
    }
    c.beginPath()
    pen.moveTo([hip[0] - 0.3, 0.48])
    pen.lineTo([hip[0] + 0.3, 0.48])
    c.stroke()
  }
  c.restore()
}

type Painter = (pen: Pen, f: Flat, ink: Ink, r: () => number) => void

/** outline only: the silhouette grown, then hollowed */
function ring(c: CanvasRenderingContext2D, pen: Pen, ps: Part[], color: string, width: number) {
  const [w, h] = sizeOf(c)
  const m = pad(w, h, 1)
  const mp = new Pen(m, pen.t)
  silhouette(mp, ps, color, width)
  m.globalCompositeOperation = 'destination-out'
  silhouette(mp, ps, '#000', 0)
  m.globalCompositeOperation = 'source-over'
  c.drawImage(m.canvas, 0, 0, w, h)
}

/** fills the silhouette with a pattern drawn by `draw` */
function filled(c: CanvasRenderingContext2D, pen: Pen, ps: Part[], draw: (m: CanvasRenderingContext2D) => void) {
  const [w, h] = sizeOf(c)
  const mask = pad(w, h, 2)
  silhouette(new Pen(mask, pen.t), ps, '#000', 0)
  const m = pad(w, h, 1)
  draw(m)
  // one composite of the whole silhouette: drawn part by part, each part would clear the others
  m.globalCompositeOperation = 'destination-in'
  m.drawImage(mask.canvas, 0, 0, w, h)
  m.globalCompositeOperation = 'source-over'
  c.drawImage(m.canvas, 0, 0, w, h)
}

const CLOTHES = {
  top: ['#a9a6a0', '#76746f', '#d6d3cc', '#5b5a57', '#8f8c86'],
  bottom: ['#3b3b3e', '#64635f', '#2a2a2c', '#868480', '#4c4b48'],
}

function dressed(pen: Pen, f: Flat, r: () => number, opts: { outline?: string; gradient?: boolean; headScale?: number; face?: boolean } = {}) {
  const c = pen.ctx
  const ps = byDepth(parts(f, opts.headScale ?? 1))
  const top = CLOTHES.top[Math.floor(r() * CLOTHES.top.length)]
  const bottom = CLOTHES.bottom[Math.floor(r() * CLOTHES.bottom.length)]
  const skin = r() < 0.5 ? '#e9e2d8' : '#cdbfae'
  const skirt = f.body.type !== 'child' && r() < 0.25 && !f.plan
  if (opts.outline) silhouette(pen, ps, opts.outline, 1.6)
  if (f.wheel) chair(pen, f, opts.outline ?? '#1c1c1e', '#7a7874')
  for (const q of ps) {
    const col = q.cloth === 'skin' ? skin : q.cloth === 'top' ? top : q.cloth === 'shoe' ? '#1f1f21' : bottom
    let style: string | CanvasGradient = col
    if (opts.gradient) {
      const a = q.pts[0]
      const g = c.createLinearGradient(pen.x(a) - 8, pen.y(a) - 8, pen.x(a) + 10, pen.y(a) + 14)
      g.addColorStop(0, '#ffffff')
      g.addColorStop(0.35, col)
      g.addColorStop(1, '#202022')
      style = g
    }
    c.save()
    c.fillStyle = style
    c.strokeStyle = style
    c.lineCap = 'round'
    c.lineJoin = 'round'
    shape(pen, q, 0, 'fill')
    c.restore()
  }
  if (skirt) {
    const hipM = mid(f.p.hipL, f.p.hipR)
    const kneeM = mid(f.p.kneeL, f.p.kneeR)
    const half = 0.2 * f.s
    c.beginPath()
    pen.moveTo([hipM[0] - half * 0.8, hipM[1] + 0.06])
    pen.lineTo([hipM[0] + half * 0.8, hipM[1] + 0.06])
    pen.lineTo([kneeM[0] + half, kneeM[1] - 0.04])
    pen.lineTo([kneeM[0] - half, kneeM[1] - 0.04])
    c.closePath()
    c.fillStyle = bottom
    c.fill()
  }
  // hair: a cap over the head's top
  const head = ps.find((q) => q.kind === 'head')!
  const [hc] = head.pts
  c.beginPath()
  c.ellipse(pen.x(hc), pen.y(hc) - pen.m(head.w * 0.25), pen.m(head.w * 0.86), pen.m(head.w * 0.85), 0, Math.PI, Math.PI * 2)
  c.fillStyle = r() < 0.5 ? '#2c2a27' : '#6b655d'
  c.fill()
  if (opts.face && f.side < 0.7) {
    c.fillStyle = '#141414'
    for (const dx of [-0.32, 0.32]) {
      c.beginPath()
      c.arc(pen.x(hc) + pen.m(head.w * dx), pen.y(hc) + pen.m(head.w * 0.1), Math.max(1, pen.m(head.w * 0.1)), 0, Math.PI * 2)
      c.fill()
    }
    c.beginPath()
    c.strokeStyle = '#141414'
    c.lineWidth = 1
    c.arc(pen.x(hc), pen.y(hc) + pen.m(head.w * 0.3), pen.m(head.w * 0.35), 0.2 * Math.PI, 0.8 * Math.PI)
    c.stroke()
  }
}

const PAINT: Record<string, Painter> = {
  stick(pen, f, ink) {
    const c = pen.ctx
    const { p } = f
    c.strokeStyle = ink.line
    c.lineWidth = 1.7
    c.lineCap = 'round'
    c.lineJoin = 'round'
    const hipM = mid(p.hipL, p.hipR)
    const path = (...ks: (KeypointName | P)[]) => {
      c.beginPath()
      ks.forEach((k, i) => {
        const q = typeof k === 'string' ? p[k] : k
        if (i) pen.lineTo(q)
        else pen.moveTo(q)
      })
      c.stroke()
    }
    path('wristL', 'elbowL', 'shoulderL', 'shoulderR', 'elbowR', 'wristR')
    path('neck', hipM)
    path('ankleL', 'kneeL', 'hipL', 'hipR', 'kneeR', 'ankleR')
    path('heelL', 'toeL')
    path('heelR', 'toeR')
    if (f.wheel) chair(pen, f, ink.line)
    c.beginPath()
    c.arc(pen.x(p.head), pen.y(p.head) + pen.m(0.03), pen.m(f.headH * 0.42), 0, Math.PI * 2)
    c.stroke()
  },
  scribble(pen, f, ink, r) {
    const c = pen.ctx
    c.strokeStyle = ink.line
    c.lineCap = 'round'
    c.lineJoin = 'round'
    const ps = parts(f)
    const jit = () => (r() - 0.5) * 2.4
    for (let pass = 0; pass < 2; pass++) {
      c.lineWidth = pass ? 0.7 : 1.1
      for (const q of ps) {
        if (q.kind === 'head') {
          const [hc] = q.pts
          c.beginPath()
          c.ellipse(pen.x(hc) + jit(), pen.y(hc) + jit(), pen.m(q.w * 0.84) + jit(), pen.m(q.w * 1.05) + jit(), r(), 0, Math.PI * 2 * (0.9 + r() * 0.25))
          c.stroke()
          continue
        }
        const [a, b] = q.kind === 'torso' ? [q.pts[4], q.pts[5]] : q.pts
        const ax = pen.x(a)
        const ay = pen.y(a)
        const bx = pen.x(b)
        const by = pen.y(b)
        const l = Math.hypot(bx - ax, by - ay) || 1
        const nx = -(by - ay) / l
        const ny = (bx - ax) / l
        const hw = pen.m(q.kind === 'torso' ? q.w + 0.05 : q.w) / 2
        for (const sgn of [-1, 1]) {
          c.beginPath()
          c.moveTo(ax + nx * hw * sgn + jit(), ay + ny * hw * sgn + jit())
          c.quadraticCurveTo((ax + bx) / 2 + nx * hw * sgn * 1.15 + jit(), (ay + by) / 2 + ny * hw * sgn * 1.15 + jit(), bx + nx * hw * sgn + jit(), by + ny * hw * sgn + jit())
          c.stroke()
        }
      }
    }
    if (f.wheel) chair(pen, f, ink.line)
  },
  hatch(pen, f, ink) {
    const c = pen.ctx
    const ps = parts(f)
    if (f.wheel) chair(pen, f, ink.line)
    filled(c, pen, ps, (m) => {
      m.strokeStyle = ink.line
      m.lineWidth = 0.9
      const [W, H] = sizeOf(m)
      for (let d = -H; d < W + H; d += 3.2) {
        m.beginPath()
        m.moveTo(d, 0)
        m.lineTo(d - H, H)
        m.stroke()
      }
    })
    ring(c, pen, ps, ink.line, 1.2)
  },
  outline(pen, f, ink) {
    const ps = parts(f)
    if (f.wheel) chair(pen, f, ink.line)
    ring(pen.ctx, pen, ps, ink.line, 1.4)
  },
  dots(pen, f, ink, r) {
    const c = pen.ctx
    const ps = parts(f)
    if (f.wheel) chair(pen, f, ink.fill)
    filled(c, pen, ps, (m) => {
      m.fillStyle = ink.line
      const [W, H] = sizeOf(m)
      for (let y = 1; y < H; y += 2.6) {
        for (let x = 1 + ((y / 2.6) % 2) * 1.3; x < W; x += 2.6) {
          m.beginPath()
          m.arc(x + (r() - 0.5), y + (r() - 0.5), 0.55 + r() * 0.5, 0, Math.PI * 2)
          m.fill()
        }
      }
    })
  },
  blocky(pen, f, ink) {
    const c = pen.ctx
    const ps = byDepth(parts(f))
    if (f.wheel) chair(pen, f, ink.line, '#5c5b58')
    const tones = ['#d9d6cf', '#a19e98', '#6f6d69']
    for (const q of ps) {
      const tone = (i: number) => tones[(i + (q.depth > 0 ? 0 : 1)) % 3]
      if (q.kind === 'head') {
        const [hc] = q.pts
        const rr = pen.m(q.w * 0.95)
        c.beginPath()
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + Math.PI / 6
          c.lineTo(pen.x(hc) + Math.cos(a) * rr, pen.y(hc) + Math.sin(a) * rr * 1.1)
        }
        c.closePath()
        c.fillStyle = tone(0)
        c.fill()
        c.beginPath()
        c.moveTo(pen.x(hc), pen.y(hc))
        for (let i = 0; i < 3; i++) {
          const a = (i / 6) * Math.PI * 2 + Math.PI / 6
          c.lineTo(pen.x(hc) + Math.cos(a) * rr, pen.y(hc) + Math.sin(a) * rr * 1.1)
        }
        c.closePath()
        c.fillStyle = tone(1)
        c.fill()
        continue
      }
      const [a, b] = q.kind === 'torso' ? [q.pts[4], q.pts[5]] : q.pts
      const ax = pen.x(a)
      const ay = pen.y(a)
      const bx = pen.x(b)
      const by = pen.y(b)
      const l = Math.hypot(bx - ax, by - ay) || 1
      const nx = -(by - ay) / l
      const ny = (bx - ax) / l
      const hw = pen.m(q.kind === 'torso' ? Math.max(q.w, len(sub(q.pts[0], q.pts[1])) * 0.9) : q.w) / 2
      for (const half of [0, 1]) {
        c.beginPath()
        const s0 = half ? 0 : -hw
        const s1 = half ? hw : 0
        c.moveTo(ax + nx * s0, ay + ny * s0)
        c.lineTo(bx + nx * s0, by + ny * s0)
        c.lineTo(bx + nx * s1, by + ny * s1)
        c.lineTo(ax + nx * s1, ay + ny * s1)
        c.closePath()
        c.fillStyle = tone(half)
        c.fill()
      }
    }
  },
  poche(pen, f, ink) {
    if (f.wheel) chair(pen, f, ink.line, ink.line)
    silhouette(pen, parts(f), ink.line)
  },
  clip(pen, f, _ink, r) {
    dressed(pen, f, r)
  },
  gloss(pen, f, _ink, r) {
    const c = pen.ctx
    const ps = parts(f, 1.15)
    // a drop shadow, down and to the right
    c.save()
    c.globalAlpha = 0.55
    c.translate(4, 4)
    silhouette(pen, ps, '#000', 1)
    c.restore()
    dressed(pen, f, r, { outline: '#050505', gradient: true, headScale: 1.15 })
  },
  pixel(pen, f, _ink, r) {
    const c = pen.ctx
    const [W, H] = sizeOf(c)
    const n = 5
    const small = pad(Math.ceil(W / n), Math.ceil(H / n), 3)
    small.imageSmoothingEnabled = false
    const t = pen.t
    dressed(new Pen(small, { k: t.k / n, ox: t.ox / n, oy: t.oy / n }), f, r, { outline: '#111' })
    c.imageSmoothingEnabled = false
    c.drawImage(small.canvas, 0, 0, Math.ceil(W / n) * n, Math.ceil(H / n) * n)
    c.imageSmoothingEnabled = true
  },
  ghost(pen, f, _ink) {
    const c = pen.ctx
    const ps = parts(f)
    // a long shadow cast across the ground, then the figure in white
    const [W, H] = sizeOf(c)
    const m = pad(W, H, 1)
    const mp = new Pen(m, pen.t)
    silhouette(mp, ps, '#000', 0)
    c.save()
    c.globalAlpha = 0.4
    const base = pen.t.oy
    const k = SCALE
    c.setTransform(k, 0, -1.3 * k, 0.32 * k, 1.3 * base * k, (base - 0.32 * base) * k)
    c.drawImage(m.canvas, 0, 0, W, H)
    c.restore()
    if (f.wheel) chair(pen, f, '#f4f3ef', '#f4f3ef')
    silhouette(pen, ps, '#f7f6f2')
  },
  dashed(pen, f, ink) {
    const c = pen.ctx
    c.save()
    c.strokeStyle = ink.line
    c.lineWidth = 1
    c.setLineDash([3, 2])
    for (const q of parts(f)) shape(pen, q, 0, 'outline')
    if (f.wheel) chair(pen, f, ink.line)
    c.restore()
  },
  glass(pen, f, ink) {
    const c = pen.ctx
    const ps = parts(f)
    c.save()
    c.globalAlpha = 0.28
    silhouette(pen, ps, ink.line)
    c.restore()
    ring(c, pen, ps, ink.line, 1)
  },
  wire(pen, f, ink) {
    const c = pen.ctx
    c.save()
    c.strokeStyle = ink.line
    c.lineWidth = 0.7
    for (const q of parts(f)) {
      if (q.kind === 'head') {
        const [hc] = q.pts
        const rx = pen.m(q.w * 0.84)
        const ry = pen.m(q.w * 1.06)
        for (const k of [1, 0.55, 0.1]) {
          c.beginPath()
          c.ellipse(pen.x(hc), pen.y(hc), rx * k, ry, 0, 0, Math.PI * 2)
          c.stroke()
        }
        c.beginPath()
        c.ellipse(pen.x(hc), pen.y(hc), rx, ry * 0.3, 0, 0, Math.PI * 2)
        c.stroke()
        continue
      }
      const [a, b] = q.kind === 'torso' ? [q.pts[4], q.pts[5]] : q.pts
      const ax = pen.x(a)
      const ay = pen.y(a)
      const bx = pen.x(b)
      const by = pen.y(b)
      const l = Math.hypot(bx - ax, by - ay) || 1
      const nx = -(by - ay) / l
      const ny = (bx - ax) / l
      const hw = pen.m(q.kind === 'torso' ? Math.max(q.w, len(sub(q.pts[0], q.pts[1])) * 0.9) : q.w) / 2
      const steps = Math.max(2, Math.round(l / 7))
      c.beginPath()
      for (let i = 0; i <= steps; i++) {
        const t = i / steps
        const x = ax + (bx - ax) * t
        const y = ay + (by - ay) * t
        c.moveTo(x - nx * hw, y - ny * hw)
        c.lineTo(x + nx * hw, y + ny * hw)
        if (i < steps) {
          const t2 = (i + 1) / steps
          c.moveTo(x - nx * hw, y - ny * hw)
          c.lineTo(ax + (bx - ax) * t2 + nx * hw, ay + (by - ay) * t2 + ny * hw)
        }
      }
      c.moveTo(ax - nx * hw, ay - ny * hw)
      c.lineTo(bx - nx * hw, by - ny * hw)
      c.moveTo(ax + nx * hw, ay + ny * hw)
      c.lineTo(bx + nx * hw, by + ny * hw)
      c.stroke()
    }
    if (f.wheel) chair(pen, f, ink.line)
    c.restore()
  },
  bighead(pen, f, _ink, r) {
    dressed(pen, f, r, { outline: '#141414', headScale: 1.6, face: true })
  },
  marker(pen, f, ink) {
    const c = pen.ctx
    c.save()
    c.strokeStyle = ink.line
    c.fillStyle = ink.line
    c.lineCap = 'round'
    c.globalAlpha = 0.85
    for (const q of parts(f)) {
      if (q.kind === 'head') {
        const [hc] = q.pts
        c.beginPath()
        c.arc(pen.x(hc), pen.y(hc), pen.m(q.w * 0.9), 0, Math.PI * 2)
        c.fill()
        continue
      }
      const [a, b] = q.kind === 'torso' ? [q.pts[4], q.pts[5]] : q.pts
      c.beginPath()
      pen.moveTo(a)
      pen.lineTo(b)
      c.lineWidth = Math.max(2, pen.m(q.w * (q.kind === 'torso' ? 1.3 : 0.75)))
      c.stroke()
    }
    if (f.wheel) chair(pen, f, ink.line)
    c.restore()
  },
}

/** A plan block, as CAD people blocks draw a person from above: the shoulders an ellipse, the head a circle, arms and a
 *  foot where they reach out of the body's round; filled or not. */
function planBlock(pen: Pen, f: Flat, ink: Ink, filled: boolean) {
  const c = pen.ctx
  const { p } = f
  c.save()
  c.strokeStyle = ink.line
  c.lineWidth = 1.2
  c.lineCap = 'round'
  c.lineJoin = 'round'
  const sh = mid(p.shoulderL, p.shoulderR)
  const across = sub(p.shoulderL, p.shoulderR)
  const ang = Math.atan2(-across[1], across[0])
  const half = len(across) / 2 + 0.075 * f.s
  if (f.wheel) {
    const hip = mid(p.hipL, p.hipR)
    c.beginPath()
    c.rect(pen.x([hip[0] - 0.33, 0]), pen.y([0, hip[1] + 0.25]), pen.m(0.66), pen.m(0.85))
    c.stroke()
    for (const sx of [-0.33, 0.33]) {
      c.beginPath()
      pen.moveTo([hip[0] + sx, hip[1] + 0.2])
      pen.lineTo([hip[0] + sx, hip[1] - 0.35])
      c.lineWidth = 2.4
      c.stroke()
    }
    c.lineWidth = 1.2
  }
  // arms and legs reaching out of the body's round
  const reach = (a: KeypointName, b: KeypointName, cc: KeypointName) => {
    c.beginPath()
    pen.moveTo(p[a])
    pen.lineTo(p[b])
    pen.lineTo(p[cc])
    c.lineWidth = pen.m(0.08 * f.s)
    c.strokeStyle = ink.line
    c.stroke()
    c.lineWidth = Math.max(0.1, pen.m(0.08 * f.s) - 2.4)
    c.strokeStyle = ink.ground
    c.stroke()
  }
  reach('shoulderL', 'elbowL', 'wristL')
  reach('shoulderR', 'elbowR', 'wristR')
  for (const s of ['L', 'R'] as const) {
    const toe = p[`toe${s}`]
    const heel = p[`heel${s}`]
    c.beginPath()
    c.ellipse(pen.x(mid(toe, heel)), pen.y(mid(toe, heel)), pen.m(0.05), pen.m(0.13), -Math.atan2(toe[0] - heel[0], toe[1] - heel[1]), 0, Math.PI * 2)
    c.fillStyle = ink.ground
    c.fill()
    c.strokeStyle = ink.line
    c.lineWidth = 1
    c.stroke()
  }
  c.lineWidth = 1.2
  c.beginPath()
  c.ellipse(pen.x(sh), pen.y(sh), pen.m(half), pen.m(0.13 * f.s), ang, 0, Math.PI * 2)
  c.fillStyle = filled ? ink.soft : ink.ground
  c.fill()
  c.strokeStyle = ink.line
  c.stroke()
  if (filled) {
    c.save()
    c.clip()
    c.strokeStyle = ink.line
    c.lineWidth = 0.6
    for (let d = -60; d < 60; d += 3) {
      c.beginPath()
      c.moveTo(pen.x(sh) + d, pen.y(sh) - 30)
      c.lineTo(pen.x(sh) + d + 30, pen.y(sh) + 30)
      c.stroke()
    }
    c.restore()
  }
  c.beginPath()
  c.arc(pen.x(p.head), pen.y(p.head), pen.m(0.1 * f.s), 0, Math.PI * 2)
  c.fillStyle = filled ? ink.line : ink.ground
  c.fill()
  c.strokeStyle = ink.line
  c.stroke()
  // the nose, which way it faces
  if (!filled) {
    const fx = -Math.sin(ang)
    const fy = -Math.cos(ang)
    c.beginPath()
    c.moveTo(pen.x(p.head) + fx * pen.m(0.1), pen.y(p.head) + fy * pen.m(0.1))
    c.lineTo(pen.x(p.head) + fx * pen.m(0.14), pen.y(p.head) + fy * pen.m(0.14))
    c.stroke()
  }
  c.restore()
}

// ---- the atlas ----------------------------------------------------------------------------------------------------

/** px: a render's side once loaded (v1's are 768 px square; a cell is 80 x 120) */
const PICTURE_PX = 256

/** A picture, decoded and scaled down off the main thread (null if it cannot be had). */
async function picture(src: string): Promise<ImageBitmap | null> {
  try {
    const res = await fetch(src)
    if (!res.ok) return null
    const blob = await res.blob()
    return await createImageBitmap(blob, { resizeWidth: PICTURE_PX, resizeHeight: PICTURE_PX, resizeQuality: 'high' })
  } catch {
    return null
  }
}

let reader: CanvasRenderingContext2D | null = null

/** the part of a picture its figure fills (alpha above a little), in its px */
function figureBox(im: ImageBitmap): [number, number, number, number] {
  const n = 128
  if (!reader) {
    const cv = document.createElement('canvas')
    cv.width = n
    cv.height = n
    // read back on the CPU: a GPU canvas would stall the page to read
    reader = cv.getContext('2d', { willReadFrequently: true })!
  }
  const c = reader
  c.clearRect(0, 0, n, n)
  c.drawImage(im, 0, 0, n, n)
  const d = c.getImageData(0, 0, n, n).data
  let x0 = n
  let y0 = n
  let x1 = 0
  let y1 = 0
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (d[(y * n + x) * 4 + 3] < 24) continue
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x)
      y1 = Math.max(y1, y)
    }
  const k = im.width / n
  if (x1 <= x0) return [0, 0, im.width, im.height]
  return [x0 * k, y0 * k, (x1 + 1 - x0) * k, (y1 + 1 - y0) * k]
}

/** Draws the atlas a few cells at a time: `step(ms)` draws until `ms` have passed and says whether it is done. The
 *  atlas first, then each of its smaller levels (its mipmaps, ATLAS.levels), every cell drawn again at the level's
 *  size with its lines held (HOLD_PX). */
export class AtlasPainter {
  /** the atlas: its first level */
  readonly canvas: HTMLCanvasElement
  /** the atlas and its smaller levels, each half as large as the one before */
  readonly levels: HTMLCanvasElement[]
  private readonly ctxs: CanvasRenderingContext2D[]
  /** cells drawn so far, level after level */
  private next = 0
  /** the photographic cells' images, loaded first */
  private readonly pictures: Promise<void>
  private loaded = new Map<string, ImageBitmap>()
  private picturesReady = false

  constructor() {
    this.levels = Array.from({ length: ATLAS.levels }, (_, l) => {
      const cv = document.createElement('canvas')
      cv.width = ATLAS.size >> l
      cv.height = ATLAS.size >> l
      return cv
    })
    this.canvas = this.levels[0]
    this.ctxs = this.levels.map((cv) => cv.getContext('2d', { willReadFrequently: false })!)
    const srcs = CELLS.filter((c) => c.render).map((c) => renderSrc(c.render!))
    this.pictures = Promise.all(
      srcs.map(async (s) => {
        const im = await picture(s)
        if (im) this.loaded.set(s, im)
      }),
    ).then(() => {
      this.picturesReady = true
    })
  }

  /** the photographs, loaded (or not to be had) */
  get ready(): Promise<void> {
    return this.pictures
  }

  get done(): boolean {
    return this.next >= CELLS.length * ATLAS.levels
  }

  /** Draw cells until `ms` have passed, at least one. Photographic cells wait for their images. */
  step(ms: number): boolean {
    const t0 = performance.now()
    let first = true
    while (!this.done && (first || performance.now() - t0 < ms)) {
      first = false
      const cell = CELLS[this.next % CELLS.length]
      if (cell.render && !this.picturesReady) break
      this.drawCell(Math.floor(this.next / CELLS.length), cell)
      this.next++
    }
    return this.done
  }

  /** a cell on level `level` (0 the atlas), at its size: a cell's px are 2^-level of the level's */
  private drawCell(level: number, cell: Cell) {
    const c = this.ctxs[level]
    const s = 1 / (1 << level)
    const [x, y, w, h] = cellRect(cell.index)
    c.save()
    c.beginPath()
    c.rect(x * s, y * s, w * s, h * s)
    c.clip()
    c.translate(x * s, y * s)
    if (level > 0 && cell.style === 'pixel') {
      // pixel art has no lines to hold, only its grid of pixels, which a level drawn afresh would coarsen: the level
      // before, halved
      const t = 2 * s
      c.imageSmoothingEnabled = true
      c.imageSmoothingQuality = 'high'
      c.drawImage(this.levels[level - 1], x * t, y * t, w * t, h * t, 0, 0, w * s, h * s)
      c.restore()
      return
    }
    SCALE = s
    hold = level ? HOLD_PX / s : 0
    try {
      this.paintCell(c, cell, w, h, s)
    } finally {
      SCALE = 1
      hold = 0
    }
    c.restore()
  }

  /** one cell into `c`, its top left at `c`'s origin, `w` x `h` a cell's px at `scale` device px each */
  private paintCell(c: CanvasRenderingContext2D, cell: Cell, w: number, h: number, scale: number) {
    const style = STYLE[cell.style]
    const ink = INK[style.ground]
    if (cell.render) {
      const im = this.loaded.get(renderSrc(cell.render))
      if (im) {
        const [bx, by, iw, ih] = figureBox(im)
        const k = Math.min((w - 6) / iw, (h - 6) / ih) * scale
        // a picture shrunk a long way on a small level: filtered well, not sampled
        c.imageSmoothingQuality = 'high'
        c.drawImage(im, bx, by, iw, ih, (w * scale - iw * k) / 2, (h * scale - ih * k) / 2, iw * k, ih * k)
      }
      return
    }
    const plan = style.view === 'plan'
    const f = flatten(cell, plan)
    const local = pad(w, h, 0)
    const pen = new Pen(local, fit(f, w, h))
    const r = rng(cell.seed)
    if (plan) planBlock(pen, f, ink, cell.style === 'cadFill')
    else PAINT[cell.style](pen, f, ink, r)
    c.drawImage(local.canvas, 0, 0)
  }
}

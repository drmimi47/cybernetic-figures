import { MARK_MIDDLE, MARK_PATH } from '../components/markPath'
import { mainAngle, multi, type Grid, type Plan, type Polygon } from '../data'
import { PALETTE } from '../palette'
import type { SightTo } from '../perceive/perceptants'
import { tagOf } from '../perceive/reports'
import { lookSrc } from '../sections/renderStyles'
import { BODIES } from '../three/body'
import type { Handle } from '../walk/motion'
import { pixelRatio } from '../zoom'
import { mixField, type DemoPerson } from './data'
import type { FigureState, PlanFigures } from './planFigures'
import { paintRamp, rampLut, stackOpacity } from './ramp'

/** The demo window's plan: v1's live-demo flat drawn top-down in a 2D canvas, as the site draws a plan (the floor, the
 *  field under the figures, the furniture, the door swings, the windows and the walls' poché), turned so its main walls
 *  run across and up the screen (data.ts `mainAngle`: a turn of the drawing only, the plan stays in its metres), the
 *  field shown under it from v1's layer images by their weighted mean, as v1's workbench draws it (ramp.ts: its black
 *  to white ramp, smooth, no lines drawn across it), and the run's figures each at its spot, facing
 *  its heading, at its true size: the site's porcelain mannequins seen from straight above (planFigures.ts, drawn by
 *  the window's one renderer), or, in another style, the drawing of each (`setLook`: a render v1 made, or the sketch
 *  or poché drawn from it, laid as v1 lays a render: a square of side 2 * half on its spot, its top its front). The
 *  selected figure stands in a soft bloom of light and a thin light ring (`markUnder`, MARKS; each other figure a faint
 *  lift, the hovered a lighter ring), with its sightlines and a tag at each end (perceive/reports.ts `tagOf`, the
 *  Perceive window's) and the walk-through's gumball (walk/gumball.ts) to move and turn it. Until the renderer is
 *  ready, each figure is the site's mark (components/markPath.ts). Drawn on demand, never in a loop of its own: a frame
 *  is asked for when something changes, and only while a drop-in, a crossfade or the sightlines drawing on still run
 *  does it ask for the next. No box is read while drawing: its size comes from `resize`. */

/** px: how near a press must be to a figure's middle to pick it (or its body's own width, if larger) */
const PICK_PX = 11
/** s: a figure's drop-in, the stagger across the run (the likeliest first, as the story's Place chapter lets them fall),
 *  and how high it falls from (its size, as a share) */
const DROP_S = 0.36
const DROP_SPREAD = 0.75
const DROP_FROM = 1.9
/** s: each sightline drawing on, one after another */
const LINE_S = 0.38
const LINE_GAP = 0.07
/** s: the styles' crossfade */
const FADE_S = 0.28
/** px each zoom button steps by, as a factor; the least and most px a metre */
export const ZOOM_STEP = 1.4
export const ZOOM_MIN = 4
export const ZOOM_MAX = 90
/** the share of the canvas the fitted plan takes */
const FIT = 0.94
/** the mark's width across its arms on its 24-unit grid (markPath.ts) */
const MARK_W = 23
/** px: the least a figure is drawn across, however far out the plan is seen */
const MIN_FIG_PX = 12
/** px: the gumball's arrow on the screen, and how near the cursor must come to a handle to take it */
export const GUM_PX = 78
const GUM_HIT = 8
/** The marks under the figures (`markUnder`): a bloom of light out to `bloomR` times the body's reach, at `bloom` of
 *  BLOOM's strength; a contact shadow under the body at `contact` of CONTACT's; and a light ring at the body's reach,
 *  `ring` px wide (0: none) at `ringA`, with a dark shadow of `shadow` blurred `blur` px, never under `minPx` px across
 *  on screen; the selected's has a second, fainter ring `halo` px outside it (`haloA`). The selected, the hovered (one
 *  thin ring, no halo) and every other figure (a faint lift only). Since 2026-12-09 the selected's ring is wider, never
 *  under 20 px, and doubled, so it reads apart from a hover at the opening fit (until then 1.75 px and 1.1 px rings, the
 *  same size, which read alike at about 15 px). */
const MARKS = {
  sel: { bloomR: 2, bloom: 1, contact: 1, ring: 2.25, ringA: 1, shadow: 0.55, blur: 5, minPx: 20, halo: 5, haloA: 0.4 },
  hover: { bloomR: 1.8, bloom: 0.45, contact: 0.7, ring: 1, ringA: 0.55, shadow: 0.25, blur: 3, minPx: 0, halo: 0, haloA: 0 },
  rest: { bloomR: 1.5, bloom: 0.6, contact: 0.9, ring: 0, ringA: 0, shadow: 0, blur: 0, minPx: 0, halo: 0, haloA: 0 },
} as const
/** the bloom's and the contact shadow's falloff: [at, alpha] from the middle out */
const BLOOM = [
  [0, 0.6],
  [0.45, 0.46],
  [0.62, 0.2],
  [1, 0],
] as const
const CONTACT = [
  [0, 0.24],
  [0.6, 0.18],
  [1, 0],
] as const

export interface View {
  /** plan m at the canvas's middle */
  cx: number
  cy: number
  /** px a metre */
  s: number
}

/** a style the plan draws its figures in */
export type PlanLook = 'mannequin' | 'render' | 'sketch' | 'poche'

/** what a figure is drawn as in a style other than the mannequin: v1's render `key`, a square of side 2 * `half` m */
export interface Drawing {
  key: string
  half: number
}

const ink = PALETTE.ink
/** the paper's light a line drawn over the field is cased in, so it reads on the ramp's black as on its white */
const CASE = 'rgba(250, 249, 246, 0.9)'

/** plan polygons as one path, y flipped (the canvas's y runs down) */
function pathOf(polys: Polygon[]): Path2D {
  const p = new Path2D()
  for (const poly of polys)
    for (const ring of poly) {
      ring.forEach(([x, y], i) => (i ? p.lineTo(x, -y) : p.moveTo(x, -y)))
      p.closePath()
    }
  return p
}

/** A handle of the gumball under a point, in its own units round its middle (u along its X, the screen's right; v
 *  along its Y, the screen's up), `px` CSS px an arrow: the floor's square or the middle (a free move), the Z arc (a
 *  turn), an arrow; or null. */
export function handleOf(u: number, v: number, px: number): Handle | null {
  const tol = GUM_HIT / px
  const r = Math.hypot(u, v)
  if (r < 0.06 + tol) return 'xy'
  if (Math.abs(u - 0.25) < 0.06 + tol * 0.7 && Math.abs(v - 0.25) < 0.06 + tol * 0.7) return 'xy'
  const a = Math.atan2(v, u)
  if (Math.abs(r - 0.5) < tol && a > -0.12 && a < Math.PI / 2 + 0.12) return 'z'
  if (Math.abs(v) < tol && u > 0.08 && u < 1 + tol) return 'x'
  if (Math.abs(u) < tol && v > 0.08 && v < 1 + tol) return 'y'
  return null
}

export class PlanCanvas {
  readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly paths: { floor: Path2D; walls: Path2D; furniture: Path2D; swings: Path2D; windows: Path2D }
  private readonly mark = new Path2D(MARK_PATH)
  private readonly corners: [number, number][]
  private readonly grid: Grid
  /** rad: the drawing's turn on the screen (ccw), so the plan's main walls run across and up it */
  readonly rot: number
  private readonly cos: number
  private readonly sin: number
  /** the field shown, as an image of the grid (null: no layer shown) */
  private heat: HTMLCanvasElement | null = null
  private heatData: ImageData | null = null
  /** the field's opacity: its layers laid as sheets of their weight each (ramp.ts `stackOpacity`) */
  private heatAlpha = 1
  /** the ramp the field is drawn through (ramp.ts LAYER_RAMP: v1's) */
  private readonly lut = rampLut()
  private mixed: Float32Array | null = null
  private people: DemoPerson[] = []
  /** each figure's pose, for the mannequins */
  private states: FigureState[] = []
  /** each figure's order in the drop-in (0 the likeliest) */
  private order: number[] = []
  private dropAt = -Infinity
  private linesAt = -Infinity
  private width = 1
  private height = 1
  private raf = 0
  private figures: PlanFigures | null = null
  /** the style, the one before it and when the crossfade between them began; each figure's drawing in them */
  private look: PlanLook = 'mannequin'
  private lookWas: PlanLook = 'mannequin'
  private fadeAt = -Infinity
  private drawings: (Drawing | null)[] = []
  private readonly images = new Map<string, HTMLImageElement>()
  /** the gumball: shown (0..1), the handle lit and how much, the Z arc's turn while dragged */
  private gum = { hot: null as Handle | null, lit: 0, turn: 0 }
  /** a walk's way (plan m), drawn under the figures from where the walker stands to its end, and a spot the cursor
   *  would send it to (the new window's Animate panel; none in the classic) */
  private route: [number, number][] | null = null
  private aim: { x: number; y: number; ok: boolean } | null = null
  view: View = { cx: -8, cy: 31, s: 20 }
  selected = -1
  hover = -1
  still = false
  /** called at the start of every frame drawn, before anything is drawn (the new window lays its sheet under the plan
   *  from the view here, so the two move in the same frame) */
  onDraw: (() => void) | null = null

  constructor(canvas: HTMLCanvasElement, plan: Plan, grid: Grid) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.grid = grid
    this.rot = -mainAngle(plan.walls)
    this.cos = Math.cos(this.rot)
    this.sin = Math.sin(this.rot)
    this.corners = plan.walls.flatMap((w) => w[0])
    this.paths = {
      floor: pathOf(plan.spaces.map((s) => s.poly)),
      walls: pathOf(plan.walls),
      furniture: pathOf(plan.furniture.map((f) => f.poly)),
      swings: pathOf(plan.doors.flatMap((d) => multi(d.swing))),
      windows: pathOf(plan.windows.map((w) => w.poly)),
    }
  }

  /** The mannequins' drawing, once the window's renderer is made. */
  attach(figures: PlanFigures): void {
    this.figures = figures
    this.request()
  }

  /** The run's figures, dropping in (at once when still, or `drop` false: the same run, moved). */
  setPeople(people: DemoPerson[], drop: boolean): void {
    this.people = people
    if (drop || this.order.length !== people.length) {
      const rank = people.map((_, i) => i).sort((a, b) => people[b].value - people[a].value)
      this.order = Array.from({ length: people.length }, () => 0)
      rank.forEach((i, k) => (this.order[i] = k / Math.max(1, people.length - 1)))
    }
    if (drop) this.dropAt = this.still ? -Infinity : performance.now()
    this.request()
  }

  /** Each figure's body and pose, as the mannequins take them. */
  setPoses(states: FigureState[]): void {
    this.states = states
    this.request()
  }

  /** The style the figures are drawn in, and each one's drawing in it (null: it stays a mannequin), crossfading from
   *  the last (at once when still). */
  setLook(look: PlanLook, drawings: (Drawing | null)[]): void {
    if (look !== this.look) {
      this.lookWas = this.look
      this.look = look
      this.fadeAt = this.still ? -Infinity : performance.now()
    }
    this.drawings = drawings
    this.request()
  }

  /** The field shown, as v1's workbench draws it (ramp.ts): the layers' values (0..1 a cell, the grid's rows top down,
   *  on v1's own 1" grid) mixed by their weights, through v1's ramp, over the floor and under the walls (`floor`: the
   *  export's region, wall fill included), at the opacity of the layers laid as sheets of their weight each. */
  setField(values: Float32Array[], floor: Uint8Array, weights: number[]): void {
    const g = this.grid
    this.mixed = mixField(values, weights, this.mixed ?? undefined)
    this.heatAlpha = stackOpacity(weights)
    if (!this.mixed || this.heatAlpha <= 0) this.heat = null
    else {
      if (!this.heat) {
        this.heat = document.createElement('canvas')
        this.heat.width = g.nx
        this.heat.height = g.ny
      }
      const c = this.heat.getContext('2d')!
      this.heatData ??= c.createImageData(g.nx, g.ny)
      paintRamp(this.mixed, floor, this.heatData.data, this.lut)
      c.putImageData(this.heatData, 0, 0)
    }
    this.request()
  }

  select(i: number): void {
    if (i === this.selected) return
    this.selected = i
    this.linesAt = i >= 0 && !this.still ? performance.now() : -Infinity
    this.request()
  }

  setHover(i: number): void {
    if (i === this.hover) return
    this.hover = i
    this.request()
  }

  /** The gumball's handle lit (under the cursor or held: `lit` 1) and the Z arc's turn while dragged. */
  setGumball(hot: Handle | null, lit: number, turn = 0): void {
    if (hot === this.gum.hot && lit === this.gum.lit && turn === this.gum.turn) return
    this.gum = { hot, lit, turn }
    this.request()
  }

  resize(w: number, h: number): void {
    if (!w || !h) return
    this.width = w
    this.height = h
    const dpr = pixelRatio(2)
    this.canvas.width = Math.round(w * dpr)
    this.canvas.height = Math.round(h * dpr)
    this.request()
  }

  /** the view that fits the whole plan, as it is turned */
  fitView(): View {
    const { u0, v0, u1, v1 } = this.turnedBox()
    const s = Math.min((this.width * FIT) / (u1 - u0), (this.height * FIT) / (v1 - v0))
    const u = (u0 + u1) / 2
    const v = (v0 + v1) / 2
    // the middle turned back onto the plan
    return { cx: u * this.cos + v * this.sin, cy: -u * this.sin + v * this.cos, s: Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, s)) }
  }

  /** The walls' box in the turned frame (m: u across the screen, v up it), as the plan is drawn. */
  turnedBox(): { u0: number; v0: number; u1: number; v1: number } {
    let u0 = Infinity
    let u1 = -Infinity
    let v0 = Infinity
    let v1 = -Infinity
    for (const [x, y] of this.corners) {
      const u = x * this.cos - y * this.sin
      const v = x * this.sin + y * this.cos
      u0 = Math.min(u0, u)
      u1 = Math.max(u1, u)
      v0 = Math.min(v0, v)
      v1 = Math.max(v1, v)
    }
    return { u0, v0, u1, v1 }
  }

  /** The view that shows the turned box (m) at `s` px a metre with its middle at (x, y) on the canvas (CSS px). */
  viewAt(box: { u0: number; v0: number; u1: number; v1: number }, s: number, x: number, y: number): View {
    const k = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, s))
    // the turned point at the canvas's middle, then turned back onto the plan
    const u = (box.u0 + box.u1) / 2 - (x - this.width / 2) / k
    const v = (box.v0 + box.v1) / 2 + (y - this.height / 2) / k
    return { cx: u * this.cos + v * this.sin, cy: -u * this.sin + v * this.cos, s: k }
  }

  /** a point of the turned frame (m) on the canvas (CSS px) */
  turnedToScreen(u: number, v: number): { x: number; y: number } {
    const w = this.view
    const uc = w.cx * this.cos - w.cy * this.sin
    const vc = w.cx * this.sin + w.cy * this.cos
    return { x: this.width / 2 + w.s * (u - uc), y: this.height / 2 - w.s * (v - vc) }
  }

  /** the canvas's size (CSS px), as last given to `resize` */
  get size(): { w: number; h: number } {
    return { w: this.width, h: this.height }
  }

  /** A walk's way to draw (plan m, from where the walker stands now to its end), or none. */
  setRoute(way: [number, number][] | null): void {
    this.route = way
    this.request()
  }

  /** The spot the cursor would send the selected figure to (plan m), and whether its body can get there; or none. */
  setAim(aim: { x: number; y: number; ok: boolean } | null): void {
    if (aim === this.aim || (aim && this.aim && aim.x === this.aim.x && aim.y === this.aim.y && aim.ok === this.aim.ok)) return
    this.aim = aim
    this.request()
  }

  setView(v: View): void {
    this.view = { ...v, s: Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, v.s)) }
    this.request()
  }

  /** zoom by `k` about a point on the canvas (CSS px; its middle if none) */
  zoom(k: number, at?: { x: number; y: number }): void {
    const v = this.view
    const s = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, v.s * k))
    const p = at ?? { x: this.width / 2, y: this.height / 2 }
    // the plan point under it stays there
    const m = this.toPlan(p.x, p.y)
    const dx = (p.x - this.width / 2) / s
    const dy = -(p.y - this.height / 2) / s
    this.setView({ cx: m.x - (dx * this.cos + dy * this.sin), cy: m.y - (-dx * this.sin + dy * this.cos), s })
  }

  /** move the plan by (dx, dy) CSS px on the screen */
  pan(dx: number, dy: number): void {
    const d = this.screenToPlanDelta(dx, dy)
    const v = this.view
    this.setView({ cx: v.cx - d.x, cy: v.cy - d.y, s: v.s })
  }

  /** a plan point on the canvas (CSS px) */
  toScreen(x: number, y: number): { x: number; y: number } {
    const v = this.view
    const dx = x - v.cx
    const dy = y - v.cy
    return { x: this.width / 2 + v.s * (dx * this.cos - dy * this.sin), y: this.height / 2 - v.s * (dx * this.sin + dy * this.cos) }
  }

  /** a point on the canvas (CSS px) on the plan */
  toPlan(x: number, y: number): { x: number; y: number } {
    const v = this.view
    const d = this.screenToPlanDelta(x - this.width / 2, y - this.height / 2)
    return { x: v.cx + d.x, y: v.cy + d.y }
  }

  /** a step on the screen (CSS px, y down) as one on the plan (m) */
  screenToPlanDelta(dx: number, dy: number): { x: number; y: number } {
    const u = dx / this.view.s
    const w = -dy / this.view.s
    return { x: u * this.cos + w * this.sin, y: -u * this.sin + w * this.cos }
  }

  /** whether a figure stands well inside the canvas */
  inView(i: number, margin = 40): boolean {
    const p = this.people[i]
    if (!p) return false
    const q = this.toScreen(p.x, p.y)
    return q.x > margin && q.x < this.width - margin && q.y > margin && q.y < this.height - margin
  }

  /** The figure under a point on the canvas (CSS px), or -1. */
  pick(x: number, y: number): number {
    let best = -1
    let d = Infinity
    this.people.forEach((p, i) => {
      const q = this.toScreen(p.x, p.y)
      const e = Math.hypot(q.x - x, q.y - y)
      const reach = Math.max(PICK_PX, (Math.max(BODIES[p.type].breadth, MIN_FIG_PX / this.view.s) / 2) * this.view.s)
      if (e <= reach && e < d) {
        d = e
        best = i
      }
    })
    return best
  }

  /** The selected figure's gumball handle under a point on the canvas (CSS px), or null (none shown: the renderer
   *  not made yet, or none selected). */
  handleAt(x: number, y: number): Handle | null {
    const p = this.people[this.selected]
    if (!p || !this.figures) return null
    const q = this.toScreen(p.x, p.y)
    return handleOf((x - q.x) / GUM_PX, -(y - q.y) / GUM_PX, GUM_PX)
  }

  request(): void {
    if (this.raf) return
    this.raf = requestAnimationFrame(() => {
      this.raf = 0
      this.draw()
    })
  }

  dispose(): void {
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  /** the plan's drawing space (m, y flipped) on the canvas's device px */
  private planTransform(dpr: number): void {
    const v = this.view
    const { cos: c, sin: s } = this
    const k = v.s * dpr
    this.ctx.setTransform(k * c, -k * s, k * s, k * c, (this.width / 2 + v.s * (-c * v.cx + s * v.cy)) * dpr, (this.height / 2 + v.s * (s * v.cx + c * v.cy)) * dpr)
  }

  private draw(): void {
    const { ctx, view: v } = this
    const dpr = this.canvas.width / this.width
    const now = performance.now()
    let more = false
    this.onDraw?.()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    this.planTransform(dpr)
    const px = 1 / v.s
    ctx.fillStyle = PALETTE.card
    ctx.fill(this.paths.floor)
    if (this.heat) {
      // v1's cells smoothed as they are scaled (bilinear or better), never blocks
      const g = this.grid
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.globalAlpha = this.heatAlpha
      ctx.drawImage(this.heat, g.x0, -(g.y0 + g.ny * g.res), g.nx * g.res, g.ny * g.res)
      ctx.globalAlpha = 1
    }
    ctx.fillStyle = 'rgba(20, 20, 22, 0.05)'
    ctx.fill(this.paths.furniture)
    ctx.lineWidth = 0.9 * px
    ctx.strokeStyle = 'rgba(20, 20, 22, 0.42)'
    ctx.stroke(this.paths.furniture)
    ctx.lineWidth = 0.8 * px
    ctx.strokeStyle = 'rgba(20, 20, 22, 0.34)'
    ctx.stroke(this.paths.swings)
    ctx.fillStyle = PALETTE.paper3
    ctx.fill(this.paths.windows)
    ctx.fillStyle = ink
    ctx.fill(this.paths.walls)

    // a walk's way, dashed, to a ring at its end; and the spot the cursor would send the figure to
    if (this.route && this.route.length > 1) {
      ctx.beginPath()
      this.route.forEach(([x, y], k) => (k ? ctx.lineTo(x, -y) : ctx.moveTo(x, -y)))
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 4.4 * px
      ctx.strokeStyle = CASE
      ctx.stroke()
      ctx.lineWidth = 1.6 * px
      ctx.setLineDash([5 * px, 5 * px])
      ctx.strokeStyle = ink
      ctx.stroke()
      ctx.setLineDash([])
      const [ex, ey] = this.route[this.route.length - 1]
      ctx.beginPath()
      ctx.arc(ex, -ey, 5 * px, 0, Math.PI * 2)
      ctx.fillStyle = PALETTE.card
      ctx.fill()
      ctx.lineWidth = 1.6 * px
      ctx.stroke()
    }
    if (this.aim) {
      const { x, y, ok } = this.aim
      ctx.beginPath()
      ctx.arc(x, -y, 7 * px, 0, Math.PI * 2)
      ctx.lineWidth = 4 * px
      ctx.strokeStyle = CASE
      ctx.stroke()
      ctx.lineWidth = 1.4 * px
      ctx.strokeStyle = ok ? ink : 'rgba(20, 20, 22, 0.55)'
      ctx.setLineDash(ok ? [] : [2.5 * px, 2.5 * px])
      ctx.stroke()
      ctx.setLineDash([])
      if (ok) {
        ctx.beginPath()
        ctx.arc(x, -y, 1.8 * px, 0, Math.PI * 2)
        ctx.fillStyle = ink
        ctx.fill()
      }
    }

    // each figure's drop-in, 0 .. 1
    const drop = (now - this.dropAt) / 1000
    const grown = this.people.map((_, i) => {
      const t = (drop - this.order[i] * DROP_SPREAD) / DROP_S
      if (t < 1) more = true
      return Math.max(0, Math.min(1, t))
    })

    // the marks under the figures: a faint lift under each, a lighter halo under the hovered, the selected's halo
    const sel = this.people[this.selected] ? this.selected : -1
    const hov = this.hover !== sel && this.people[this.hover] ? this.hover : -1
    this.people.forEach((p, i) => i !== sel && i !== hov && this.markUnder(p, 'rest', grown[i]))
    if (hov >= 0) this.markUnder(this.people[hov], 'hover', grown[hov])
    if (sel >= 0) this.markUnder(this.people[sel], 'sel', grown[sel])

    // the selected figure's sightlines, drawn on from its eyes one after another, under the figures
    const ends: { x: number; y: number; s: SightTo; a: number }[] = []
    if (sel >= 0) {
      const p = this.people[sel]
      const lt = (now - this.linesAt) / 1000
      const [ex, ey] = p.sense.eye
      ctx.lineCap = 'round'
      const drawn: { x: number; y: number; w: number }[] = []
      p.sense.sights.forEach((s, j) => {
        const a = Math.max(0, Math.min(1, (lt - j * LINE_GAP) / LINE_S))
        if (a < 1) more = true
        if (a <= 0) return
        const e = 1 - (1 - a) ** 3
        const x = ex + (s.at[0] - ex) * e
        const y = ey + (s.at[1] - ey) * e
        drawn.push({ x, y, w: j === 0 ? 3 : 2.2 })
        ends.push({ x, y, s, a })
      })
      // each cased in the paper's light first, so they read over the ramp's black as over its white, then the ink
      for (const pass of ['case', 'ink'] as const)
        for (const l of drawn) {
          ctx.beginPath()
          ctx.moveTo(ex, -ey)
          ctx.lineTo(l.x, -l.y)
          ctx.lineWidth = (pass === 'case' ? l.w + 3 : l.w) * px
          ctx.strokeStyle = pass === 'case' ? CASE : ink
          ctx.stroke()
        }
      for (const end of ends) {
        ctx.beginPath()
        ctx.arc(end.x, -end.y, 3.6 * px, 0, Math.PI * 2)
        ctx.fillStyle = PALETTE.card
        ctx.fill()
        ctx.lineWidth = 1.6 * px
        ctx.strokeStyle = ink
        ctx.stroke()
      }
    }

    // the figures
    if (this.figures && this.states.length === this.people.length) more = this.drawFigures(dpr, now, grown) || more
    else this.people.forEach((p, i) => this.markOf(p, grown[i]))

    // the tags, in screen px, each beside its marker where it covers no tag before it
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.font = `600 10px ${getFontMono()}`
    ctx.textBaseline = 'middle'
    const placed: [number, number, number, number][] = []
    for (const end of ends) {
      if (end.a < 1) continue
      const q = this.toScreen(end.s.at[0], end.s.at[1])
      const text = tagOf(end.s).toUpperCase()
      const w = ctx.measureText(text).width + 10
      const h = 17
      let x = q.x + 8
      let y = q.y - h - 4
      if (x + w > this.width - 4) x = q.x - 8 - w
      if (y < 4) y = q.y + 6
      for (let tries = 0; tries < 6 && placed.some((b) => x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + h > b[1]); tries++) y += h + 3
      placed.push([x, y, w, h])
      ctx.fillStyle = ink
      roundRect(ctx, x, y, w, h, 3)
      ctx.fill()
      ctx.fillStyle = PALETTE.card
      ctx.fillText(text, x + 5, y + h / 2 + 0.5)
    }
    if (more) this.request()
  }

  /** The figures through the renderer, the drawings over the plan, and the gumball; whether a crossfade still runs. */
  private drawFigures(dpr: number, now: number, grown: number[]): boolean {
    const pf = this.figures!
    const { ctx, view: v } = this
    const W = this.canvas.width
    const H = this.canvas.height
    pf.set(this.states.map((s, i) => ({ ...s, appear: grown[i] })))
    pf.look(v.cx, v.cy, v.s, this.rot, this.width, this.height)
    const k = Math.max(0, Math.min(1, (now - this.fadeAt) / 1000 / FADE_S))
    const fading = k < 1
    const drawn = (look: PlanLook, i: number) => look !== 'mannequin' && !!this.drawings[i] && this.ready(this.drawings[i]!, look)
    const to = this.look
    const from = fading ? this.lookWas : to
    // the gumball on the selected figure
    const p = this.people[this.selected]
    if (p) pf.gumballAt(p.x, p.y, GUM_PX / v.s, this.rot, this.gum.turn, 1, this.gum.hot, this.gum.lit)
    else pf.gumballAt(0, 0, 1, this.rot, 0, 0, null, 0)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    // the mannequins: those a mannequin in both styles at full strength, the rest fading out or in
    const layers: [(i: number) => boolean, number][] = fading
      ? [
          [(i) => !drawn(from, i) && !drawn(to, i), 1],
          [(i) => !drawn(from, i) && drawn(to, i), 1 - k],
          [(i) => drawn(from, i) && !drawn(to, i), k],
        ]
      : [[(i) => !drawn(to, i), 1]]
    for (const [show, a] of layers) {
      if (a <= 0.002 || !this.people.some((_, i) => show(i))) continue
      pf.only(show)
      pf.gl.draw([pf.scene], pf.camera, W, H, ctx, 0, 0, W, H, a)
    }
    // the drawings
    this.planTransform(dpr)
    if (fading && from !== 'mannequin') this.people.forEach((q, i) => drawn(from, i) && this.drawingOf(q, i, from, (1 - k) * grown[i]))
    if (to !== 'mannequin') this.people.forEach((q, i) => drawn(to, i) && this.drawingOf(q, i, to, (fading ? k : 1) * grown[i]))
    // the gumball over them all
    if (p) {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      pf.gl.draw([pf.over], pf.camera, W, H, ctx, 0, 0, W, H)
    }
    this.planTransform(dpr)
    return fading
  }

  /** whether a drawing's image is loaded (asked for the first time it is not) */
  private ready(d: Drawing, look: PlanLook): boolean {
    const src = lookSrc(d.key, look === 'mannequin' ? 'render' : look)
    let img = this.images.get(src)
    if (!img) {
      img = new Image()
      img.decoding = 'async'
      img.onload = () => this.request()
      img.src = src
      this.images.set(src, img)
    }
    return img.complete && img.naturalWidth > 0
  }

  /** a figure's drawing in `look`, laid as v1 lays a render: a square of side 2 * half on its spot, its top its front */
  private drawingOf(p: DemoPerson, i: number, look: PlanLook, a: number): void {
    const d = this.drawings[i]
    if (!d || a <= 0.002) return
    const img = this.images.get(lookSrc(d.key, look === 'mannequin' ? 'render' : look))
    if (!img) return
    const { ctx } = this
    ctx.save()
    ctx.globalAlpha = a
    ctx.translate(p.x, -p.y)
    // its top (the drawing's -y) turned to its heading
    ctx.rotate(-p.h + Math.PI / 2)
    ctx.drawImage(img, -d.half, -d.half, 2 * d.half, 2 * d.half)
    ctx.restore()
  }

  /** The mark under a figure, in the plan's drawing space (MARKS: `kind` the selected, the hovered or any other), at
   *  `t` of its drop-in. The mannequin stays on the field (no plate under it): a bloom of the paper's light round it
   *  lifts it off the ramp's black, a contact shadow under it grounds it on the ramp's white, and on the selected and
   *  the hovered a crisp light ring at the body's reach carries a soft dark shadow of its own, so the ring reads on
   *  black by its light and on white by its shadow. */
  private markUnder(p: DemoPerson, kind: keyof typeof MARKS, t: number): void {
    if (t <= 0) return
    const { ctx } = this
    const m = MARKS[kind]
    const dpr = this.canvas.width / this.width
    // the radius that holds the figure seen from above, arms and all
    const R = Math.max(Math.max(BODIES[p.type].breadth, MIN_FIG_PX / this.view.s) * 0.95, 0.42, m.minPx / this.view.s)
    const x = p.x
    const y = -p.y
    const glow = (r: number, stops: readonly (readonly [number, number])[], rgb: string, a: number) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r)
      for (const [at, al] of stops) g.addColorStop(at, `rgba(${rgb}, ${al * a * t})`)
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fillStyle = g
      ctx.fill()
    }
    glow(R * m.bloomR, BLOOM, '250, 249, 246', m.bloom)
    glow(R * 0.85, CONTACT, '20, 20, 22', m.contact)
    if (!m.ring) return
    ctx.save()
    ctx.shadowColor = `rgba(0, 0, 0, ${m.shadow * t})`
    ctx.shadowBlur = m.blur * dpr
    ctx.beginPath()
    ctx.arc(x, y, R, 0, Math.PI * 2)
    ctx.lineWidth = m.ring / this.view.s
    ctx.strokeStyle = `rgba(255, 255, 255, ${m.ringA * t})`
    ctx.stroke()
    if (m.halo) {
      ctx.beginPath()
      ctx.arc(x, y, R + m.halo / this.view.s, 0, Math.PI * 2)
      ctx.lineWidth = 1 / this.view.s
      ctx.strokeStyle = `rgba(255, 255, 255, ${m.haloA * t})`
      ctx.stroke()
    }
    ctx.restore()
  }

  /** a figure as the mark seen from above, its arms its body's width, turned to its heading; `t` its drop-in (before
   *  the renderer is made) */
  private markOf(p: DemoPerson, t: number): void {
    const { ctx } = this
    const e = 1 - (1 - t) ** 3
    // its body's width, or MIN_FIG_PX on screen when the plan is seen from far enough that a body would be a speck
    const across = Math.max(BODIES[p.type].breadth, MIN_FIG_PX / this.view.s)
    const size = (across / MARK_W) * (1 + (DROP_FROM - 1) * (1 - e))
    ctx.save()
    ctx.translate(p.x, -p.y)
    // facing its heading: the mark faces +x before it is turned (HowItWorks.tsx `markD`)
    ctx.rotate(-p.h + Math.PI / 2)
    ctx.scale(size, size)
    ctx.translate(-MARK_MIDDLE[0], -MARK_MIDDLE[1])
    ctx.globalAlpha = e
    // a thin edge of the card's colour round it, so it reads over the field's darkest grey
    ctx.lineWidth = 3
    ctx.lineJoin = 'round'
    ctx.strokeStyle = PALETTE.card
    ctx.stroke(this.mark)
    ctx.fillStyle = ink
    ctx.fill(this.mark)
    ctx.restore()
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** the mono font's family, as the page has it (read once) */
let mono = ''
function getFontMono(): string {
  if (!mono) mono = getComputedStyle(document.documentElement).getPropertyValue('--mono').trim() || 'ui-monospace, monospace'
  return mono
}

import { ease, easeOut } from './titles'

/** The film's two drawn diagrams (library/LoopDiagram.tsx, library/CornerDiagram.tsx), as pure functions of the s
 *  into each one's layer (library/reel.ts LAYER_IN): what has drawn itself on, faded up or popped on by then. */

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const span = (t: number, [a, b]: readonly [number, number]) => clamp01((t - a) / (b - a))

// ---- the loop: the manifesto's drawing and designer (pages/Manifesto.tsx PlateLoop) -----------------------------------

/** s into the loop's layer: each node fading up and each arc drawing on, in the order the loop runs (the designer, the
 *  drawing it draws, the drawing answering back), each arc's label with its end */
export const LOOP_T = {
  designer: [0.9, 1.3] as const,
  top: [1.1, 1.9] as const,
  topLabel: [1.7, 2.1] as const,
  drawing: [1.8, 2.2] as const,
  bottom: [2.1, 2.9] as const,
  bottomLabel: [2.7, 3.1] as const,
}

/** The manifesto's loop, as Manifesto.tsx PlateLoop draws it (viewBox 480 x 212): its two arcs, the nodes and the arcs'
 *  labels, word for word */
export const LOOP = {
  view: [480, 212] as const,
  top: 'M150 66 C 200 22, 280 22, 330 66',
  bottom: 'M330 146 C 280 190, 200 190, 150 146',
  designer: { x: 100, y: 112, text: 'Designer' },
  drawing: { x: 380, y: 112, text: 'Drawing' },
  topLabel: { x: 240, y: 16, text: 'draws, revises' },
  bottomLabel: { x: 240, y: 206, text: 'figures report what they see' },
} as const

export interface LoopState {
  designer: number
  drawing: number
  /** each arc drawn on, 0..1, and its arrowhead shown as it lands */
  top: number
  bottom: number
  topHead: number
  bottomHead: number
  topLabel: number
  bottomLabel: number
}

/** an arc's arrowhead, shown over the last tenth of its draw */
const head = (k: number) => (k >= 1 ? 1 : clamp01((k - 0.9) / 0.1))

export function loopAt(local: number): LoopState {
  const top = ease(span(local, LOOP_T.top))
  const bottom = ease(span(local, LOOP_T.bottom))
  return {
    designer: ease(span(local, LOOP_T.designer)),
    drawing: ease(span(local, LOOP_T.drawing)),
    top,
    bottom,
    topHead: head(top),
    bottomHead: head(bottom),
    topLabel: ease(span(local, LOOP_T.topLabel)),
    bottomLabel: ease(span(local, LOOP_T.bottomLabel)),
  }
}

// ---- the corner: a wheelchair's turning circle that does not fit ---------------------------------------------------

/** m, in plan (x right, y down the screen): a corridor 1.2 m wide coming in from the left and turning up, walls 0.15 m
 *  thick, each leg running `leg` past the corner's inside; a wheelchair at the turn; and the 1.50 m turning circle it
 *  needs, centred in the corner's square, which runs 0.15 m into the two outer walls. Since 2026-12-10 (the author's
 *  ask) the legs stop short of the frame, so the drawing is one thing the frame can centre (`view`), and the warning
 *  is a popup on a leader from where the circle meets the wall (`callout`). */
const WIDTH = 1.2
const WALL = 0.15
const LEG = 1.4
/** m round the walls the view leaves */
const MARGIN = 0.15
export const CORNER = {
  width: WIDTH,
  wall: WALL,
  leg: LEG,
  /** the drawing's extent (x0, y0, x1, y1): the walls and a margin, its middle the drawing's */
  view: [-LEG - MARGIN, -LEG - MARGIN, WIDTH + WALL + MARGIN, WIDTH + WALL + MARGIN] as const,
  circle: { cx: 0.6, cy: 0.6, d: 1.5 },
  /** the chair's middle and its turn (degrees from +x: facing up and right, into the turn), and m back along its way it
   *  rolls in from */
  chair: { x: 0.6, y: 0.6, a: -45, from: 0.5 },
  /** the popup's leader: from the middle of where the circle runs into the right wall, out to the right (m), and the
   *  card's left middle a little past its end */
  callout: { at: [(WIDTH + 0.6 + 0.75) / 2, 0.6] as const, to: WIDTH + WALL + 0.45, card: WIDTH + WALL + 0.5 },
}

/** the walls' centrelines: the outer wall round the corner's outside, the inner round its inside, each leg stopping
 *  `leg` past the corner's inside */
export function cornerWalls(): { outer: string; inner: string } {
  const { width: w, wall, leg } = CORNER
  const o = w + wall / 2
  const i = -wall / 2
  return { outer: `M${-leg} ${o}H${o}V${-leg}`, inner: `M${-leg} ${i}H${i}V${-leg}` }
}

/** The turning circle as a path (four quarter arcs from its top, clockwise): drawn on as a stroke, it closes where it
 *  started (a <circle>, or two half arcs, drawn on by their pathLength left an eighth of it undrawn in Chrome) */
export function circlePath(): string {
  const { cx, cy, d } = CORNER.circle
  const r = d / 2
  const q = (x: number, y: number) => `A${r} ${r} 0 0 1 ${x} ${y}`
  return `M${cx} ${cy - r}${q(cx + r, cy)}${q(cx, cy + r)}${q(cx - r, cy)}${q(cx, cy - r)}`
}

/** Where the circle runs into the walls, as areas: each the part of the circle past a wall's face, closed along the
 *  face, to be hatched (a drawing's mark for a clash). Plan m. Pure. */
export function clashAreas(): string[] {
  return clashArcs().map((a) => `${a}Z`)
}

/** The circle's arcs past the corridor's outer walls (x past its width, y past its width): where it does not fit. Each
 *  as an SVG arc, in plan m. Pure. */
export function clashArcs(): string[] {
  const { cx, cy, d } = CORNER.circle
  const r = d / 2
  const w = CORNER.width
  const out: string[] = []
  // the right wall: x > w, between the angles where x = w (y down the screen, angles clockwise from +x)
  const a = Math.acos((w - cx) / r)
  const pt = (t: number) => `${(cx + r * Math.cos(t)).toFixed(4)} ${(cy + r * Math.sin(t)).toFixed(4)}`
  out.push(`M${pt(-a)}A${r} ${r} 0 0 1 ${pt(a)}`)
  // the bottom wall: y > w
  const b = Math.asin((w - cy) / r)
  out.push(`M${pt(b)}A${r} ${r} 0 0 1 ${pt(Math.PI - b)}`)
  return out
}

/** s into the corner's layer: the walls drawn on; the chair rolling in to the turn, fading up as it comes (a slide and
 *  fade); the circle drawn on round it; where it runs into the walls hatched; the leader drawn out from there, and the
 *  popup popping on at its end */
export const CORNER_T = {
  walls: [0.5, 1.3] as const,
  chair: [1.2, 2.0] as const,
  circle: [2.0, 2.9] as const,
  clash: [2.8, 3.2] as const,
  lead: [3.1, 3.4] as const,
  tag: [3.35, 3.7] as const,
}

/** the popup's scale as it pops on: from a little under its size */
export const TAG_FROM = 0.96

export interface CornerState {
  walls: number
  /** 0..1: the chair come in (its opacity, and how far of its way it has rolled) */
  chair: number
  circle: number
  clash: number
  /** 0..1: the leader drawn out */
  lead: number
  tag: { o: number; s: number }
}

export function cornerAt(local: number): CornerState {
  const k = easeOut(span(local, CORNER_T.tag))
  return {
    walls: ease(span(local, CORNER_T.walls)),
    chair: ease(span(local, CORNER_T.chair)),
    circle: ease(span(local, CORNER_T.circle)),
    clash: ease(span(local, CORNER_T.clash)),
    lead: ease(span(local, CORNER_T.lead)),
    tag: { o: k, s: TAG_FROM + (1 - TAG_FROM) * k },
  }
}

/** the chair's middle (plan m) as it rolls in: `from` back along its way, eased to its place */
export function chairAt(k: number): [number, number] {
  const { x, y, a, from } = CORNER.chair
  const back = from * (1 - k)
  const r = (a * Math.PI) / 180
  return [x - Math.cos(r) * back, y - Math.sin(r) * back]
}

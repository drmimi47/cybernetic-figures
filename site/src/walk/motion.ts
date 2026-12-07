import * as THREE from 'three'
import { mixSpec } from '../compose/motion'
import { VIEW } from '../perceive/perceptants'
import { easeTurn } from '../pose/moves'
import { BODIES } from '../three/body'
import type { Figure } from '../three/crowd'
import { DUTY, Gait } from '../three/gait'
import { applyPose, blankPose, evalPose, POSES, walkPose, type PoseName, type PoseSpec } from '../three/poses'
import { Rig } from '../three/rig'
import type { WalkData } from './data'

/** The walk-through section's loop, played by time. The older person stands on the plan, without a cane; Rhino's
 *  Gumball comes up at its feet (walk/gumball.ts), turned so its arrows lie apart from the drawing's camera
 *  (`gumYaw`), and a drawn cursor works it as a Rhino user would: onto a handle, which lights, and a drag (the first
 *  send by the x arrow, then the y arrow, each along its own axis; the next two by the floor's planar
 *  square), the gumball and a faint preview of the figure going with it to where the designer sends it; then onto the
 *  Z rotation arc, turned to the way it is to face there, and let go. Its steps are laid on the floor along v1's route,
 *  one after another; it turns, walks them, each foot landing on its print, stops and turns as the preview faces. At
 *  the first stop the view from its eyes opens over the drawing, nearly the window's size, with one of v1's remarks,
 *  and the cursor shows it can be looked round (left, right, up, down, and back); at each stop it leaves a short tag
 *  with its number, and as it walks on, a faint still of itself (a ghost, Compose's GHOST_ALPHA). At the last stop it
 *  fades into its own ghost, the drawing holds (three ghosts, every print, three tags), and a curtain of the paper
 *  closes over the jump back to the start.
 *
 *  The designer chooses every stop and heading (export_walk.py); the figure chooses nothing (ADR 0015).
 *
 *  The steps are the walk's own, so the feet land on them by construction: the gait (three/gait.ts, every walking
 *  figure's: its arms, trunk and pelvis from poses.ts `walkPose`, an ordinary walk with the arms swinging) carries the
 *  body along the route, the cycle advanced by the distance walked; each foot is then set where the gait puts it
 *  measured along the route rather than straight ahead of the body (`walkSpec`), so a planted foot stays put where the
 *  way bends too, and a print is where that foot stands flat. Standing, the body is in WALK_POSE; it eases into the walk
 *  and out of it over BLEND_M at each end (compose/motion.ts `mixSpec`), and its prints at a stop are its standing
 *  feet. Pure but for the rig it poses to measure: a time gives the pose, where the figure stands and which way it
 *  faces, and what the drawing shows. Plan (x, y) is world (x, -z). */

/** the pose it stands in: the plain one, no cane in its hand (the Perceive window's older person stands in `cane`) */
export const WALK_POSE = 'stand' satisfies PoseName
/** m/s: the walk's pace (not stated on the page) */
export const WALK_V = 1.2
/** m: the way over which it gets going from a standstill, and slows to one */
const EASE_M = 0.5
/** m: the way over which it eases from standing into the walk, and back */
export const BLEND_M = 0.45
/** the gait's phase as it sets off (cycles: the left heel lands at whole numbers) */
const PHASE0 = 0.62
/** deg: the pelvis pitched forward, as crowd.ts walks every body but an older person's with its cane */
const PITCH = 1
/** the stance's flat part, as shares of the stance (three/gait.ts: the foot is flat from 0.14 to 0.56; the middle of it
 *  is taken, as tests/gait.test.ts takes it) */
export const FLAT: [number, number] = [0.16, 0.54]
/** m: the span a heading is averaged over, so a bend is turned, not snapped (compose/motion.ts `Way.heading`) */
const SPAN = 0.6

// ---------------------------------------------------------------------------------------------------------------
// the timeline (s)

/** a handle of the gumball the cursor takes: an axis's arrow (moves along it), the floor's planar square (moves
 *  across the floor), the Z rotation arc (turns about the vertical) */
export type Handle = 'x' | 'y' | 'xy' | 'z'

/** the gumball comes up */
const GUM_IN = 0.3
/** s: a handle lit under the cursor before it is pressed (Rhino lights the handle under the pointer) */
const HOVER = 0.2
/** per send: the cursor sliding in as the gumball comes up, the handles it drags in turn (each for so long), the way
 *  from one handle to the next, the pause after letting go, the prints laid (the figure turns toward the way over the
 *  last `overlap` of it), and the pause at the stop before the next send (the first send is slow, the next two
 *  quicker) */
const SENDS: { cursorIn: number; grabs: [Handle, number][]; hop: number; pause: number; prints: number; overlap: number; dwell: number }[] = [
  {
    cursorIn: 0.45,
    grabs: [
      ['x', 0.7],
      ['y', 0.5],
      ['z', 0.75],
    ],
    hop: 0.34,
    pause: 0.15,
    prints: 0.8,
    overlap: 0.3,
    dwell: 0.1,
  },
  {
    cursorIn: 0.4,
    grabs: [
      ['xy', 0.6],
      ['z', 0.6],
    ],
    hop: 0.3,
    pause: 0.1,
    prints: 0.5,
    overlap: 0.25,
    dwell: 0.25,
  },
  {
    cursorIn: 0.4,
    grabs: [
      ['xy', 0.5],
      ['z', 0.5],
    ],
    hop: 0.3,
    pause: 0.1,
    prints: 0.5,
    overlap: 0.25,
    dwell: 0.3,
  },
]
/** s: turning on the spot toward the way, and at the stop to the preview's heading */
const TURN_OUT = 0.5
const TURN_IN = 0.55
/** s: the view from its eyes at the first stop: growing open from the figure, read before the cursor comes (it slides
 *  in over the last CURSOR_EYE of it), looked round (LOOK), held, and closing back to the figure */
const EYE_GROW = 0.5
const EYE_READ = 0.55
const CURSOR_EYE = 0.4
const EYE_AFTER = 0.2
const EYE_CLOSE = 0.45
/** the look round: each part's length (s) and the yaw (+ left) and pitch (+ up) it eases to, deg; from straight ahead
 *  and back to it */
export const LOOK: [number, number, number][] = [
  [0.6, 35, 0],
  [0.9, -35, 0],
  [0.45, 0, 0],
  [0.5, 0, 20],
  [0.75, 0, -20],
  [0.4, 0, 0],
]
/** deg: the most it is turned, either way */
export const LOOK_YAW = 35
export const LOOK_PITCH = 20
const LOOK_S = LOOK.reduce((s, [d]) => s + d, 0)
/** s: at the end it fades into its ghost, then all holds */
const FADE_OUT = 0.5
const HOLD = 1.1
/** s: the curtain over the wrap: closing at the end, opening at the start */
const CURTAIN_OUT = 0.45
const CURTAIN_BACK = 0.5
/** s: a print drawn in, and one coming up as a foot lands on it */
export const PRINT_IN = 0.18
export const PRINT_LAND = 0.12

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
export const mod = (a: number, n: number) => ((a % n) + n) % n
/** the shorter way round from `a` to `b`, `k` of the way */
function turn(a: number, b: number, k: number): number {
  let d = mod(b - a + Math.PI, Math.PI * 2) - Math.PI
  if (d === -Math.PI) d = Math.PI
  return a + d * k
}
/** a fade to the curtain over the last `out` s of a period, and back over the first `back` s (story/loops.ts) */
export const wrapCurtain = (u: number, period: number, out: number, back: number) =>
  Math.max(1 - smooth(u / back), smooth((u - (period - out)) / out))

/** A plan heading (counter-clockwise from +x) as a figure's (about +y, 0 facing +z) */
export const figureHeading = (planH: number) => planH + Math.PI / 2
/** and back */
export const planHeading = (figH: number) => figH - Math.PI / 2

// ---------------------------------------------------------------------------------------------------------------
// the route

/** v1's route as a way on the floor (world x, z), measured along its length; beyond its ends it runs straight on, so a
 *  foot behind its start or ahead of its end is laid where the walk would put it. */
export class Route {
  readonly length: number
  private readonly x: number[] = []
  private readonly z: number[] = []
  private readonly at: number[] = []

  constructor(line: [number, number][]) {
    let s = 0
    line.forEach(([px, py], i) => {
      const x = px
      const z = -py
      if (i > 0) {
        const d = Math.hypot(x - this.x[this.x.length - 1], z - this.z[this.z.length - 1])
        if (d < 1e-6) return
        s += d
      }
      this.x.push(x)
      this.z.push(z)
      this.at.push(s)
    })
    this.length = s
  }

  /** The point `s` m along it, into `out` (x, z). */
  point(s: number, out: { x: number; z: number }): { x: number; z: number } {
    const n = this.at.length
    let lo: number
    let hi: number
    if (s <= 0) [lo, hi] = [0, 1]
    else if (s >= this.length) [lo, hi] = [n - 2, n - 1]
    else {
      lo = 0
      hi = n - 1
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1
        if (this.at[mid] <= s) lo = mid
        else hi = mid
      }
    }
    const span = this.at[hi] - this.at[lo]
    const k = span > 0 ? (s - this.at[lo]) / span : 0
    out.x = this.x[lo] + (this.x[hi] - this.x[lo]) * k
    out.z = this.z[lo] + (this.z[hi] - this.z[lo]) * k
    return out
  }

  private readonly a = { x: 0, z: 0 }
  private readonly b = { x: 0, z: 0 }
  /** The way a figure faces `s` m along (about +y, 0 facing +z), averaged over SPAN round it. */
  heading(s: number): number {
    this.point(s - SPAN / 2, this.a)
    this.point(s + SPAN / 2, this.b)
    return Math.atan2(this.b.x - this.a.x, this.b.z - this.a.z)
  }
}

/** m along a way of `len` m, `t` s after setting off from a standstill at its start, slowing to one at its end */
export function along(t: number, len: number): number {
  const ta = (2 * EASE_M) / WALK_V
  const T = walkTime(len)
  if (t <= 0) return 0
  if (t >= T) return len
  if (t < ta) return EASE_M * (t / ta) ** 2
  if (t > T - ta) return len - EASE_M * ((T - t) / ta) ** 2
  return EASE_M + (t - ta) * WALK_V
}
/** s to walk a way of `len` m from a standstill to a standstill */
export const walkTime = (len: number) => (len + 2 * EASE_M) / WALK_V
/** s into a walk of `len` m at which it is `s` m along (`along` inverted) */
export function timeAlong(s: number, len: number): number {
  let lo = 0
  let hi = walkTime(len)
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2
    if (along(mid, len) < s) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

// ---------------------------------------------------------------------------------------------------------------
// the timeline

/** one handle taken: pressed at `at`, let go at `end` (lit from HOVER before) */
export interface Grab {
  handle: Handle
  at: number
  end: number
}

export interface Send {
  /** the stop's index */
  k: number
  /** the gumball comes up at the figure's feet; the cursor drags its handles in turn and lets go */
  gumAt: number
  grabs: Grab[]
  releaseAt: number
  /** its prints are laid from `printsAt` to `printsEnd` */
  printsAt: number
  printsEnd: number
  /** it turns toward the way, walks it, and turns at the stop to the heading the gumball was turned to */
  turnOutAt: number
  walkAt: number
  walkEnd: number
  arriveAt: number
  /** it sets off for the next stop (or fades into its ghost, at the last) */
  leaveAt: number
}

export interface Timeline {
  sends: Send[]
  /** the view from its eyes at the first stop: opens, is looked round (from `lookAt` to `lookEnd`), is closed */
  insetAt: number
  lookAt: number
  lookEnd: number
  insetEnd: number
  /** it fades into its ghost at the last stop, and all holds */
  fadeAt: number
  /** s: one pass */
  period: number
}

export function timeline(lengths: number[]): Timeline {
  const sends: Send[] = []
  let t = 0.3
  let insetAt = 0
  let lookAt = 0
  let lookEnd = 0
  let insetEnd = 0
  lengths.forEach((len, k) => {
    const c = SENDS[Math.min(k, SENDS.length - 1)]
    const gumAt = t
    let at = gumAt + Math.max(GUM_IN, c.cursorIn) + HOVER
    const grabs = c.grabs.map(([handle, dur], i) => {
      if (i > 0) at += c.hop
      const g = { handle, at, end: at + dur }
      at = g.end
      return g
    })
    const releaseAt = at
    const printsAt = releaseAt + c.pause
    const printsEnd = printsAt + c.prints
    const turnOutAt = printsEnd - c.overlap
    const walkAt = turnOutAt + TURN_OUT
    const walkEnd = walkAt + walkTime(len)
    const arriveAt = walkEnd + TURN_IN
    let leaveAt = arriveAt + c.dwell
    if (k === 0) {
      insetAt = arriveAt + 0.1
      lookAt = insetAt + EYE_GROW + EYE_READ
      lookEnd = lookAt + LOOK_S
      insetEnd = lookEnd + EYE_AFTER + EYE_CLOSE
      leaveAt = insetEnd + c.dwell
    }
    sends.push({ k, gumAt, grabs, releaseAt, printsAt, printsEnd, turnOutAt, walkAt, walkEnd, arriveAt, leaveAt })
    // the next send's gumball comes up as this one's dwell ends; its figure sets off once its prints are laid
    t = leaveAt
  })
  const last = sends[sends.length - 1]
  const fadeAt = last.leaveAt
  return { sends, insetAt, lookAt, lookEnd, insetEnd, fadeAt, period: fadeAt + FADE_OUT + HOLD + CURTAIN_OUT }
}

// ---------------------------------------------------------------------------------------------------------------
// the figure

/** One print: where a foot stands flat (its sole's middle, world x, z), the way it points (about +y), which foot, the
 *  stop it walks to, when it is drawn in and when its foot lands on it. */
export interface Print {
  x: number
  z: number
  yaw: number
  side: 'L' | 'R'
  k: number
  showAt: number
  landAt: number
  /** a walking step: the s into the loop over which its foot stands flat (a stop's standing feet: null) */
  flat: [number, number] | null
}

export interface FigureState {
  /** world x, z under the body; the way it faces (about +y) */
  x: number
  z: number
  heading: number
  spec: PoseSpec
  /** walking, and the gait's phase */
  walking: boolean
  phase: number
  /** 0..1: the live figure's strength (it fades into its ghost at the end) */
  alpha: number
}

interface Leg {
  route: Route
  len: number
  /** figure headings: setting off along the way, arriving, and the one the designer turned it to at the stop */
  out: number
  in: number
  face: number
  /** world x, z of the stop */
  x: number
  z: number
}

const SIDES = ['L', 'R'] as const

/** The figure, its prints and the timeline, for one body on one export. */
export class Walker {
  readonly rig: Rig
  readonly gait: Gait
  readonly stride: number
  readonly legs: Leg[]
  readonly tl: Timeline
  readonly prints: Print[] = []
  readonly start: { x: number; z: number; heading: number }
  private readonly stand: PoseSpec
  private readonly pose = blankPose()
  private readonly p = { x: 0, z: 0 }
  private readonly q = { x: 0, z: 0 }
  private readonly v = new THREE.Vector3()
  private readonly ankle = { L: new THREE.Vector3(), R: new THREE.Vector3() }
  private readonly want = { L: { x: 0, z: 0 }, R: { x: 0, z: 0 } }
  private readonly shift: [number, number] = [0, 0]
  private readonly abd: [number, number] = [0, 0]
  private readonly twist: [number, number] = [0, 0]
  /** the walk's pose, made anew each frame into the same object */
  private readonly walking: PoseSpec = {}

  constructor(data: WalkData) {
    this.rig = new Rig(BODIES[data.body.type])
    this.gait = new Gait(this.rig, WALK_V)
    this.stride = this.gait.setSpeed(WALK_V).stride
    this.stand = POSES[WALK_POSE]
    this.start = { x: data.start.x, z: -data.start.y, heading: figureHeading(data.start.h) }
    this.legs = data.stops.map((s) => {
      const route = new Route(s.route.line)
      return {
        route,
        len: route.length,
        out: route.heading(0),
        in: route.heading(route.length),
        face: figureHeading(s.h),
        x: s.x,
        z: -s.y,
      }
    })
    this.tl = timeline(this.legs.map((l) => l.len))
    this.layPrints()
  }

  /** the gait's phase `s` m along a way */
  phaseAt(s: number): number {
    return s / this.stride + PHASE0
  }

  /** 0..1: how far the body is into the walk `s` m along a way of `len` m (0 standing at either end) */
  static weight(s: number, len: number): number {
    return Math.min(smooth(s / BLEND_M), smooth((len - s) / BLEND_M))
  }

  /** Place the rig: its root at (x, z) facing `heading`, posed by `spec`. */
  place(x: number, z: number, heading: number, spec: PoseSpec): void {
    const rig = this.rig
    rig.j.root.position.set(x, 0, z)
    rig.j.root.rotation.set(0, heading, 0)
    applyPose(rig, evalPose(spec, rig, this.pose))
    rig.update()
  }

  /** The walk's pose `s` m along leg `k`, each foot set where the gait puts it measured along the route (so a planted
   *  foot stays put where the way bends), into `spec`; leaves the rig placed in it. Two corrections, each measured on
   *  the rig: the feet's distance along the way by the gait's `shift`, their distance across it by the hips' abduction,
   *  and each foot turned to the way where it stands by the hips' twist. */
  walkSpec(k: number, s: number, spec: PoseSpec): PoseSpec {
    const leg = this.legs[k]
    const phase = this.phaseAt(s)
    const heading = leg.route.heading(s)
    const sin = Math.sin(heading)
    const cos = Math.cos(heading)
    const at = leg.route.point(s, this.p)
    const rig = this.rig
    Object.assign(spec, walkPose(phase + 0.25, 1))
    spec.pelvis = [PITCH, 0, 0]
    this.shift[0] = this.shift[1] = 0
    this.abd[0] = this.abd[1] = 0
    const twist = this.twist
    twist[0] = twist[1] = 0
    for (let pass = 0; pass < 3; pass++) {
      this.gait.legs(phase, spec, PITCH, this.shift)
      SIDES.forEach((side, i) => {
        const limb = side === 'L' ? spec.legL! : spec.legR!
        limb.abd = (limb.abd ?? 2) + this.abd[i]
        limb.twist = twist[i]
      })
      this.place(at.x, at.z, heading, spec)
      SIDES.forEach((side, i) => {
        const a = this.ankle[side].setFromMatrixPosition(rig.j[`ankle${side}`].matrixWorld)
        const dx = a.x - at.x
        const dz = a.z - at.z
        // the ankle across (its left, +) and along (forward, +) the body's way
        const across = dx * cos - dz * sin
        const fwd = dx * sin + dz * cos
        if (pass === 0) {
          // where the gait means it: as far along the way, as far across it there
          const u = s + fwd
          const h = leg.route.heading(u)
          const w = leg.route.point(u, this.q)
          this.want[side].x = w.x + Math.cos(h) * across
          this.want[side].z = w.z - Math.sin(h) * across
          let d = h - heading
          d = mod(d + Math.PI, Math.PI * 2) - Math.PI
          twist[i] = ((side === 'L' ? 1 : -1) * d * 180) / Math.PI
        }
        // what is left to go, in the body's frame
        const ex = this.want[side].x - a.x
        const ez = this.want[side].z - a.z
        const eAcross = ex * cos - ez * sin
        const eFwd = ex * sin + ez * cos
        this.shift[i] += eFwd
        const limb = side === 'L' ? spec.legL! : spec.legR!
        const reach = rig.thigh + rig.shin * Math.cos(((limb.bend ?? 0) * Math.PI) / 180)
        this.abd[i] += (((side === 'L' ? 1 : -1) * eAcross) / Math.max(0.2, reach)) * (180 / Math.PI)
      })
    }
    // the last corrections applied, and the rig left in them
    this.gait.legs(phase, spec, PITCH, this.shift)
    SIDES.forEach((side, i) => {
      const limb = side === 'L' ? spec.legL! : spec.legR!
      limb.abd = (limb.abd ?? 2) + this.abd[i]
      limb.twist = twist[i]
    })
    this.place(at.x, at.z, heading, spec)
    return spec
  }

  /** A foot's sole on the floor in the rig as it is placed: its middle (x, z) and the way it points. */
  sole(side: 'L' | 'R', out: { x: number; z: number; yaw: number }): { x: number; z: number; yaw: number } {
    const m = this.rig.j[`ankle${side}`].matrixWorld
    const { sole } = this.rig
    const heel = this.v.set(0, sole.y, sole.heel).applyMatrix4(m)
    const hx = heel.x
    const hz = heel.z
    const toe = this.v.set(0, sole.y, sole.toe).applyMatrix4(m)
    out.x = (hx + toe.x) / 2
    out.z = (hz + toe.z) / 2
    out.yaw = Math.atan2(toe.x - hx, toe.z - hz)
    return out
  }

  /** The prints: each walking step whose foot stands flat with the body wholly in the walk, then the standing feet at
   *  the stop, for each stop in turn; each drawn in during its send's `prints` and landed on as its foot comes down. */
  private layPrints(): void {
    const spec: PoseSpec = {}
    const out = { x: 0, z: 0, yaw: 0 }
    this.legs.forEach((leg, k) => {
      const send = this.tl.sends[k]
      const mine: Print[] = []
      // the heels' landings: the left's at whole phases, the right's half a cycle after
      const first = Math.floor(PHASE0) - 1
      for (let n = first; ; n += 0.5) {
        const side = Number.isInteger(n) ? 'L' : 'R'
        const strike = (n - PHASE0) * this.stride
        if (strike > leg.len) break
        const a = (n + FLAT[0] * DUTY - PHASE0) * this.stride
        const b = (n + FLAT[1] * DUTY - PHASE0) * this.stride
        if (a < BLEND_M || b > leg.len - BLEND_M) continue
        const mid = (a + b) / 2
        this.walkSpec(k, mid, spec)
        this.sole(side, out)
        mine.push({
          ...out,
          side,
          k,
          showAt: 0,
          landAt: send.walkAt + timeAlong(Math.max(0, strike), leg.len),
          flat: [send.walkAt + timeAlong(a, leg.len), send.walkAt + timeAlong(b, leg.len)],
        })
      }
      // standing at the stop, turned as the designer turned it
      this.place(leg.x, leg.z, leg.face, this.stand)
      for (const side of SIDES) {
        this.sole(side, out)
        mine.push({ ...out, side, k, showAt: 0, landAt: send.arriveAt - TURN_IN * 0.3, flat: null })
      }
      mine.forEach((p, i) => {
        p.showAt = send.printsAt + (i / Math.max(1, mine.length - 1)) * (send.printsEnd - send.printsAt - PRINT_IN)
      })
      this.prints.push(...mine)
    })
  }

  /** The figure `t` s into the loop, into `out`. */
  at(t: number, out: FigureState): FigureState {
    const { sends, fadeAt, period } = this.tl
    const u = mod(t, period)
    out.walking = false
    out.phase = 0
    out.alpha = 1 - smooth((u - fadeAt) / FADE_OUT)
    // where it stands before each send sets it off: the start, or the last stop
    let k = sends.length - 1
    while (k > 0 && u < sends[k].turnOutAt) k--
    const send = sends[k]
    const leg = this.legs[k]
    const fromX = k === 0 ? this.start.x : this.legs[k - 1].x
    const fromZ = k === 0 ? this.start.z : this.legs[k - 1].z
    const fromH = k === 0 ? this.start.heading : this.legs[k - 1].face
    if (u < send.walkAt) {
      // standing where it was, turning toward the way once its prints are laid
      out.x = fromX
      out.z = fromZ
      out.heading = turn(fromH, leg.out, easeTurn((u - send.turnOutAt) / TURN_OUT))
      out.spec = this.stand
      return out
    }
    if (u < send.walkEnd) {
      const s = along(u - send.walkAt, leg.len)
      const w = Walker.weight(s, leg.len)
      const spec = this.walkSpec(k, s, this.walking)
      const p = leg.route.point(s, this.p)
      out.x = p.x
      out.z = p.z
      out.heading = leg.route.heading(s)
      out.spec = w >= 1 ? spec : mixSpec(this.stand, spec, w)
      out.walking = true
      out.phase = this.phaseAt(s)
      return out
    }
    // at the stop, turning to the heading it was sent with
    out.x = leg.x
    out.z = leg.z
    out.heading = turn(leg.in, leg.face, easeTurn((u - send.walkEnd) / TURN_IN))
    out.spec = this.stand
    return out
  }
}

// ---------------------------------------------------------------------------------------------------------------
// what the drawing shows round the figure

export interface Overlay {
  /** Rhino's Gumball at the figure's feet: its strength, its middle (plan x, y), the way it is turned (its X, rad ccw
   *  from the plan's: GUM_YAW), how far its Z arc has been turned (rad, ccw), and the handle lit under the cursor (and
   *  how lit, 0..1) */
  gum: { a: number; x: number; y: number; yaw: number; rot: number; hot: Handle | null; lit: number }
  /** the faint figure the gumball carries: its strength, where it stands (plan) and the way it faces (plan, ccw from
   *  +x) */
  preview: { a: number; x: number; y: number; h: number }
  /** the drawn cursor: strength, pressed 0..1, and where its tip is: round the gumball in its units (plan axes, `eye`
   *  false), or over the view from the eyes as shares of its box from its middle (+x right, +y down, `eye` true) */
  cursor: { a: number; down: number; eye: boolean; x: number; y: number }
  /** the view from its eyes: open 0..1 (it grows from the figure), its caption 0..1, the camera turned (deg: yaw + to
   *  the left, pitch + up), the look round's hints shown 0..1 and each lit 0..1 (left, right, up, down) */
  eye: { open: number; caption: number; yaw: number; pitch: number; look: number; hint: [number, number, number, number] }
  /** each stop's tag, 0..1 */
  tags: number[]
  /** each stop's ghost shown */
  ghosts: boolean[]
  /** the curtain over the wrap, 0..1 */
  curtain: number
}

/** The gumball's measures, in its own units (an arrow's reach is 1; walk/scene.ts sizes it on the screen as Rhino
 *  does): each arrow's shaft (from, to) and radius, its cone head's radius (to 1), the scale box on the shaft just
 *  inside the head, the rotation arcs' radius and tube and the gap they leave at each axis (rad), the floor's planar
 *  square's middle (along X and Y) and size, the middle's ball, the halo and the lit line round each part, and the fan
 *  swept as the Z arc turns (from, to). One weight for every line: the shafts', the arcs'. */
export const GUM = {
  shaft: [0.1, 0.8] as const,
  shaftR: 0.0105,
  headR: 0.044,
  box: 0.68,
  boxS: 0.05,
  arcR: 0.5,
  arcT: 0.0105,
  arcGap: 0.13,
  square: 0.25,
  squareS: 0.12,
  ball: 0.034,
  halo: 0.017,
  line: 0.0095,
  wedge: [0.08, 0.47] as const,
}

/** A camera's view (perceive/perceptants.ts VIEW: deg, azimuth from the south turning west, and elevation) */
type View = { az: number; el: number }

/** rad: where the gumball's X, Y and Z arrows point on the screen (ccw from the screen's right), the gumball turned
 *  `yaw` (its X, rad ccw from the plan's x), seen from `view` (an orthographic camera, as walk/scene.ts sets it). The
 *  screen's right runs along the plan at the azimuth, the floor is drawn foreshortened up and down by the elevation's
 *  sine, and Z is straight up. */
export function gumScreen(yaw: number, view: View, out: [number, number, number]): [number, number, number] {
  const az = (view.az * Math.PI) / 180
  const k = Math.sin((view.el * Math.PI) / 180)
  out[0] = Math.atan2(k * Math.sin(yaw - az), Math.cos(yaw - az))
  out[1] = Math.atan2(k * Math.cos(yaw - az), -Math.sin(yaw - az))
  out[2] = Math.PI / 2
  return out
}

/** rad: how open the gumball reads on the screen: the least angle there between two of its arrows (close together,
 *  they crowd each other), and the least by which two of them fall short of opposite (nearly opposite, the rotation arc
 *  between them is seen edge-on, over their shafts), added */
export function gumOpen(yaw: number, view: View): number {
  const a = gumScreen(yaw, view, [0, 0, 0])
  let least = Math.PI
  let short = Math.PI
  for (let i = 0; i < 3; i++)
    for (let j = i + 1; j < 3; j++) {
      const g = Math.abs(mod(a[i] - a[j] + Math.PI, Math.PI * 2) - Math.PI)
      least = Math.min(least, g)
      short = Math.min(short, Math.PI - g)
    }
  return least + short
}

/** The way the gumball is turned (its X, rad ccw from the plan's x; Rhino's gumball aligned to the object), from the
 *  drawing's camera: the turn, searched by the degree, at which it reads most open (`gumOpen`): Z straight up, X and Y
 *  one each side of straight down, X to the left as a right hand's axes fall, every rotation arc open. The camera does
 *  not move, so every send takes the same; an arrow's drag carries the gumball along it as far as the way to the stop
 *  runs along it, forward or back (the first send's x arrow 4.9 m out, its y arrow 1.5 m back). */
export function gumYaw(view: View): number {
  let best = 0
  let bestOpen = -1
  for (let d = 0; d < 360; d++) {
    const yaw = (d * Math.PI) / 180
    const open = gumOpen(yaw, view)
    if (open > bestOpen + 1e-9) {
      best = yaw
      bestOpen = open
    }
  }
  return mod(best + Math.PI, Math.PI * 2) - Math.PI
}
export const GUM_YAW = gumYaw(VIEW)

/** A point in the gumball's own units (along its X and Y) as the plan's, the gumball turned `yaw`, into `out` */
function gumToPlan(u: number, v: number, yaw: number, out: { x: number; y: number }): { x: number; y: number } {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  out.x = u * c - v * s
  out.y = u * s + v * c
  return out
}

/** where the cursor takes each handle, in the gumball's units round its middle (plan axes), the gumball turned `yaw`:
 *  an arrow by its head, the floor's square by its middle, the Z arc half way along it (turned `rot` as it is dragged) */
export function grabPoint(h: Handle, yaw: number, rot: number, out: { x: number; y: number }): { x: number; y: number } {
  const head = (GUM.shaft[1] + 1) / 2
  if (h === 'x') return gumToPlan(head, 0, yaw, out)
  if (h === 'y') return gumToPlan(0, head, yaw, out)
  if (h === 'xy') return gumToPlan(GUM.square, GUM.square, yaw, out)
  return gumToPlan(GUM.arcR * Math.cos(Math.PI / 4 + rot), GUM.arcR * Math.sin(Math.PI / 4 + rot), yaw, out)
}
/** where the cursor comes in from (the gumball's own units, along its X and Y: below it on the screen, a little to the
 *  left), and the way it goes after letting go (plan axes: down and to the right on the screen) */
const ENTER = [1.25, 0.95]
const AWAY = [0.9, -0.9]
/** the faint figure the gumball carries (Compose's ghosts are 0.26) */
export const PREVIEW_ALPHA = 0.3

export function blankOverlay(n: number): Overlay {
  return {
    gum: { a: 0, x: 0, y: 0, yaw: GUM_YAW, rot: 0, hot: null, lit: 0 },
    preview: { a: 0, x: 0, y: 0, h: 0 },
    cursor: { a: 0, down: 0, eye: false, x: 0, y: 0 },
    eye: { open: 0, caption: 0, yaw: 0, pitch: 0, look: 0, hint: [0, 0, 0, 0] },
    tags: Array.from({ length: n }, () => 0),
    ghosts: Array.from({ length: n }, () => false),
    curtain: 0,
  }
}

/** The view from the eyes `u` s into the loop, into `e`. */
function eyeAt(tl: Timeline, u: number, e: Overlay['eye']): void {
  e.open = smooth((u - tl.insetAt) / EYE_GROW) * (1 - smooth((u - (tl.insetEnd - EYE_CLOSE)) / EYE_CLOSE))
  e.caption = smooth((u - tl.insetAt - EYE_GROW * 0.7) / 0.3) * (1 - smooth((u - (tl.insetEnd - EYE_CLOSE - 0.1)) / 0.2))
  e.look = smooth((u - tl.lookAt + 0.3) / 0.3) * (1 - smooth((u - tl.lookEnd) / 0.3))
  e.hint.fill(0)
  let yaw = 0
  let pitch = 0
  let t0 = tl.lookAt
  for (const [dur, y, p] of LOOK) {
    if (u >= t0 + dur) {
      yaw = y
      pitch = p
      t0 += dur
      continue
    }
    if (u > t0) {
      const k = (u - t0) / dur
      const m = smooth(k)
      // lit while it moves that way, most in the middle of the move
      const on = Math.sin(Math.PI * k)
      if (y > yaw) e.hint[0] = on
      else if (y < yaw) e.hint[1] = on
      if (p > pitch) e.hint[2] = on
      else if (p < pitch) e.hint[3] = on
      yaw += (y - yaw) * m
      pitch += (p - pitch) * m
    }
    break
  }
  e.yaw = yaw
  e.pitch = pitch
}

/** The share of the window the view from the eyes takes, open, in each direction */
export const EYE_SHARE = 0.9

/** The view from the eyes' box in a window `w` by `h` px, open `open` (0..1): nearly the window, in its middle, grown
 *  from `from` (the figure on the screen, px), into `out` (px from the window's top left). */
export function eyeRect(
  w: number,
  h: number,
  open: number,
  from: { x: number; y: number },
  out: { x: number; y: number; w: number; h: number },
): { x: number; y: number; w: number; h: number } {
  const k = clamp01(open)
  const s = 0.06 + 0.94 * k
  const cx = from.x + (w / 2 - from.x) * k
  const cy = from.y + (h / 2 - from.y) * k
  out.w = w * EYE_SHARE * s
  out.h = h * EYE_SHARE * s
  out.x = cx - out.w / 2
  out.y = cy - out.h / 2
  return out
}

const P = { x: 0, y: 0 }
const Q = { x: 0, y: 0 }

/** What the drawing shows round the figure `t` s into the loop, into `o`. */
export function overlayAt(data: WalkData, tl: Timeline, t: number, o: Overlay): Overlay {
  const u = mod(t, tl.period)
  const { sends } = tl
  o.curtain = wrapCurtain(u, tl.period, CURTAIN_OUT, CURTAIN_BACK)
  eyeAt(tl, u, o.eye)
  sends.forEach((s, k) => {
    o.tags[k] = smooth((u - s.arriveAt + 0.15) / 0.35)
    // its ghost is left as it turns to go on (or, at the last stop, as it fades into it)
    o.ghosts[k] = u >= ghostAt(tl, k)
  })
  // the send under way: the last whose gumball has come up
  let k = sends.length - 1
  while (k > 0 && u < sends[k].gumAt) k--
  const s = sends[k]
  const stop = data.stops[k]
  const from = k === 0 ? data.start : data.stops[k - 1]
  // the gumball, through its grabs: an arrow moves it along its own axis (the way to the stop taken apart along the
  // gumball's X and Y), the floor's square across the floor, the arc turns it from the way the figure faces to the
  // way the designer sends it to face (the shorter way round)
  const yaw = GUM_YAW
  const delta = turn(from.h, stop.h, 1) - from.h
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const dx = stop.x - from.x
  const dy = stop.y - from.y
  const alongX = dx * cy + dy * sy
  const alongY = -dx * sy + dy * cy
  let kx = 0
  let ky = 0
  let rot = 0
  for (const g of s.grabs) {
    const m = easeTurn((u - g.at) / (g.end - g.at))
    if (g.handle === 'x' || g.handle === 'xy') kx = Math.max(kx, m)
    if (g.handle === 'y' || g.handle === 'xy') ky = Math.max(ky, m)
    if (g.handle === 'z') rot = delta * m
  }
  // once both are dragged all the way, exactly the stop
  const x = kx === 1 && ky === 1 ? stop.x : from.x + alongX * kx * cy - alongY * ky * sy
  const y = kx === 1 && ky === 1 ? stop.y : from.y + alongX * kx * sy + alongY * ky * cy
  o.gum.x = x
  o.gum.y = y
  o.gum.yaw = yaw
  o.gum.rot = rot
  o.gum.a = u < s.gumAt ? 0 : smooth((u - s.gumAt) / GUM_IN) * (1 - smooth((u - s.releaseAt - 0.15) / 0.35))
  o.gum.hot = null
  o.gum.lit = 0
  let down = 0
  for (const g of s.grabs) {
    if (u >= g.at - HOVER && u < g.end + 0.12) {
      o.gum.hot = g.handle
      o.gum.lit = smooth((u - g.at + HOVER) / 0.08) * (1 - smooth((u - g.end) / 0.12))
    }
    down = Math.max(down, smooth((u - g.at + 0.08) / 0.08) * (1 - smooth((u - g.end) / 0.08)))
  }
  // the faint figure it carries, there until the figure has walked into it
  o.preview.a = PREVIEW_ALPHA * smooth((u - s.grabs[0].at) / 0.25) * (1 - smooth((u - s.walkEnd + 0.3) / 0.6))
  o.preview.x = x
  o.preview.y = y
  o.preview.h = from.h + rot
  const c = o.cursor
  if (u >= tl.insetAt && u < tl.insetEnd) {
    // over the view from the eyes: in, pressed, dragged left, right, up and down as the view turns, let go, away
    const inK = smooth((u - (tl.lookAt - CURSOR_EYE - 0.1)) / CURSOR_EYE)
    const away = smooth((u - tl.lookEnd - 0.1) / 0.4)
    c.eye = true
    c.x = 0.3 * (1 - inK) - (o.eye.yaw / LOOK_YAW) * 0.2 + 0.3 * away
    c.y = 0.26 * (1 - inK) - (o.eye.pitch / LOOK_PITCH) * 0.15 + 0.26 * away
    c.a = inK * (1 - away)
    c.down = smooth((u - tl.lookAt + 0.08) / 0.08) * (1 - smooth((u - tl.lookEnd) / 0.08))
    return o
  }
  // round the gumball: in from beside it onto the first handle, from each handle to the next, away after letting go
  const cIn = SENDS[Math.min(k, SENDS.length - 1)].cursorIn
  const g0 = s.grabs[0]
  const inK = smooth((u - (g0.at - HOVER - cIn)) / cIn)
  c.eye = false
  c.down = down
  c.a = inK * (1 - smooth((u - s.releaseAt - 0.15) / 0.45))
  grabPoint(g0.handle, yaw, rot, P)
  gumToPlan(ENTER[0], ENTER[1], yaw, Q)
  c.x = Q.x + (P.x - Q.x) * inK
  c.y = Q.y + (P.y - Q.y) * inK
  s.grabs.forEach((g, i) => {
    if (u < g.at - HOVER) return
    const next = s.grabs[i + 1]
    grabPoint(g.handle, yaw, rot, P)
    if (!next) {
      const away = smooth((u - s.releaseAt - 0.1) / 0.5)
      c.x = P.x + AWAY[0] * away
      c.y = P.y + AWAY[1] * away
      return
    }
    grabPoint(next.handle, yaw, rot, Q)
    const m = easeTurn((u - g.end) / (next.at - HOVER - g.end))
    c.x = P.x + (Q.x - P.x) * m
    c.y = P.y + (Q.y - P.y) * m
  })
  return o
}

/** A crowd's figure posed as `st` says, never marked walking: crowd.ts draws an older person's cane while it stands
 *  in the `cane` pose or is marked walking (Crowd.write), and this section's figure has none; its walk is posed here
 *  (`Walker.walkSpec`), so the mark would add nothing but the cane. */
export function poseFigure(f: Figure, st: FigureState): void {
  f.pos.set(st.x, 0, st.z)
  f.heading = st.heading
  evalPose(st.spec, f.rig, f.pose)
  f.walking = false
  f.phase = st.phase
  f.shadow = st.alpha
  f.dirty = true
}

/** A crowd's figure made this section's: standing in WALK_POSE, no cane, no glow. */
export function bareFigure(f: Figure): Figure {
  f.setPose(WALK_POSE, 0)
  f.walking = false
  f.glow = 0
  return f
}

/** s into the loop at which stop `k`'s ghost is left */
export const ghostAt = (tl: Timeline, k: number) => (k + 1 < tl.sends.length ? tl.sends[k + 1].turnOutAt : tl.fadeAt)

/** s into the loop shown still when the reader asks for less motion: the end, held (three ghosts, every print, the
 *  tags) */
export const stillAt = (tl: Timeline) => tl.fadeAt + FADE_OUT + HOLD * 0.5

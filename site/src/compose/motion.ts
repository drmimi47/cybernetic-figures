import { KEYS, easeTurn, mixKey, solveLegs, type Key } from '../pose/moves'
import { Gait } from '../three/gait'
import { walkPose, type Limb, type PoseSpec } from '../three/poses'
import type { Rig } from '../three/rig'
import { groundAt, type Ground } from './picture'

/** The Compose window's loop, played by time: one mannequin walks in from the picture's right, in front of the
 *  colonnade by the sea and behind the drums and the broken column (hidden by it as it passes), comes forward between
 *  the column and the carved pedestal and round to the rubble in front, turns and sits on it, rests leaning forward,
 *  stands, and walks on out of the picture to the right. The picture is read first, its outlines picked out one by one, near to
 *  far named; then the still frames of the figure along its way appear as faint ghosts, a chronophotograph, and the
 *  live figure walks through them. At the end the figure has gone, the ghosts and the outlines fade, and the loop
 *  starts again on the bare picture, so the last frame and the first are the same picture.
 *
 *  Motion as NVIDIA's MotionBricks makes it (SIGGRAPH 2026, named here and in the README only): a few target poses,
 *  the motion between them filled in. The walk is the site's gait (three/gait.ts, its feet planted where they land,
 *  as every walking figure on the site walks, its arms from poses.ts `walkPose`); arriving, turning, sitting down,
 *  resting and getting up are blends between key poses of the site's pose library (pose/moves.ts: standing, seated
 *  and seated leaning forward, the legs solved to where the feet stand by `solveLegs`). Pure: a time gives the pose,
 *  where the figure stands and which way it faces. */

/** m/s: the walk */
export const WALK_V = 1.35
/** m: the way over which it slows to a stop, and gets going again */
const EASE_M = 0.9
/** The way in and the way out, on the ground, as picture points (px) on the floor of the picture: from off its right
 *  edge in front of the colonnade (row 752, behind the drums' foot at 795 and the column's at 815), behind the column,
 *  then forward between it and the pedestal and round to stand in front of the seat; out from there to the right, in
 *  front of the stack, off the picture. */
export const WAY_IN: [number, number][] = [
  [866, 752],
  [700, 754],
  [520, 756],
  [380, 759],
  [262, 764],
  [196, 784],
  [204, 846],
  [232, 900],
  [290, 916],
  [334, 918],
]
export const WAY_OUT: [number, number][] = [
  [334, 918],
  [420, 934],
  [600, 958],
  [800, 978],
  [1060, 996],
]

/** s: when it sets off from beyond the picture's right edge (the outlines are being picked out) */
const SET_OFF = 0.4
/** s: the turn on the spot from the way's end to face the camera, the walk easing into standing */
const TURN_IN = 0.9
/** s: from standing to seated (feet planted, the pelvis lowered back onto the seat) */
const SIT_DOWN = 1.3
/** s: from seated upright to leaning forward, forearms on the thighs */
const LEAN_IN = 1.0
/** s: resting, leaning forward */
const REST = 1.5
/** s: from leaning forward to standing */
const GET_UP = 1.4
/** s: the turn toward the way out, standing easing into the walk */
const TURN_OUT = 0.7
/** s: after it has gone, the ghosts and the outlines fade to the bare picture */
const TAIL = 0.9

/** m: the seat's height above the ground at the rubble, and how far behind the feet the pelvis comes to rest on it */
export const SEAT_M = 0.3
const SEAT_BACK = 0.55

// ---------------------------------------------------------------------------------------------------------------
// the ways

interface WayPoint {
  x: number
  z: number
  /** radians about +y: 0 faces the camera (+z), +pi/2 the picture's right */
  heading: number
}

/** A way on the ground: a Catmull-Rom curve through its points (picture px, read onto the ground), measured along its
 *  length so the figure keeps its pace on it. */
export class Way {
  readonly length: number
  private readonly pts: Ground[] = []
  private readonly at: number[] = []

  constructor(picture: [number, number][], samples = 40) {
    const g = picture.map(([px, py]) => groundAt(px, py))
    const P = (i: number) => g[Math.max(0, Math.min(g.length - 1, i))]
    for (let i = 0; i < g.length - 1; i++) {
      const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)]
      for (let k = 0; k < samples; k++) {
        const t = k / samples
        const t2 = t * t
        const t3 = t2 * t
        const cr = (a: number, b: number, c: number, d: number) =>
          0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
        this.pts.push({ x: cr(p0.x, p1.x, p2.x, p3.x), z: cr(p0.z, p1.z, p2.z, p3.z) })
      }
    }
    this.pts.push(g[g.length - 1])
    let s = 0
    this.at.push(0)
    for (let i = 1; i < this.pts.length; i++) {
      s += Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].z - this.pts[i - 1].z)
      this.at.push(s)
    }
    this.length = s
  }

  /** The point `s` m along it (held at its ends), and the way it faces there. */
  point(s: number): WayPoint {
    const c = Math.max(0, Math.min(this.length, s))
    let lo = 0
    let hi = this.at.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (this.at[mid] <= c) lo = mid
      else hi = mid
    }
    const a = this.pts[lo]
    const b = this.pts[hi]
    const span = this.at[hi] - this.at[lo]
    const k = span > 0 ? (c - this.at[lo]) / span : 0
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, heading: Math.atan2(b.x - a.x, b.z - a.z) }
  }

  /** The way it faces `s` m along, averaged over a stride's length round it, so a corner is turned, not snapped */
  heading(s: number, span = 0.6): number {
    const a = this.point(s - span / 2)
    const b = this.point(s + span / 2)
    return Math.atan2(b.x - a.x, b.z - a.z)
  }
}

export const WAY_IN_G = new Way(WAY_IN)
export const WAY_OUT_G = new Way(WAY_OUT)

// ---------------------------------------------------------------------------------------------------------------
// timing

/** s to walk `len` m from a standstill, slowing to one at the end (or getting going at the start): at WALK_V but over
 *  the first or last EASE_M, where the pace eases (a quadratic, so the speed never jumps) */
const easedTime = (len: number) => (len - EASE_M) / WALK_V + (2 * EASE_M) / WALK_V

/** m along a way of `len` m, `t` s after setting off at full pace and slowing to a stop at its end */
function sArriving(t: number, len: number): number {
  const cruise = (len - EASE_M) / WALK_V
  if (t <= 0) return 0
  if (t < cruise) return t * WALK_V
  const T = (2 * EASE_M) / WALK_V
  const u = Math.min(1, (t - cruise) / T)
  return len - EASE_M + EASE_M * (1 - (1 - u) * (1 - u))
}

/** m along a way, `t` s after getting going from a standstill at its start */
function sLeaving(t: number): number {
  if (t <= 0) return 0
  const T = (2 * EASE_M) / WALK_V
  if (t < T) {
    const u = t / T
    return EASE_M * u * u
  }
  return EASE_M + (t - T) * WALK_V
}

/** s into the loop: it arrives where it sits, turns, sits, leans, rests, gets up, turns and walks out */
export const ARRIVE_AT = SET_OFF + easedTime(WAY_IN_G.length)
export const SIT_AT = ARRIVE_AT + TURN_IN
export const LEAN_AT = SIT_AT + SIT_DOWN
export const REST_AT = LEAN_AT + LEAN_IN
export const UP_AT = REST_AT + REST
export const TURN_OUT_AT = UP_AT + GET_UP
export const LEAVE_AT = TURN_OUT_AT + TURN_OUT
/** s: off the picture, the way out walked to its end */
export const GONE_AT = LEAVE_AT + (2 * EASE_M) / WALK_V + (WAY_OUT_G.length - EASE_M) / WALK_V
/** s: one pass of the loop */
export const COMPOSE_S = GONE_AT + TAIL
/** s the Compose tab is shown before the row of plugins moves on by itself: one pass */
export const COMPOSE_HOLD = COMPOSE_S

const mod = (a: number, n: number) => ((a % n) + n) % n
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}

// ---------------------------------------------------------------------------------------------------------------
// the key poses

const STAND: Key = KEYS[0]
const FEET_Z = STAND.stance.L.z
/** m: the pelvis lowered from standing, seated on the seat: as pose/moves.ts's seated key (tuned there so its lowest
 *  point rests on a 0.42 m block, tests/pose.test.ts), lowered by as much as the seat here is lower */
const SIT_DROP = KEYS[3].stance.drop + (0.42 - SEAT_M)

/** seated on the rubble, upright, hands on the thighs (pose/moves.ts's seated key), its feet planted where it stood */
export const SEATED: Key = {
  name: 'seated on the rubble',
  upper: KEYS[3].upper,
  stance: { z: FEET_Z - SEAT_BACK, drop: SIT_DROP, L: { ...STAND.stance.L }, R: { ...STAND.stance.R } },
}

/** resting: leaning forward, forearms on the thighs, hands together (pose/moves.ts's leaning key), the head bowed a
 *  little more */
export const RESTING: Key = {
  name: 'resting on the rubble, leaning forward',
  upper: { ...KEYS[4].upper, head: [4, 0, 6] },
  stance: { ...SEATED.stance, drop: SIT_DROP + 0.002 },
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const mix3 = (a: [number, number, number] | undefined, b: [number, number, number] | undefined, k: number): [number, number, number] => {
  const p = a ?? [0, 0, 0]
  const q = b ?? [0, 0, 0]
  return [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k)]
}
/** the angles a limb takes when a spec leaves one out (poses.ts evalPose's own defaults) */
const ARM_REST: Required<Limb> = { flex: 4, abd: 7, twist: 0, bend: 10, end: 4 }
const LEG_REST: Required<Limb> = { flex: 0, abd: 2, twist: 4, bend: 2, end: 0 }
const mixLimb = (a: Limb | undefined, b: Limb | undefined, k: number, rest: Required<Limb>): Limb => {
  const out: Limb = {}
  for (const n of ['flex', 'abd', 'twist', 'bend', 'end'] as const) out[n] = lerp(a?.[n] ?? rest[n], b?.[n] ?? rest[n], k)
  return out
}

/** `a` eased toward `b` by k, angle by angle (the pelvis's height too) */
export function mixSpec(a: PoseSpec, b: PoseSpec, k: number): PoseSpec {
  return {
    bob: lerp(a.bob ?? 0, b.bob ?? 0, k),
    pelvis: mix3(a.pelvis, b.pelvis, k),
    spine: mix3(a.spine, b.spine, k),
    neck: mix3(a.neck, b.neck, k),
    head: mix3(a.head, b.head, k),
    armL: mixLimb(a.armL, b.armL, k, ARM_REST),
    armR: mixLimb(a.armR, b.armR, k, ARM_REST),
    legL: mixLimb(a.legL, b.legL, k, LEG_REST),
    legR: mixLimb(a.legR, b.legR, k, LEG_REST),
  }
}

// ---------------------------------------------------------------------------------------------------------------
// the figure at a time

export interface ComposeFigure {
  /** m: the root (under the pelvis) on the ground */
  x: number
  z: number
  /** radians about +y: 0 faces the camera */
  heading: number
  spec: PoseSpec
}

/** the shorter way round from `a` to `b`, `k` of the way */
function turn(a: number, b: number, k: number): number {
  let d = mod(b - a + Math.PI, Math.PI * 2) - Math.PI
  if (d === -Math.PI) d = Math.PI
  return a + d * k
}

/** The poser for one rig: its gait, its stride, and the key poses solved on it. */
export class Composer {
  private readonly gait: Gait
  private readonly stride: number
  private readonly stand: { spec: PoseSpec; z: number }
  /** where it stands to sit (the way in's end), the way it faces there, and the way out's first heading */
  private readonly spot: WayPoint
  private readonly arriveHeading: number
  private readonly leaveHeading: number

  constructor(private readonly rig: Rig) {
    this.gait = new Gait(rig, WALK_V)
    this.stride = this.gait.setSpeed(WALK_V).stride
    this.stand = solveLegs(rig, mixKey(STAND, STAND, 0))
    this.spot = WAY_IN_G.point(WAY_IN_G.length)
    this.arriveHeading = WAY_IN_G.heading(WAY_IN_G.length - 0.3)
    this.leaveHeading = WAY_OUT_G.heading(0.3)
  }

  /** the walk `s` m into a way: the arms, trunk and head from the walk's pose, in step with the gait's legs (as
   *  three/crowd.ts walks a figure); `pace` 0..1 eases the arms' swing as it slows or starts */
  private walk(s: number, pace: number): PoseSpec {
    const phase = s / this.stride
    const spec = walkPose(phase + 0.25, 0.4 + 0.6 * pace)
    spec.pelvis = [1, 0, 0]
    this.gait.legs(phase, spec, 1)
    return spec
  }

  /** The figure `t` s into the loop. */
  at(t: number): ComposeFigure {
    const u = mod(t, COMPOSE_S)
    const spot = this.spot
    // walking in, and slowing into standing as it arrives
    if (u < ARRIVE_AT + TURN_IN) {
      const len = WAY_IN_G.length
      const s = sArriving(u - SET_OFF, len)
      const p = WAY_IN_G.point(s)
      const left = len - s
      const walk = this.walk(s, clamp01(left / EASE_M))
      // the last half second of the walk and the turn: the walk eases into standing, the figure turns to the camera
      const k = smooth((u - (ARRIVE_AT - 0.45)) / (TURN_IN + 0.3))
      const spec = mixSpec(walk, this.stand.spec, k)
      if (u < ARRIVE_AT) return { x: p.x, z: p.z, heading: WAY_IN_G.heading(Math.min(s, len - 0.3)), spec }
      const h = turn(this.arriveHeading, 0, easeTurn((u - ARRIVE_AT) / TURN_IN))
      return { x: spot.x, z: spot.z, heading: h, spec }
    }
    // seated, resting, getting up: the key poses blended, the legs solved to the feet where it stood (the feet ahead of
    // the root by FEET_Z standing, so the origin they are measured from sits FEET_Z behind the spot, facing the camera)
    if (u < TURN_OUT_AT) {
      let posed
      if (u < LEAN_AT) posed = mixKey(STAND, SEATED, easeTurn((u - SIT_AT) / SIT_DOWN))
      else if (u < REST_AT) posed = mixKey(SEATED, RESTING, easeTurn((u - LEAN_AT) / LEAN_IN))
      else if (u < UP_AT) posed = mixKey(RESTING, RESTING, 0)
      else posed = mixKey(RESTING, STAND, easeTurn((u - UP_AT) / GET_UP))
      const solved = solveLegs(this.rig, posed)
      // resting, a slow breath: the back rounds and the head bows a degree or two, from nothing and back to nothing
      if (u >= REST_AT && u < UP_AT) {
        const b = Math.sin((Math.PI * (u - REST_AT)) / REST) ** 2
        const sp = solved.spec.spine ?? [0, 0, 0]
        const hd = solved.spec.head ?? [0, 0, 0]
        solved.spec.spine = [sp[0] + 2.2 * b, sp[1], sp[2]]
        solved.spec.head = [hd[0] + 3 * b, hd[1], hd[2]]
      }
      return { x: spot.x, z: spot.z - FEET_Z + solved.z, heading: 0, spec: solved.spec }
    }
    // turning to the way out and getting going, then walking out and on, off the picture
    const s = sLeaving(u - LEAVE_AT)
    const p = WAY_OUT_G.point(s)
    const walk = this.walk(s, clamp01(s / EASE_M))
    const k = smooth((u - TURN_OUT_AT) / (TURN_OUT + 0.45))
    const spec = mixSpec(this.stand.spec, walk, k)
    if (u < LEAVE_AT) return { x: spot.x, z: spot.z, heading: turn(0, this.leaveHeading, easeTurn((u - TURN_OUT_AT) / TURN_OUT)), spec }
    return { x: p.x, z: p.z, heading: WAY_OUT_G.heading(Math.max(s, 0.3)), spec }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// the picture read, and the chronophotograph

/** s: the picture's outlines are picked out one after another, from STEP_AT on, each drawn over DRAW_S */
const OUTLINE_AT = 0.25
const OUTLINE_STEP = 0.16
export const DRAW_S = 0.7
/** s: the ghosts come up once the outlines are drawn */
const GHOSTS_AT = 2.9
const GHOSTS_IN = 1.1
/** the outlines' strength once the picture is read and the figure walks (they settle back, the ghosts come up) */
export const OUTLINE_REST = 0.42

/** 0..1: how far outline `i` (of the ground, then MASKS in their order) is drawn at `t`; 0 again at the loop's end */
export function outlineAt(i: number, t: number): { drawn: number; strength: number } {
  const u = mod(t, COMPOSE_S)
  const drawn = smooth((u - OUTLINE_AT - i * OUTLINE_STEP) / DRAW_S)
  const settle = smooth((u - GHOSTS_AT) / GHOSTS_IN)
  const fade = 1 - smooth((u - GONE_AT) / (TAIL * 0.85))
  return { drawn: drawn * fade, strength: (1 - (1 - OUTLINE_REST) * settle) * fade }
}

/** 0..1: the ghosts' strength at `t` */
export function ghostsAt(t: number): number {
  const u = mod(t, COMPOSE_S)
  return smooth((u - GHOSTS_AT) / GHOSTS_IN) * (1 - smooth((u - GONE_AT) / (TAIL * 0.85)))
}

/** m along the way in at which a ghost is left: in front of the colonnade, passing the stones, its legs behind the
 *  drums, at the column's edge, beside the pedestal, coming forward */
const GHOST_IN_M = [1.4, 3.6, 5.6, 7.7, 9.6, 11.9]
/** s into the loop at which the others are left: seated resting, and walking out */
const ghostTimes = (): number[] => {
  const len = WAY_IN_G.length
  const cruise = (len - EASE_M) / WALK_V
  const walkIn = GHOST_IN_M.filter((m) => m < len - EASE_M).map((m) => SET_OFF + Math.min(cruise, m / WALK_V))
  const out = [1.9].map((m) => LEAVE_AT + (2 * EASE_M) / WALK_V + (m - EASE_M) / WALK_V)
  return [...walkIn, REST_AT + REST * 0.5, ...out]
}
/** s into the loop at which each still frame of the chronophotograph is taken */
export const GHOST_TIMES = ghostTimes()

/** s: what is shown when the reader asks for less motion: the chronophotograph whole, the figure resting on the
 *  rubble, the picture read */
export const STILL_T = REST_AT + REST * 0.5

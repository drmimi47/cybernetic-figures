import type { Joint, Rig } from '../three/rig'
import type { Limb, PoseSpec } from '../three/poses'

/** The Pose tab's window as a loop played by time: one porcelain mannequin posed by v1's gumball (web/src/mannequin/
 *  poser.ts, ADR 0079, 0081), with two plain plinth blocks, the poses after the user's reference of porcelain
 *  mannequins posed on blocks. The gumball goes from joint to joint; on each, the ring of the axis that joint turns
 *  about lights (drawn twice as thick, the others faint, as v1 draws the ring held) and the joint turns along it. The
 *  figure, standing in front of the seat block, puts out its right arm and then its left, into a T-pose; sits down on
 *  the block; leans forward, elbows on its thighs and hands together; sits back and raises its right leg, the foot
 *  forward; stands up; and steps its left foot up onto the low block in front, its left elbow on that knee, its right
 *  hand at its chin. Then the gumball goes, the figure steps down to standing, and it plays again.
 *
 *  Each move turns one joint about one of its own axes, as a ring drag in v1 does; the rest of the body settles into
 *  the pose with it (a figure sitting down lowers its arms), as v1's inverse kinematics turns the parts above the one
 *  dragged. The legs are solved to where the feet stand (two-bone IK, as gait.ts walks them): a foot stays planted on
 *  the floor or a block unless it steps, the pelvis seated rests on the seat block's top, and no part passes through
 *  a block (tests/pose.test.ts checks every vertex). Every angle stays within the rig's joint limits (poses.ts
 *  LIMITS). Pure: a time gives the pose, the gumball and the camera. */

export type Ring = 'x' | 'y' | 'z'

/** A plinth block standing on the floor: its extent across (x) and front to back (z), and its top (m). */
export interface Block {
  x: [number, number]
  z: [number, number]
  top: number
}

/** The seat: behind the figure where it stands */
export const SEAT: Block = { x: [-0.22, 0.22], z: [-0.45, -0.05], top: 0.42 }
/** The step: low, in front of the figure and to its left, under its left foot */
export const STEP: Block = { x: [0, 0.42], z: [0.66, 1.08], top: 0.36 }
export const BLOCKS: Block[] = [SEAT, STEP]

/** Where a foot stands: its ankle's distance forward (m) when flat, the height of what its sole stands on (m: 0 the
 *  floor, a block's top; or a foot held in the air), and its pitch (degrees, toe up); a foot pitched down rises onto
 *  its toe, which stays where the flat foot's toe was. */
export interface FootAt {
  z: number
  y: number
  pitch: number
}

/** The legs' part of a pose: the pelvis carried forward (m) and lowered from its rest (m), and the two feet. */
export interface Stance {
  z: number
  drop: number
  L: FootAt
  R: FootAt
}

/** A pose of the loop: the body above the legs (PoseSpec angles; its legs are left to the stance) and the stance. */
export interface Key {
  name: string
  upper: PoseSpec
  stance: Stance
}

/** One move: the gumball on `joint`, turning it about its axis `ring` into `key`; `step` names the foot that leaves
 *  where it stood (a step, or a leg raised). */
export interface Move {
  joint: Joint
  ring: Ring
  key: Key
  step?: 'L' | 'R'
}

const arm = (flex: number, abd: number, bend: number, twist = 0, end = 4): Limb => ({ flex, abd, bend, twist, end })
const floor = (z: number, pitch = 0): FootAt => ({ z, y: 0, pitch })

/** m: where the feet stand on the floor, side by side in front of the seat block (the ankles' distance forward) */
const FEET_Z = 0.2

const STAND: Key = {
  name: 'stand',
  upper: {
    pelvis: [0, 0, 0],
    spine: [1, 0, 0],
    neck: [0, 0, 0],
    head: [3, 0, 0],
    armL: arm(3, 7, 12),
    armR: arm(1, 6, 9),
  },
  stance: { z: FEET_Z, drop: 0.002, L: floor(FEET_Z), R: floor(FEET_Z) },
}

const T_HALF: Key = {
  name: 'right arm out',
  upper: { ...STAND.upper, armR: arm(0, 90, 3, 0, 0) },
  stance: STAND.stance,
}

const T_POSE: Key = {
  name: 'T-pose',
  upper: { ...T_HALF.upper, head: [0, 0, 0], armL: arm(0, 90, 3, 0, 0) },
  stance: STAND.stance,
}

/** m: the pelvis lowered from standing, seated on the seat block, by how far it is pitched (tuned so its lowest point
 *  rests on the block's top: tests/pose.test.ts) */
const SIT_Z = -0.12

const SIT: Key = {
  name: 'seated',
  // hands resting on the thighs
  upper: {
    pelvis: [0, 0, 0],
    spine: [2, 0, 0],
    neck: [0, 0, 0],
    head: [4, 0, 0],
    armL: arm(33.5, 22.8, 64.1, -90, -4),
    armR: arm(33.5, 22.8, 64.1, -90, -4),
  },
  stance: { z: SIT_Z, drop: 0.3897, L: floor(FEET_Z), R: floor(FEET_Z) },
}

const LEAN: Key = {
  name: 'seated, leaning forward, hands together',
  upper: {
    pelvis: [8, 0, 0],
    spine: [30, 0, 0],
    neck: [-16, 0, 0],
    head: [-6, 0, 0],
    armL: arm(28.7, -10, 45.2, -32.7, 0),
    armR: arm(28.7, -10, 45.2, -32.7, 0),
  },
  stance: { ...SIT.stance, drop: 0.391 },
}

const RAISE: Key = {
  name: 'seated, right leg raised',
  upper: {
    pelvis: [-6, 0, 0],
    spine: [-4, 0, 0],
    neck: [10, 0, -8],
    head: [4, 0, -8],
    armL: arm(29.4, 15.2, 49.8, -90, -4),
    armR: arm(43.5, 27.1, 78.1, -67.5, -4),
  },
  stance: { ...SIT.stance, drop: 0.3993, R: { z: 0.55, y: 0.39, pitch: 11 } },
}

const STEP_UP: Key = {
  name: 'left foot up on the step, elbow on the knee, hand at the chin',
  upper: {
    pelvis: [21, 0, 0],
    spine: [45, 0, 0],
    neck: [-25, 0, 0],
    head: [-23, 0, 0],
    armL: arm(81.4, -10, 63.5, -31.3, 0),
    armR: arm(85.7, 8.8, 125.9, -55.3, 0),
  },
  stance: { z: 0.42, drop: 0.03, L: { z: 0.75, y: STEP.top, pitch: 0 }, R: floor(FEET_Z) },
}

/** The poses in turn, from standing; the loop eases back to it at the end. */
export const KEYS: Key[] = [STAND, T_HALF, T_POSE, SIT, LEAN, RAISE, STAND, STEP_UP]

/** The moves: the right shoulder and then the left raise the arms (their blue rings) into a T-pose; the right knee
 *  bends to sit (red); the spine bends forward (red); the right hip raises the leg (red); the left knee straightens to
 *  stand (red); the left hip steps up onto the block (red). */
export const MOVES: Move[] = [
  { joint: 'shoulderR', ring: 'z', key: T_HALF },
  { joint: 'shoulderL', ring: 'z', key: T_POSE },
  { joint: 'kneeR', ring: 'x', key: SIT },
  { joint: 'spine', ring: 'x', key: LEAN },
  { joint: 'hipR', ring: 'x', key: RAISE, step: 'R' },
  { joint: 'kneeL', ring: 'x', key: STAND, step: 'R' },
  { joint: 'hipL', ring: 'x', key: STEP_UP, step: 'L' },
]

// ---------------------------------------------------------------------------------------------------------------
// timing

/** s: the gumball appears on the first joint */
const APPEAR = 0.5
/** s: it glides from one joint to the next */
const GLIDE = 0.45
/** s: the ring lights */
const LIGHT = 0.3
/** s: the joint turns along it */
const TURN = 1.2
/** s: the ring goes back to how it was, the pose held */
const REST = 0.3
/** s: after the last move the gumball goes and the last pose is held */
const HOLD = 0.5
/** s of HOLD the gumball takes to go */
const FADE = 0.35
/** s: the figure steps down to standing */
const RETURN = 1.4
/** s: standing, before it plays again */
const END = 0.3

/** s: one pass of the loop */
export const POSE_S = APPEAR + MOVES.length * (LIGHT + TURN + REST) + (MOVES.length - 1) * GLIDE + HOLD + RETURN + END
/** s the Pose tab is shown before the row of plugins moves on by itself: one pass */
export const POSE_HOLD = POSE_S

/** s into the loop at which move `i` starts to arrive (appear or glide) */
const arriveAt = (i: number) => (i === 0 ? 0 : APPEAR + i * (LIGHT + TURN + REST) + (i - 1) * GLIDE)
/** s into the loop at which move `i`'s joint starts to turn */
export const turnAt = (i: number) => arriveAt(i) + (i === 0 ? APPEAR : GLIDE) + LIGHT
/** s: the turn's length */
export const TURN_S = TURN
/** s into the loop at which the gumball goes, the last pose held */
export const GONE_AT = turnAt(MOVES.length - 1) + TURN + REST
/** s into the loop at which the figure starts back to standing */
export const RETURN_AT = GONE_AT + HOLD

/** What the window shows when the reader asks for less motion: the gumball on the right hip, the leg on its way up,
 *  the figure seated on the block */
export const STILL_T = turnAt(4) + TURN * 0.6

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
/** the turn's ease: in and out, as a hand drags a ring */
export const easeTurn = (t: number) => {
  const c = clamp01(t)
  return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2
}
const mod = (a: number, n: number) => ((a % n) + n) % n

export interface GumballAt {
  /** the move it is on (MOVES), -1 once it has gone and the figure eases back */
  move: number
  /** the joint it is on, or gliding to */
  joint: Joint
  /** the joint it glides from, and how far (0..1); `glide` 1 when it is on `joint` */
  from: Joint
  glide: number
  /** the ring that turns on this joint */
  ring: Ring
  /** 0..1: the ring held (drawn thick, the others faint) */
  lit: number
  /** 0..1: how far the joint has turned (eased) */
  turn: number
  /** 0..1: the gumball shown at all (it appears at the start and goes once the last pose is reached) */
  shown: number
}

/** The gumball at `t` s. */
export function gumballAt(t: number): GumballAt {
  const u = mod(t, POSE_S)
  if (u >= GONE_AT) {
    const last = MOVES[MOVES.length - 1]
    return { move: -1, joint: last.joint, from: last.joint, glide: 1, ring: last.ring, lit: 0, turn: 1, shown: 1 - smooth((u - GONE_AT) / FADE) }
  }
  let i = MOVES.length - 1
  while (i > 0 && u < arriveAt(i)) i--
  const m = MOVES[i]
  const a = u - arriveAt(i)
  const arrive = i === 0 ? APPEAR : GLIDE
  const shown = i === 0 ? smooth(a / APPEAR) : 1
  const glide = i === 0 ? 1 : smooth(a / GLIDE)
  const from = i === 0 ? m.joint : MOVES[i - 1].joint
  const l = a - arrive
  const lit = l < LIGHT ? smooth(l / LIGHT) : l < LIGHT + TURN ? 1 : 1 - smooth((l - LIGHT - TURN) / REST)
  const turn = easeTurn((l - LIGHT) / TURN)
  return { move: i, joint: m.joint, from, glide, ring: m.ring, lit: Math.max(0, lit), turn, shown }
}

// ---------------------------------------------------------------------------------------------------------------
// the pose

const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const mix3 = (a: [number, number, number] | undefined, b: [number, number, number] | undefined, k: number): [number, number, number] => {
  const p = a ?? [0, 0, 0]
  const q = b ?? [0, 0, 0]
  return [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k)]
}
const mixLimb = (a: Limb | undefined, b: Limb | undefined, k: number): Limb => {
  const p = a ?? {}
  const q = b ?? {}
  const out: Limb = {}
  for (const n of ['flex', 'abd', 'twist', 'bend', 'end'] as const) out[n] = lerp(p[n] ?? 0, q[n] ?? 0, k)
  return out
}

/** m: how high a foot clears what is under it on its way */
const CLEAR = 0.05

/** The foot stands on a block's top. */
const onBlock = (f: FootAt) => f.y > 0 && BLOCKS.some((b) => Math.abs(f.y - b.top) < 1e-6)

/** A foot going from `a` to `b`, `k` of the way: stepping up onto a block, it rises first and then goes over; stepping
 *  down off one, it comes back first and then down; otherwise (level, or a leg raised) straight, lifting a little on
 *  the way. Returns where it is, and how high it is lifted off that. (Exported for the Posable window's reactions,
 *  ragdoll/react.ts.) */
export function footPath(a: FootAt, b: FootAt, k: number): { at: FootAt; lift: number } {
  const up = b.y - a.y
  let ky = k
  let kz = k
  if (up > 0.05 && onBlock(b)) {
    ky = smooth(k / 0.6)
    kz = smooth((k - 0.3) / 0.7)
  } else if (up < -0.05 && onBlock(a)) {
    kz = smooth(k / 0.7)
    ky = smooth((k - 0.3) / 0.7)
  }
  // a foot that leaves where it stands for somewhere to stand lifts clear on the way; a leg raised into the air, or
  // lowered from it, goes straight
  const stands = (f: FootAt) => f.y === 0 || onBlock(f)
  return {
    at: { z: lerp(a.z, b.z, kz), y: lerp(a.y, b.y, ky), pitch: lerp(a.pitch, b.pitch, k) },
    lift: stands(a) && stands(b) ? CLEAR * Math.sin(Math.PI * clamp01(k)) : 0,
  }
}

export interface Posed {
  /** the body above the legs, and the stance its legs are solved to */
  upper: PoseSpec
  stance: Stance
  /** m: each foot lifted off where it is (a step) */
  lift: { L: number; R: number }
}

/** `a` eased toward `b` by k; the foot `step` on its own path. (Exported for the Posable window's reactions,
 *  ragdoll/react.ts.) */
export function mixKey(a: Key, b: Key, k: number, step?: 'L' | 'R'): Posed {
  const lift = { L: 0, R: 0 }
  const foot = (s: 'L' | 'R'): FootAt => {
    if (s === step) {
      const p = footPath(a.stance[s], b.stance[s], k)
      lift[s] = p.lift
      return p.at
    }
    const f = a.stance[s]
    const g = b.stance[s]
    return { z: lerp(f.z, g.z, k), y: lerp(f.y, g.y, k), pitch: lerp(f.pitch, g.pitch, k) }
  }
  return {
    upper: {
      pelvis: mix3(a.upper.pelvis, b.upper.pelvis, k),
      spine: mix3(a.upper.spine, b.upper.spine, k),
      neck: mix3(a.upper.neck, b.upper.neck, k),
      head: mix3(a.upper.head, b.upper.head, k),
      armL: mixLimb(a.upper.armL, b.upper.armL, k),
      armR: mixLimb(a.upper.armR, b.upper.armR, k),
    },
    stance: { z: lerp(a.stance.z, b.stance.z, k), drop: lerp(a.stance.drop, b.stance.drop, k), L: foot('L'), R: foot('R') },
    lift,
  }
}

/** The pose at `t` s, before the legs are solved (`solveLegs`). */
export function poseAt(t: number): Posed {
  const u = mod(t, POSE_S)
  if (u >= GONE_AT) {
    // the last pose held while the gumball goes; then back to standing, the left foot stepping down off the block
    const k = easeTurn((u - RETURN_AT) / RETURN)
    return mixKey(KEYS[KEYS.length - 1], KEYS[0], k, 'L')
  }
  let i = MOVES.length - 1
  while (i > 0 && u < turnAt(i)) i--
  const k = easeTurn((u - turnAt(i)) / TURN)
  return mixKey(KEYS[i], KEYS[i + 1], k, MOVES[i].step)
}

// ---------------------------------------------------------------------------------------------------------------
// the legs

const D = Math.PI / 180
const R2D = 180 / Math.PI
/** the farthest a leg reaches, as a share of its length: never quite straight (a knee bent about 6°) */
const REACH_MAX = 0.9985

/** The sole's heel and toe, forward of the ankle (m), on this body's foot (rig.ts `sole`, as gait.ts and keypoints.ts
 *  read them) */
export const soleOf = (rig: Rig) => ({ heel: rig.sole.heel, toe: rig.sole.toe })

/** A foot's ankle (forward of the root, m; above the floor, m), standing as `f` says, lifted `lift`. Pitched up it
 *  turns about its heel, as gait.ts's does; pitched down about its toe's round, whose middle stays where it was with the
 *  foot flat. */
export function ankleOf(rig: Rig, f: FootAt, lift = 0): { z: number; y: number } {
  const p = f.pitch * D
  const c = Math.cos(p)
  const s = Math.sin(p)
  // the point turned about, in the ankle's frame (z forward, y up), and where it stays
  // pitched down, about the toe's round (rig.ts `sole`): a foot rising onto its toe rolls on it, so its tip never dips
  // into the floor
  const pz = p >= 0 ? rig.sole.heel : rig.sole.round.z
  const py = p >= 0 ? rig.sole.y : rig.sole.round.y
  const rz = pz * c - py * s
  const ry = py * c + pz * s
  return { z: f.z + pz - rz, y: f.y + rig.ankleY + py - ry + lift }
}

export interface Solved {
  /** the whole pose: the body above the legs, the legs solved, the pelvis's height as `bob` */
  spec: PoseSpec
  /** m: the root carried forward, so the pelvis is where the stance puts it */
  z: number
}

/** degrees: the most an ankle is bent up before its heel rises (a little inside the rig's limit, poses.ts LIMITS) */
const ANKLE_UP = 33

/** The legs of `p` solved on `rig`: each reaches its foot by two-bone IK in its own plane (hip and knee; the ankle sets
 *  the foot's pitch), the knees forward, as gait.ts does; the pelvis lowered as the stance says, and further if a leg
 *  could not reach its foot (never quite straight). A foot whose ankle would bend up past ANKLE_UP rises onto its toe
 *  instead, as a heel does in a deep squat. */
export function solveLegs(rig: Rig, p: Posed): Solved {
  const { upper, stance, lift } = p
  const pitch = upper.pelvis?.[0] ?? 0
  const pr = pitch * D
  // the hips hang below the waist; the pelvis's pitch swings them back
  const oy = rig.hipY - rig.waistY
  const hipDY = oy * Math.cos(pr)
  const hipDZ = oy * Math.sin(pr)
  const a = rig.thigh
  const b = rig.shin
  const reachMax = REACH_MAX * (a + b)
  const hipZ = stance.z + hipDZ
  const leg = (f: { z: number; y: number }, hipY: number, footPitch: number): Limb => {
    const dz = f.z - hipZ
    const dy = f.y - hipY
    const c = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, Math.hypot(dz, dy)))
    const knee = Math.acos(Math.min(1, Math.max(-1, (a * a + b * b - c * c) / (2 * a * b))))
    const toFoot = Math.atan2(dz, -dy)
    const inner = Math.acos(Math.min(1, Math.max(-1, (a * a + c * c - b * b) / (2 * a * c))))
    const flex = (toFoot + inner) * R2D
    const bend = (Math.PI - knee) * R2D
    // in the pelvis's frame, which its pitch turned forward; the ankle brings the foot to its pitch
    return { flex: flex + pitch, abd: 0, twist: 0, bend, end: footPitch - flex + bend }
  }
  const foot = { L: { ...stance.L }, R: { ...stance.R } }
  let out: Solved | null = null
  // a few passes: a heel that rises moves the ankle, and so the leg
  for (let pass = 0; pass < 6; pass++) {
    const feet = { L: ankleOf(rig, foot.L, lift.L), R: ankleOf(rig, foot.R, lift.R) }
    let waist = rig.waistY - stance.drop
    for (const f of [feet.L, feet.R]) {
      const dz = f.z - hipZ
      waist = Math.min(waist, f.y + Math.sqrt(Math.max(0, reachMax * reachMax - dz * dz)) - hipDY)
    }
    const hipY = waist + hipDY
    const legL = leg(feet.L, hipY, foot.L.pitch)
    const legR = leg(feet.R, hipY, foot.R.pitch)
    out = { spec: { ...upper, bob: waist - rig.waistY, legL, legR }, z: stance.z }
    let rose = false
    for (const [side, l] of [
      ['L', legL],
      ['R', legR],
    ] as const) {
      const over = (l.end ?? 0) - ANKLE_UP
      if (over > 1e-3) {
        foot[side].pitch -= over
        rose = true
      }
    }
    if (!rose) break
  }
  return out!
}

/** The pose at `t` s on `rig`, its legs solved. */
export const solvedAt = (t: number, rig: Rig): Solved => solveLegs(rig, poseAt(t))

/** The angle (degrees) `spec` gives `joint` about `ring`, in a PoseSpec's own terms: what the gumball turns. The head
 *  turns with its neck, as v1's does, so its turn is theirs together. */
export function angleOf(spec: PoseSpec, joint: Joint, ring: Ring): number {
  const i = ring === 'x' ? 0 : ring === 'z' ? 1 : 2
  if (joint === 'spine' || joint === 'neck' || joint === 'pelvis') return (spec[joint] ?? [0, 0, 0])[i]
  if (joint === 'head') {
    const h = (spec.head ?? [0, 0, 0])[i]
    return ring === 'y' ? h + (spec.neck ?? [0, 0, 0])[2] : h
  }
  const side = joint.endsWith('L') ? 'L' : 'R'
  const limb = (joint.startsWith('shoulder') || joint.startsWith('elbow') || joint.startsWith('wrist') ? spec[`arm${side}`] : spec[`leg${side}`]) ?? {}
  if (joint.startsWith('elbow') || joint.startsWith('knee')) return ring === 'x' ? (limb.bend ?? 0) : 0
  if (joint.startsWith('wrist') || joint.startsWith('ankle')) return ring === 'x' ? (limb.end ?? 0) : 0
  return ring === 'x' ? (limb.flex ?? 0) : ring === 'z' ? (limb.abd ?? 0) : (limb.twist ?? 0)
}

// ---------------------------------------------------------------------------------------------------------------
// the camera

export interface ViewAt {
  /** degrees round the figure (0 in front of it, + toward its left) and above the point looked at */
  az: number
  el: number
}

/** The camera's slow drift round the figure, once a pass: from its front right, a little above the waist. */
export function viewAt(t: number): ViewAt {
  const w = (mod(t, POSE_S) / POSE_S) * Math.PI * 2
  return { az: -34 + 16 * Math.sin(w), el: 7 + 2.5 * Math.sin(w * 2 + 0.6) }
}

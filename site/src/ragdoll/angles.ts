import * as THREE from 'three'
import { LIMITS, type Limb, type Range } from '../three/poses'
import type { Joint } from '../three/rig'

/** A pose read back off a rig's joint turns, and held to the rig's joint limits.
 *
 *  - `readPose` is the inverse of three/poses.ts `evalPose`: each joint's turn read as the Euler angles `evalPose` builds
 *    it from (the same order, the same signs), in a PoseSpec's degrees. A turn has two Euler readings (the middle
 *    angle's two solutions, past ±90°: an arm raised over the head, an elbow folded past a right angle); the one taken is
 *    the one inside the limits, or nearest them, as v1 asks of a turn (below).
 *  - `clampPose` puts every angle back inside `LIMITS`; `writeJoint` turns a joint back into its quaternion, as
 *    `evalPose` does.
 *
 *  After v1's poser (web/src/mannequin/poser.ts `impossibility` / `within`, its numbers in
 *  web/src/vendor/mannequin/organs/*.js): v1 tries a turn and undoes it unless every joint ends inside its limits, or
 *  nearer them than before. A ragdoll's step cannot be undone, so here each joint read outside its limits is put back at
 *  the nearest angles inside them, and the points moved to match (ragdoll/puppet.ts). The limits are v1's for the spine,
 *  the neck, the head, the elbows, the knees and the limbs' twist, and a body's common range for the shoulders, hips,
 *  wrists and ankles (poses.ts LIMITS). Pure: no three.js object is made after the module loads. */

export type Three = [number, number, number]

/** A pose with every angle set (degrees), so it can be read into without making anything. */
export interface FullSpec {
  pelvis: Three
  spine: Three
  neck: Three
  head: Three
  armL: Required<Limb>
  armR: Required<Limb>
  legL: Required<Limb>
  legR: Required<Limb>
}

export function fullSpec(): FullSpec {
  const limb = (): Required<Limb> => ({ flex: 0, abd: 0, twist: 0, bend: 0, end: 0 })
  return { pelvis: [0, 0, 0], spine: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0], armL: limb(), armR: limb(), legL: limb(), legR: limb() }
}

const D = Math.PI / 180
const R2D = 180 / Math.PI
const e = new THREE.Euler()
/** the two readings, x y z (degrees) */
const ra = [0, 0, 0]
const rb = [0, 0, 0]

/** degrees, into -180..180 */
const wrap = (a: number) => a - 360 * Math.round(a / 360)

/** Both Euler readings of `q` in `order`: three.js's (the middle angle within ±90°) and the other, (x, y, z) ->
 *  (x + 180, 180 - z, y + 180) for XZY and (180 - x, y + 180, z + 180) for YXZ, whose middle angles are z and x. */
function readings(q: THREE.Quaternion, order: 'YXZ' | 'XZY'): void {
  e.setFromQuaternion(q, order)
  ra[0] = e.x * R2D
  ra[1] = e.y * R2D
  ra[2] = e.z * R2D
  if (order === 'XZY') {
    rb[0] = wrap(ra[0] + 180)
    rb[1] = wrap(ra[1] + 180)
    rb[2] = wrap(180 - ra[2])
  } else {
    rb[0] = wrap(180 - ra[0])
    rb[1] = wrap(ra[1] + 180)
    rb[2] = wrap(ra[2] + 180)
  }
}

/** An angle as the turn it is, inside its range if a whole turn either way puts it there (an arm raised straight up
 *  reads flex 180 or -180 alike, and its range is -60..180). */
const fit = (v: number, [lo, hi]: Range) => (v < lo && v + 360 <= hi + 1e-6 ? v + 360 : v > hi && v - 360 >= lo - 1e-6 ? v - 360 : v)

/** degrees an angle is past its range, round the circle (0 inside it): -179 is 1 past a range up to 180, not 119 short
 *  of one from -60 (read along the line, a limb at the top of its range would be taken for one past the bottom, and
 *  clamped there: a jump of most of a turn between two frames) */
const over = (v: number, r: Range) => {
  const f = fit(v, r)
  return f >= r[0] && f <= r[1] ? 0 : Math.min(Math.abs(wrap(f - r[0])), Math.abs(wrap(f - r[1])))
}

/** `v` put inside its range at the nearer end round the circle (as `clampPose` puts it) */
const held = (v: number, r: Range) => {
  const f = fit(v, r)
  if (f >= r[0] && f <= r[1]) return f
  return Math.abs(wrap(f - r[0])) <= Math.abs(wrap(f - r[1])) ? r[0] : r[1]
}

/** degrees between where a reading puts an angle once clamped and where it was (`near`, the last frame's clamped
 *  angle), each degree counted as `NEAR` of a degree past the limits: of two readings about as far outside the limits
 *  (a head bent far over, a foot turned across the shin), the one nearer the last frame's is taken, so the clamped pose
 *  does not jump between the two from one frame to the next */
const NEAR = 0.15
const gap = (v: number, r: Range, near: number | undefined) => (near === undefined ? 0 : NEAR * Math.abs(wrap(held(v, r) - near)))

/** the spine, the neck or the head (YXZ: x the bend, y the twist or turn, z the side or tilt), or the pelvis (free) */
function readTrunk(q: THREE.Quaternion, out: Three, lim: Range[] | null, near?: Three): void {
  readings(q, 'YXZ')
  const score = (r: number[]) =>
    lim ? over(r[0], lim[0]) + over(r[2], lim[1]) + over(r[1], lim[2]) + gap(r[0], lim[0], near?.[0]) + gap(r[2], lim[1], near?.[1]) + gap(r[1], lim[2], near?.[2]) : 0
  const r = score(rb) < score(ra) - 1e-9 ? rb : ra
  out[0] = lim ? fit(r[0], lim[0]) : r[0]
  out[1] = lim ? fit(r[2], lim[1]) : r[2]
  out[2] = lim ? fit(r[1], lim[2]) : r[1]
}

/** a shoulder or a hip (XZY: x = -flex, y = sign * twist, z = sign * abd) */
function readBall(q: THREE.Quaternion, sign: number, out: Required<Limb>, lim: Record<keyof Limb, Range>, near?: Required<Limb>): void {
  readings(q, 'XZY')
  const score = (r: number[]) =>
    over(-r[0], lim.flex) +
    over(sign * r[1], lim.twist) +
    over(sign * r[2], lim.abd) +
    gap(-r[0], lim.flex, near?.flex) +
    gap(sign * r[1], lim.twist, near?.twist) +
    gap(sign * r[2], lim.abd, near?.abd)
  const r = score(rb) < score(ra) - 1e-9 ? rb : ra
  out.flex = fit(-r[0], lim.flex)
  out.twist = fit(sign * r[1], lim.twist)
  out.abd = fit(sign * r[2], lim.abd)
}

/** a hinge's or an end's angle about its x (YXZ), `sx` its sign (-1: the angle is -x); its other turns, which `evalPose`
 *  sets to `y0` and `z0`, count against a reading, so the one about x alone is taken */
function readHinge(q: THREE.Quaternion, sx: number, lim: Range, z0: number, near?: number): number {
  readings(q, 'YXZ')
  const score = (r: number[]) => over(sx * r[0], lim) + Math.abs(wrap(r[1])) + Math.abs(wrap(r[2] - z0)) + gap(sx * r[0], lim, near)
  const r = score(rb) < score(ra) - 1e-9 ? rb : ra
  return fit(sx * r[0], lim)
}

/** The pose a rig's joints are turned to (each joint's own turn, on its parent's), read as `evalPose` would build it,
 *  into `out`. A knee's or an elbow's turn off its hinge, and a hand's or a foot's off its own, are left out (evalPose
 *  makes none). `near`: the pose as it was clamped a frame ago (`clampPose`), which a reading of a joint outside its
 *  limits keeps near (`NEAR`); left out, each reading is the one inside the limits or nearest them. */
export function readPose(q: Record<Joint, THREE.Quaternion>, out: FullSpec = fullSpec(), near?: FullSpec | null): FullSpec {
  const n = near ?? undefined
  readTrunk(q.pelvis, out.pelvis, null)
  readTrunk(q.spine, out.spine, LIMITS.spine, n?.spine)
  readTrunk(q.neck, out.neck, LIMITS.neck, n?.neck)
  readTrunk(q.head, out.head, LIMITS.head, n?.head)
  for (const [side, sign] of SIDES) {
    const arm = side === 'L' ? out.armL : out.armR
    const leg = side === 'L' ? out.legL : out.legR
    const nArm = side === 'L' ? n?.armL : n?.armR
    const nLeg = side === 'L' ? n?.legL : n?.legR
    readBall(q[side === 'L' ? 'shoulderL' : 'shoulderR'], sign, arm, LIMITS.arm, nArm)
    arm.bend = readHinge(q[side === 'L' ? 'elbowL' : 'elbowR'], -1, LIMITS.arm.bend, 0, nArm?.bend)
    arm.end = readHinge(q[side === 'L' ? 'wristL' : 'wristR'], -1, LIMITS.arm.end, sign * 4, nArm?.end)
    readBall(q[side === 'L' ? 'hipL' : 'hipR'], sign, leg, LIMITS.leg, nLeg)
    leg.bend = readHinge(q[side === 'L' ? 'kneeL' : 'kneeR'], 1, LIMITS.leg.bend, 0, nLeg?.bend)
    leg.end = readHinge(q[side === 'L' ? 'ankleL' : 'ankleR'], -1, LIMITS.leg.end, 0, nLeg?.end)
  }
  return out
}

/** Copy pose `from` into `to` (every angle). */
export function copyPose(from: FullSpec, to: FullSpec): FullSpec {
  for (const part of ['pelvis', 'spine', 'neck', 'head'] as const) for (let i = 0; i < 3; i++) to[part][i] = from[part][i]
  for (const limb of ['armL', 'armR', 'legL', 'legR'] as const) Object.assign(to[limb], from[limb])
  return to
}

const SIDES = [
  ['L', 1],
  ['R', -1],
] as const

/** each joint `clampPose` may change, as a bit */
export const BIT: Partial<Record<Joint, number>> = {
  spine: 1 << 0,
  neck: 1 << 1,
  head: 1 << 2,
  shoulderL: 1 << 3,
  elbowL: 1 << 4,
  wristL: 1 << 5,
  shoulderR: 1 << 6,
  elbowR: 1 << 7,
  wristR: 1 << 8,
  hipL: 1 << 9,
  kneeL: 1 << 10,
  ankleL: 1 << 11,
  hipR: 1 << 12,
  kneeR: 1 << 13,
  ankleR: 1 << 14,
}

/** the joints `clampPose` may change, in the order of their bits */
export const CLAMPED: Joint[] = Object.keys(BIT) as Joint[]

/** `v` inside its range, at the nearer end round the circle (`over`); `moved.any` set if the turn had to move (not
 *  if it was only read a whole turn round) */
function clampTo(v: number, r: Range, moved: { any: boolean }): number {
  const h = held(v, r)
  if (h !== fit(v, r)) moved.any = true
  return h
}

const moved = { any: false }

/** Every angle of `spec` put inside the rig's limits (poses.ts LIMITS), in place: the nearest angles inside them.
 *  Returns the joints changed, as their bits (`BIT`), 0 if none was outside. The pelvis is free, as v1's is. */
export function clampPose(spec: FullSpec): number {
  let mask = 0
  for (const part of ['spine', 'neck', 'head'] as const) {
    moved.any = false
    const a = spec[part]
    const lim = LIMITS[part]
    for (let i = 0; i < 3; i++) a[i] = clampTo(a[i], lim[i], moved)
    if (moved.any) mask |= BIT[part]!
  }
  for (const side of ['L', 'R'] as const) {
    const arm = side === 'L' ? spec.armL : spec.armR
    const leg = side === 'L' ? spec.legL : spec.legR
    moved.any = false
    arm.flex = clampTo(arm.flex, LIMITS.arm.flex, moved)
    arm.abd = clampTo(arm.abd, LIMITS.arm.abd, moved)
    arm.twist = clampTo(arm.twist, LIMITS.arm.twist, moved)
    if (moved.any) mask |= BIT[`shoulder${side}`]!
    moved.any = false
    arm.bend = clampTo(arm.bend, LIMITS.arm.bend, moved)
    if (moved.any) mask |= BIT[`elbow${side}`]!
    moved.any = false
    arm.end = clampTo(arm.end, LIMITS.arm.end, moved)
    if (moved.any) mask |= BIT[`wrist${side}`]!
    moved.any = false
    leg.flex = clampTo(leg.flex, LIMITS.leg.flex, moved)
    leg.abd = clampTo(leg.abd, LIMITS.leg.abd, moved)
    leg.twist = clampTo(leg.twist, LIMITS.leg.twist, moved)
    if (moved.any) mask |= BIT[`hip${side}`]!
    moved.any = false
    leg.bend = clampTo(leg.bend, LIMITS.leg.bend, moved)
    if (moved.any) mask |= BIT[`knee${side}`]!
    moved.any = false
    leg.end = clampTo(leg.end, LIMITS.leg.end, moved)
    if (moved.any) mask |= BIT[`ankle${side}`]!
  }
  return mask
}

function setQ(q: THREE.Quaternion, x: number, y: number, z: number, order: 'YXZ' | 'XZY'): void {
  e.set(x * D, y * D, z * D, order)
  q.setFromEuler(e)
}

/** Joint `joint`'s turn from `spec`, into `q`, as three/poses.ts `evalPose` builds it (tests/ragdoll.test.ts holds the
 *  two to the same turns). */
export function writeJoint(spec: FullSpec, joint: Joint, q: THREE.Quaternion): void {
  switch (joint) {
    case 'root':
      q.identity()
      return
    case 'pelvis':
    case 'spine':
    case 'neck':
    case 'head': {
      const a = spec[joint]
      setQ(q, a[0], a[2], a[1], 'YXZ')
      return
    }
  }
  const side = joint.endsWith('L') ? 'L' : 'R'
  const sign = side === 'L' ? 1 : -1
  const arm = side === 'L' ? spec.armL : spec.armR
  const leg = side === 'L' ? spec.legL : spec.legR
  if (joint.startsWith('shoulder')) setQ(q, -arm.flex, sign * arm.twist, sign * arm.abd, 'XZY')
  else if (joint.startsWith('elbow')) setQ(q, -arm.bend, 0, 0, 'YXZ')
  else if (joint.startsWith('wrist')) setQ(q, -arm.end, 0, sign * 4, 'YXZ')
  else if (joint.startsWith('hip')) setQ(q, -leg.flex, sign * leg.twist, sign * leg.abd, 'XZY')
  else if (joint.startsWith('knee')) setQ(q, leg.bend, 0, 0, 'YXZ')
  else setQ(q, -leg.end, 0, 0, 'YXZ')
}

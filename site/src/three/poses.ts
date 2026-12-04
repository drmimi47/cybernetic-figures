import * as THREE from 'three'
import { JOINTS, type Joint, type Rig } from './rig'

/** Poses in plain joint angles (degrees): flexion forward is positive, abduction is away from the body on either
 *  side. `evalPose` turns one into joint quaternions for a rig; `mixPose` blends two, so any pose can ease into
 *  any other. The poses are the context poses of the Pose plugin (docs/v2/review-and-brief.md §0b). */

export interface Limb {
  flex?: number
  abd?: number
  twist?: number
  /** elbow or knee */
  bend?: number
  /** wrist or ankle */
  end?: number
}

export interface PoseSpec {
  /** m: pelvis (waist) height when seated, from the seat's top; standing when absent */
  seat?: number
  /** m: added to the pelvis height (a walk's bob) */
  bob?: number
  /** a crouch: the pelvis lowered by this share of the leg (hip to ankle), so the feet stay on the floor whatever the
   *  body (a child's legs are a smaller share of its stature than an adult's, so a drop in metres sank its feet; and
   *  the ankle stands as high on every body, so a share of the hip's height left them short or deep by up to 2 cm) */
  crouch?: number
  /** whole body: lying on its back on a surface this high (m) */
  lie?: number
  pelvis?: [number, number, number] // pitch forward, roll, yaw
  spine?: [number, number, number] // bend forward, side, twist
  neck?: [number, number, number]
  head?: [number, number, number] // nod down, tilt, turn left
  armL?: Limb
  armR?: Limb
  legL?: Limb
  legR?: Limb
}

export interface PoseQ {
  q: Record<Joint, THREE.Quaternion>
  pelvisY: number
  /** m: the height of the surface lain on */
  lie: number
  /** 0 upright .. 1 lying on its back */
  lieK: number
}

const D = Math.PI / 180
const e = new THREE.Euler()

function setQ(q: THREE.Quaternion, x: number, y: number, z: number, order: THREE.EulerOrder) {
  e.set(x * D, y * D, z * D, order)
  q.setFromEuler(e)
}

export function blankPose(): PoseQ {
  const q = {} as Record<Joint, THREE.Quaternion>
  for (const name of JOINTS) q[name] = new THREE.Quaternion()
  return { q, pelvisY: 0, lie: 0, lieK: 0 }
}

/** The joint rotations of `spec` on `rig` (written into `out`). */
export function evalPose(spec: PoseSpec, rig: Rig, out: PoseQ = blankPose()): PoseQ {
  const { q } = out
  const p = spec.pelvis ?? [0, 0, 0]
  setQ(q.root, 0, 0, 0, 'YXZ')
  setQ(q.pelvis, p[0], p[2], p[1], 'YXZ')
  const sp = spec.spine ?? [0, 0, 0]
  setQ(q.spine, sp[0], sp[2], sp[1], 'YXZ')
  const nk = spec.neck ?? [0, 0, 0]
  setQ(q.neck, nk[0], nk[2], nk[1], 'YXZ')
  const hd = spec.head ?? [0, 0, 0]
  setQ(q.head, hd[0], hd[2], hd[1], 'YXZ')
  for (const [side, sign] of [
    ['L', 1],
    ['R', -1],
  ] as const) {
    const a = (side === 'L' ? spec.armL : spec.armR) ?? {}
    setQ(q[`shoulder${side}`], -(a.flex ?? 4), sign * (a.twist ?? 0), sign * (a.abd ?? 7), 'XZY')
    setQ(q[`elbow${side}`], -(a.bend ?? 10), 0, 0, 'YXZ')
    setQ(q[`wrist${side}`], -(a.end ?? 4), 0, sign * 4, 'YXZ')
    const l = (side === 'L' ? spec.legL : spec.legR) ?? {}
    setQ(q[`hip${side}`], -(l.flex ?? 0), sign * (l.twist ?? 4), sign * (l.abd ?? 2), 'XZY')
    setQ(q[`knee${side}`], l.bend ?? 2, 0, 0, 'YXZ')
    setQ(q[`ankle${side}`], -(l.end ?? 0), 0, 0, 'YXZ')
  }
  const hipAboveSeat = 0.075 * rig.s
  out.pelvisY =
    spec.seat !== undefined
      ? spec.seat + hipAboveSeat + (rig.waistY - rig.hipY)
      : rig.waistY + (spec.bob ?? 0) + (spec.crouch ?? 0) * (rig.thigh + rig.shin)
  out.lie = spec.lie ?? 0
  out.lieK = spec.lie !== undefined ? 1 : 0
  return out
}

/** `a` eased toward `b` by t (0..1), into `out`. */
export function mixPose(a: PoseQ, b: PoseQ, t: number, out: PoseQ): PoseQ {
  for (const name of JOINTS) out.q[name].slerpQuaternions(a.q[name], b.q[name], t)
  out.pelvisY = a.pelvisY + (b.pelvisY - a.pelvisY) * t
  out.lieK = a.lieK + (b.lieK - a.lieK) * t
  // the surface's height holds while blending in or out of lying
  out.lie = a.lieK > 0 && b.lieK > 0 ? a.lie + (b.lie - a.lie) * t : Math.max(a.lie, b.lie)
  return out
}

/** degrees: the least and most an angle may take */
export type Range = [number, number]

/** The rig's joint limits, in a PoseSpec's own angles (degrees). After v1's mannequin.js limits where its turns are the
 *  rig's (web/src/vendor/mannequin/organs/: the torso turns ±50° and bends 60° forward, 25° back and 25° to a side; the
 *  neck and the head each turn ±45° and tilt ±22.5°; an elbow and a knee bend 0..150°; an arm turns ±90° and a leg
 *  ±60°), and a body's common range of motion for the rest (a shoulder, a hip, a wrist, an ankle). The pelvis is free,
 *  as v1's is: it carries the whole body. */
export const LIMITS = {
  /** bend forward, side, twist */
  spine: [
    [-25, 60],
    [-25, 25],
    [-50, 50],
  ] as Range[],
  /** nod down, tilt, turn left */
  neck: [
    [-25, 60],
    [-22.5, 22.5],
    [-45, 45],
  ] as Range[],
  head: [
    [-25, 30],
    [-22.5, 22.5],
    [-45, 45],
  ] as Range[],
  arm: { flex: [-60, 180], abd: [-10, 180], twist: [-90, 90], bend: [0, 150], end: [-35, 35] } as Record<keyof Limb, Range>,
  leg: { flex: [-30, 125], abd: [-20, 45], twist: [-60, 60], bend: [0, 150], end: [-50, 35] } as Record<keyof Limb, Range>,
}

/** the limbs' angles as evalPose reads them when a spec leaves one out */
const ARM_REST: Required<Limb> = { flex: 4, abd: 7, twist: 0, bend: 10, end: 4 }
const LEG_REST: Required<Limb> = { flex: 0, abd: 2, twist: 4, bend: 2, end: 0 }

/** The angles of `spec` past the rig's joint limits, by name (`armR.bend`, `head.2`), with the amount over (degrees);
 *  empty when it is within them. */
export function outOfLimits(spec: PoseSpec, slack = 1e-6): string[] {
  const out: string[] = []
  const check = (name: string, v: number, [lo, hi]: Range) => {
    if (v < lo - slack || v > hi + slack) out.push(`${name} ${v.toFixed(2)} not in ${lo}..${hi}`)
  }
  for (const part of ['spine', 'neck', 'head'] as const) {
    const a = spec[part] ?? [0, 0, 0]
    LIMITS[part].forEach((r, i) => check(`${part}.${i}`, a[i], r))
  }
  for (const [name, limb, rest, lim] of [
    ['armL', spec.armL, ARM_REST, LIMITS.arm],
    ['armR', spec.armR, ARM_REST, LIMITS.arm],
    ['legL', spec.legL, LEG_REST, LIMITS.leg],
    ['legR', spec.legR, LEG_REST, LIMITS.leg],
  ] as const) {
    for (const k of Object.keys(rest) as (keyof Limb)[]) check(`${name}.${k}`, limb?.[k] ?? rest[k], lim[k])
  }
  return out
}

const LIE_Q = new THREE.Quaternion()
const X_AXIS = new THREE.Vector3(1, 0, 0)

/** Pose the rig. A lying figure turns onto its back about its feet's line, its body along its heading. */
export function applyPose(rig: Rig, pose: PoseQ): void {
  for (const name of JOINTS) {
    if (name === 'root') continue
    rig.j[name].quaternion.copy(pose.q[name])
  }
  rig.j.pelvis.position.y = pose.pelvisY
  if (pose.lieK > 0) {
    // on its back: the pelvis rests on the bed's top, the body pointing along -z (head away from the feet's end)
    const k = Math.min(1, pose.lieK)
    LIE_Q.setFromAxisAngle(X_AXIS, (-Math.PI / 2) * k)
    rig.j.pelvis.quaternion.premultiply(LIE_Q)
    rig.j.pelvis.position.y = pose.pelvisY * (1 - k) + (pose.lie + 0.11 * rig.s) * k
    // centred on its root: the head runs ~0.7 m from the waist, the feet ~1.0 m
    rig.j.pelvis.position.z = -0.14 * rig.s * k
  } else {
    rig.j.pelvis.position.z = 0
  }
}

// ---------------------------------------------------------------------------------------------------------------
// the context poses

export const POSES = {
  stand: {
    armL: { flex: 3, abd: 7, bend: 12 },
    armR: { flex: 1, abd: 6, bend: 9 },
    legL: { flex: 2, abd: 3, bend: 3 },
    legR: { flex: -2, abd: 2, bend: 1 },
    pelvis: [0, -1.5, 0],
    spine: [1, 1, 0],
    head: [3, 0, 0],
  },
  chart: {
    // reading a chart held at the chest
    armL: { flex: 36, abd: 10, bend: 92, twist: -18, end: -8 },
    armR: { flex: 30, abd: 8, bend: 96, twist: -24, end: -6 },
    legL: { flex: 2, abd: 3, bend: 3 },
    legR: { flex: -3, abd: 2, bend: 2 },
    spine: [4, 0, 0],
    neck: [8, 0, 0],
    head: [18, 0, 0],
  },
  talk: {
    // in conversation: one hand up a little, open, the head turned to the listener
    armL: { flex: 4, abd: 8, bend: 14 },
    armR: { flex: 16, abd: 8, bend: 72, twist: -16, end: 6 },
    legL: { flex: 4, abd: 4, bend: 4 },
    legR: { flex: -2, abd: 2, bend: 1 },
    pelvis: [0, 2, 6],
    spine: [0, -2, -6],
    head: [-2, 4, 14],
  },
  phone: {
    // looking down at a phone in the right hand
    armL: { flex: 6, abd: 8, bend: 18 },
    armR: { flex: 28, abd: 6, bend: 112, twist: -24, end: -12 },
    legL: { flex: 3, abd: 4, bend: 4 },
    legR: { flex: -3, abd: 2, bend: 2 },
    pelvis: [0, -2, 0],
    spine: [5, 0, 0],
    neck: [12, 0, 0],
    head: [24, 0, 0],
  },
  behind: {
    // hands held behind the back
    armL: { flex: -20, abd: 9, bend: 72, twist: -80 },
    armR: { flex: -20, abd: 9, bend: 74, twist: -80 },
    legL: { flex: 2, abd: 4, bend: 2 },
    legR: { flex: -2, abd: 3, bend: 1 },
    spine: [-2, 0, 0],
    head: [1, 0, 8],
  },
  desk: {
    // at a counter or a desk, hands on its top
    armL: { flex: 42, abd: 12, bend: 52, end: -10 },
    armR: { flex: 46, abd: 10, bend: 56, end: -12 },
    legL: { flex: 4, abd: 3, bend: 4 },
    legR: { flex: -4, abd: 3, bend: 2 },
    spine: [12, 0, 0],
    neck: [6, 0, 0],
    head: [14, 0, 0],
  },
  sit: {
    seat: 0.46,
    armL: { flex: 24, abd: 8, bend: 46, end: -6 },
    armR: { flex: 26, abd: 8, bend: 48, end: -6 },
    legL: { flex: 86, abd: 7, bend: 82, end: -4 },
    legR: { flex: 84, abd: 5, bend: 86, end: -4 },
    spine: [4, 0, 0],
    head: [6, 0, 0],
  },
  sitRead: {
    seat: 0.46,
    armL: { flex: 40, abd: 6, bend: 104, twist: -14, end: -14 },
    armR: { flex: 38, abd: 8, bend: 106, twist: -18, end: -12 },
    legL: { flex: 84, abd: 8, bend: 88, end: -4, twist: 8 },
    legR: { flex: 88, abd: 4, bend: 84, end: -4 },
    spine: [10, 0, 0],
    neck: [10, 0, 0],
    head: [22, 0, 0],
  },
  wheel: {
    // seated in a wheelchair, hands on the push rims
    seat: 0.5,
    armL: { flex: 4, abd: 24, bend: 58, twist: -6, end: -10 },
    armR: { flex: 6, abd: 24, bend: 60, twist: -6, end: -10 },
    legL: { flex: 84, abd: 3, bend: 96, end: 6 },
    legR: { flex: 84, abd: 3, bend: 96, end: 6 },
    spine: [3, 0, 0],
    head: [4, 0, 0],
  },
  cane: {
    // elderly, a cane in the right hand
    armL: { flex: 4, abd: 6, bend: 18 },
    armR: { flex: 18, abd: 10, bend: 28, end: 6 },
    legL: { flex: 4, abd: 4, bend: 8 },
    legR: { flex: -2, abd: 3, bend: 6 },
    spine: [9, 0, 0],
    neck: [10, 0, 0],
    head: [-2, 0, 0],
  },
  play: {
    // a child crouched at play. Its pelvis drops 0.40 m on the adult's 0.78 m leg, and as much of any body's leg
    // (0.28 m on a child's): until 2026-12-02 it dropped 0.42 m on every body, which sank a child's soles 0.13 m
    // into the floor
    armL: { flex: 52, abd: 14, bend: 34, end: -10 },
    armR: { flex: 66, abd: 10, bend: 22, end: -16 },
    legL: { flex: 112, abd: 16, bend: 128, end: 20 },
    legR: { flex: 104, abd: 12, bend: 132, end: 22 },
    pelvis: [26, 0, 0],
    spine: [18, 0, 0],
    head: [8, 0, 0],
    crouch: -0.517,
  },
  lie: {
    // on a ward bed (0.6 m, the plan's bed height)
    lie: 0.6,
    armL: { flex: 4, abd: 12, bend: 16 },
    armR: { flex: 4, abd: 12, bend: 16 },
    legL: { flex: 6, abd: 3, bend: 8, end: -20 },
    legR: { flex: 6, abd: 2, bend: 8, end: -20 },
    head: [-6, 0, 10],
  },
  reach: {
    armL: { flex: 8, abd: 8, bend: 14 },
    armR: { flex: 132, abd: 16, bend: 12, twist: 10 },
    legL: { flex: 2, abd: 4, bend: 2 },
    legR: { flex: -6, abd: 3, bend: 2, end: 10 },
    spine: [-3, -3, 0],
    head: [-16, 0, 0],
  },
  armsUp: {
    // both arms thrown up overhead in a wide V, the elbows soft, as a figure dropped in from above (the story's Place
    // chapter); the chest and the chin lifted a little, the legs as they stand, so it lands on its feet
    armL: { flex: 164, abd: 26, bend: 14, end: 8 },
    armR: { flex: 160, abd: 30, bend: 18, end: 8 },
    legL: { flex: 3, abd: 5, bend: 4 },
    legR: { flex: -2, abd: 4, bend: 3 },
    spine: [-7, 0, 0],
    neck: [-4, 0, 0],
    head: [-12, 0, 0],
  },
} satisfies Record<string, PoseSpec>

export type PoseName = keyof typeof POSES | 'walk'

/** A wheelchair user pushing its rims at `phase` (cycles): the hands take the rims high and behind, push them
 *  forward and down through a little over half the cycle, the trunk leaning into it, then let go and swing back. */
export function pushPose(phase: number): PoseSpec {
  const u = phase - Math.floor(phase)
  const PUSH = 0.58
  // 0 at the grab (hands back), 1 at the release (hands forward)
  const k = u < PUSH ? smoothstep(u / PUSH) : 1 - smoothstep((u - PUSH) / (1 - PUSH))
  const arm = (): Limb => ({ flex: -10 + 44 * k, abd: 22 - 4 * k, bend: 80 - 44 * k, twist: -6, end: -10 })
  return {
    ...POSES.wheel,
    armL: arm(),
    armR: arm(),
    spine: [3 + 7 * (u < PUSH ? k : k * 0.6), 0, 0],
    head: [4 - 3 * k, 0, 0],
  }
}

const smoothstep = (t: number) => t * t * (3 - 2 * t)

/** A walk's pose at `phase` (cycles, any real number): the legs swing ±24°, the knee folds through the swing,
 *  the arms counter-swing and the pelvis bobs and turns a little. `pace` < 1 for a slow walk. */
export function walkPose(phase: number, pace = 1, elderly = false): PoseSpec {
  const t = phase * Math.PI * 2
  const s = Math.sin(t)
  const swingL = Math.max(0, Math.cos(t - 0.35))
  const swingR = Math.max(0, Math.cos(t + Math.PI - 0.35))
  const amp = (elderly ? 15 : 24) * pace
  const arm = (elderly ? 10 : 20) * pace
  return {
    bob: -0.018 * Math.abs(Math.cos(t)) * pace,
    pelvis: [elderly ? 4 : 1, 0, 5 * s * pace],
    spine: [elderly ? 8 : 2, 0, -7 * s * pace],
    neck: [elderly ? 8 : 0, 0, 0],
    head: [elderly ? 0 : 4, 0, 2 * s * pace],
    legL: { flex: amp * s + 2, abd: 2, bend: 6 + 52 * swingL ** 1.6 * pace, end: -10 * swingL * pace },
    legR: { flex: -amp * s + 2, abd: 2, bend: 6 + 52 * swingR ** 1.6 * pace, end: -10 * swingR * pace },
    armL: { flex: -arm * s + 2, abd: 8, bend: 16 + 12 * Math.max(0, -s) * pace },
    armR: { flex: arm * s + 2, abd: 8, bend: 16 + 12 * Math.max(0, s) * pace },
  }
}

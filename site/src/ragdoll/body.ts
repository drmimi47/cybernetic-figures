import * as THREE from 'three'
import type { Body } from '../three/body'
import { LIMITS, applyPose, evalPose, type Limb, type PoseSpec, type Range } from '../three/poses'
import { Rig, type Joint } from '../three/rig'
import type { Hinge, Link, RagdollDef } from './solver'

/** The lay figure as a ragdoll (solver.ts): its points, the links and hinges between them, and the way back from the
 *  solved points to the rig's joint turns (`RigMapper`), so the same porcelain parts are drawn either way.
 *
 *  The points are the rig's joints, and a few more that give the body its depth and its ends: the belly and the
 *  breastbone (forward of the pelvis and the chest), the skull's middle, the hands, and each foot's heel and toe. The
 *  pelvis (with the spine's pivot) and the chest are each rigid, as are a foot and a hand on its forearm; the bones keep
 *  their lengths; and each joint's range is a least and a most distance between points across it, measured from the
 *  rig itself over many poses inside its limits (three/poses.ts LIMITS), so the ragdoll bends only as far as the rig
 *  may be posed. Knees and elbows fold one way (solver.ts hinges). */

export const POINTS = [
  'pelvis',
  'belly',
  'spine',
  'sternum',
  'neck',
  'head',
  'skull',
  'shoulderL',
  'elbowL',
  'wristL',
  'handL',
  'shoulderR',
  'elbowR',
  'wristR',
  'handR',
  'hipL',
  'kneeL',
  'ankleL',
  'heelL',
  'toeL',
  'hipR',
  'kneeR',
  'ankleR',
  'heelR',
  'toeR',
] as const

export type Point = (typeof POINTS)[number]

/** each point's index */
export const P = Object.fromEntries(POINTS.map((p, i) => [p, i])) as Record<Point, number>

interface PointSpec {
  joint: Joint
  /** m, in the joint's frame */
  at: [number, number, number]
  /** m: against the floor and the walls */
  r: number
  mass: number
}

function pointSpecs(rig: Rig): Record<Point, PointSpec> {
  const d = rig.dims
  const s = rig.s
  const pt = (joint: Joint, r: number, mass: number, at: [number, number, number] = [0, 0, 0]): PointSpec => ({ joint, at, r, mass })
  const skullUp = (d.H - d.headY) * 0.48
  const side = (x: 'L' | 'R') => ({
    [`shoulder${x}`]: pt(`shoulder${x}`, 0.055 * s, 1),
    [`elbow${x}`]: pt(`elbow${x}`, 0.04 * s, 0.8),
    [`wrist${x}`]: pt(`wrist${x}`, 0.035 * s, 0.6),
    [`hand${x}`]: pt(`wrist${x}`, 0.035 * s, 0.5, [0, -rig.tip * 0.6, 0]),
    [`hip${x}`]: pt(`hip${x}`, 0.08 * s, 1.2),
    [`knee${x}`]: pt(`knee${x}`, 0.05 * s, 1),
    [`ankle${x}`]: pt(`ankle${x}`, 0.05 * s, 0.8),
    [`heel${x}`]: pt(`ankle${x}`, 0.025 * s, 0.5, [0, rig.sole.y + 0.025 * s, rig.sole.heel + 0.02 * s]),
    [`toe${x}`]: pt(`ankle${x}`, 0.025 * s, 0.5, [0, rig.sole.y + 0.025 * s, rig.sole.toe - 0.01 * s]),
  })
  return {
    pelvis: pt('pelvis', 0.1 * s, 1.6),
    belly: pt('pelvis', 0.085 * s, 1, [0, -0.03 * s, 0.075 * s]),
    spine: pt('spine', 0.1 * s, 1.6),
    sternum: pt('spine', 0.09 * s, 1, [0, (d.neckY - d.spineY) * 0.5, 0.075 * s]),
    neck: pt('neck', 0.05 * s, 0.8),
    head: pt('head', 0.06 * s, 0.8),
    skull: pt('head', skullUp * 1.02, 1.2, [0, skullUp, 0.01 * s]),
    ...side('L'),
    ...side('R'),
  } as Record<Point, PointSpec>
}

const tv = new THREE.Vector3()

/** The points of a posed rig (after `rig.update()`), x y z each, into `out`. */
export function pointsOf(rig: Rig, specs: Record<Point, PointSpec>, out: Float64Array): Float64Array {
  for (let i = 0; i < POINTS.length; i++) {
    const p = specs[POINTS[i]]
    tv.set(p.at[0], p.at[1], p.at[2]).applyMatrix4(rig.j[p.joint].matrixWorld)
    out[i * 3] = tv.x
    out[i * 3 + 1] = tv.y
    out[i * 3 + 2] = tv.z
  }
  return out
}

/** The rigid parts: every pair inside one is held at its length. */
const RIGID: Point[][] = [
  ['pelvis', 'belly', 'spine', 'hipL', 'hipR'],
  ['spine', 'sternum', 'neck', 'shoulderL', 'shoulderR'],
  ['head', 'skull'],
  ['ankleL', 'heelL', 'toeL'],
  ['ankleR', 'heelR', 'toeR'],
]

/** The bones between the rigid parts. */
const BONES: [Point, Point][] = [
  ['neck', 'head'],
  ['shoulderL', 'elbowL'],
  ['shoulderR', 'elbowR'],
  ['hipL', 'kneeL'],
  ['hipR', 'kneeR'],
  ['kneeL', 'ankleL'],
  ['kneeR', 'ankleR'],
  ['elbowL', 'wristL'],
  ['elbowR', 'wristR'],
  ['wristL', 'handL'],
  ['wristR', 'handR'],
]

/** Each joint's range, as the pairs across it whose distance it sets. */
const RANGES: [Point, Point][] = [
  // the chest over the pelvis
  ['belly', 'sternum'],
  ['belly', 'neck'],
  ['pelvis', 'neck'],
  ['pelvis', 'sternum'],
  ['hipL', 'shoulderL'],
  ['hipR', 'shoulderR'],
  ['hipL', 'shoulderR'],
  ['hipR', 'shoulderL'],
  ['belly', 'shoulderL'],
  ['belly', 'shoulderR'],
  // the neck over the chest, the head over the neck
  ['spine', 'head'],
  ['sternum', 'head'],
  ['shoulderL', 'head'],
  ['shoulderR', 'head'],
  ['neck', 'skull'],
  ['sternum', 'skull'],
  ['spine', 'skull'],
  ['shoulderL', 'skull'],
  ['shoulderR', 'skull'],
  // the shoulders, the elbows
  ...(['L', 'R'] as const).flatMap((x): [Point, Point][] => {
    const o = x === 'L' ? 'R' : 'L'
    return [
      [`elbow${x}`, 'spine'],
      [`elbow${x}`, 'neck'],
      [`elbow${x}`, 'sternum'],
      [`elbow${x}`, `shoulder${o}`],
      [`shoulder${x}`, `wrist${x}`],
      [`shoulder${x}`, `hand${x}`],
      [`elbow${x}`, `hand${x}`],
      // the hips, the knees, the ankles
      [`knee${x}`, 'pelvis'],
      [`knee${x}`, 'belly'],
      [`knee${x}`, 'spine'],
      [`knee${x}`, `hip${o}`],
      [`hip${x}`, `ankle${x}`],
      [`knee${x}`, `toe${x}`],
      [`knee${x}`, `heel${x}`],
    ]
  }),
]

/** how much of a range's error one round takes back (bones and rigid parts take it all) */
const RANGE_K = 0.6
/** share a measured range is widened by at each end */
const RANGE_SLACK = 0.01
/** poses measured for the ranges */
const SAMPLES = 900

/** a fixed, well-mixed sequence in [0, 1) (mulberry32) */
function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A pose anywhere inside the rig's limits, often at their ends. */
function poseInLimits(rnd: () => number): PoseSpec {
  const pick = ([lo, hi]: Range) => {
    const u = rnd()
    return u < 0.2 ? lo : u < 0.4 ? hi : lo + (hi - lo) * rnd()
  }
  const three = (r: Range[]) => [pick(r[0]), pick(r[1]), pick(r[2])] as [number, number, number]
  const limb = (l: Record<keyof Limb, Range>): Limb => ({ flex: pick(l.flex), abd: pick(l.abd), twist: pick(l.twist), bend: pick(l.bend), end: pick(l.end) })
  return {
    spine: three(LIMITS.spine),
    neck: three(LIMITS.neck),
    head: three(LIMITS.head),
    armL: limb(LIMITS.arm),
    armR: limb(LIMITS.arm),
    legL: limb(LIMITS.leg),
    legR: limb(LIMITS.leg),
  }
}

/** the points whose tone is held in the chest's frame (the rest in the pelvis's) */
const CHEST_HELD: Point[] = ['head', 'skull', 'elbowL', 'wristL', 'handL', 'elbowR', 'wristR', 'handR']

export interface RagdollBody {
  def: RagdollDef
  specs: Record<Point, PointSpec>
}

/** A body's ragdoll: its points at rest (every joint unturned, standing on the floor at the origin), its links and its
 *  hinges. Built on a rig of its own. */
export function ragdollBody(body: Body): RagdollBody {
  const rig = new Rig(body)
  const specs = pointSpecs(rig)
  const n = POINTS.length
  rig.update()
  const rest = pointsOf(rig, specs, new Float64Array(n * 3))
  const dist = (p: Float64Array, a: number, b: number) =>
    Math.hypot(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2])

  const links: Link[] = []
  const fixed = (a: Point, b: Point) => {
    const d = dist(rest, P[a], P[b])
    links.push({ a: P[a], b: P[b], min: d, max: d, k: 1 })
  }
  for (const group of RIGID) for (let i = 0; i < group.length; i++) for (let k = i + 1; k < group.length; k++) fixed(group[i], group[k])
  for (const [a, b] of BONES) fixed(a, b)

  // the ranges, measured over poses inside the rig's limits (and at rest)
  const lo = RANGES.map(([a, b]) => dist(rest, P[a], P[b]))
  const hi = lo.slice()
  const rnd = random(0x5eed)
  const pts = new Float64Array(n * 3)
  for (let k = 0; k < SAMPLES; k++) {
    applyPose(rig, evalPose(poseInLimits(rnd), rig))
    rig.update()
    pointsOf(rig, specs, pts)
    RANGES.forEach(([a, b], i) => {
      const d = dist(pts, P[a], P[b])
      if (d < lo[i]) lo[i] = d
      if (d > hi[i]) hi[i] = d
    })
  }
  RANGES.forEach(([a, b], i) => links.push({ a: P[a], b: P[b], min: lo[i] * (1 - RANGE_SLACK), max: hi[i] * (1 + RANGE_SLACK), k: RANGE_K }))

  const hinges: Hinge[] = (['L', 'R'] as const).flatMap((x): Hinge[] => [
    { root: P[`hip${x}`], mid: P[`knee${x}`], end: P[`ankle${x}`], left: P.hipL, right: P.hipR, sign: 1, own: false },
    { root: P[`shoulder${x}`], mid: P[`elbow${x}`], end: P[`wrist${x}`], left: P.shoulderL, right: P.shoulderR, sign: -1, own: true },
  ])

  return {
    def: {
      names: POINTS,
      rest,
      radius: Float64Array.from(POINTS, (p) => specs[p].r),
      mass: Float64Array.from(POINTS, (p) => specs[p].mass),
      links,
      hinges,
      // the body's frames for its tone (solver.ts): the pelvis, its root, holds the trunk and the legs; the chest, a
      // rigid part held over it by the trunk's tone, holds the arms and the head, so a limb's pull is about the part it
      // hangs from
      frames: {
        list: [
          { origin: P.pelvis, up: P.spine, left: P.hipL, right: P.hipR },
          { origin: P.spine, up: P.neck, left: P.shoulderL, right: P.shoulderR },
        ],
        of: Uint8Array.from(POINTS, (p) => (CHEST_HELD.includes(p) ? 1 : 0)),
      },
    },
    specs,
  }
}

// ---------------------------------------------------------------------------------------------------------------
// from the points back to the rig

/** How a joint's turn is read off the points: its bone from one point to another, and what sets its twist about it. */
interface Seg {
  joint: Joint
  from: number
  to: number
  /** the body's left-to-right (two points): the pelvis, the chest, the neck and the head */
  side?: [number, number]
  /** the fold of a knee or an elbow (three points), whose axis twists the thigh or the upper arm */
  hinge?: [number, number, number]
  /** the joint whose own x axis it keeps (a shin, a forearm, a foot) */
  follow?: Joint
  /** a hinged limb's parent (the chest, the pelvis), whose twist it takes while nearly straight */
  parent?: Joint
  /** the bone and the twist's axis in the joint's own frame, at rest */
  a0: THREE.Vector3
  b0: THREE.Vector3
}

const X = new THREE.Vector3(1, 0, 0)
/** the sine of the angle between a bone and what sets its twist below which the twist is not followed (and twice it,
 *  from which it is followed fully) */
const TWIST_CLEAR = 0.12

export class RigMapper {
  /** each joint's turn in the world, carried from one frame to the next so no limb flips */
  private readonly qw = {} as Record<Joint, THREE.Quaternion>
  private readonly segs: Seg[]
  /** each hand's turn on its forearm, held while it is a ragdoll */
  private readonly wristQ: Record<'wristL' | 'wristR', THREE.Quaternion>
  private readonly va = new THREE.Vector3()
  private readonly vb = new THREE.Vector3()
  private readonly vc = new THREE.Vector3()
  private readonly vd = new THREE.Vector3()
  private readonly q = new THREE.Quaternion()
  private readonly qi = new THREE.Quaternion()

  /** `rest`: the body's points at rest (`ragdollBody`); `rig`: the rig it poses */
  constructor(rest: Float64Array, rig: Rig) {
    const at = (i: number, v: THREE.Vector3) => v.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2])
    const dir = (a: number, b: number) => at(b, new THREE.Vector3()).sub(at(a, new THREE.Vector3())).normalize()
    const shoulders: [number, number] = [P.shoulderL, P.shoulderR]
    const seg = (s: Omit<Seg, 'a0' | 'b0'>, b0: THREE.Vector3): Seg => ({ ...s, a0: dir(s.from, s.to), b0 })
    this.segs = [
      seg({ joint: 'pelvis', from: P.pelvis, to: P.spine, side: [P.hipL, P.hipR] }, dir(P.hipR, P.hipL)),
      seg({ joint: 'spine', from: P.spine, to: P.neck, side: shoulders }, dir(P.shoulderR, P.shoulderL)),
      // the neck aims along the neck and the head together (the neck alone is too short a bone to read: a head's point a
      // centimetre off would swing it tens of degrees, and the head back the other way), the head the rest of the way
      seg({ joint: 'neck', from: P.neck, to: P.skull, side: shoulders }, dir(P.shoulderR, P.shoulderL)),
      seg({ joint: 'head', from: P.head, to: P.skull, side: shoulders }, dir(P.shoulderR, P.shoulderL)),
      ...(['L', 'R'] as const).flatMap((x) => [
        // an elbow folds about its -x (the forearm comes forward), a knee about its +x (the shin goes back); nearly
        // straight, the limb takes its twist from the chest or the pelvis it hangs from
        seg({ joint: `shoulder${x}`, from: P[`shoulder${x}`], to: P[`elbow${x}`], hinge: [P[`shoulder${x}`], P[`elbow${x}`], P[`wrist${x}`]], parent: 'spine' }, X.clone().negate()),
        seg({ joint: `elbow${x}`, from: P[`elbow${x}`], to: P[`wrist${x}`], follow: `shoulder${x}` }, X.clone()),
        seg({ joint: `hip${x}`, from: P[`hip${x}`], to: P[`knee${x}`], hinge: [P[`hip${x}`], P[`knee${x}`], P[`ankle${x}`]], parent: 'pelvis' }, X.clone()),
        seg({ joint: `knee${x}`, from: P[`knee${x}`], to: P[`ankle${x}`], follow: `hip${x}` }, X.clone()),
        seg({ joint: `ankle${x}`, from: P[`ankle${x}`], to: P[`toe${x}`], follow: `knee${x}` }, X.clone()),
      ]),
    ]
    for (const s of this.segs) this.qw[s.joint] = new THREE.Quaternion()
    this.qw.wristL = new THREE.Quaternion()
    this.qw.wristR = new THREE.Quaternion()
    // the hands as a relaxed figure holds them (three/poses.ts, an arm's resting angles)
    const relaxed = evalPose({}, rig)
    this.wristQ = { wristL: relaxed.q.wristL.clone(), wristR: relaxed.q.wristR.clone() }
  }

  /** Start from the rig as it is posed now (after `rig.update()`). */
  init(rig: Rig): void {
    for (const s of this.segs) rig.j[s.joint].getWorldQuaternion(this.qw[s.joint])
    // the hands keep the turn they had
    this.wristQ.wristL.copy(rig.j.wristL.quaternion)
    this.wristQ.wristR.copy(rig.j.wristR.quaternion)
  }

  /** Pose `rig` to the points `p` (x y z each): its root at the origin, unturned, its pelvis where the points put it. */
  apply(p: Float64Array, rig: Rig): void {
    const { va, vb, vc, vd, q } = this
    const pt = (i: number, v: THREE.Vector3) => v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
    for (let k = 0; k < this.segs.length; k++) {
      const s = this.segs[k]
      const qw = this.qw[s.joint]
      // swing: the bone as it was turned onto the bone as it is
      pt(s.to, va).sub(pt(s.from, vb))
      const len = va.length()
      if (len < 1e-6) continue
      va.divideScalar(len)
      vb.copy(s.a0).applyQuaternion(qw)
      q.setFromUnitVectors(vb, va)
      qw.premultiply(q)

      // twist: about the bone, toward what sets it
      let w = 1
      if (s.side) {
        pt(s.side[0], vc).sub(pt(s.side[1], vd))
      } else if (s.hinge) {
        const [a, m, e] = s.hinge
        pt(m, vc).sub(pt(a, vd))
        const l1 = vc.length()
        pt(e, vd).sub(pt(m, vb))
        const l2 = vd.length()
        vc.cross(vd)
        // only a clear fold says which way the limb is twisted; nearly straight, it twists as the part it hangs from
        // (its x axis, the fold's axis at rest), so a straight limb's twist neither drifts nor jumps
        const lc = vc.length()
        const sin = lc / Math.max(1e-9, l1 * l2)
        const k = smoothstep((sin - 0.06) / 0.22)
        if (lc > 1e-9) vc.multiplyScalar(k / lc)
        else vc.set(0, 0, 0)
        vd.copy(X).applyQuaternion(this.qw[s.parent!])
        vc.addScaledVector(vd, s.b0.x * (1 - k))
      } else if (s.follow) {
        vc.copy(X).applyQuaternion(this.qw[s.follow])
      }
      vb.copy(s.b0).applyQuaternion(qw)
      // both onto the plane across the bone
      vb.addScaledVector(va, -vb.dot(va))
      const l0 = vc.length()
      vc.addScaledVector(va, -vc.dot(va))
      const lb = vb.length()
      const lc = vc.length()
      if (lb < 1e-6 || lc < 1e-6 || l0 < 1e-9) continue
      // what sets the twist lying nearly along the bone says little about it (a foot turned along the knee's axis, the
      // shoulders' line along an arm): a hair's move would swing it round, so it is followed less the nearer it lies, and
      // not at all within `TWIST_CLEAR` (the turn carried from the last frame kept): no limb spins round between frames
      w = smoothstep((lc / l0 - TWIST_CLEAR) / TWIST_CLEAR)
      if (w <= 0) continue
      vb.divideScalar(lb)
      vc.divideScalar(lc)
      const angle = Math.atan2(vd.crossVectors(vb, vc).dot(va), vb.dot(vc))
      q.setFromAxisAngle(va, angle * w)
      qw.premultiply(q)
    }
    this.qw.wristL.multiplyQuaternions(this.qw.elbowL, this.wristQ.wristL)
    this.qw.wristR.multiplyQuaternions(this.qw.elbowR, this.wristQ.wristR)

    // into the rig: each joint's turn on its parent's
    rig.j.root.position.set(0, 0, 0)
    rig.j.root.quaternion.identity()
    pt(P.pelvis, rig.j.pelvis.position)
    rig.j.pelvis.quaternion.copy(this.qw.pelvis)
    for (let k = 0; k < this.segs.length; k++) this.local(rig, this.segs[k].joint)
    this.local(rig, 'wristL')
    this.local(rig, 'wristR')
    rig.update()
  }

  private local(rig: Rig, joint: Joint): void {
    if (joint === 'pelvis') return
    const parent = rig.j[joint].parent?.name as Joint
    this.qi.copy(this.qw[parent]).invert()
    rig.j[joint].quaternion.multiplyQuaternions(this.qi, this.qw[joint])
  }
}

const smoothstep = (t: number) => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t
  return c * c * (3 - 2 * c)
}

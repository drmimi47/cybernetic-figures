import * as THREE from 'three'
import { BODIES, type Body } from './body'
import { CANON, FIG } from './shapes'

/** A figure's skeleton: joints as a tree of Object3Ds (never added to a scene), sized to its body. crowd.ts reads
 *  each part's matrix from its joint (kit.ts `placePart`). The figure stands on y = 0 facing +z; its left is +x.
 *
 *  Its proportions are the lay figure's (since 2026-12-03, docs/v2/mannequin-body.md): an artist's jointed mannequin,
 *  7.1 heads tall, broad shoulders over a narrow waist, short arms (the upper arm about as long as the forearm), a tall
 *  ankle. `FIG` holds them as shares of the adult's stature; each body type keeps its own head, hip and shoulder
 *  heights (body.ts) and is fitted to the same proportions. */

export type Joint =
  | 'root'
  | 'pelvis'
  | 'spine'
  | 'neck'
  | 'head'
  | 'shoulderL'
  | 'elbowL'
  | 'wristL'
  | 'shoulderR'
  | 'elbowR'
  | 'wristR'
  | 'hipL'
  | 'kneeL'
  | 'ankleL'
  | 'hipR'
  | 'kneeR'
  | 'ankleR'

export const JOINTS: Joint[] = [
  'root',
  'pelvis',
  'spine',
  'neck',
  'head',
  'shoulderL',
  'elbowL',
  'wristL',
  'shoulderR',
  'elbowR',
  'wristR',
  'hipL',
  'kneeL',
  'ankleL',
  'hipR',
  'kneeR',
  'ankleR',
]

export { FIG }

/** m: the pelvis joint (the trunk's root) above the hips, on a 1.70 m body (as until 2026-12-03) */
const PELVIS_OVER_HIPS = 0.094
/** m: the shoulder joint inside the body's width (its outer face at half the body's width), on a 1.70 m body */
const SHOULDER_IN = 0.0376

/** A body's bone lengths and joint heights (m), the rig's shape before any pose. */
export interface Dims {
  H: number
  s: number
  g: number
  headH: number
  ankleY: number
  kneeY: number
  hipY: number
  hipX: number
  waistY: number
  spineY: number
  shoulderY: number
  shoulderX: number
  neckY: number
  headY: number
  thigh: number
  shin: number
  upperArm: number
  forearm: number
  /** the body's width at the shoulders (m), the chair's aid width aside */
  width: number
}

export function dimsOf(body: Body): Dims {
  const H = body.stature
  const s = H / CANON.stature
  const g = body.girth * s
  const headH = H * body.head
  const ankleY = FIG.ankle * H
  const hipY = body.hip * H
  const kneeY = ankleY + (hipY - ankleY) * FIG.knee
  const width = body.type === 'wheelchair' ? 19 * 0.0254 : body.breadth
  const headY = H - FIG.crown * headH
  return {
    H,
    s,
    g,
    headH,
    ankleY,
    kneeY,
    hipY,
    hipX: FIG.hipX * H * Math.min(1, (body.girth + 0.08) / 1.08),
    waistY: hipY + PELVIS_OVER_HIPS * s,
    spineY: hipY + FIG.spine * H,
    shoulderY: body.shoulder * H,
    shoulderX: width / 2 - SHOULDER_IN * s,
    neckY: headY - FIG.neck * CANON.stature * s,
    headY,
    thigh: hipY - kneeY,
    shin: kneeY - ankleY,
    upperArm: FIG.upperArm * H,
    forearm: FIG.forearm * H,
    width,
  }
}

/** the body every part is built for (shapes.ts CANON): the adult, 1.70 m */
export const CANON_BODY: Body = { ...BODIES.adult, stature: CANON.stature }
export const CANON_DIMS = dimsOf(CANON_BODY)

/** m, on the canonical body: the joint balls' radii (kit.ts), each scaled by the figure's girth */
export const BALL_R: Partial<Record<Joint, number>> = {
  shoulderL: 0.036 * CANON.stature,
  shoulderR: 0.036 * CANON.stature,
  elbowL: 0.0185 * CANON.stature,
  elbowR: 0.0185 * CANON.stature,
  hipL: 0.033 * CANON.stature,
  hipR: 0.033 * CANON.stature,
  kneeL: 0.0245 * CANON.stature,
  kneeR: 0.0245 * CANON.stature,
  ankleL: 0.0178 * CANON.stature,
  ankleR: 0.0178 * CANON.stature,
}

/** canonical m: the foot's sole in the ankle's frame (lay.ts's foot): its heel and its toe where they meet the floor,
 *  and the toe's round (its middle and radius), which a foot rising onto its toe rolls on */
const SOLE = { heel: -0.03 * CANON.stature, toe: 0.1 * CANON.stature, round: { z: 0.1 * CANON.stature, r: 0.0115 * CANON.stature } }

export class Rig {
  readonly body: Body
  readonly j = {} as Record<Joint, THREE.Object3D>
  /** each part's scale against its canonical shape, for the lay figure's parts (kit.ts) */
  readonly scale = {} as Record<string, THREE.Vector3>
  /** the same for the earlier jointed body's parts (sculpt.ts), sized as they were until 2026-12-03 */
  readonly classic = {} as Record<string, THREE.Vector3>
  /** m: each joint ball's radius */
  readonly ball = {} as Partial<Record<Joint, number>>
  /** m: the rest heights the poses work from */
  readonly waistY: number
  readonly hipY: number
  readonly thigh: number
  readonly shin: number
  readonly ankleY: number
  readonly s: number
  /** m, in the ankle's frame: the sole's height (y), its heel and toe forward of the ankle (z), and the toe's round */
  readonly sole: { y: number; heel: number; toe: number; round: { z: number; y: number; r: number } }
  /** m below the wrist, along the hand: the palm's middle and the finger tips */
  readonly palm: number
  readonly tip: number
  /** in the head's frame (m): the eyes (between them, a little inside the face) and the crown */
  readonly eye: THREE.Vector3
  readonly crown: THREE.Vector3
  readonly dims: Dims

  constructor(body: Body) {
    this.body = body
    const d = dimsOf(body)
    this.dims = d
    const c = CANON_DIMS
    const { s, g } = d
    this.s = s
    for (const name of JOINTS) {
      const o = new THREE.Object3D()
      o.name = name
      o.rotation.order = name.startsWith('shoulder') || name.startsWith('hip') ? 'XZY' : 'YXZ'
      this.j[name] = o
    }
    const { j } = this
    this.hipY = d.hipY
    this.waistY = d.waistY
    this.ankleY = d.ankleY
    this.thigh = d.thigh
    this.shin = d.shin
    const H = CANON.stature

    j.root.add(j.pelvis)
    j.pelvis.position.set(0, d.waistY, 0)
    j.pelvis.add(j.spine)
    j.spine.position.set(0, d.spineY - d.waistY, 0)
    j.spine.add(j.neck)
    j.neck.position.set(0, d.neckY - d.spineY, FIG.neckZ * H * s)
    j.neck.add(j.head)
    j.head.position.set(0, d.headY - d.neckY, 0)
    for (const [side, x] of [
      ['L', 1],
      ['R', -1],
    ] as const) {
      const sh = j[`shoulder${side}`]
      j.spine.add(sh)
      sh.position.set(x * d.shoulderX, d.shoulderY - d.spineY, FIG.shoulderZ * H * s)
      const el = j[`elbow${side}`]
      sh.add(el)
      el.position.set(0, -d.upperArm, 0)
      const wr = j[`wrist${side}`]
      el.add(wr)
      wr.position.set(0, -d.forearm, 0)
      const hp = j[`hip${side}`]
      j.pelvis.add(hp)
      hp.position.set(x * d.hipX, d.hipY - d.waistY, 0)
      const kn = j[`knee${side}`]
      hp.add(kn)
      kn.position.set(0, -d.thigh, 0)
      const an = j[`ankle${side}`]
      kn.add(an)
      an.position.set(0, -d.shin, 0)
    }

    // the lay figure's parts, each against the canonical body's
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
    const torsoW = d.shoulderX / c.shoulderX
    const hs = d.headH / c.headH
    this.scale.pelvis = V(torsoW, s, g)
    this.scale.waist = V(torsoW, s, g)
    this.scale.chest = V(torsoW, (d.neckY - d.spineY) / (c.neckY - c.spineY), g)
    this.scale.neck = V(g, s, g)
    this.scale.head = V(hs, hs, hs)
    this.scale.glow = this.scale.head.clone()
    this.scale.upperArm = V(g, d.upperArm / c.upperArm, g)
    this.scale.forearm = V(g, d.forearm / c.forearm, g)
    this.scale.hand = V(g, s, g)
    this.scale.thigh = V(g, d.thigh / c.thigh, g)
    this.scale.shin = V(g, d.shin / c.shin, g)
    this.scale.foot = V(g, s, s)
    for (const [joint, r] of Object.entries(BALL_R) as [Joint, number][]) this.ball[joint] = r * g

    // the earlier body's parts (sculpt.ts), on its own canonical sizes: a limb against its length then, the chest
    // from the spine to the neck, the head against a head 1/7.5 of 1.70 m
    const len = (v: number, canon: number) => v / canon
    const torsoWc = d.width / CANON.breadth
    const chestTop = d.neckY - d.spineY + 0.03 * s
    this.classic.pelvis = V(torsoWc, s, g * 0.98)
    this.classic.chest = V(torsoWc, chestTop / 0.412, g * 0.98)
    this.classic.neck = V(g, (d.headY - d.neckY) / 0.1 + 0.2, g)
    const hc = d.headH / (H / 7.5)
    this.classic.head = V(hc * 0.98 + 0.02 * s, hc, hc * 0.98 + 0.02 * s)
    this.classic.visor = this.classic.head.clone()
    this.classic.glow = this.classic.head.clone()
    this.classic.upperArm = V(g, len(d.upperArm, 0.186 * H), g)
    this.classic.forearm = V(g, len(d.forearm, 0.146 * H), g)
    this.classic.hand = V(g, s, g)
    this.classic.thigh = V(g, len(d.thigh, 0.245 * H), g)
    this.classic.shin = V(g, len(d.shin, 0.24 * H), g)
    this.classic.foot = V(g, s, s)

    const foot = this.scale.foot
    this.sole = {
      y: -d.ankleY,
      heel: SOLE.heel * foot.z,
      toe: SOLE.toe * foot.z,
      round: { z: SOLE.round.z * foot.z, y: -d.ankleY + SOLE.round.r * foot.y, r: SOLE.round.r * foot.y },
    }
    this.palm = 0.045 * H * s
    this.tip = FIG.hand * d.H * 0.97
    // the eyes: as high as the body's own (body.ts `eye`), about two thirds of the way from the head's middle to its
    // face; the crown at the top of the head
    this.eye = V(0, body.stature * (1 - body.head * 0.48) - d.headY, 0.052 * H * hs)
    this.crown = V(0, d.H - d.headY, 0.004 * H * hs)
  }

  /** m: the eyes in the current pose (after `update`). */
  eyeWorld(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.eye).applyMatrix4(this.j.head.matrixWorld)
  }

  update(): void {
    this.j.root.updateMatrixWorld(true)
  }
}

import * as THREE from 'three'
import { angleOf, type Ring } from '../pose/moves'
import { BODIES, type BodyType } from '../three/body'
import { applyPose, evalPose, LIMITS, POSES, walkPose, type Limb, type PoseSpec, type Range } from '../three/poses'
import { Rig, type Joint } from '../three/rig'
import { SITE_POSE, type V1Pose } from './data'
import type { EyeDelta } from './live'

/** A figure's joints bent in the demo window's Pose tab: the pose list's pose is where it starts (a walk held
 *  mid-stride, as the Pose tab shows it), and each joint the gumball turns takes a new angle within the rig's limits
 *  (three/poses.ts LIMITS, after v1's mannequin's). What bending changes in what it sees is the site's mannequin's
 *  eyes moved and turned from where they are in the pose (`eyeDelta`), laid on v1's eyes for the pose (live.ts). */

/** the joints the gumball takes (pose/joints.ts DOT_JOINTS, the waist's dot the spine's) and the rings each turns about:
 *  a knee or an elbow bends about x only, a wrist or an ankle too (pose/moves.ts `angleOf`) */
export function ringsOf(j: Joint): Ring[] {
  if (/^(elbow|knee|wrist|ankle)/.test(j)) return ['x']
  return ['x', 'y', 'z']
}

/** The pose a figure of `type` starts from for v1's `pose`: a wheelchair user seated, a walk mid-stride. */
export function baseSpec(type: BodyType, pose: V1Pose): PoseSpec {
  if (type === 'wheelchair') return clone(POSES.wheel)
  if (pose === 'walk') return walkPose(0.3, 1, type === 'elderly')
  return clone(POSES[SITE_POSE[pose] as keyof typeof POSES])
}

const clone = (s: PoseSpec): PoseSpec => JSON.parse(JSON.stringify(s)) as PoseSpec

const ARM_REST: Required<Limb> = { flex: 4, abd: 7, twist: 0, bend: 10, end: 4 }
const LEG_REST: Required<Limb> = { flex: 0, abd: 2, twist: 4, bend: 2, end: 0 }
const clamp = (v: number, [lo, hi]: Range) => Math.max(lo, Math.min(hi, v))

/** `spec` with `joint` turned to `deg` about `ring` (pose/moves.ts `angleOf`'s terms), held within the limits. The head
 *  turns with its neck, so its turn sets the head's own to make the two together `deg`. A new spec. */
export function withAngle(spec: PoseSpec, joint: Joint, ring: Ring, deg: number): PoseSpec {
  const s = clone(spec)
  const i = ring === 'x' ? 0 : ring === 'z' ? 1 : 2
  if (joint === 'pelvis') {
    const a = s.pelvis ?? [0, 0, 0]
    a[i] = deg
    s.pelvis = a
    return s
  }
  if (joint === 'spine' || joint === 'neck' || joint === 'head') {
    const a = [...(s[joint] ?? [0, 0, 0])] as [number, number, number]
    const want = joint === 'head' && ring === 'y' ? deg - (s.neck ?? [0, 0, 0])[2] : deg
    a[i] = clamp(want, LIMITS[joint][i])
    s[joint] = a
    return s
  }
  const side = joint.endsWith('L') ? 'L' : 'R'
  const arm = /^(shoulder|elbow|wrist)/.test(joint)
  const key = `${arm ? 'arm' : 'leg'}${side}` as 'armL' | 'armR' | 'legL' | 'legR'
  const limb: Limb = { ...(arm ? ARM_REST : LEG_REST), ...s[key] }
  const lim = arm ? LIMITS.arm : LIMITS.leg
  const field: keyof Limb = /^(elbow|knee)/.test(joint) ? 'bend' : /^(wrist|ankle)/.test(joint) ? 'end' : ring === 'x' ? 'flex' : ring === 'z' ? 'abd' : 'twist'
  limb[field] = clamp(deg, lim[field])
  s[key] = limb
  return s
}

/** The angle `spec` gives `joint` about `ring` now (pose/moves.ts `angleOf`, a limb's angles it leaves out read as
 *  evalPose reads them). */
export function angleNow(spec: PoseSpec, joint: Joint, ring: Ring): number {
  if (joint === 'pelvis' || joint === 'spine' || joint === 'neck' || joint === 'head') return angleOf(spec, joint, ring)
  const side = joint.endsWith('L') ? 'L' : 'R'
  const arm = /^(shoulder|elbow|wrist)/.test(joint)
  return angleOf({ ...spec, [`${arm ? 'arm' : 'leg'}${side}`]: { ...(arm ? ARM_REST : LEG_REST), ...spec[`${arm ? 'arm' : 'leg'}${side}` as 'armL'] } }, joint, ring)
}

/** a rig of each body, to pose off screen */
const rigs = new Map<BodyType, Rig>()
const rigOf = (t: BodyType) => {
  let r = rigs.get(t)
  if (!r) rigs.set(t, (r = new Rig(BODIES[t])))
  return r
}
const pose = evalPose({}, rigOf('adult'))

function eyesIn(type: BodyType, spec: PoseSpec): { at: THREE.Vector3; q: THREE.Quaternion } {
  const rig = rigOf(type)
  rig.j.root.position.set(0, 0, 0)
  rig.j.root.rotation.set(0, 0, 0)
  rig.j.root.scale.set(1, 1, 1)
  applyPose(rig, evalPose(spec, rig, pose))
  rig.update()
  return { at: rig.eyeWorld(), q: rig.j.head.getWorldQuaternion(new THREE.Quaternion()) }
}

/** How the mannequin's eyes move and its head turns from `base` to `edited` (its frame: +z the way it faces, +x its
 *  left, +y up), or null where nothing moved. */
export function eyeDelta(type: BodyType, base: PoseSpec, edited: PoseSpec): EyeDelta | null {
  const a = eyesIn(type, base)
  const b = eyesIn(type, edited)
  const q = b.q.multiply(a.q.invert())
  const at = b.at.sub(a.at)
  if (at.lengthSq() < 1e-10 && Math.abs(q.w) > 1 - 1e-9) return null
  return { at: [at.x, at.y, at.z], q: [q.x, q.y, q.z, q.w] }
}

/** The degrees `joint` turns in the world, about the world axis `axis`, for a degree more of its angle about `ring`:
 *  the way a drag round the ring maps onto the angle (the rig's angles turn about axes of their own). */
export function turnPerDegree(type: BodyType, spec: PoseSpec, joint: Joint, ring: Ring, heading: number, axis: THREE.Vector3): number {
  const rig = rigOf(type)
  const at = (s: PoseSpec) => {
    rig.j.root.position.set(0, 0, 0)
    rig.j.root.rotation.set(0, heading, 0)
    applyPose(rig, evalPose(s, rig, pose))
    rig.update()
    return rig.j[joint].getWorldQuaternion(new THREE.Quaternion())
  }
  const a0 = angleNow(spec, joint, ring)
  const q0 = at(spec)
  const step = a0 + 1 <= limitOf(joint, ring)[1] ? 1 : -1
  const q1 = at(withAngle(spec, joint, ring, a0 + step))
  const d = q1.multiply(q0.invert())
  const ang = 2 * Math.acos(Math.min(1, Math.abs(d.w)))
  const v = new THREE.Vector3(d.x, d.y, d.z)
  if (v.lengthSq() < 1e-14) return 0
  const sign = Math.sign(v.dot(axis)) * Math.sign(d.w || 1)
  return ((ang * 180) / Math.PI) * sign * step
}

/** the range an angle may take */
export function limitOf(joint: Joint, ring: Ring): Range {
  const i = ring === 'x' ? 0 : ring === 'z' ? 1 : 2
  if (joint === 'pelvis') return [-180, 180]
  if (joint === 'spine' || joint === 'neck') return LIMITS[joint][i]
  if (joint === 'head') return ring === 'y' ? [-90, 90] : LIMITS.head[i]
  const arm = /^(shoulder|elbow|wrist)/.test(joint)
  const lim = arm ? LIMITS.arm : LIMITS.leg
  return lim[/^(elbow|knee)/.test(joint) ? 'bend' : /^(wrist|ankle)/.test(joint) ? 'end' : ring === 'x' ? 'flex' : ring === 'z' ? 'abd' : 'twist']
}

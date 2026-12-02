import * as THREE from 'three'
import type { Joint, Rig } from './rig'
import { CANON } from './shapes'

/** A figure's keypoints, read off its rig: the head as one point and a neck midway between the shoulders (OpenPose's),
 *  the body's joints pose estimators draw (shoulders, elbows, wrists, hips, knees, ankles, in COCO's order), then a
 *  heel and a toe on each foot. Left is the figure's own left (+x), as in COCO. The joints give the body's points
 *  directly; the head's and the feet's are fixed points on the head and the foot, scaled with them. Nothing here is
 *  estimated: it is the skeleton the figure is posed by.
 *
 *  The palette is shared by every drawing of keypoints on the site (the skeleton in the story, the Render diagram):
 *  the figure's left warm, its right cool, the lines across the torso and the head in their own colours, the logic
 *  pose overlays use, in the site's own colours. */

export const KEYPOINTS = [
  'head',
  'neck',
  'shoulderL',
  'shoulderR',
  'elbowL',
  'elbowR',
  'wristL',
  'wristR',
  'hipL',
  'hipR',
  'kneeL',
  'kneeR',
  'ankleL',
  'ankleR',
  'heelL',
  'heelR',
  'toeL',
  'toeR',
] as const

export type KeypointName = (typeof KEYPOINTS)[number]
export const KP = Object.fromEntries(KEYPOINTS.map((k, i) => [k, i])) as Record<KeypointName, number>
export const KP_COUNT = KEYPOINTS.length

/** The labels a pose overlay prints: COCO's for the body, OpenPose's for the neck, BlazePose's for the feet */
export const KP_LABEL: Record<KeypointName, string> = {
  head: 'head',
  neck: 'neck',
  shoulderL: 'left_shoulder',
  shoulderR: 'right_shoulder',
  elbowL: 'left_elbow',
  elbowR: 'right_elbow',
  wristL: 'left_wrist',
  wristR: 'right_wrist',
  hipL: 'left_hip',
  hipR: 'right_hip',
  kneeL: 'left_knee',
  kneeR: 'right_knee',
  ankleL: 'left_ankle',
  ankleR: 'right_ankle',
  heelL: 'left_heel',
  heelR: 'right_heel',
  toeL: 'left_foot_index',
  toeR: 'right_foot_index',
}

/** which colour a point or a bone takes ('face': the head and its line down to the shoulders) */
export type KpTone = 'left' | 'right' | 'mid' | 'face'

/** The keypoint palette (also in tokens.css as --kp-*): a data palette, kept apart from the six inks (palette.ts),
 *  which mark the stages, sight and the one action. */
export const KP_COLOR: Record<KpTone, string> = {
  left: '#ff8a00',
  right: '#0a9fd8',
  mid: '#a24bf0',
  face: '#17b26a',
}

export function keypointTone(k: KeypointName): KpTone {
  if (k === 'head' || k === 'neck') return 'face'
  return k.endsWith('L') ? 'left' : 'right'
}

/** The bones: one line from the head down to the neck, COCO's lines for the body, then each foot's ankle, heel and toe
 *  as BlazePose joins them. */
export const BONES: [KeypointName, KeypointName, KpTone][] = [
  // the head, by one line to the shoulders' midpoint
  ['head', 'neck', 'face'],
  // legs
  ['ankleL', 'kneeL', 'left'],
  ['kneeL', 'hipL', 'left'],
  ['ankleR', 'kneeR', 'right'],
  ['kneeR', 'hipR', 'right'],
  // torso: the sides by side, the lines across in the mid tone
  ['hipL', 'hipR', 'mid'],
  ['shoulderL', 'hipL', 'left'],
  ['shoulderR', 'hipR', 'right'],
  ['shoulderL', 'shoulderR', 'mid'],
  // arms
  ['shoulderL', 'elbowL', 'left'],
  ['shoulderR', 'elbowR', 'right'],
  ['elbowL', 'wristL', 'left'],
  ['elbowR', 'wristR', 'right'],
  // feet
  ['ankleL', 'heelL', 'left'],
  ['heelL', 'toeL', 'left'],
  ['ankleL', 'toeL', 'left'],
  ['ankleR', 'heelR', 'right'],
  ['heelR', 'toeR', 'right'],
  ['ankleR', 'toeR', 'right'],
]

// the ankle's height above the sole, as a share of the canonical stature (shapes.ts)
const ANKLE = 0.045

/** Each keypoint's joint and its offset in that joint's frame (m, for this figure). */
function locals(rig: Rig): { joint: Joint; at: THREE.Vector3 }[] {
  const head = rig.scale.head
  const foot = rig.scale.foot
  const headH = rig.body.stature * rig.body.head
  const out = {} as Record<KeypointName, { joint: Joint; at: THREE.Vector3 }>
  const at = (joint: Joint, x = 0, y = 0, z = 0) => ({ joint, at: new THREE.Vector3(x, y, z) })
  // the head: one point on its axis, at the eye height eyeWorld() gives (the height Perceive sees from, so the lineup's
  // eye line runs through it), set back from the face to the head's middle
  out.head = at('head', 0, headH * 0.6, 0.014 * head.z)
  // the neck: midway between the shoulder joints, in the spine's frame they both hang from (so it stays on the line
  // across the shoulders however the spine and arms are posed)
  const neck = rig.j.shoulderL.position.clone().add(rig.j.shoulderR.position).multiplyScalar(0.5)
  out.neck = at('spine', neck.x, neck.y, neck.z)
  for (const side of ['L', 'R'] as const) {
    for (const j of ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'] as const) out[`${j}${side}`] = at(`${j}${side}`)
    // the foot's points sit just above the sole, at its heel and its toe (the sculpted foot runs -0.058 .. 0.192 m)
    const sole = (-ANKLE * CANON.stature + 0.016) * foot.y
    out[`heel${side}`] = at(`ankle${side}`, 0, sole, -0.05 * foot.z)
    out[`toe${side}`] = at(`ankle${side}`, 0, sole, 0.172 * foot.z)
  }
  return KEYPOINTS.map((k) => out[k])
}

const cache = new WeakMap<Rig, { joint: Joint; at: THREE.Vector3 }[]>()
const v = new THREE.Vector3()

/** Write the figure's keypoints, in world space, into `out` from `offset` (x, y, z each; KP_COUNT points). Call after
 *  the rig's matrices are current (`rig.update()`). */
export function writeKeypoints(rig: Rig, out: Float32Array | number[], offset = 0): void {
  let l = cache.get(rig)
  if (!l) {
    l = locals(rig)
    cache.set(rig, l)
  }
  for (let i = 0; i < KP_COUNT; i++) {
    v.copy(l[i].at).applyMatrix4(rig.j[l[i].joint].matrixWorld)
    out[offset + i * 3] = v.x
    out[offset + i * 3 + 1] = v.y
    out[offset + i * 3 + 2] = v.z
  }
}

import * as THREE from 'three'
import type { PoseName } from '../brief'
import type { UserTypeId } from '../userTypes'
import type { Mannequin, Posture } from '../vendor/mannequin/index.js'
import { figureCache } from './figure'

// The poses Automatic Populate deals from the brief's activity words (ADR 0117): fixed joint angles on the
// type's mannequin, saved as mannequin.js postures (posture.ts), so the plan draws them, the eyes follow them
// and the viewer can pose them further like any other. Angles in degrees, by mannequin.js's names (README.md);
// a joint left out keeps the default posture's angle. A pose whose feet leave the floor (a crouch) is lowered
// back onto it. 'stand' is the default posture itself (null).

type Angles = Partial<Record<string, Partial<Record<string, number>>>>

export const POSES: Record<Exclude<PoseName, 'stand'>, Angles> = {
  // mid-stride: the left leg forward, the right behind and its knee bent, the arms swung against the legs
  walk: {
    l_leg: { raise: 22 },
    l_knee: { bend: 6 },
    r_leg: { raise: -18 },
    r_knee: { bend: 22 },
    r_ankle: { bend: -12 },
    l_arm: { raise: -18 },
    r_arm: { raise: 20 },
    l_elbow: { bend: 20 },
    r_elbow: { bend: 28 },
  },
  // reaching forward over a counter: the right arm out at full length, the left bent at the counter, a lean
  // in (mannequin.js's arm swings inward and back past a raise of ~80°, so the reach stays below it)
  reach: {
    torso: { bend: 12 },
    r_arm: { raise: 75, straddle: 20 },
    r_elbow: { bend: 8 },
    l_arm: { raise: 40, straddle: 12 },
    l_elbow: { bend: 50 },
    head: { nod: 10 },
  },
  // reading a book or a phone held in both hands: forearms up, the head bowed to them
  read: {
    l_arm: { raise: 25, straddle: 6 },
    r_arm: { raise: 25, straddle: 6 },
    l_elbow: { bend: 105 },
    r_elbow: { bend: 105 },
    head: { nod: 30 },
  },
  // crouched low, as at play on the floor: knees deep, a lean forward, the hands out in front
  crouch: {
    torso: { bend: 25 },
    l_leg: { raise: 85, straddle: 12 },
    r_leg: { raise: 85, straddle: 12 },
    l_knee: { bend: 130 },
    r_knee: { bend: 130 },
    l_ankle: { bend: 40 },
    r_ankle: { bend: 40 },
    l_arm: { raise: 45, straddle: 10 },
    r_arm: { raise: 45, straddle: 10 },
    l_elbow: { bend: 35 },
    r_elbow: { bend: 35 },
    head: { nod: 15 },
  },
  // talking: one hand raised in a gesture, the head turned a little to whoever listens
  talk: {
    r_arm: { raise: 35, straddle: 15 },
    r_elbow: { bend: 85 },
    l_elbow: { bend: 25 },
    torso: { turn: 6 },
    head: { turn: 12 },
  },
}

const figures = figureCache('arctic', 4)

/** The mannequin `posture` poses for `type`, `height` m tall, built ahead (~0.1 s of the main thread each), so
 *  the first Generate that types someone so does not build it (the live demo's preload, ADR 0150). */
export function preparePosture(type: UserTypeId, height: number) {
  figures.get(type, height)
}

/** The posture of `pose` on the mannequin of `type`, `height` m tall (null: the default posture). */
export function posture(type: UserTypeId, height: number, pose: PoseName): Posture | null {
  if (pose === 'stand') return null
  const { fig, rest } = figures.get(type, height)
  fig.posture = rest
  fig.updateMatrixWorld(true)
  const floor = lowest(fig)
  for (const [joint, angles] of Object.entries(POSES[pose])) {
    const part = (fig as unknown as Record<string, Record<string, number>>)[joint]
    for (const [angle, value] of Object.entries(angles ?? {})) part[angle] = value!
  }
  fig.updateMatrixWorld(true)
  // back onto the floor: the body lowered (or raised) by how far its lowest point moved
  const dy = lowest(fig) - floor
  if (Math.abs(dy) > 1e-4) {
    const parent = fig.body.parent!
    const at = parent.localToWorld(fig.body.position.clone())
    at.y -= dy
    fig.body.position.copy(parent.worldToLocal(at))
    fig.updateMatrixWorld(true)
  }
  const out = fig.posture
  fig.posture = rest
  return out
}

function lowest(fig: Mannequin): number {
  return new THREE.Box3().setFromObject(fig, true).min.y
}

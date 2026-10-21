// Types for index.js (added for kinematic-entourage): only what the workbench uses.
import * as THREE from 'three'

/** Height of the ground the figures stand on (library units: metres). */
export const GROUND_LEVEL: number

/** A body part: a joint whose rotations are set in degrees about its own axes. */
export class Joint extends THREE.Group {
  /** The part's shape (its meshes). */
  image: THREE.Mesh | THREE.Group
  imageWrapper: THREE.Group
  parentJoint: Joint | undefined
  /** Rotation limits (degrees) of a part without biologicallyImpossibleLevel. */
  minRot: THREE.Vector3
  maxRot: THREE.Vector3
  x: number
  y: number
  z: number
  /** How far the part is from a possible posture (0: possible), on the parts that define it. */
  biologicallyImpossibleLevel?: () => number
  /** A finger's middle and tip phalanges. */
  mid?: Joint
  tip?: Joint
  recolor(color: THREE.ColorRepresentation, secondaryColor?: THREE.ColorRepresentation): void
}

/** A figure's posture: every part's rotation (degrees) and the body's position, as the library saves it. */
export interface Posture {
  version: number
  data: unknown[]
}

export class Mannequin extends THREE.Group {
  constructor(feminine: boolean, height?: number)
  /** Read: the current posture; set: takes one (throws on another posture version). */
  posture: Posture
  body: Joint
  pelvis: Joint
  torso: Joint
  neck: Joint
  head: Joint
  l_leg: Joint
  l_knee: Joint
  l_ankle: Joint
  r_leg: Joint
  r_knee: Joint
  r_ankle: Joint
  l_arm: Joint
  l_elbow: Joint
  l_wrist: Joint
  r_arm: Joint
  r_elbow: Joint
  r_wrist: Joint
  /** Moves the figure so its lowest point is on GROUND_LEVEL. */
  stepOnGround(): void
}
export class Child extends Mannequin {
  constructor(height?: number)
}
export class Ankle extends Joint {}
export class Head extends Joint {}
export class Pelvis extends Joint {}
export class Torso extends Joint {}
export class Wrist extends Joint {}

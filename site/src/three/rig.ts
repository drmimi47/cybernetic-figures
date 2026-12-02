import * as THREE from 'three'
import type { Body } from './body'
import { CANON, type PartName } from './shapes'

/** A figure's skeleton: joints as a tree of Object3Ds (never added to a scene), sized to its body. crowd.ts reads
 *  each part's matrix from its joint. The figure stands on y = 0 facing +z; its left is +x. */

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

/** Where each part hangs, and which instance slot (0 or 1 for paired parts) it fills. */
export const ATTACH: { part: PartName; joint: Joint; slot: 0 | 1 }[] = [
  { part: 'pelvis', joint: 'pelvis', slot: 0 },
  { part: 'chest', joint: 'spine', slot: 0 },
  { part: 'neck', joint: 'neck', slot: 0 },
  { part: 'head', joint: 'head', slot: 0 },
  { part: 'visor', joint: 'head', slot: 0 },
  { part: 'glow', joint: 'head', slot: 0 },
  { part: 'upperArm', joint: 'shoulderL', slot: 0 },
  { part: 'upperArm', joint: 'shoulderR', slot: 1 },
  { part: 'forearm', joint: 'elbowL', slot: 0 },
  { part: 'forearm', joint: 'elbowR', slot: 1 },
  { part: 'hand', joint: 'wristL', slot: 0 },
  { part: 'hand', joint: 'wristR', slot: 1 },
  { part: 'thigh', joint: 'hipL', slot: 0 },
  { part: 'thigh', joint: 'hipR', slot: 1 },
  { part: 'shin', joint: 'kneeL', slot: 0 },
  { part: 'shin', joint: 'kneeR', slot: 1 },
  { part: 'foot', joint: 'ankleL', slot: 0 },
  { part: 'foot', joint: 'ankleR', slot: 1 },
]

export class Rig {
  readonly body: Body
  readonly j = {} as Record<Joint, THREE.Object3D>
  /** each part's scale against the canonical shape */
  readonly scale = {} as Record<PartName, THREE.Vector3>
  /** m: the rest heights the poses work from */
  readonly waistY: number
  readonly hipY: number
  readonly thigh: number
  readonly shin: number
  readonly ankleY: number
  readonly s: number

  constructor(body: Body) {
    this.body = body
    const H = body.stature
    const s = H / CANON.stature
    this.s = s
    const g = body.girth * s
    const headH = H * body.head
    const canonHead = CANON.stature / 7.5
    for (const name of JOINTS) {
      const o = new THREE.Object3D()
      o.name = name
      o.rotation.order = name.startsWith('shoulder') || name.startsWith('hip') ? 'XZY' : 'YXZ'
      this.j[name] = o
    }
    const { j } = this
    this.hipY = body.hip * H
    this.waistY = this.hipY + 0.094 * s
    this.ankleY = 0.045 * H
    const kneeY = this.ankleY + (this.hipY - this.ankleY) * 0.495
    this.thigh = this.hipY - kneeY
    this.shin = kneeY - this.ankleY
    const shoulderY = body.shoulder * H
    // the joint sits inside the shoulder's round, so the arm's outer face is at half the body's width
    const width = body.type === 'wheelchair' ? (19 * 0.0254) / s : body.breadth / s
    const shoulderX = (width / 2 - 0.062) * s
    const upperArm = 0.186 * H
    const forearm = 0.146 * H
    const chestTop = 0.412 * s * (body.shoulder / 0.818)
    const neckBase = this.waistY + chestTop - 0.03 * s
    const neckLen = Math.max(0.04, H - headH - neckBase + 0.008 * s)

    j.root.add(j.pelvis)
    j.pelvis.position.set(0, this.waistY, 0)
    j.pelvis.add(j.spine)
    j.spine.add(j.neck)
    j.neck.position.set(0, neckBase - this.waistY, -0.012 * s)
    j.neck.add(j.head)
    j.head.position.set(0, neckLen, 0.006 * s)
    for (const [side, x] of [
      ['L', 1],
      ['R', -1],
    ] as const) {
      const sh = j[`shoulder${side}`]
      j.spine.add(sh)
      sh.position.set(x * shoulderX, shoulderY - this.waistY - 0.022 * s, -0.01 * s)
      const el = j[`elbow${side}`]
      sh.add(el)
      el.position.set(0, -upperArm, 0)
      const wr = j[`wrist${side}`]
      el.add(wr)
      wr.position.set(0, -forearm, 0)
      const hp = j[`hip${side}`]
      j.pelvis.add(hp)
      hp.position.set(x * 0.088 * s * Math.min(1.05, body.girth + 0.08), this.hipY - this.waistY, 0)
      const kn = j[`knee${side}`]
      hp.add(kn)
      kn.position.set(0, -this.thigh, 0)
      const an = j[`ankle${side}`]
      kn.add(an)
      an.position.set(0, -this.shin, 0)
    }
    const len = (v: number, canon: number) => v / canon
    // pelvis and chest share one width and depth, so the waist is a single surface
    const torsoW = (width / CANON.breadth) * s
    const torsoD = g * 0.98
    this.scale.pelvis = new THREE.Vector3(torsoW, s, torsoD)
    this.scale.chest = new THREE.Vector3(torsoW, chestTop / 0.412, torsoD)
    this.scale.neck = new THREE.Vector3(g, neckLen / 0.1 + 0.2, g)
    const hs = headH / canonHead
    this.scale.head = new THREE.Vector3(hs * 0.98 + 0.02 * s, hs, hs * 0.98 + 0.02 * s)
    this.scale.visor = this.scale.head.clone()
    this.scale.glow = this.scale.head.clone()
    this.scale.upperArm = new THREE.Vector3(g, len(upperArm, 0.186 * CANON.stature), g)
    this.scale.forearm = new THREE.Vector3(g, len(forearm, 0.146 * CANON.stature), g)
    this.scale.hand = new THREE.Vector3(g, s, g)
    this.scale.thigh = new THREE.Vector3(g, len(this.thigh, 0.245 * CANON.stature), g)
    this.scale.shin = new THREE.Vector3(g, len(this.shin, 0.24 * CANON.stature), g)
    this.scale.foot = new THREE.Vector3(g, s, s)
  }

  /** m: the eyes' height above the floor in the current pose (after `update`). */
  eyeWorld(out = new THREE.Vector3()): THREE.Vector3 {
    const headH = this.body.stature * this.body.head
    return out.set(0, headH * 0.6, 0.06 * this.s).applyMatrix4(this.j.head.matrixWorld)
  }

  update(): void {
    this.j.root.updateMatrixWorld(true)
  }
}

import * as THREE from 'three'
import { bodyStyle, type BodyStyle } from './bodyStyle'
import { layBody } from './lay'
import type { Joint, Rig } from './rig'
import { sculptedBody } from './sculpt'
import { CANON, FIG } from './shapes'

/** A body style's parts, where each hangs and how it is sized: what crowd.ts instances, the Pose window poses
 *  (pose/scene.ts) and the offline solver measures (scripts/pose_solve.mjs). A part's matrix is its joint's, scaled by
 *  the rig (`placePart`), with three exceptions in the lay figure: its waist turns half as far as the chest above it,
 *  each joint ball takes its own radius, and its right hand is the left's shape turned half round its length, so that
 *  both palms face the body (lay.ts `hand`). */

export interface Attach {
  part: string
  joint: Joint
  /** which of a figure's instances of the part (0 or 1 for a pair; 0..9 for the balls) */
  slot: number
}

export interface Kit {
  style: BodyStyle
  parts: Record<string, THREE.BufferGeometry>
  attach: Attach[]
  /** instances each figure takes of a part */
  slots: Record<string, number>
}

const SIDES = [
  ['L', 0],
  ['R', 1],
] as const

/** the lay figure's parts (lay.ts) on the rig */
export const LAY_ATTACH: Attach[] = [
  { part: 'pelvis', joint: 'pelvis', slot: 0 },
  { part: 'waist', joint: 'spine', slot: 0 },
  { part: 'chest', joint: 'spine', slot: 0 },
  { part: 'neck', joint: 'neck', slot: 0 },
  { part: 'head', joint: 'head', slot: 0 },
  { part: 'glow', joint: 'head', slot: 0 },
  ...SIDES.flatMap(([s, slot]) => [
    { part: 'upperArm', joint: `shoulder${s}` as Joint, slot },
    { part: 'forearm', joint: `elbow${s}` as Joint, slot },
    { part: 'hand', joint: `wrist${s}` as Joint, slot },
    { part: 'thigh', joint: `hip${s}` as Joint, slot },
    { part: 'shin', joint: `knee${s}` as Joint, slot },
    { part: 'foot', joint: `ankle${s}` as Joint, slot },
  ]),
  ...(['shoulder', 'elbow', 'hip', 'knee', 'ankle'] as const).flatMap((j, i) =>
    SIDES.map(([s, k]) => ({ part: 'ball', joint: `${j}${s}` as Joint, slot: i * 2 + k })),
  ),
]

/** the earlier jointed body's parts (sculpt.ts), as the site drew them until 2026-12-03 */
export const CLASSIC_ATTACH: Attach[] = [
  { part: 'pelvis', joint: 'pelvis', slot: 0 },
  { part: 'chest', joint: 'spine', slot: 0 },
  { part: 'neck', joint: 'neck', slot: 0 },
  { part: 'head', joint: 'head', slot: 0 },
  { part: 'visor', joint: 'head', slot: 0 },
  { part: 'glow', joint: 'head', slot: 0 },
  ...SIDES.flatMap(([s, slot]) => [
    { part: 'upperArm', joint: `shoulder${s}` as Joint, slot },
    { part: 'forearm', joint: `elbow${s}` as Joint, slot },
    { part: 'hand', joint: `wrist${s}` as Joint, slot },
    { part: 'thigh', joint: `hip${s}` as Joint, slot },
    { part: 'shin', joint: `knee${s}` as Joint, slot },
    { part: 'foot', joint: `ankle${s}` as Joint, slot },
  ]),
]

function slotsOf(attach: Attach[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const a of attach) out[a.part] = Math.max(out[a.part] ?? 0, a.slot + 1)
  return out
}

/** The earlier body's parts, fitted to the lay figure's skeleton: its foot down to the taller ankle, its head down from
 *  its chin to the neck's top. */
function classicParts(detail: number): Record<string, THREE.BufferGeometry> {
  const p: Record<string, THREE.BufferGeometry> = sculptedBody(detail)
  const H = CANON.stature
  p.foot.translate(0, -(FIG.ankle - 0.045) * H, 0)
  const chinToNeckTop = (1 - FIG.crown * FIG.head - (1 - FIG.head)) * H
  for (const k of ['head', 'visor', 'glow']) p[k].translate(0, -chinToNeckTop, 0)
  return p
}

const KITS = new Map<string, Kit>()

/** The parts of a body style at a detail level (1 for close-ups), built once and shared by every crowd on the page. */
export function kitAt(detail: number, style: BodyStyle = bodyStyle()): Kit {
  const key = `${style} ${detail}`
  let k = KITS.get(key)
  if (!k) {
    const attach = style === 'lay' ? LAY_ATTACH : CLASSIC_ATTACH
    k = { style, parts: style === 'lay' ? layBody(detail) : classicParts(detail), attach, slots: slotsOf(attach) }
    KITS.set(key, k)
  }
  return k
}

const ONE = new THREE.Vector3(1, 1, 1)
/** half round the hand's length: the left hand's shape (its palm toward -x) as the right's (its palm toward +x) */
const HALF_TURN = new THREE.Matrix4().makeRotationY(Math.PI)
const tq = new THREE.Quaternion()
const tm = new THREE.Matrix4()
const ts = new THREE.Matrix4()
const tv = new THREE.Vector3()

/** A part's scale on `rig`, for a style. */
export function scaleOf(style: BodyStyle, rig: Rig, at: Attach, out = new THREE.Vector3()): THREE.Vector3 {
  if (at.part === 'ball') {
    const r = rig.ball[at.joint] ?? 0
    return out.set(r, r, r)
  }
  return out.copy((style === 'lay' ? rig.scale : rig.classic)[at.part])
}

/** The world matrix of a part on a posed rig (after `rig.update()`). */
export function placePart(style: BodyStyle, rig: Rig, at: Attach, out: THREE.Matrix4): THREE.Matrix4 {
  const sc = scaleOf(style, rig, at, tv)
  ts.makeScale(sc.x, sc.y, sc.z)
  if (at.part === 'waist') {
    // between the pelvis and the chest: at the spine's pivot, turned half as far as the chest
    const sp = rig.j.spine
    tq.identity().slerp(sp.quaternion, 0.5)
    tm.compose(sp.position, tq, ONE)
    return out.multiplyMatrices(rig.j.pelvis.matrixWorld, tm).multiply(ts)
  }
  if (style === 'lay' && at.part === 'hand' && at.joint === 'wristR') return out.multiplyMatrices(rig.j.wristR.matrixWorld, HALF_TURN).multiply(ts)
  return out.multiplyMatrices(rig.j[at.joint].matrixWorld, ts)
}

/** Triangles a figure of this kit draws (its glow, drawn only while it perceives, left out). */
export function kitTriangles(kit: Kit): number {
  let n = 0
  for (const [part, g] of Object.entries(kit.parts)) {
    if (part === 'glow') continue
    n += ((g.index ? g.index.count : g.getAttribute('position').count) / 3) * (kit.slots[part] ?? 0)
  }
  return n
}

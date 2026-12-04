import * as THREE from 'three'

/** The mannequin's surfaces, built once for a canonical adult and scaled per figure (crowd.ts). Every part hangs
 *  from its joint along -y (a limb) or rises along +y (torso, neck, head), so a joint's rotation poses it. */

const V2 = THREE.Vector2

/** A capsule from its joint (y = 0, radius `r0`) down to y = -len (radius `r1`), with a belly of `bulge` m
 *  centred `at` of the way down: the shape of a modern art mannequin's limb. Revolved about y. */
export function limb(len: number, r0: number, r1: number, bulge = 0, at = 0.35, radial = 28): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = []
  const cap = 10
  const body = 18
  // foot cap: pole up to the equator at y = -len
  for (let i = 0; i <= cap; i++) {
    const a = -Math.PI / 2 + (i / cap) * (Math.PI / 2)
    pts.push(new V2(Math.cos(a) * r1, -len + Math.sin(a) * r1))
  }
  // the shaft, foot to joint
  for (let i = 1; i < body; i++) {
    const t = 1 - i / body // 1 at the foot, 0 at the joint
    const bump = Math.exp(-(((t - at) / 0.32) ** 2))
    pts.push(new V2(r0 + (r1 - r0) * t + bulge * bump, -len * t))
  }
  // joint cap: equator up to the pole
  for (let i = 0; i <= cap; i++) {
    const a = (i / cap) * (Math.PI / 2)
    pts.push(new V2(Math.cos(a) * r0, Math.sin(a) * r0))
  }
  pts[0].x = 0
  pts[pts.length - 1].x = 0
  const g = new THREE.LatheGeometry(pts, radial)
  g.computeVertexNormals()
  return g
}

/** A body of revolution from a profile of [y, radius] pairs (bottom to top, both ends closed), flattened front to
 *  back by `depth` (z scale) and widened by `width` (x scale). */
export function lathe(profile: [number, number][], depth: number, width = 1, radial = 36): THREE.BufferGeometry {
  // smooth the profile with a Catmull-Rom curve so the silhouette has no kinks
  const curve = new THREE.SplineCurve(profile.map(([y, r]) => new V2(r, y)))
  const pts = curve.getPoints(48).map((p) => new V2(Math.max(0, p.x), p.y))
  pts[0].x = 0
  pts[pts.length - 1].x = 0
  const g = new THREE.LatheGeometry(pts, radial)
  g.scale(width, 1, depth)
  g.computeVertexNormals()
  return g
}

/** The canonical adult (stature 1.70 m) every part is sized for; crowd.ts scales each part to a figure's own
 *  measurements. */
export const CANON = {
  stature: 1.7,
  breadth: 0.4826, // 19": the adult's body width in v1 (ADR 0035)
}

/** The lay figure's proportions (rig.ts, lay.ts), as shares of the adult's stature: heights above the sole, x to the
 *  figure's left, z forward of the line of its legs. */
export const FIG = {
  /** the ankle joint, in its tall collar */
  ankle: 0.0653,
  /** the knee, as a share of the way from the ankle up to the hip */
  knee: 0.512,
  /** the hip joints (body.ts `hip` for the adult) and their spread */
  hip: 0.5255,
  hipX: 0.0551,
  /** the spine's pivot above the hips: the waist's middle, where the chest bends and turns (0.63 of stature) */
  spine: 0.1045,
  /** the shoulder joints (body.ts `shoulder` for the adult), their spread and how far behind the legs' line */
  shoulder: 0.7995,
  shoulderX: 0.1198,
  shoulderZ: -0.007,
  /** the arm's bones: shoulder to elbow, elbow to wrist, wrist to the finger tips */
  upperArm: 0.135,
  forearm: 0.1395,
  hand: 0.12,
  /** the head's height (body.ts `head` for the adult); the head joint (the neck's top) sits this many head heights
   *  under the crown, the neck joint this far under it, both this far forward */
  head: 0.1411,
  crown: 0.914,
  neck: 0.021,
  neckZ: 0.004,
} as const

export type PartName =
  | 'pelvis'
  | 'chest'
  | 'neck'
  | 'head'
  | 'visor'
  | 'glow'
  | 'upperArm'
  | 'forearm'
  | 'hand'
  | 'thigh'
  | 'shin'
  | 'foot'

/** The canonical part shapes. Lengths in m for the 1.70 m adult; each is re-measured per figure (rig.ts). */
export function buildShapes(): Record<PartName, THREE.BufferGeometry> {
  const H = CANON.stature
  // pelvis: from just above the waist (its joint, y = 0) down to the crotch; where it leaves the chest (y ~ 0.04)
  // both have the same section, so the waist reads as one surface (the hip joints are 0.094 m below, rig.ts)
  const pelvis = lathe(
    [
      [-0.2, 0.0],
      [-0.188, 0.076],
      [-0.15, 0.138],
      [-0.095, 0.158],
      [-0.035, 0.148],
      [0.0, 0.124],
      [0.035, 0.107],
      [0.06, 0.088],
      [0.075, 0.0],
    ],
    TORSO_DEPTH,
  )
  // chest: a V from a narrow waist to broad, rounded shoulders, closing at the base of the neck
  const chest = lathe(
    [
      [-0.03, 0.0],
      [-0.02, 0.098],
      [0.04, 0.106],
      [0.12, 0.124],
      [0.2, 0.146],
      [0.27, 0.162],
      [0.33, 0.168],
      [0.368, 0.158],
      [0.392, 0.128],
      [0.406, 0.08],
      [0.412, 0.0],
    ],
    TORSO_DEPTH,
  )
  // neck: thicker at its base, rising into the head
  const neck = limb(0.1, 0.066, 0.054, 0, 0.5, 24)
  neck.rotateX(Math.PI)
  // head: an egg, fuller at the back of the skull, narrowing to the chin; its joint is at the chin's height
  const headH = H / 7.5
  const head = new THREE.LatheGeometry(headProfile(48), 48)
  head.scale(HEAD_W, headH, HEAD_D)
  head.translate(0, headH * HEAD_MID, 0.014)
  head.computeVertexNormals()
  // visor: a dark glossy band wrapped round the face at eye level; `glow` is the same band, lit when the figure
  // is perceiving (crowd.ts)
  const visor = visorBand(headH, 1.045)
  const glow = visorBand(headH, 1.06)

  const upperArm = limb(0.186 * H, 0.054, 0.038, 0.004, 0.18)
  const forearm = limb(0.146 * H, 0.038, 0.026, 0.006, 0.22)
  const hand = limb(0.07 * H, 0.029, 0.02, 0.004, 0.45, 20)
  hand.scale(0.9, 1, 0.5)
  const thigh = limb(0.245 * H, 0.08, 0.05, 0.006, 0.2)
  const shin = limb(0.24 * H, 0.05, 0.032, 0.01, 0.22)
  const foot = limb(0.15 * H, 0.033, 0.029, 0, 0.5, 22)
  foot.scale(1, 1, 0.6)
  foot.rotateX(-Math.PI / 2) // points forward (+z)
  foot.scale(1.0, 0.58, 1)
  foot.translate(0, -0.014, -0.032) // the heel behind the ankle
  return { pelvis, chest, neck, head, visor, glow, upperArm, forearm, hand, thigh, shin, foot }
}

const TORSO_DEPTH = 0.62
// the head's breadth and length (m), and the height of its widest section as a share of its height
const HEAD_W = 0.158
const HEAD_D = 0.2
const HEAD_MID = 0.56

/** The head's half-profile (unit breadth): [radius, y] from the chin (y = -HEAD_MID) to the crown. */
function headProfile(n: number): THREE.Vector2[] {
  const pts: THREE.Vector2[] = []
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI
    pts.push(headPoint(a))
  }
  pts[0].x = 0
  pts[n].x = 0
  return pts
}

function headPoint(a: number): THREE.Vector2 {
  const s = Math.sin(a)
  const chin = s < 0 ? 1 - 0.22 * (-s) ** 1.4 : 1
  return new V2(Math.cos(a) * 0.5 * chin, (s < 0 ? HEAD_MID : 1 - HEAD_MID) * s)
}

/** A band over the front of the head at eye level, `out` times the head's surface, wrapping 150 degrees. */
function visorBand(headH: number, out: number): THREE.BufferGeometry {
  // eye level, about half the head's height: from a little below its widest section to a little above (unit
  // height, the widest section at 0)
  const lo = -0.13
  const hi = 0.06
  const pts: THREE.Vector2[] = []
  const n = 12
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const y = lo + (hi - lo) * t
    const a = Math.asin(Math.max(-1, Math.min(1, y / (y < 0 ? HEAD_MID : 1 - HEAD_MID))))
    const p = headPoint(a)
    // the band's edges roll back to the head's surface, so it reads as a lens, not a ribbon
    const edge = Math.sin(Math.PI * t) ** 0.35
    pts.push(new V2(p.x * (1 + (out - 1) * edge), p.y))
  }
  // about 115 degrees: wide enough to read as a lens from the side, narrow enough that the head's turn shows
  const span = Math.PI * 0.64
  const g = new THREE.LatheGeometry(pts, 40, -span / 2, span)
  // sweep the sides down toward the ears, as glasses do: seen from above, a level band reads as a smile
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const phi = Math.atan2(pos.getX(i), pos.getZ(i))
    pos.setY(i, pos.getY(i) - 0.07 * (1 - Math.cos(phi)))
  }
  g.scale(HEAD_W, headH, HEAD_D)
  g.translate(0, headH * HEAD_MID, 0.014)
  g.computeVertexNormals()
  return g
}

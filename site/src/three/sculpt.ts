import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CANON } from './shapes'

/** The porcelain body (crowd.ts), first drawn in the mannequin studies (/looks): the site's parts with anatomy. Each part
 *  is still a surface about its bone, so the site's rig poses it unchanged, but its radius varies with direction as
 *  well as height (calf, quadriceps, deltoid, pectorals, shoulder blades, glutes), the hands are mittens with a
 *  thumb, and the feet have flat soles. Same canonical sizes as three/shapes.ts (a 1.70 m adult). */

const TAU = Math.PI * 2
const V2 = THREE.Vector2

/** signed angle from b to a, in [-pi, pi] */
const ang = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
/** 1 at c, falling off over w */
const bump = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2))
/** 1 facing c (phi = 0 is the front, +z; pi/2 the figure's left, +x), falling off over w (rad) */
const toward = (phi: number, c: number, w: number) => Math.exp(-((ang(phi, c) / w) ** 2))
/** both sides, mirrored: the figure is symmetric */
const sides = (phi: number, c: number, w: number) => toward(phi, c, w) + toward(phi, -c, w)
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

type Shape = (y: number, phi: number) => number

interface SculptOpts {
  seg?: number
  samples?: number
  /** z scale (front to back) */
  depth?: number
  /** x scale (side to side) */
  width?: number
}

/** the detail the next body is built at: 1 for close-ups, less for crowds */
let Q = 1

/** A closed surface about y through `profile` ([y, r], bottom pole to top pole, smoothed), its radius multiplied by
 *  `shape(y, phi)`. Shared vertices are merged so the normals are smooth all round. */
export function sculpt(profile: [number, number][], shape: Shape = () => 1, o: SculptOpts = {}): THREE.BufferGeometry {
  const seg = Math.max(12, Math.round((o.seg ?? 64) * Q))
  const n = Math.max(12, Math.round((o.samples ?? 72) * Q))
  const curve = new THREE.SplineCurve(profile.map(([y, r]) => new V2(r, y)))
  const pts = curve.getSpacedPoints(n)
  pts[0].x = 0
  pts[n].x = 0
  const w = o.width ?? 1
  const d = o.depth ?? 1
  const pos: number[] = []
  for (const p of pts) {
    for (let j = 0; j <= seg; j++) {
      const phi = (j / seg) * TAU
      const r = p.x > 1e-6 ? Math.max(0, p.x) * shape(p.y, phi) : 0
      pos.push(Math.sin(phi) * r * w, p.y, Math.cos(phi) * r * d)
    }
  }
  const idx: number[] = []
  const row = seg + 1
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * row + j
      idx.push(a, a + 1, a + row, a + row + 1, a + row, a + 1)
    }
  }
  let g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g = mergeVertices(g, 1e-5)
  g.computeVertexNormals()
  return g
}

/** A capsule's profile: a round end centred at y0 (radius r0) below, one at y1 (radius r1) above, the shaft between
 *  them straight; the poles at y0 - r0 and y1 + r1. */
function capsule(y0: number, r0: number, y1: number, r1: number): [number, number][] {
  const pts: [number, number][] = []
  const cap = 8
  for (let i = 0; i <= cap; i++) {
    const a = -Math.PI / 2 + (i / cap) * (Math.PI / 2)
    pts.push([y0 + Math.sin(a) * r0, Math.cos(a) * r0])
  }
  const shaft = 8
  for (let i = 1; i < shaft; i++) {
    const t = i / shaft
    pts.push([y0 + (y1 - y0) * t, r0 + (r1 - r0) * t])
  }
  for (let i = 0; i <= cap; i++) {
    const a = (i / cap) * (Math.PI / 2)
    pts.push([y1 + Math.sin(a) * r1, Math.cos(a) * r1])
  }
  return pts
}

/** `profile` cut to lo..hi, its cut ends closed with a rounded edge (`round` m). */
function trim(profile: [number, number][], lo: number, hi: number, round = 0.014): [number, number][] {
  const r = (y: number) => {
    for (let i = 1; i < profile.length; i++) {
      const [y0, r0] = profile[i - 1]
      const [y1, r1] = profile[i]
      if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0 || 1)
    }
    return profile[profile.length - 1][1]
  }
  const out: [number, number][] = []
  const bottom = profile[0][0]
  const top = profile[profile.length - 1][0]
  if (lo > bottom) out.push([lo, 0], [lo + round * 0.3, r(lo + round) * 0.78], [lo + round, r(lo + round)])
  for (const p of profile) {
    if (lo > bottom && p[0] <= lo + round * 1.4) continue
    if (hi < top && p[0] >= hi - round * 1.4) continue
    out.push(p)
  }
  if (hi < top) out.push([hi - round, r(hi - round)], [hi - round * 0.3, r(hi - round) * 0.78], [hi, 0])
  return out
}

/** A limb hanging from its joint (y = 0, radius r0) to the next (y = -len, radius r1), shaped by `shape(u, phi)`
 *  with u = 0 at the joint and 1 at the next. `gapTop` and `gapEnd` pull its round ends in from the joints (m) and
 *  `endScale` shrinks them, so a ball at the joint shows (the shell look). */
function limb(len: number, r0: number, r1: number, shape: (u: number, phi: number) => number, gapTop = 0, gapEnd = 0, endScale = 1) {
  return sculpt(capsule(-len + gapEnd, r1 * endScale, -gapTop, r0 * endScale), (y, phi) => shape(-y / len, phi), {
    seg: 48,
    samples: 56,
  })
}

const H = CANON.stature

// the limbs, joint (u = 0) to the next joint (u = 1)
const UPPER_ARM = { len: 0.186 * H, r0: 0.054, r1: 0.038 }
const FOREARM = { len: 0.146 * H, r0: 0.038, r1: 0.027 }
const THIGH = { len: 0.245 * H, r0: 0.08, r1: 0.05 }
const SHIN = { len: 0.24 * H, r0: 0.05, r1: 0.031 }

const upperArmShape = (u: number, phi: number) =>
  1 +
  0.1 * bump(u, 0.08, 0.13) + // the deltoid's cap
  0.09 * bump(u, 0.5, 0.2) * toward(phi, 0, 1.0) + // biceps
  0.07 * bump(u, 0.38, 0.24) * toward(phi, Math.PI, 1.0) - // triceps
  0.05 * bump(u, 0.97, 0.08)

/** an ellipse's radius at phi, its half-axes ax (x) and az (z) as shares of a circle's */
const ellipse = (phi: number, ax: number, az: number) => 1 / Math.sqrt((Math.sin(phi) / ax) ** 2 + (Math.cos(phi) / az) ** 2)

const forearmShape = (u: number, phi: number) => {
  const muscle = 1 + 0.14 * bump(u, 0.2, 0.2) * (0.55 + 0.45 * toward(phi, 0, 1.2))
  // flatter toward the wrist, wider across it than through it
  const flat = 1 + (ellipse(phi, 1.08, 0.78) - 1) * smooth(0.45, 1, u)
  return muscle * flat
}

const thighShape = (u: number, phi: number) =>
  1 +
  0.06 * bump(u, 0.1, 0.16) +
  0.1 * bump(u, 0.34, 0.26) * toward(phi, 0, 1.1) + // quadriceps
  0.06 * bump(u, 0.4, 0.3) * toward(phi, Math.PI, 1.0) - // hamstrings
  0.05 * bump(u, 0.92, 0.09) +
  0.035 * bump(u, 1.0, 0.06) * toward(phi, 0, 0.55) // the kneecap

const shinShape = (u: number, phi: number) =>
  1 +
  0.18 * bump(u, 0.27, 0.18) * toward(phi, Math.PI, 1.05) + // calf
  0.05 * bump(u, 0.27, 0.2) * sides(phi, Math.PI / 2, 0.7) -
  0.05 * toward(phi, 0, 0.5) * bump(u, 0.55, 0.3) - // the shin's flat front
  0.08 * bump(u, 0.94, 0.08)

const TORSO_DEPTH = 0.62

// the site's torso profiles (three/shapes.ts): the chest a V from the waist to the shoulders, the pelvis from the
// waist down to the crotch
const CHEST: [number, number][] = [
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
]
const PELVIS: [number, number][] = [
  [-0.2, 0.0],
  [-0.188, 0.076],
  [-0.15, 0.138],
  [-0.095, 0.158],
  [-0.035, 0.148],
  [0.0, 0.124],
  [0.035, 0.107],
  [0.06, 0.088],
  [0.075, 0.0],
]

/** Chest with pectorals, a flatter back and shoulder blades. `from` lifts its bottom (the shell look shows a dark
 *  waist below it). */
function chest(from?: number) {
  return sculpt(
    from === undefined ? CHEST : trim(CHEST, from, 1),
    (y, phi) =>
      1 +
      0.075 * bump(y, 0.27, 0.065) * sides(phi, 0.5, 0.42) + // pectorals
      0.03 * bump(y, 0.13, 0.08) * toward(phi, 0, 0.9) -
      0.07 * toward(phi, Math.PI, 1.0) * bump(y, 0.2, 0.2) + // a flatter back
      0.05 * bump(y, 0.27, 0.07) * sides(phi, Math.PI - 0.55, 0.35), // shoulder blades
    { depth: TORSO_DEPTH, seg: 64, samples: 64 },
  )
}

/** Pelvis with glutes. `to` lowers its top. */
function pelvis(to?: number) {
  return sculpt(
    to === undefined ? PELVIS : trim(PELVIS, -1, to),
    (y, phi) =>
      1 +
      0.11 * bump(y, -0.11, 0.06) * sides(phi, Math.PI - 0.45, 0.5) - // glutes
      0.03 * toward(phi, 0, 0.8) * bump(y, -0.05, 0.08) +
      0.03 * bump(y, -0.1, 0.06) * sides(phi, Math.PI / 2, 0.6),
    { depth: TORSO_DEPTH, seg: 64, samples: 56 },
  )
}

const HEAD_W = 0.158
const HEAD_D = 0.2
const HEAD_MID = 0.56

function headPoint(a: number): THREE.Vector2 {
  const s = Math.sin(a)
  const chin = s < 0 ? 1 - 0.22 * (-s) ** 1.4 : 1
  return new V2(Math.cos(a) * 0.5 * chin, (s < 0 ? HEAD_MID : 1 - HEAD_MID) * s)
}

/** the head's shape on its unit egg: a flatter face, a fuller back of the skull */
const headShape = (y: number, phi: number) =>
  1 - 0.05 * toward(phi, 0, 0.6) * bump(y, -0.05, 0.3) + 0.035 * toward(phi, Math.PI, 0.9) * bump(y, 0.12, 0.25)

function head(headH: number) {
  const prof: [number, number][] = []
  for (let i = 0; i <= 40; i++) {
    const p = headPoint(-Math.PI / 2 + (i / 40) * Math.PI)
    prof.push([p.y, p.x])
  }
  const g = sculpt(prof, headShape, { seg: 64, samples: 56 })
  g.scale(HEAD_W, headH, HEAD_D)
  g.translate(0, headH * HEAD_MID, 0.014)
  g.computeVertexNormals()
  return g
}

/** A band over the front of the head between unit heights lo and hi (the widest section at 0), `out` times the
 *  head's surface, `span` radians round; its edges roll back to the head. `sweep` drops its sides toward the ears. */
function band(headH: number, lo: number, hi: number, out: number, span: number, sweep = 0.07) {
  const n = Math.max(8, Math.round(16 * Q))
  const seg = Math.max(16, Math.round(48 * Q))
  const pos: number[] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const y = lo + (hi - lo) * t
    const a = Math.asin(Math.max(-1, Math.min(1, y / (y < 0 ? HEAD_MID : 1 - HEAD_MID))))
    const p = headPoint(a)
    const edgeT = Math.sin(Math.PI * t) ** 0.35
    for (let j = 0; j <= seg; j++) {
      const phi = -span / 2 + (j / seg) * span
      const edgeP = Math.sin(Math.PI * (j / seg)) ** 0.3
      const r = p.x * headShape(p.y, phi) * (1 + (out - 1) * edgeT * edgeP)
      pos.push(Math.sin(phi) * r, p.y - sweep * (1 - Math.cos(phi)), Math.cos(phi) * r)
    }
  }
  const idx: number[] = []
  const row = seg + 1
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * row + j
      idx.push(a, a + 1, a + row, a + row + 1, a + row, a + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.scale(HEAD_W, headH, HEAD_D)
  g.translate(0, headH * HEAD_MID, 0.014)
  g.computeVertexNormals()
  return g
}

/** A mitten: palm and fingers as one paddle, thin across the palm (x) so it faces the thigh at rest, and a thumb
 *  forward. Hangs from the wrist (y = 0). */
function hand() {
  const palm = sculpt(
    [
      [-0.138, 0],
      [-0.131, 0.016],
      [-0.118, 0.025],
      [-0.09, 0.031],
      [-0.058, 0.034],
      [-0.03, 0.032],
      [-0.01, 0.025],
      [0.008, 0],
    ],
    (y, phi) => 1 + 0.08 * bump(y, -0.05, 0.03) * toward(phi, Math.PI, 0.8), // the heel of the hand
    { width: 0.44, depth: 1.25, seg: 36, samples: 36 },
  )
  const thumb = sculpt(capsule(-0.052, 0.0095, 0, 0.0125), () => 1, { seg: 18, samples: 22 })
  thumb.rotateX(-0.62)
  thumb.translate(0, -0.026, 0.03)
  return mergeGeometries([palm, thumb])
}

/** A foot with a flat sole: heel behind the ankle, toe forward (+z), the sole on the floor (the ankle joint is at
 *  0.045 of stature, rig.ts). */
function foot() {
  const g = sculpt(
    [
      [-0.058, 0],
      [-0.054, 0.02],
      [-0.04, 0.031],
      [-0.005, 0.035],
      [0.06, 0.04],
      [0.12, 0.04],
      [0.158, 0.034],
      [0.182, 0.021],
      [0.192, 0],
    ],
    // the instep (phi = pi lands on top once turned) rises toward the ankle
    (y, phi) => 1 + 0.55 * toward(phi, Math.PI, 0.9) * bump(y, 0.0, 0.07),
    { width: 1.05, depth: 0.62, seg: 36, samples: 44 },
  )
  g.rotateX(Math.PI / 2) // +y to +z: the toe forward, the sculpt's front (phi = 0) to the sole
  const pos = g.getAttribute('position')
  let lo = Infinity
  for (let i = 0; i < pos.count; i++) lo = Math.min(lo, pos.getY(i))
  const sole = lo + 0.009
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < sole) pos.setY(i, sole)
  g.translate(0, -0.045 * H - sole, 0)
  g.computeVertexNormals()
  return g
}

/** The neck, rising from its joint into the head (built upside down, then turned over: its back is at phi = 0
 *  before the turn). */
function neck(gap = 0) {
  const g = sculpt(capsule(-0.1 + gap, 0.054, -gap, 0.066), (y, phi) => 1 + 0.06 * toward(phi, 0, 0.9) * bump(y, -0.03, 0.04), {
    seg: 40,
    samples: 32,
  })
  g.rotateX(Math.PI)
  return g
}

export type SculptPart = 'pelvis' | 'chest' | 'neck' | 'head' | 'visor' | 'glow' | 'upperArm' | 'forearm' | 'hand' | 'thigh' | 'shin' | 'foot'

/** The sculpted body: one surface each part, joint to joint, for the continuous looks. `detail` 1 for close-ups. */
export function sculptedBody(detail = 1): Record<SculptPart, THREE.BufferGeometry> {
  Q = detail
  const headH = H / 7.5
  const out = {
    pelvis: pelvis(),
    chest: chest(),
    neck: neck(),
    head: head(headH),
    // a slim lens at eye level
    visor: band(headH, -0.11, 0.03, 1.045, Math.PI * 0.62),
    glow: band(headH, -0.12, 0.04, 1.062, Math.PI * 0.64),
    upperArm: limb(UPPER_ARM.len, UPPER_ARM.r0, UPPER_ARM.r1, upperArmShape),
    forearm: limb(FOREARM.len, FOREARM.r0, FOREARM.r1, forearmShape),
    hand: hand(),
    thigh: limb(THIGH.len, THIGH.r0, THIGH.r1, thighShape),
    shin: limb(SHIN.len, SHIN.r0, SHIN.r1, shinShape),
    foot: foot(),
  }
  Q = 1
  return out
}

/** The shell body (after Unreal's mannequin): the same anatomy as shells pulled back from the joints, so dark joint
 *  balls show between them, and a face plate over the front of the head. */
export function shellBody(detail = 1): Record<SculptPart | 'plate', THREE.BufferGeometry> {
  Q = detail
  const headH = H / 7.5
  const out = {
    pelvis: pelvis(0.0),
    chest: chest(0.055),
    neck: neck(0.012),
    head: head(headH),
    plate: band(headH, -0.42, 0.16, 1.025, Math.PI * 0.74, 0.03),
    visor: band(headH, -0.11, 0.03, 1.05, Math.PI * 0.6),
    glow: band(headH, -0.12, 0.04, 1.066, Math.PI * 0.62),
    upperArm: limb(UPPER_ARM.len, UPPER_ARM.r0, UPPER_ARM.r1, upperArmShape, 0.034, 0.036, 0.86),
    forearm: limb(FOREARM.len, FOREARM.r0, FOREARM.r1, forearmShape, 0.03, 0.03, 0.86),
    hand: hand(),
    thigh: limb(THIGH.len, THIGH.r0, THIGH.r1, thighShape, 0.06, 0.05, 0.84),
    shin: limb(SHIN.len, SHIN.r0, SHIN.r1, shinShape, 0.046, 0.034, 0.86),
    foot: foot(),
  }
  Q = 1
  return out
}

/** A unit sphere for the shell look's joints, scaled per joint. */
export const ball = (detail = 1) => new THREE.SphereGeometry(1, Math.round(32 * detail), Math.round(20 * detail))

/** The joint balls of the shell look: joint and radius (m, canonical adult). */
export const BALLS = [
  { joint: 'shoulderL', r: 0.052 },
  { joint: 'shoulderR', r: 0.052 },
  { joint: 'elbowL', r: 0.037 },
  { joint: 'elbowR', r: 0.037 },
  { joint: 'wristL', r: 0.026 },
  { joint: 'wristR', r: 0.026 },
  { joint: 'hipL', r: 0.078 },
  { joint: 'hipR', r: 0.078 },
  { joint: 'kneeL', r: 0.048 },
  { joint: 'kneeR', r: 0.048 },
  { joint: 'ankleL', r: 0.031 },
  { joint: 'ankleR', r: 0.031 },
] as const

/** The dark core between chest and pelvis (a flattened ball at the waist), in the pelvis's frame. */
export function waistCore(detail = 1) {
  const g = new THREE.SphereGeometry(1, Math.round(40 * detail), Math.round(24 * detail))
  g.scale(0.112, 0.075, 0.112 * TORSO_DEPTH)
  g.translate(0, 0.03, 0)
  return g
}

/** A chevron on the sternum (the shell look's mark, where Unreal's mannequin wears its logo), in the chest's frame:
 *  laid on the surface found by casting a ray at the chest's front. */
export function chestMark(chestGeom: THREE.BufferGeometry) {
  const y = 0.25
  const probe = new THREE.Mesh(chestGeom, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  const hit = new THREE.Raycaster(new THREE.Vector3(0, y, 1), new THREE.Vector3(0, 0, -1)).intersectObject(probe)[0]
  const z = hit ? hit.point.z : 0.1
  const s = new THREE.Shape()
  const w = 0.03
  const t = 0.008
  s.moveTo(-w, 0.012)
  s.lineTo(0, -0.012)
  s.lineTo(w, 0.012)
  s.lineTo(w, 0.012 + t)
  s.lineTo(0, -0.012 + t)
  s.lineTo(-w, 0.012 + t)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.003, bevelEnabled: false })
  // lean back with the chest's slope there, then onto its surface
  g.rotateX(-0.14)
  g.translate(0, y, z - 0.0012)
  return g
}

/** Triangles in a set of geometries, each counted `times` (paired parts twice). */
export function triangles(parts: { g: THREE.BufferGeometry; times: number }[]): number {
  let n = 0
  for (const { g, times } of parts) n += ((g.index ? g.index.count : g.getAttribute('position').count) / 3) * times
  return n
}

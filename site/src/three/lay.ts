import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CANON, FIG } from './shapes'

/** The lay figure (since 2026-12-03, docs/v2/mannequin-body.md): the site's porcelain mannequin as an artist's jointed
 *  figure. A faceless egg for a head, tipped back a little on a short neck; the trunk in three blocks, a chest broad at
 *  the shoulders, a narrow waist and a pelvis cut like briefs; each limb a tapered block with flat, round-edged ends,
 *  a ball at the joint between them (shoulders, elbows, hips, knees, ankles); mitten hands with a thumb and grooves
 *  between the fingers; shoe-like feet with flat soles.
 *
 *  Every part is a surface about its bone, in its joint's frame, for the canonical 1.70 m adult (shapes.ts FIG gives
 *  the proportions, rig.ts places the joints): limbs hang along -y from their joint, the trunk's blocks rise along +y.
 *  The rig scales each part to a figure's own sizes. Sections are measured in shares of stature: half the width (x),
 *  and how far the surface reaches in front (+z) and behind (-z) the bone. `detail` 1 is for close-ups, lower for a
 *  crowd seen from afar (crowd.ts); the far one drops the thumb and the finger grooves. */

const H = CANON.stature
const TAU = Math.PI * 2

/** a section: half its width (x), its reach in front (+z) and behind (-z), m */
interface Sec {
  w: number
  f: number
  b: number
}

type End = number | 'pole'

interface LoftOpts {
  /** around and along */
  seg: number
  rings: number
  /** superellipse exponents, in front and behind: 2 an ellipse, more a squarer block */
  e?: number | [number, number]
  /** each end, low then high: a flat face, its edge rounded this much (m), or a pole the sections close to */
  ends?: [End, End]
  /** a last change to a point on the surface, (x, y, z) to (x, z) */
  bend?: (x: number, y: number, z: number) => [number, number]
}

const sgnPow = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p

/** A closed surface along y from y0 to y1, its section at y given by `at`. */
function loft(y0: number, y1: number, at: (y: number) => Sec, o: LoftOpts): THREE.BufferGeometry {
  const [eF, eB] = Array.isArray(o.e) ? o.e : [o.e ?? 2, o.e ?? 2]
  const [lo, hi] = o.ends ?? ['pole', 'pole']
  const seg = o.seg
  const capN = Math.max(1, Math.round(o.rings / 7))
  const rows: { y: number; ins: number }[] = []
  let a = y0
  let b = y1
  if (lo !== 'pole') {
    for (let k = 0; k < capN; k++) {
      const phi = (k / capN) * (Math.PI / 2)
      rows.push({ y: y0 + lo * (1 - Math.cos(phi)), ins: lo * (1 - Math.sin(phi)) })
    }
    a = y0 + lo
  }
  if (hi !== 'pole') b = y1 - hi
  const n = Math.max(2, o.rings)
  for (let i = 0; i <= n; i++) {
    if ((i === 0 && lo === 'pole') || (i === n && hi === 'pole')) continue
    const t = i / n
    const tt = lo === 'pole' && hi === 'pole' ? 0.5 - 0.5 * Math.cos(Math.PI * t) : lo === 'pole' ? 1 - Math.cos((Math.PI * t) / 2) : hi === 'pole' ? Math.sin((Math.PI * t) / 2) : t
    rows.push({ y: a + (b - a) * tt, ins: 0 })
  }
  if (hi !== 'pole') {
    for (let k = capN - 1; k >= 0; k--) {
      const phi = (k / capN) * (Math.PI / 2)
      rows.push({ y: y1 - hi * (1 - Math.cos(phi)), ins: hi * (1 - Math.sin(phi)) })
    }
  }
  const pos: number[] = []
  for (const r of rows) {
    const s = at(r.y)
    const ax = Math.max(1e-5, s.w - r.ins)
    const af = Math.max(1e-5, s.f - r.ins)
    const ab = Math.max(1e-5, s.b - r.ins)
    for (let j = 0; j < seg; j++) {
      const th = (j / seg) * TAU
      const sn = Math.sin(th)
      const cs = Math.cos(th)
      const front = cs >= 0
      const e = front ? eF : eB
      let x = ax * sgnPow(sn, 2 / e)
      let z = (front ? af : ab) * sgnPow(cs, 2 / e)
      if (o.bend) [x, z] = o.bend(x, r.y, z)
      pos.push(x, r.y, z)
    }
  }
  // the ends: a pole, or the middle of a flat face
  const s0 = at(y0)
  const s1 = at(y1)
  const bottom = pos.length / 3
  pos.push(0, y0, (s0.f - s0.b) / 2)
  const top = bottom + 1
  pos.push(0, y1, (s1.f - s1.b) / 2)
  const idx: number[] = []
  for (let i = 0; i + 1 < rows.length; i++) {
    for (let j = 0; j < seg; j++) {
      const p = i * seg + j
      const q = i * seg + ((j + 1) % seg)
      const r = p + seg
      const t = q + seg
      idx.push(p, q, r, q, t, r)
    }
  }
  const last = (rows.length - 1) * seg
  for (let j = 0; j < seg; j++) {
    const jn = (j + 1) % seg
    idx.push(bottom, jn, j)
    idx.push(top, last + j, last + jn)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** a smooth curve through [x, ...values] rows (x rising), without overshoot (Fritsch-Carlson), held beyond the ends */
function curve(rows: number[][]): (x: number) => number[] {
  const n = rows.length
  const k = rows[0].length - 1
  const xs = rows.map((r) => r[0])
  const m: number[][] = []
  for (let c = 1; c <= k; c++) {
    const ys = rows.map((r) => r[c])
    const d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]))
    const t = xs.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2))
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) {
        t[i] = 0
        t[i + 1] = 0
        continue
      }
      const al = t[i] / d[i]
      const be = t[i + 1] / d[i]
      const h = al * al + be * be
      if (h > 9) {
        const tau = 3 / Math.sqrt(h)
        t[i] = tau * al * d[i]
        t[i + 1] = tau * be * d[i]
      }
    }
    m.push(t)
  }
  return (x: number) => {
    if (x <= xs[0]) return rows[0].slice(1)
    if (x >= xs[n - 1]) return rows[n - 1].slice(1)
    let i = 0
    while (x > xs[i + 1]) i++
    const h = xs[i + 1] - xs[i]
    const u = (x - xs[i]) / h
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1
    const h10 = u ** 3 - 2 * u ** 2 + u
    const h01 = -2 * u ** 3 + 3 * u ** 2
    const h11 = u ** 3 - u ** 2
    const out: number[] = []
    for (let c = 0; c < k; c++) {
      out.push(h00 * rows[i][c + 1] + h10 * h * m[c][i] + h01 * rows[i + 1][c + 1] + h11 * h * m[c][i + 1])
    }
    return out
  }
}

/** Sections from rows of [height, half width, front, back] in shares of stature, measured from `origin` (a share too):
 *  the section at y (m). */
function sections(rows: number[][], origin = 0): (y: number) => Sec {
  const c = curve(rows.map(([y, ...v]) => [(y - origin) * H, ...v.map((x) => x * H)]))
  return (y) => {
    const [w, f, b] = c(y)
    return { w: Math.max(0, w), f: Math.max(0, f), b: Math.max(0, b) }
  }
}

/** a round section from rows of [height, radius] (shares) */
const round = (rows: number[][], origin = 0) => sections(rows.map(([y, r, d = r]) => [y, r, d, d]), origin)

/** counts at a detail level, never fewer than `min` */
const at = (n: number, q: number, min: number) => Math.max(min, Math.round(n * q))

// ---------------------------------------------------------------------------------------------------------------
// the joints' heights on the canonical body (shares; rig.ts dimsOf)

const HIP = FIG.hip
const WAIST = HIP + 0.094 / H
const SPINE = HIP + FIG.spine
const HEAD = 1 - FIG.crown * FIG.head
const NECK = HEAD - FIG.neck

/** The head: an egg a little fuller at the crown, its long axis tipped back (the face looking a little up), its middle
 *  above and in front of the neck's top. */
const EGG = {
  long: 0.0774,
  wide: 0.0468,
  deep: 0.0597,
  tilt: (-25.2 * Math.PI) / 180,
  /** its middle, in the head joint's frame */
  at: [0, 0.9283 - HEAD, 0.0159] as const,
}
const eggSec = (y: number): Sec => {
  const t = Math.max(-1, Math.min(1, y / (EGG.long * H)))
  const r = Math.sqrt(Math.max(0, 1 - t * t))
  const d = EGG.deep * H * r * (1 + 0.1 * t)
  return { w: EGG.wide * H * r * (1 + 0.25 * t), f: d, b: d }
}

function head(q: number) {
  const g = loft(-EGG.long * H, EGG.long * H, eggSec, { seg: at(48, q, 10), rings: at(34, q, 7) })
  g.rotateX(EGG.tilt)
  g.translate(EGG.at[0] * H, EGG.at[1] * H, EGG.at[2] * H)
  g.computeVertexNormals()
  return g
}

/** Is `p` (head frame, m) inside the egg? */
function inEgg(p: THREE.Vector3): boolean {
  const v = p.clone().sub(new THREE.Vector3(EGG.at[0] * H, EGG.at[1] * H, EGG.at[2] * H))
  v.applyAxisAngle(new THREE.Vector3(1, 0, 0), -EGG.tilt)
  if (Math.abs(v.y) >= EGG.long * H) return false
  const s = eggSec(v.y)
  return (v.x / s.w) ** 2 + (v.z / (v.z >= 0 ? s.f : s.b)) ** 2 <= 1
}

/** The glow: a band across the front of the egg at the eyes' height, standing `out` m off it; lit only while the figure
 *  perceives (crowd.ts), never a face. Its edges roll back to the egg. */
function glow(q: number, out = 0.0035 * H) {
  const eye = 0.9323 - HEAD
  const lo = (eye - 0.008) * H
  const hi = (eye + 0.008) * H
  const n = at(10, q, 4)
  const seg = at(40, q, 10)
  const span = Math.PI * 0.62
  const axis = new THREE.Vector3(0, 0, EGG.at[2] * H)
  const pos: number[] = []
  const p = new THREE.Vector3()
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const y = lo + (hi - lo) * t
    for (let j = 0; j <= seg; j++) {
      const u = j / seg
      const a = -span / 2 + u * span
      const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a))
      // out along the ray until outside the egg
      let r0 = 0
      let r1 = 0.2
      for (let k = 0; k < 30; k++) {
        const m = (r0 + r1) / 2
        p.set(axis.x + dir.x * m, y, axis.z + dir.z * m)
        if (inEgg(p)) r0 = m
        else r1 = m
      }
      const edge = Math.sin(Math.PI * t) ** 0.35 * Math.sin(Math.PI * u) ** 0.3
      const r = r0 + out * edge
      pos.push(axis.x + dir.x * r, y, axis.z + dir.z * r)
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
  g.computeVertexNormals()
  return g
}

/** The neck: a short round column from inside the chest's top up into the head. */
function neck(q: number) {
  const sec = round(
    [
      [NECK - 0.014, 0.0335],
      [NECK - 0.004, 0.0318],
      [NECK + 0.02, 0.031],
      [NECK + 0.042, 0.031],
    ],
    NECK,
  )
  return loft(-0.014 * H, 0.042 * H, sec, { seg: at(28, q, 8), rings: at(6, q, 2), ends: [0.004 * H, 0.004 * H] })
}

/** The chest: broad, square-shouldered, deepest under the arms, narrowing to the waist and rounding over to the neck.
 *  In the spine's frame (the waist's middle). */
function chest(q: number) {
  const sec = sections(
    [
      [0.6665, 0.0715, 0.065, 0.052],
      [0.6783, 0.072, 0.0646, 0.0527],
      [0.6901, 0.0755, 0.0691, 0.0566],
      [0.7019, 0.0786, 0.0716, 0.0599],
      [0.7137, 0.0817, 0.0752, 0.0631],
      [0.7256, 0.0844, 0.0773, 0.066],
      [0.7374, 0.0863, 0.0765, 0.0687],
      [0.7492, 0.0874, 0.0743, 0.0713],
      [0.761, 0.0879, 0.0716, 0.0734],
      [0.7728, 0.092, 0.0681, 0.0745],
      [0.7846, 0.096, 0.0639, 0.0737],
      [0.7964, 0.0975, 0.059, 0.0713],
      [0.8082, 0.0975, 0.0535, 0.0674],
      [0.8201, 0.096, 0.0471, 0.0619],
      [0.8319, 0.088, 0.0403, 0.0545],
      [0.8437, 0.064, 0.034, 0.0455],
      [0.8555, 0.034, 0.03, 0.033],
      [0.86, 0, 0, 0],
    ],
    SPINE,
  )
  return loft((0.6665 - SPINE) * H, (0.86 - SPINE) * H, sec, { seg: at(56, q, 10), rings: at(36, q, 7), e: [2.6, 2.4], ends: [0.008 * H, 'pole'] })
}

/** The waist: a short barrel between the chest and the pelvis, a groove at each end. In the spine's frame; drawn turned
 *  half as far as the chest (kit.ts). */
function waist(q: number) {
  const sec = sections(
    [
      [0.593, 0.0665, 0.0661, 0.0514],
      [0.63, 0.0668, 0.0663, 0.0516],
      [0.6665, 0.0665, 0.0655, 0.051],
    ],
    SPINE,
  )
  return loft((0.593 - SPINE) * H, (0.6665 - SPINE) * H, sec, { seg: at(56, q, 10), rings: at(10, q, 2), e: 2.3, ends: [0.0055 * H, 0.0055 * H] })
}

/** The pelvis: a block wider than the waist, its top a ledge, cut away below like briefs to the crotch, so the hip
 *  balls show in the leg openings. In the pelvis joint's frame. */
function pelvis(q: number) {
  const sec = sections(
    [
      [0.4945, 0.017, 0.03, 0.034],
      [0.505, 0.03, 0.047, 0.048],
      [0.518, 0.048, 0.054, 0.056],
      [0.532, 0.068, 0.059, 0.06],
      [0.545, 0.084, 0.0625, 0.0608],
      [0.556, 0.085, 0.0645, 0.06],
      [0.57, 0.0835, 0.0665, 0.058],
      [0.583, 0.0815, 0.0665, 0.056],
      [0.593, 0.08, 0.066, 0.054],
    ],
    WAIST,
  )
  return loft((0.4945 - WAIST) * H, (0.593 - WAIST) * H, sec, { seg: at(56, q, 10), rings: at(30, q, 6), e: 2.4, ends: [0.012 * H, 0.006 * H] })
}

/** A limb from its joint down: round sections [depth below the joint, radius, (depth radius)] in shares, flat ends;
 *  `ahead` (a share) sets it forward of its bone, as a thigh sits in front of the hip joint. */
function limb(rows: number[][], q: number, ends: [number, number], seg = 36, rings = 22, ahead = 0) {
  const sec = sections(rows.map(([y, r, d = r]) => [-y, r, d + ahead, d - ahead]).reverse())
  const y0 = -rows[rows.length - 1][0] * H
  const y1 = -rows[0][0] * H
  return loft(y0, y1, sec, { seg: at(seg, q, 8), rings: at(rings, q, 4), ends: [ends[1] * H, ends[0] * H] })
}

// limbs, from the joint they hang from: [depth below it, radius, depth radius] (shares)
const UPPER_ARM = [
  [0.02, 0.0315, 0.034],
  [0.032, 0.03, 0.0325],
  [0.045, 0.0275, 0.0295],
  [0.06, 0.0258, 0.027],
  [0.08, 0.025, 0.0255],
  [0.1, 0.0246, 0.025],
  [0.115, 0.024, 0.0244],
  [0.1285, 0.0232, 0.0236],
]
const FOREARM = [
  [0.0065, 0.0235],
  [0.02, 0.025],
  [0.035, 0.0255],
  [0.055, 0.0245],
  [0.075, 0.0225],
  [0.095, 0.0205],
  [0.115, 0.018],
  [0.1355, 0.0162],
]
const THIGH = [
  [0.03, 0.043, 0.0461],
  [0.045, 0.043, 0.0461],
  [0.065, 0.0436, 0.045],
  [0.09, 0.042, 0.0432],
  [0.115, 0.0398, 0.0411],
  [0.14, 0.0371, 0.0383],
  [0.165, 0.0345, 0.0355],
  [0.19, 0.0316, 0.0318],
  [0.2157, 0.028, 0.029],
]
const SHIN = [
  [0.0087, 0.033, 0.034],
  [0.0225, 0.0328, 0.0339],
  [0.0363, 0.0335, 0.0348],
  [0.0501, 0.0339, 0.0344],
  [0.0639, 0.034, 0.0333],
  [0.0777, 0.0335, 0.0316],
  [0.0915, 0.032, 0.0298],
  [0.1053, 0.03, 0.028],
  [0.1191, 0.0279, 0.0263],
  [0.133, 0.026, 0.0247],
  [0.1468, 0.0245, 0.0233],
  [0.1606, 0.0234, 0.0222],
  [0.1744, 0.0225, 0.0213],
  [0.1882, 0.0219, 0.0207],
  [0.202, 0.0214, 0.0204],
  [0.2158, 0.0212, 0.0204],
  [0.2296, 0.0205, 0.0198],
]

// ---------------------------------------------------------------------------------------------------------------
// the hand: a distance field (shares of stature, negative inside) in the wrist joint's frame, `d` down the hand (-y),
// `x` across the palm (its thickness), `z` forward (the thumb's side). One shape serves both hands, so it is the same
// on both faces, the thumb in the hand's middle plane. Measured on the reference's hands.

/** the palm, from the wrist to among the fingers: [d, half its thickness, its little-finger edge (z), its index edge,
 *  how square its section is (2 round), how much thicker it grows toward the thumb's side (a share)] */
const PALM = curve([
  [0, 0.0122, -0.0122, 0.0122, 2, 0],
  [0.003, 0.0122, -0.0122, 0.0122, 2, 0],
  [0.008, 0.013, -0.0188, 0.0198, 2.3, 0.06],
  [0.014, 0.0138, -0.0228, 0.024, 2.5, 0.12],
  [0.02, 0.0143, -0.0254, 0.0262, 2.6, 0.15],
  [0.028, 0.0143, -0.028, 0.0274, 2.7, 0.15],
  [0.038, 0.0135, -0.0299, 0.0278, 2.7, 0.15],
  [0.048, 0.0122, -0.0307, 0.0268, 2.7, 0.13],
  [0.058, 0.0099, -0.0298, 0.0246, 2.7, 0.13],
  [0.066, 0.0076, -0.0296, 0.0232, 2.7, 0.2],
  [0.071, 0.0057, -0.0296, 0.0224, 2.6, 0.25],
  [0.076, 0.0045, -0.0296, 0.0218, 2.5, 0.2],
  [0.082, 0.0038, -0.0296, 0.0214, 2.4, 0.12],
  [0.087, 0.0033, -0.0296, 0.0214, 2.4, 0.1],
])
/** the shallow valleys over the knuckles, back and palm, that run down into the gaps between the fingers (at close
 *  range): how deep (a share of the palm's thickness) down the hand, and how wide each is */
const VALLEY = curve([
  [0.056, 0],
  [0.068, 0.12],
  [0.078, 0.3],
  [0.095, 0.3],
])
const VALLEY_WIDE = 0.004
/** where the palm ends among the fingers (d = at + slope z): between the little and ring fingers first, between the
 *  middle and index last, so each groove opens into its gap where the reference's do */
const PALM_END = { at: 0.0803, slope: 0.39 }
/** the wrist: a ball about the joint as wide as the hand's neck, so the hand turns on it and opens no gap */
const WRIST_R = 0.0122
/** the fingers, little to index, side by side straight down the hand from inside the palm (d = KNUCKLE): [z, radius
 *  there, radius at the tip, the tip's d] */
const KNUCKLE = 0.055
const FINGERS = [
  [-0.025, 0.0055, 0.005, 0.0975],
  [-0.0124, 0.0059, 0.0054, 0.1124],
  [0.002, 0.0058, 0.0053, 0.12],
  [0.0166, 0.0059, 0.0054, 0.1135],
]
/** the thumb: from inside the ball of the thumb to the middle of its round tip, [x, d, z], and its radius at each */
const THUMB = { from: [0, 0.016, 0.0158], to: [0, 0.0722, 0.0418], r0: 0.009, r1: 0.0056 }
/** the wall between the thumb and the palm, through the web between the thumb and the index: [its way across (x, d,
 *  z), toward the palm, and where it stands], the thumb's side n . p < c; and from how far down the palm's rings stop
 *  at it (above, they go on over the ball of the thumb) */
const THUMB_WALL: [number[], number] = [[0, 0.21, -0.978], 0.21 * 0.056 - 0.978 * 0.0262]
const THUMB_WALL_FROM = 0.04
/** how widely two shapes round into each other: the palm and the fingers (the grooves' floors), the thumb and the
 *  palm */
const BLEND = { knuckle: 0.004, thumb: 0.0035 }

type Field = (x: number, d: number, z: number) => number

/** a smooth minimum, rounding over `k` */
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

/** distance to a rod from a to b ([x, d, z]), its radius ra at a and rb at b */
function rod(x: number, d: number, z: number, a: number[], b: number[], ra: number, rb: number) {
  const ux = b[0] - a[0]
  const ud = b[1] - a[1]
  const uz = b[2] - a[2]
  const t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (d - a[1]) * ud + (z - a[2]) * uz) / (ux * ux + ud * ud + uz * uz)))
  return Math.hypot(x - a[0] - ux * t, d - a[1] - ud * t, z - a[2] - uz * t) - (ra + (rb - ra) * t)
}

/** the fingers' outline seen flat (d, z): their rods' ends, a convex polygon */
const HULL = [
  [KNUCKLE, FINGERS[0][0]],
  ...FINGERS.map(([z, , r1, tip]) => [tip - r1, z]),
  [KNUCKLE, FINGERS[3][0]],
]

/** half the thickness of the fingers' block where they have no grooves (a crowd's) */
const SLAB = 0.0057

/** distance in the hand's middle plane from (d, z) to the polygon HULL, negative inside */
function hullDist(d: number, z: number) {
  let out = -Infinity
  let near = Infinity
  for (let i = 0; i < HULL.length; i++) {
    const [ad, az] = HULL[i]
    const [bd, bz] = HULL[(i + 1) % HULL.length]
    const ed = bd - ad
    const ez = bz - az
    const len = Math.hypot(ed, ez)
    // outward is to the right of the edge, the polygon running counter-clockwise in (d, z)
    out = Math.max(out, ((d - ad) * ez - (z - az) * ed) / len)
    const t = Math.max(0, Math.min(1, ((d - ad) * ed + (z - az) * ez) / (len * len)))
    near = Math.min(near, Math.hypot(d - ad - ed * t, z - az - ez * t))
  }
  return out > 0 ? near : out
}

/** The hand without its thumb: the ball at the wrist, the palm, the fingers; with `grooves`, each finger rounded
 *  and a groove between each two, else the fingers one block. */
function palmField(grooves: boolean): Field {
  return (x, d, z) => {
    if (d < 0) return Math.hypot(x, d, z) - WRIST_R
    const [h, zb, zf, n, w] = PALM(d)
    const zc = (zb + zf) / 2
    const a = (zf - zb) / 2
    const v = (z - zc) / a
    let hz = h * (1 + w * Math.max(-1, Math.min(1, v)))
    if (grooves && d > 0.056) {
      // thinner over each gap between two fingers, halfway between their roots
      let dip = 0
      for (let i = 0; i + 1 < FINGERS.length; i++) {
        const t = (z - (FINGERS[i][0] + FINGERS[i + 1][0]) / 2) / VALLEY_WIDE
        if (Math.abs(t) < 1) dip = Math.max(dip, (1 - t * t) ** 2)
      }
      hz *= 1 - VALLEY(d)[0] * dip
    }
    const end = PALM_END.at + PALM_END.slope * z
    const block = (((Math.abs(x) / hz) ** n + Math.abs(v) ** n) ** (1 / n) - 1) * Math.min(hz, a)
    // the palm ends among the fingers, rounding off
    const palm = -smin(-block, -(d - end), 0.004)
    let fingers = Infinity
    if (grooves) {
      // the fingers apart, a narrow gap between each two
      for (const [fz, r0, r1, tip] of FINGERS) fingers = Math.min(fingers, rod(x, d, z, [0, KNUCKLE, fz], [0, tip - r1, fz], r0, r1))
    } else {
      // the grooves filled: one smooth block round the fingers' outline, as thick as they are
      const flat = hullDist(d, z)
      fingers = (flat > 0 ? Math.hypot(x, flat) : Math.abs(x)) - SLAB
    }
    return smin(palm, fingers, BLEND.knuckle)
  }
}

/** the whole hand: the palm's field, the thumb rounding into it */
const handField = (palm: Field, thumb: boolean): Field =>
  thumb ? (x, d, z) => smin(palm(x, d, z), rod(x, d, z, THUMB.from, THUMB.to, THUMB.r0, THUMB.r1), BLEND.thumb) : palm

/** How far from `o` along `u` ([x, d, z]) the field first turns positive, `o` inside; null if not within `max`. */
function exitAlong(f: Field, o: number[], u: number[], max: number): number | null {
  let inside = 0
  let t = 0
  while (t <= max) {
    const v = f(o[0] + u[0] * t, o[1] + u[1] * t, o[2] + u[2] * t)
    if (v > 0) {
      let lo = inside
      let hi = t
      for (let i = 0; i < 18; i++) {
        const m = (lo + hi) / 2
        if (f(o[0] + u[0] * m, o[1] + u[1] * m, o[2] + u[2] * m) > 0) hi = m
        else lo = m
      }
      return (lo + hi) / 2
    }
    inside = t
    t += Math.min(0.002, Math.max(0.00015, -v * 0.7))
  }
  return null
}

/** a closed mesh from rows of points (rows rising in y, each running from +z toward +x) and a pole at each end, its
 *  normals from the field (positions in shares of stature, (x, d, z), written in metres, (x, y, z)). Two rows of as
 *  many points are joined point to point; else each point to the nearest along the other, by the share of the way
 *  round each has come. */
function ringMesh(rows: number[][][], low: number[], high: number[], f: Field) {
  const pts = [...rows.flat(), low, high]
  const pos: number[] = []
  const nor: number[] = []
  const e = 1e-6
  for (const [x, d, z] of pts) {
    pos.push(x * H, -d * H, z * H)
    const gx = f(x + e, d, z) - f(x - e, d, z)
    const gd = f(x, d + e, z) - f(x, d - e, z)
    const gz = f(x, d, z + e) - f(x, d, z - e)
    const l = Math.hypot(gx, gd, gz) || 1
    nor.push(gx / l, -gd / l, gz / l)
  }
  const first: number[] = []
  let count = 0
  for (const r of rows) {
    first.push(count)
    count += r.length
  }
  // the share of the way round a ring each of its points is at
  const shares = (r: number[][]) => {
    const t = [0]
    for (let j = 1; j <= r.length; j++) t.push(t[j - 1] + Math.hypot(...r[j % r.length].map((v, k) => v - r[j - 1][k])))
    return t.map((v) => v / (t[r.length] || 1))
  }
  const idx: number[] = []
  for (let i = 0; i + 1 < rows.length; i++) {
    const A = rows[i]
    const B = rows[i + 1]
    const a = (j: number) => first[i] + (j % A.length)
    const b = (j: number) => first[i + 1] + (j % B.length)
    if (A.length === B.length) {
      for (let j = 0; j < A.length; j++) idx.push(a(j), a(j + 1), b(j), a(j + 1), b(j + 1), b(j))
      continue
    }
    const ta = shares(A)
    const tb = shares(B)
    for (let j = 0, k = 0; j < A.length || k < B.length; ) {
      if (k >= B.length || (j < A.length && ta[j + 1] <= tb[k + 1])) {
        idx.push(a(j), a(j + 1), b(k))
        j++
      } else {
        idx.push(a(j), b(k + 1), b(k))
        k++
      }
    }
  }
  const bottom = count
  const last = rows.length - 1
  for (let j = 0; j < rows[0].length; j++) idx.push(bottom, first[0] + ((j + 1) % rows[0].length), first[0] + j)
  for (let j = 0; j < rows[last].length; j++) idx.push(bottom + 1, first[last] + j, first[last] + ((j + 1) % rows[last].length))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

/** how closely the palm's rings follow each other down the hand: closest at the wrist's ball, the knuckles and the tip */
const HAND_RINGS = curve([
  [-WRIST_R, 3],
  [-0.008, 1.4],
  [0, 1],
  [0.006, 1.6],
  [0.02, 1],
  [0.04, 0.7],
  [0.065, 0.9],
  [0.08, 1.6],
  [0.09, 1.8],
  [0.1, 1.5],
  [0.108, 2.2],
  [0.115, 2.4],
  [0.12, 4],
])
/** where the palm's rings stop, above the first gap between the fingers, when each finger goes on in rings of its own */
const PALM_RINGS_END = 0.066
/** At close range, how the rings crowd where a groove's slit or the thumb's crotch opens: there a ring's points leave
 *  the wall for the fingers' sides, so the closer the rings, the cleaner the notch.
 *  finger, thumb: how far apart the fingers' rings are (from the palm's last ring to `past` beyond where the palm ends
 *  at their walls) and the thumb's (over `crotch` along its axis); away from there, twice as far apart each `grow` on,
 *  up to `most` (the fingers', the thumb's). crotchD, palm: over the crotch, down the hand, the palm's rings `palm`
 *  times as close. fan: from THUMB_WALL_FROM on (coming in over the 0.01 above it), each of the palm's rings `fan`
 *  times as close round its end on the thumb's side, where the wall meets it. end: rings round each round end. */
const NOTCH = {
  finger: 0.0011,
  thumb: 0.0014,
  past: 0.003,
  crotch: [0.02, 0.047],
  grow: 0.002,
  most: [0.01, 0.005],
  crotchD: [0.038, 0.06],
  palm: 2.2,
  fan: 2.5,
  end: 5,
}

/** Places from `a` (itself not) to `b`, `gap(s)` apart where they are (evenly over the integral of 1 / gap). */
function spread(a: number, b: number, gap: (s: number) => number): number[] {
  const steps = 400
  const cum = [0]
  for (let i = 1; i <= steps; i++) cum.push(cum[i - 1] + 1 / gap(a + ((b - a) * (i - 0.5)) / steps))
  const n = Math.max(1, Math.round((cum[steps] * (b - a)) / steps))
  const out: number[] = []
  for (let k = 1, i = 0; k <= n; k++) {
    const goal = (cum[steps] * k) / n
    while (i + 1 < steps && cum[i + 1] < goal) i++
    out.push(a + ((b - a) * (i + Math.min(1, (goal - cum[i]) / (cum[i + 1] - cum[i])))) / steps)
  }
  return out
}

/** a tube's rings past its round end's middle (`long` along it), evenly round the end, the pole not */
const roundEnd = (long: number, r: number, m: number) =>
  Array.from({ length: m - 1 }, (_, k) => long + r * Math.sin((Math.PI / 2) * ((k + 1) / m)))


/** A tube of rings along the axis from a to b ([x, d, z], in the hand's middle plane), from `s0` along it to the round
 *  end past b: each point the first way out of `f` along a ray from the axis, or, still inside the hand `reach` radii
 *  out (a ray into the palm), there, hidden. A wall [n, c] (n . p <= c) is a plane halfway to the next finger: a ray
 *  that reaches it inside the hand goes on along it to the face it leans toward, so this tube and the next meet on it,
 *  on the floor of the groove between them and round the notch where it opens. Its rings stand at `ss` along it (past
 *  s0, short of the round end's pole at b + r1). With `start`, that is the first ring (at s0, from the mesh this one
 *  goes on from), its pole inside the hand. */
function tube(
  f: Field,
  a: number[],
  b: number[],
  r0: number,
  r1: number,
  s0: number,
  ss: number[],
  seg: number,
  reach: number,
  walls: [number[], number][] = [],
  start?: number[][],
) {
  const axis = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const long = Math.hypot(...axis)
  const ax = axis.map((c) => c / long)
  // the rays' frame: across the palm (x), and the way from the axis toward +z in the hand's plane
  const out = [0, -ax[2], ax[1]]
  const s1 = long + r1
  const point = (s: number) => a.map((c, k) => c + ax[k] * s)
  const rings: number[][][] = start ? [start] : []
  for (const s of ss) {
    const c = point(s)
    const far = reach * (r0 + (r1 - r0) * Math.min(1, s / long))
    const ring: number[][] = []
    for (let j = 0; j < seg; j++) {
      // from +z round toward -x: with the axis running down the hand (-y), the turn the palm's rings make
      const th = (j / seg) * TAU
      const u = [-Math.sin(th), out[1] * Math.cos(th), out[2] * Math.cos(th)]
      let stop = far
      let wall = false
      for (const [n, w] of walls) {
        const inside = w - (n[0] * c[0] + n[1] * c[1] + n[2] * c[2])
        const toward = n[0] * u[0] + n[1] * u[1] + n[2] * u[2]
        // a wall counts once the axis is clear of it
        if (inside > 0.002 && toward > 0 && inside / toward < stop) {
          stop = inside / toward
          wall = true
        }
      }
      const r = exitAlong(f, c, u, stop)
      if (r !== null || !wall) {
        ring.push(c.map((v, k) => v + u[k] * (r ?? stop)))
        continue
      }
      // on along the wall to the face the ray leans toward (across the palm, x, which every wall holds)
      const p = c.map((v, k) => v + u[k] * stop)
      const side = th < Math.PI ? -1 : 1
      ring.push([p[0] + side * (exitAlong(f, p, [side, 0, 0], 0.04) ?? 0), p[1], p[2]])
    }
    rings.push(ring)
  }
  return ringMesh(rings, point(start ? s0 - 0.004 : s0), point(s1), f)
}

/** where the walls halfway between each two fingers stand (z) */
const WALLS = FINGERS.slice(1).map(([z], i) => (FINGERS[i][0] + z) / 2)

/** a tube's rings `rows` of them from s0 to its round end at s1, closer toward the end (a crowd's hand) */
const eased = (s0: number, s1: number, rows: number) =>
  Array.from({ length: rows }, (_, i) => s0 + (s1 - s0) * Math.sin(((Math.PI / 2) * (i + 1)) / (rows + 1)))

/** A tube's rings at close range, from s0: `fine` apart over `notch`, further apart away from it (NOTCH's `grow`, up
 *  to `most`) down to the round end's middle (`long`), then round it. With `grid`, the notch starts at s0 and its
 *  rings stand on a grid `fine` apart from there, so two fingers' rings meet on their wall. */
function notched(s0: number, notch: number[], long: number, r1: number, fine: number, most: number, grid = false) {
  const ss: number[] = []
  let s = s0
  if (grid) while (s + fine <= notch[1] + 1e-9) ss.push((s += fine))
  const gap = (t: number) => Math.min(most, fine * (1 + Math.max(notch[0] - t, t - notch[1], 0) / NOTCH.grow))
  if (s < long - fine / 2) ss.push(...spread(s, long, gap))
  return [...ss, ...roundEnd(long, r1, NOTCH.end)]
}

/** A hand: a ball at the wrist, the palm thick at its heel and thinning to the knuckles, the four fingers side by side
 *  with a groove between each two (at close range; one block for a crowd), the thumb from the ball of the thumb out
 *  forward and down (none in the far detail). Thin across the palm (x), so it faces the thigh at rest. The palm is
 *  meshed in rings down the hand, each found along rays from a line through its middle; at close range each finger
 *  goes on from the palm's last ring in rings of its own, and the thumb in rings along its own axis, its root hidden in
 *  the palm. The normals are the field's, so the fingers and the thumb round into the palm with no seam. */
function hand(q: number) {
  const grooves = q >= 0.9
  const withThumb = q >= 0.3
  const P = palmField(grooves)
  const S = handField(P, withThumb)
  const seg = at(grooves ? 68 : 72, q, 8)
  const n = at(grooves ? 36 : 48, q, 6)
  // the rings' d, evenly spread over the density's integral; at close range, closer over the thumb's crotch
  const top = -WRIST_R
  const tip = FINGERS[2][3]
  const end = grooves ? PALM_RINGS_END : tip
  const [c0, c1] = NOTCH.crotchD
  const ramp = (d: number) => Math.min(1, Math.max(0, (d - c0) / 0.004), Math.max(0, (c1 - d) / 0.004))
  const density = (d: number) => HAND_RINGS(d)[0] * (grooves ? 1 + (NOTCH.palm - 1) * ramp(d) : 1)
  const steps = 2000
  const cum = [0]
  for (let i = 1; i <= steps; i++) cum.push(cum[i - 1] + density(top + ((end - top) * (i - 0.5)) / steps))
  const ds: number[] = []
  for (let k = 1, i = 0; k <= n; k++) {
    const goal = (cum[steps] * k) / (n + (grooves ? 0 : 1))
    while (i + 1 < steps && cum[i + 1] < goal) i++
    ds.push(top + ((end - top) * (i + Math.min(1, (goal - cum[i]) / (cum[i + 1] - cum[i])))) / steps)
  }
  // each ring along a stadium round the line through its middle: rays across the faces from the line, round the ends
  // from its ends, the points spread evenly along it
  const rows = ds.reverse().map((d) => {
    const zIn = d > 0.09 ? FINGERS[2][0] : 0
    const zMax = zIn + (exitAlong(P, [0, d, zIn], [0, 0, 1], 0.06) ?? 0)
    const zMin = zIn - (exitAlong(P, [0, d, zIn], [0, 0, -1], 0.06) ?? 0)
    const zc = (zMin + zMax) / 2
    const half = Math.max(...[zc, zc - 0.004, zc + 0.004].map((z) => exitAlong(P, [0, d, z], [1, 0, 0], 0.03) ?? 0))
    const rho = Math.min((zMax - zMin) / 2, half)
    const e0 = zMin + rho
    const e1 = zMax - rho
    const flat = e1 - e0
    const quarter = (Math.PI / 2) * rho
    // where along the stadium (from its +z end toward +x) a ray starts, and its way
    const ray = (s: number): number[][] => {
      if (s < quarter) return [[0, d, e1], [Math.sin(s / rho), 0, Math.cos(s / rho)]]
      if ((s -= quarter) < flat) return [[0, d, e1 - s], [1, 0, 0]]
      if ((s -= flat) < 2 * quarter) return [[0, d, e0], [Math.cos(s / rho), 0, -Math.sin(s / rho)]]
      if ((s -= 2 * quarter) < flat) return [[0, d, e0 + s], [-1, 0, 0]]
      s -= flat
      return [[0, d, e1], [-Math.cos(s / rho), 0, Math.sin(s / rho)]]
    }
    // the points evenly along it; at close range, where the wall to the thumb meets it, closer round its +z end (the
    // first and last quarter round) than over the rest
    const L = 2 * flat + 4 * quarter
    const k = grooves && withThumb ? 1 + (NOTCH.fan - 1) * Math.min(1, Math.max(0, (d - THUMB_WALL_FROM + 0.01) / 0.01)) : 1
    const W = L + 2 * quarter * (k - 1)
    const along = (t: number) => {
      const w = t * W
      if (w < quarter * k) return w / k
      if (w < quarter * k + L - 2 * quarter) return w - quarter * (k - 1)
      return L - quarter + (w - quarter * k - (L - 2 * quarter)) / k
    }
    const ring: number[][] = []
    // at the palm's end, a point on each face at each wall too, where the fingers' rings meet
    const extra = grooves && d === end ? [...WALLS.map((z) => [z, 1]), ...WALLS.map((z) => [z, -1])] : []
    for (let j = 0; j < seg; j++) {
      // the first way out of the whole hand: over the ball of the thumb, where the thumb stands out of the palm; lower,
      // a ray toward the thumb stops at the wall between them and goes on along it to the face it leans toward, where
      // the thumb's rings meet the palm's
      const [o, u] = ray(along(j / seg))
      let stop = 0.05
      if (withThumb && d > THUMB_WALL_FROM) {
        const [nw, c] = THUMB_WALL
        const inside = nw[1] * o[1] + nw[2] * o[2] - c
        const toward = -(nw[0] * u[0] + nw[1] * u[1] + nw[2] * u[2])
        if (inside > 0.002 && toward > 0) stop = Math.min(stop, inside / toward)
      }
      const r = exitAlong(S, o, u, stop)
      let pt = [o[0] + u[0] * (r ?? stop), d, o[2] + u[2] * (r ?? stop)]
      if (r === null && stop < 0.05) {
        const side = u[0] < 0 ? -1 : 1
        pt = [pt[0] + side * (exitAlong(S, pt, [side, 0, 0], 0.04) ?? 0), d, pt[2]]
      }
      for (const [z, side] of extra) {
        // the +x face runs toward -z, the -x face toward +z
        const prev = ring[ring.length - 1]
        if (prev && Math.sign(prev[0]) === side && Math.sign(pt[0]) === side && (prev[2] - z) * (pt[2] - z) < 0)
          ring.push([side * (exitAlong(P, [0, d, z], [side, 0, 0], 0.03) ?? 0), d, z])
      }
      ring.push(pt)
    }
    return ring
  })
  // the palm closes at the fingertip, or among the fingers (inside them)
  const g = ringMesh(rows, grooves ? [0, end + 0.002, 0] : [0, tip, FINGERS[2][0]], [0, top, 0], S)
  const parts = [g]
  if (grooves) {
    // each finger from the palm's last ring on, its rings in the planes across the hand as the palm's are, its first
    // the part of the palm's last between its walls (turned to run as its own do: from +z toward -x)
    const last = [...rows[0]].reverse()
    last.unshift(last.pop() as number[])
    FINGERS.forEach(([zf, r0, r1, fTip], i) => {
      const lo = i > 0 ? WALLS[i - 1] : -Infinity
      const hi = i < WALLS.length ? WALLS[i] : Infinity
      const mine = last.filter((p) => p[2] >= lo - 1e-9 && p[2] <= hi + 1e-9)
      // starting on the palm's face at the +z wall (or round the index's edge), as its own rings do
      let k = 0
      for (let j = 1; j < mine.length; j++) if (mine[j][0] <= 1e-9 && (mine[k][0] > 1e-9 || mine[j][2] > mine[k][2] + 1e-9)) k = j
      const first = [...mine.slice(k), ...mine.slice(0, k)]
      const walls: [number[], number][] = []
      if (i > 0) walls.push([[0, 0, -1], -lo])
      if (i < WALLS.length) walls.push([[0, 0, 1], hi])
      // close together until a little past where the palm ends at its walls, where its slits open
      const opens = Math.max(...[lo, hi].filter(Number.isFinite).map((w) => PALM_END.at + PALM_END.slope * w)) + NOTCH.past
      const ss = notched(0, [0, opens - end], fTip - r1 - end, r1, NOTCH.finger / q, NOTCH.most[0] / q, true)
      parts.push(tube(S, [0, end, zf], [0, fTip - r1, zf], r0, r1, 0, ss, at(20, q, 6), 3, walls, first))
    })
  }
  if (withThumb) {
    const { from: a, to: b, r0, r1 } = THUMB
    // from inside the ball of the thumb, so its mesh covers all of it that stands out of the palm's; at close range,
    // closest where it parts from the palm
    const s0 = -0.005
    const long = Math.hypot(...b.map((v, k) => v - a[k]))
    const ss = grooves
      ? notched(s0, NOTCH.crotch, long, r1, NOTCH.thumb / q, NOTCH.most[1] / q)
      : eased(s0, long + r1, at(16, q, 4))
    parts.push(tube(S, a, b, r0, r1, s0, ss, at(20, q, 6), 2.1, [THUMB_WALL]))
  }
  return parts.length > 1 ? (mergeGeometries(parts) ?? g) : g
}

/** A shoe: a flat sole, a high round heel under the ankle's collar, sloping down to a round toe. In the ankle's frame,
 *  the sole on the floor. */
function foot(q: number) {
  // built along y (heel to toe), then turned forward: the section's front (+z) becomes down (to the sole), its back up
  const AXIS = 0.012 // above the sole
  const sec = sections([
    [-0.0377, 0, 0, 0],
    [-0.035, 0.014, 0.008, 0.02],
    [-0.0282, 0.0203, 0.011, 0.0313],
    [-0.019, 0.0257, 0.012, 0.0472],
    [-0.0097, 0.028, 0.012, 0.0472],
    [0, 0.0285, 0.012, 0.0472],
    [0.0181, 0.0287, 0.012, 0.0471],
    [0.0274, 0.0295, 0.012, 0.0455],
    [0.0367, 0.0306, 0.012, 0.0385],
    [0.046, 0.0321, 0.012, 0.0325],
    [0.0553, 0.0336, 0.012, 0.0276],
    [0.0645, 0.0345, 0.012, 0.0233],
    [0.0738, 0.0342, 0.012, 0.0195],
    [0.0831, 0.0325, 0.012, 0.0163],
    [0.0923, 0.0289, 0.0118, 0.0139],
    [0.1016, 0.0218, 0.0105, 0.0109],
    [0.108, 0.013, 0.0075, 0.007],
    [0.1111, 0, 0, 0],
  ])
  const g = loft(-0.0377 * H, 0.1111 * H, sec, { seg: at(36, q, 8), rings: at(30, q, 6), e: [5, 2.2] })
  g.rotateX(Math.PI / 2)
  const sole = (-FIG.ankle + AXIS) * H
  g.translate(0, sole, 0)
  // the sole flat on the floor
  const pos = g.getAttribute('position')
  const floor = -FIG.ankle * H + 0.0005
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < floor) pos.setY(i, floor)
  g.computeVertexNormals()
  return g
}

/** A unit ball, scaled to each joint's (rig.ts `ball`). */
const ball = (q: number) => new THREE.SphereGeometry(1, at(28, q, 8), at(16, q, 5))

export type LayPart = 'pelvis' | 'waist' | 'chest' | 'neck' | 'head' | 'glow' | 'upperArm' | 'forearm' | 'hand' | 'thigh' | 'shin' | 'foot' | 'ball'

/** The lay figure's parts at a detail level (1 for close-ups). */
export function layBody(detail = 1): Record<LayPart, THREE.BufferGeometry> {
  const q = detail
  return {
    pelvis: pelvis(q),
    waist: waist(q),
    chest: chest(q),
    neck: neck(q),
    head: head(q),
    glow: glow(q),
    upperArm: limb(UPPER_ARM, q, [0.004, 0.006]),
    forearm: limb(FOREARM, q, [0.006, 0.004], 32, 20),
    hand: hand(q),
    thigh: limb(THIGH, q, [0.01, 0.006], 40, 22, 0.005),
    shin: limb(SHIN, q, [0.007, 0.004], 40, 24),
    foot: foot(q),
    ball: ball(q),
  }
}

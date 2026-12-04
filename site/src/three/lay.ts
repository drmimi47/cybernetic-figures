import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { CANON, FIG } from './shapes'

/** The lay figure (since 2026-12-03, docs/v2/mannequin-body.md): the site's porcelain mannequin as an artist's jointed
 *  figure. A faceless egg for a head, tipped back a little on a short neck; the trunk in three blocks, a chest broad at
 *  the shoulders, a narrow waist and a pelvis cut like briefs; each limb a tapered block with flat, round-edged ends,
 *  a ball at the joint between them (shoulders, elbows, hips, knees, ankles); hands as a wooden lay figure has them,
 *  each like half of a puffy heart, a flat palm and a domed back with no fingers or thumb, on a ball at the wrist;
 *  shoe-like feet with flat soles.
 *
 *  Every part is a surface about its bone, in its joint's frame, for the canonical 1.70 m adult (shapes.ts FIG gives
 *  the proportions, rig.ts places the joints): limbs hang along -y from their joint, the trunk's blocks rise along +y.
 *  The rig scales each part to a figure's own sizes. Sections are measured in shares of stature: half the width (x),
 *  and how far the surface reaches in front (+z) and behind (-z) the bone. `detail` 1 is for close-ups, lower for a
 *  crowd seen from afar (crowd.ts): the same shapes in fewer rings. */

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
  // the ends: a pole, or the middle of a flat face (moved as the sections are)
  const end = (y: number) => {
    const s = at(y)
    const [x, z] = o.bend ? o.bend(0, y, (s.f - s.b) / 2) : [0, (s.f - s.b) / 2]
    pos.push(x, y, z)
  }
  const bottom = pos.length / 3
  end(y0)
  const top = bottom + 1
  end(y1)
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
// the hand, in the wrist joint's frame: `d` down the hand (-y), `x` through it from palm to back (its thickness), `z`
// forward (the thumb's side). Built as the left hand, its palm toward -x (the thigh, at rest); the right hand is the
// same shape turned half round its length (kit.ts placePart), which, the hand being alike on its thumb's and its little
// finger's sides, is the left's mirror.

/** which hand the figure has: 'split' (since 2026-12-04, pass 7: half of a puffy heart, a flat palm and a domed back)
 *  or 'almond' (pass 6, 2026-12-04: the same on both faces), kept to compare */
const HAND_SHAPE = 'split' as 'split' | 'almond'

/** the wrist: a ball about the joint, under the forearm's end, so the hand turns on it and opens no gap */
const WRIST_R = 0.0122

/** The hand as a wooden lay figure has it: one smooth solid with no fingers and no thumb, like half of a puffy heart
 *  cut down its middle, the cut the palm. Its sections down the hand, [d below the wrist joint, half its width (z), how
 *  far the palm lies from the bone (toward -x), how far the back (toward +x)] in shares of stature: its root round
 *  inside the wrist's ball; from the neck where it leaves the ball the palm one plane to the finger end; seen on the
 *  palm an egg, widest about halfway down, rounding off at the finger end; seen from the side the back rising from the
 *  ball to its highest a third of the way down, then sloping in a long curve to the finger end, in the palm's plane. */
const SPLIT = [
  [-0.006, 0, 0, 0],
  [-0.0057, 0.0022, 0.0028, 0.0028],
  [-0.0047, 0.0044, 0.0058, 0.0058],
  [-0.0031, 0.0064, 0.0083, 0.0083],
  [-0.0009, 0.008, 0.0105, 0.0105],
  [0.0019, 0.0092, 0.012, 0.012],
  [0.006, 0.0098, 0.0128, 0.0128],
  [0.0092, 0.0112, 0.0128, 0.0154],
  [0.0135, 0.013, 0.0128, 0.0184],
  [0.0183, 0.0149, 0.0128, 0.021],
  [0.0235, 0.0169, 0.0128, 0.023],
  [0.029, 0.0187, 0.0128, 0.024],
  [0.032, 0.0197, 0.0128, 0.0242],
  [0.0348, 0.0205, 0.0128, 0.0239],
  [0.0407, 0.0221, 0.0128, 0.0229],
  [0.0468, 0.0234, 0.0128, 0.0215],
  [0.053, 0.0244, 0.0128, 0.0197],
  [0.06, 0.025, 0.0128, 0.0175],
  [0.0653, 0.0249, 0.0128, 0.0155],
  [0.0712, 0.0243, 0.0128, 0.0132],
  [0.077, 0.0235, 0.0128, 0.0107],
  [0.0825, 0.0223, 0.0128, 0.0081],
  [0.0877, 0.0208, 0.0128, 0.0054],
  [0.0925, 0.019, 0.0128, 0.0027],
  [0.0968, 0.017, 0.0128, 0.0002],
  [0.1007, 0.0148, 0.0128, -0.0024],
  [0.1041, 0.0123, 0.0128, -0.0048],
  [0.1069, 0.0098, 0.0128, -0.0071],
  [0.1091, 0.0073, 0.0128, -0.0091],
  [0.1107, 0.0047, 0.0128, -0.0108],
  [0.1117, 0.0021, 0.0128, -0.0121],
  [0.112, 0, 0.0128, -0.0128],
]

/** how far the palm's section reaches out of its plane (a share): the round of the palm's edge into the back */
const PALM_EDGE = 0.0022
/** the sections' superellipse exponents, the palm's side and the back's (2 an ellipse, more a fuller, squarer one) */
const SPLIT_E = [2.6, 2.4]

/** The split hand: lofted with the palm as its front (+z), the back behind, each section moved so its palm lies in the
 *  plane; then turned so the palm faces -x and the width runs along z. */
function splitHand(q: number) {
  const c = curve(SPLIT.map(([d, ...v]) => [-d * H, ...v.map((x) => x * H)]).reverse())
  const edge = PALM_EDGE * H
  const sec = (y: number) => {
    const [w, palm, back] = c(y)
    const t = Math.max(0, palm + back)
    const f = Math.min(edge, t / 2)
    return { w: Math.max(0, w), f, b: t - f, off: palm - f }
  }
  const g = loft(-SPLIT[SPLIT.length - 1][0] * H, -SPLIT[0][0] * H, sec, {
    seg: at(40, q, 8),
    rings: at(32, q, 6),
    e: [SPLIT_E[0], SPLIT_E[1]],
    bend: (x, y, z) => [x, z + sec(y).off],
  })
  g.rotateY(-Math.PI / 2)
  return g
}

/** The pass-6 hand, an almond flattened across the palm, the same on both faces: [d below the wrist joint, half its
 *  thickness (x), half its width (z)] in shares of stature, a round point at the finger tips (0.12, FIG.hand). */
const ALMOND = [
  [-0.006, 0, 0],
  [-0.004, 0.0048, 0.0048],
  [-0.002, 0.0064, 0.0064],
  [0, 0.0074, 0.0074],
  [0.003, 0.0083, 0.0083],
  [0.006, 0.0086, 0.0086],
  [0.011, 0.0098, 0.0108],
  [0.015, 0.0108, 0.0128],
  [0.02, 0.0117, 0.0152],
  [0.026, 0.0125, 0.018],
  [0.032, 0.0128, 0.0203],
  [0.042, 0.0127, 0.0228],
  [0.05, 0.0124, 0.0235],
  [0.058, 0.012, 0.0232],
  [0.066, 0.0114, 0.0224],
  [0.074, 0.0107, 0.021],
  [0.082, 0.0098, 0.0191],
  [0.09, 0.0088, 0.0167],
  [0.097, 0.0078, 0.0142],
  [0.103, 0.0069, 0.0118],
  [0.108, 0.006, 0.0096],
  [0.112, 0.0053, 0.0078],
  [0.115, 0.0047, 0.0063],
  [0.1172, 0.0042, 0.0051],
  [0.1188, 0.0031, 0.0036],
  [0.12, 0, 0],
]

function almondHand(q: number) {
  const sec = sections(ALMOND.map(([d, t, w]) => [-d, t, w, w]).reverse())
  return loft(-ALMOND[ALMOND.length - 1][0] * H, -ALMOND[0][0] * H, sec, { seg: at(40, q, 8), rings: at(32, q, 6), e: 2.2 })
}

/** A hand: lofted down from inside the wrist's ball to the finger end, as the foot is lofted from heel to toe; and the
 *  ball, meshed as the joints' balls are (`ball`). Thin through the palm (x), so it faces the thigh at rest. */
function hand(q: number) {
  const body = HAND_SHAPE === 'split' ? splitHand(q) : almondHand(q)
  const wrist = new THREE.SphereGeometry(WRIST_R * H, at(28, q, 8), at(16, q, 5))
  wrist.deleteAttribute('uv')
  return mergeGeometries([wrist, body]) ?? body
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

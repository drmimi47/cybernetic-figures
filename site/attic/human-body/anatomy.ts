import * as THREE from 'three'
import { BODIES, type Body } from './body'
import { applyPose, evalPose, type PoseSpec } from './poses'
import { JOINTS, Rig, type Joint } from './rig'
import { BIG, cone, ellipsoid, groupValues, halfSpace, polygonise, primsNear, prober, settle, smin, type Field, type Mat3, type Prim, type Vec3 } from './sdf'
import { CANON } from './shapes'

/** The human body (docs/v2/mannequin-body.md): one continuous porcelain skin with human proportions, gender-neutral,
 *  over the site's rig. It is modelled as a distance field of anatomical shapes, each placed in its joint's frame
 *  (sdf.ts), polygonised once per detail level, and weighted to the rig's joints, so a figure is posed by the same
 *  joints, poses and keypoints as the classic body and deformed on the GPU (skin.ts).
 *
 *  The sizes are the canonical 1.70 m adult's (shapes.ts CANON), the mean of the male and female means where they
 *  differ (ANSUR II), and segment lengths as the rig has them (Drillis and Contini, after Winter). Other bodies are this
 *  one scaled part by part by their rig, as the classic body is (rig.ts `scale`).
 *
 *  It is built in a bind pose with the arms out and the legs a little apart, so no limb touches the trunk. */

// ---------------------------------------------------------------------------------------------------------------
// the bind pose and its rig

/** the canonical adult the body is modelled on */
export const CANON_BODY: Body = { ...BODIES.adult, stature: CANON.stature }

/** the pose the body is modelled in: arms out 42 degrees, elbows a little bent, legs 5 degrees apart */
export const BIND: PoseSpec = {
  pelvis: [0, 0, 0],
  spine: [0, 0, 0],
  neck: [0, 0, 0],
  head: [0, 0, 0],
  armL: { flex: 0, abd: 42, twist: 0, bend: 8, end: 0 },
  armR: { flex: 0, abd: 42, twist: 0, bend: 8, end: 0 },
  legL: { flex: 0, abd: 5, twist: 0, bend: 0, end: 0 },
  legR: { flex: 0, abd: 5, twist: 0, bend: 0, end: 0 },
}

let bindRig: Rig | null = null
/** The canonical rig in the bind pose (shared, never posed again). */
export function bindPose(): Rig {
  if (bindRig) return bindRig
  const rig = new Rig(CANON_BODY)
  applyPose(rig, evalPose(BIND, rig))
  rig.update()
  bindRig = rig
  return rig
}

/** each joint's index in the bone texture (skin.ts): the rig's own order */
export const BONE: Record<Joint, number> = Object.fromEntries(JOINTS.map((j, i) => [j, i])) as Record<Joint, number>
export const BONES = JOINTS.length

// ---------------------------------------------------------------------------------------------------------------
// the shapes

/** the groups the shapes are joined in: smooth unions within each, the limbs never with one another */
export const G = { trunk: 0, neck: 1, head: 2, armL: 3, armR: 4, legL: 5, legR: 6 } as const
const GROUPS = 7

const v3 = new THREE.Vector3()
const m4 = new THREE.Matrix4()
const e3 = new THREE.Euler()

/** a point in a joint's bind frame (m), `side` mirroring x for the figure's right */
function at(rig: Rig, j: Joint, x: number, y: number, z: number, side = 1): Vec3 {
  v3.set(side * x, y, z).applyMatrix4(rig.j[j].matrixWorld)
  return [v3.x, v3.y, v3.z]
}

/** a direction in a joint's bind frame */
function dir(rig: Rig, j: Joint, x: number, y: number, z: number, side = 1): Vec3 {
  v3.set(side * x, y, z).transformDirection(rig.j[j].matrixWorld)
  return [v3.x, v3.y, v3.z]
}

/** world to local for a shape aligned with joint `j`'s frame, turned by `turn` (degrees, XYZ) within it */
function frame(rig: Rig, j: Joint, turn: [number, number, number] = [0, 0, 0], side = 1): Mat3 {
  const D = Math.PI / 180
  e3.set(turn[0] * D, side * turn[1] * D, side * turn[2] * D, 'XYZ')
  m4.extractRotation(rig.j[j].matrixWorld).multiply(new THREE.Matrix4().makeRotationFromEuler(e3))
  const el = m4.elements // column-major; its transpose is world to local
  return [el[0], el[1], el[2], el[4], el[5], el[6], el[8], el[9], el[10]]
}

/** How a type's flesh differs from the neutral adult's, beyond the sizes its rig gives it (docs/v2/mannequin-body.md
 *  decision 5, pass 2). The rig already gives the child its larger head, shorter legs and narrow shoulders, and the
 *  elderly its narrower shoulders and, in its poses, the stoop; a build adds what sizes cannot. */
export interface Build {
  /** 0..1: the muscles' relief let down (calves, forearms, upper arms, thighs rounder and smaller) */
  soft: number
  /** m: the belly carried forward and rounder below the ribs */
  belly: number
  /** times: the waist's breadth (above 1, less of a waist) */
  waist: number
  /** 0..1: the upper back rounder (the flesh of a kyphosis; the bend itself is the poses') */
  round: number
  /** 0..1: the seat lower and flatter */
  seat: number
}

/** the builds a figure can take, by its type (buildOf): every other type is neutral */
export const BUILDS = {
  neutral: { soft: 0, belly: 0, waist: 1, round: 0, seat: 0 },
  // about 8 years (Snyder 1977): little waist, a rounder belly, no muscle relief
  child: { soft: 1, belly: 0.022, waist: 1.04, round: 0, seat: 0.3 },
  // 75 and over: less muscle at the calves and seat (Sorkin 1999 on the loss of lean mass), a fuller waist, the upper
  // back rounder over the kyphosis its poses bend (Zappalá 2021)
  elderly: { soft: 0.6, belly: 0.008, waist: 1.06, round: 1, seat: 0.7 },
} satisfies Record<string, Build>

/** The builds' weights a figure of this type takes (the child's, the elderly's): the morphs the skin blends. */
export function buildOf(type: Body['type']): [number, number] {
  return type === 'child' ? [1, 0] : type === 'elderly' ? [0, 1] : [0, 0]
}

/** The body's shapes, in the bind pose. A neutral mannequin's, as a store mannequin or a drawing manikin is made: the
 *  landmarks that place a body (clavicles, the trapezius' slope, the waist, the seat, knees, calves, ankles) and no
 *  muscle relief that reads as a sex (no pectoral line, no abdominal segments, no broad deltoid caps). */
function shapes(rig: Rig, b: Build = BUILDS.neutral): Prim[] {
  const P: Prim[] = []
  const T = G.trunk
  // the trunk, in the floor's frame (the canonical figure stands at the origin facing +z; the waist joint at 0.995 m)
  const w: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1]
  const tilt = (deg: number): Mat3 => {
    const a = (deg * Math.PI) / 180
    // about x: a positive angle leans the top forward
    return [1, 0, 0, 0, Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a)]
  }
  const roll = (deg: number): Mat3 => {
    const a = (deg * Math.PI) / 180
    return [Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 1]
  }
  // a muscle's radius across, let down by the build's softness
  const rel = (r: number, amount = 0.3) => r * (1 - amount * b.soft)
  // the ribcage, egg-shaped, wider at the top, and the shoulder girdle over it, filled up to the clavicles; the blends
  // are wide, so the chest, the waist and the pelvis run into one another with no crease between them
  P.push(ellipsoid(T, [0, 1.215, -0.008], [0.124, 0.17, 0.097], tilt(-4), 0.03))
  P.push(ellipsoid(T, [0, 1.31, -0.016], [0.14, 0.094, 0.086], w, 0.06))
  // the chest: one smooth, slightly convex plane, no pectoral line and no bust
  P.push(ellipsoid(T, [0, 1.272, 0.022], [0.108, 0.074, 0.06], tilt(-8), 0.07))
  for (const s of [1, -1]) {
    // the chest's upper corners under the clavicles, so the chest meets the shoulder without a hollow
    P.push(ellipsoid(T, [s * 0.112, 1.338, 0.012], [0.05, 0.04, 0.046], w, 0.06))
    // the back's breadth below the shoulder blades, tapering to the waist (a gentle taper, not a V)
    P.push(ellipsoid(T, [s * 0.08, 1.205, -0.032], [0.048, 0.12, 0.058], roll(s * -4), 0.07))
    // the shoulder blades
    P.push(ellipsoid(T, [s * 0.07, 1.29, -0.066], [0.06, 0.076, 0.034], roll(s * 14), 0.05))
    // the trapezius, sloping from the neck's side to the acromion: what sets how long the neck looks
    P.push(cone(T, [s * 0.046, 1.455, -0.034], [s * 0.166, 1.4, -0.024], 0.03, 0.021, 0.05))
    // the clavicles, a faint ridge along the chest's top from the sternal notch to the shoulder
    P.push(cone(T, [s * 0.03, 1.388, 0.03], [s * 0.156, 1.406, -0.012], 0.012, 0.011, 0.04))
    // the muscles either side of the spine, low in the back
    P.push(cone(T, [s * 0.03, 0.98, -0.076], [s * 0.034, 1.25, -0.086], 0.026, 0.024, 0.04))
  }
  // the upper trapezius behind the neck
  P.push(ellipsoid(T, [0, 1.392, -0.052], [0.086, 0.056, 0.04], w, 0.05))
  // an older back's roundness over the shoulder blades
  if (b.round > 0) P.push(ellipsoid(T, [0, 1.3, -0.052 - 0.014 * b.round], [0.1, 0.1, 0.05], tilt(-10), 0.07))
  // the waist and the abdomen, and the belly below the navel, all one smooth front
  P.push(ellipsoid(T, [0, 1.065, -0.008 + 0.5 * b.belly], [0.15 * b.waist, 0.12, 0.078 + b.belly], w, 0.08))
  // the pelvis and the sacrum
  P.push(ellipsoid(T, [0, 0.93, -0.018], [0.146, 0.106, 0.092], w, 0.07))
  P.push(ellipsoid(T, [0, 0.952, 0.012 + 0.6 * b.belly], [0.108, 0.08, 0.056 + b.belly], w, 0.08))
  P.push(ellipsoid(T, [0, 0.95, -0.068], [0.07, 0.07, 0.036], w, 0.04))
  // (no cut for the spine's furrow: the valley between the two muscles either side of it is furrow enough)

  // the neck, leaning a little forward; the throat under the jaw, sloping down to the notch between the clavicles; and
  // the two muscles that make the neck's V in front, soft
  const N = G.neck
  P.push(cone(N, [0, 1.395, -0.032], [0, 1.55, -0.026], 0.056, 0.045, 0.02, 'add', { side: [1, 0, 0], sx: 1, sz: 0.94 }))
  // the throat, set back under the jaw so the chin stands clear of it in profile (pass 3)
  P.push(cone(N, [0, 1.47, -0.006], [0, 1.41, 0.004], 0.02, 0.021, 0.05))
  for (const s of [1, -1]) P.push(cone(N, [s * 0.044, 1.53, -0.026], [s * 0.018, 1.418, 0.012], 0.01, 0.009, 0.05))

  // the head: an egg with a chin and no face, leaning back so the chin comes forward and the skull is fuller behind,
  // as a mannequin's head is (its facing reads in profile, and in plan the egg's broad end is behind). Its height is
  // the rig's (chin at the head joint, 1.481 m; crown 1.708 m). The egg is nearly as broad as the skull, so the face
  // is one broad convex front with no keel down its middle (pass 3); its underside, from the chin back to the jaw's
  // angles, is the jaw's line, overhanging the neck a centimetre either side
  const H = G.head
  P.push(ellipsoid(H, [0, 1.588, -0.008], [0.069, 0.114, 0.092], tilt(-10), 0.02))
  // the skull's breadth at the temples and behind them, so the head narrows a little from there to the face (low enough
  // that its blend leaves the crown where the rig puts it). No separate chin: the egg's lower end, brought forward by
  // its lean, is the chin (a chin of its own blended into the egg ringed it with a hollow that read as a mouth)
  P.push(ellipsoid(H, [0, 1.612, -0.036], [0.075, 0.07, 0.07], w, 0.04))
  // the jaw's angles, under and in front of the ears: a little wider and lower than the egg there, so the jaw's line
  // turns a corner in profile before the neck
  P.push(ellipsoid(H, [0, 1.514, -0.024], [0.058, 0.03, 0.04], w, 0.035))

  for (const s of [1, -1] as const) {
    const L = s === 1 ? 'L' : 'R'
    const A = s === 1 ? G.armL : G.armR
    const sh = `shoulder${L}` as Joint
    const el = `elbow${L}` as Joint
    const wr = `wrist${L}` as Joint
    const fs = frame(rig, sh, [0, 0, 0], s)
    const fe = frame(rig, el, [0, 0, 0], s)
    const fw = frame(rig, wr, [0, 0, 0], s)
    // the shoulder: a rounded deltoid over the joint, the arm growing out of it
    P.push(ellipsoid(A, at(rig, sh, 0.01, -0.036, 0, s), [rel(0.045, 0.1), 0.08, rel(0.052, 0.1)], fs, 0.045))
    P.push(ellipsoid(A, at(rig, sh, 0, 0.004, 0, s), [0.042, 0.042, 0.046], fs, 0.04))
    // the upper arm, its front and back muscles let down to a smooth taper
    P.push(cone(A, at(rig, sh, 0, -0.03, 0, s), at(rig, sh, 0, -0.29, -0.005, s), 0.042, 0.032, 0.035))
    P.push(ellipsoid(A, at(rig, sh, 0, -0.165, 0.012, s), [rel(0.03), 0.085, rel(0.029)], fs, 0.045))
    P.push(ellipsoid(A, at(rig, sh, 0, -0.14, -0.014, s), [rel(0.034), 0.1, rel(0.031)], fs, 0.045))
    // the elbow, its point behind
    P.push(ellipsoid(A, at(rig, el, 0, 0, -0.012, s), [0.033, 0.033, 0.027], fe, 0.03))
    // the forearm: fuller near the elbow, flat and narrow at the wrist (wide front to back, the palm facing in)
    P.push(ellipsoid(A, at(rig, el, 0, -0.068, 0.004, s), [rel(0.037), 0.085, rel(0.032)], fe, 0.04))
    P.push(cone(A, at(rig, el, 0, -0.02, 0, s), at(rig, el, 0, -0.235, 0, s), 0.031, 0.019, 0.035, 'add', { side: dir(rig, el, 1, 0, 0, s), sx: 0.8, sz: 1.15 }))
    // the hand, 0.18 m: a mitten, the wrist tapering into a palm broader than it, the fingers together and curled a
    // little toward the palm (which faces -x here), the thumb its own, forward of the palm and turned toward it
    P.push(ellipsoid(A, at(rig, wr, 0, -0.008, 0, s), [0.0165, 0.02, 0.025], fw, 0.02))
    P.push(ellipsoid(A, at(rig, wr, -0.001, -0.056, 0.002, s), [0.0165, 0.05, 0.04], fw, 0.025))
    P.push(ellipsoid(A, at(rig, wr, -0.005, -0.118, 0, s), [0.0135, 0.04, 0.036], fw, 0.025))
    P.push(ellipsoid(A, at(rig, wr, -0.012, -0.152, -0.001, s), [0.012, 0.03, 0.033], frame(rig, wr, [0, 0, -20], s), 0.02))
    // the thumb's ball, and the thumb itself, apart from the fingers: joined only at its root
    P.push(ellipsoid(A, at(rig, wr, -0.01, -0.042, 0.025, s), [0.015, 0.026, 0.017], fw, 0.02))
    P.push(cone(A, at(rig, wr, -0.012, -0.038, 0.034, s), at(rig, wr, -0.024, -0.09, 0.054, s), 0.0128, 0.011, 0.007))

    const Lg = s === 1 ? G.legL : G.legR
    const hp = `hip${L}` as Joint
    const kn = `knee${L}` as Joint
    const an = `ankle${L}` as Joint
    const fh = frame(rig, hp, [0, 0, 0], s)
    const fk = frame(rig, kn, [0, 0, 0], s)
    // the seat (each leg its own, so they part at the cleft) and the hip's side
    P.push(ellipsoid(Lg, at(rig, hp, 0.01, -0.015 - 0.015 * b.seat, -0.06 + 0.008 * b.seat, s), [0.074, 0.09, 0.056 * (1 - 0.15 * b.seat)], fh, 0.035))
    P.push(ellipsoid(Lg, at(rig, hp, 0.03, -0.07, 0, s), [0.045, 0.08, 0.062], fh, 0.045))
    // the thigh, tapering into the knee: its front, the inner thigh, the back
    P.push(cone(Lg, at(rig, hp, 0, -0.04, 0.005, s), at(rig, hp, 0, -0.38, 0, s), 0.075, 0.048, 0.04))
    P.push(ellipsoid(Lg, at(rig, hp, 0.008, -0.2, 0.02, s), [rel(0.058, 0.15), 0.16, rel(0.05, 0.15)], fh, 0.045))
    P.push(ellipsoid(Lg, at(rig, hp, -0.03, -0.33, 0.018, s), [rel(0.03), 0.06, rel(0.028)], fh, 0.04))
    P.push(ellipsoid(Lg, at(rig, hp, -0.035, -0.12, 0, s), [0.045, 0.11, 0.05], fh, 0.045))
    P.push(ellipsoid(Lg, at(rig, hp, 0, -0.22, -0.026, s), [rel(0.055, 0.15), 0.15, rel(0.041, 0.15)], fh, 0.035))
    // the knee and its cap
    P.push(ellipsoid(Lg, at(rig, kn, 0, 0, -0.005, s), [0.05, 0.045, 0.045], fk, 0.035))
    P.push(ellipsoid(Lg, at(rig, kn, 0, 0.02, 0.04, s), [rel(0.027), 0.03, rel(0.016)], fk, 0.02))
    // the shin, the calf high on its back (the inner head lower), the Achilles tendon, the ankle's knobs
    P.push(cone(Lg, at(rig, kn, 0, -0.03, 0.005, s), at(rig, kn, 0, -0.4, -0.004, s), 0.042, 0.026, 0.03))
    P.push(ellipsoid(Lg, at(rig, kn, -0.016, -0.13, -0.03, s), [rel(0.037), 0.1, rel(0.039)], fk, 0.035))
    P.push(ellipsoid(Lg, at(rig, kn, 0.018, -0.11, -0.028, s), [rel(0.032), 0.085, rel(0.034)], fk, 0.035))
    P.push(cone(Lg, at(rig, kn, 0, -0.24, -0.03, s), at(rig, kn, 0, -0.385, -0.035, s), 0.021, 0.015, 0.025))
    P.push(ellipsoid(Lg, at(rig, kn, -0.02, -0.398, 0, s), [0.015, 0.015, 0.015], fk, 0.014))
    P.push(ellipsoid(Lg, at(rig, kn, 0.021, -0.41, -0.006, s), [0.014, 0.014, 0.014], fk, 0.014))
    // the foot, 0.26 m: a heel behind the ankle, narrower than the ball; a low instep; the outer edge flat on the
    // floor and the arch raised on the inside; the toes, the big toe its own; the sole cut flat on the floor (the ankle
    // joint is 0.045 of stature up)
    const sole = -0.045 * CANON.stature
    const fa = frame(rig, an, [0, 0, 0], s)
    P.push(ellipsoid(Lg, at(rig, an, 0, -0.006, -0.006, s), [0.027, 0.034, 0.029], fa, 0.03))
    P.push(ellipsoid(Lg, at(rig, an, 0, sole + 0.024, -0.03, s), [0.028, 0.03, 0.033], fa, 0.03))
    P.push(cone(Lg, at(rig, an, 0, -0.036, 0.01, s), at(rig, an, 0.005, sole + 0.019, 0.122, s), 0.026, 0.015, 0.035, 'add', { side: dir(rig, an, 1, 0, 0, s), sx: 1.35, sz: 1 }))
    P.push(ellipsoid(Lg, at(rig, an, 0.004, sole + 0.013, 0.128, s), [0.047, 0.018, 0.033], fa, 0.035))
    P.push(ellipsoid(Lg, at(rig, an, 0.022, sole + 0.009, 0.07, s), [0.016, 0.013, 0.06], fa, 0.03))
    // the toes, thinner than the ball, their line slanting back from the big toe to the little one
    P.push(ellipsoid(Lg, at(rig, an, 0.008, sole + 0.0115, 0.166, s), [0.04, 0.0115, 0.026], frame(rig, an, [0, 16, 0], s), 0.02))
    P.push(ellipsoid(Lg, at(rig, an, -0.024, sole + 0.012, 0.18, s), [0.0135, 0.012, 0.02], fa, 0.01))
    P.push(ellipsoid(Lg, at(rig, an, -0.036, sole - 0.012, 0.065, s), [0.024, 0.024, 0.055], fa, 0.016, 'sub'))
    const foot = at(rig, an, 0, sole, 0.06, s)
    P.push(halfSpace(Lg, at(rig, an, 0, sole, 0, s), dir(rig, an, 0, 1, 0, s), 0.012, [foot[0] - 0.25, foot[1] - 0.25, foot[2] - 0.3, foot[0] + 0.25, foot[1] + 0.06, foot[2] + 0.3]))
  }
  return P
}

/** the blends where the groups meet (m) */
const K_NECK = 0.05
const K_HEAD = 0.03
const K_ARM = 0.04
const K_LEG = 0.045

function makeField(rig: Rig, b: Build = BUILDS.neutral): Field {
  return {
    prims: shapes(rig, b),
    groups: GROUPS,
    combine(g) {
      let core = g[G.trunk]
      if (g[G.neck] < BIG) core = core < BIG ? smin(core, g[G.neck], K_NECK) : g[G.neck]
      if (g[G.head] < BIG) core = core < BIG ? smin(core, g[G.head], K_HEAD) : g[G.head]
      let d = core
      for (const [gi, k] of [
        [G.armL, K_ARM],
        [G.armR, K_ARM],
        [G.legL, K_LEG],
        [G.legR, K_LEG],
      ] as const) {
        const v = g[gi]
        if (v >= BIG) continue
        d = Math.min(d, core < BIG ? smin(core, v, k) : v)
      }
      return d
    },
  }
}

const FIELDS = new Map<keyof typeof BUILDS, Field>()
/** The body's distance field in the bind pose, the neutral build's or another's (shared). */
export function bodyField(build: keyof typeof BUILDS = 'neutral'): Field {
  let f = FIELDS.get(build)
  if (!f) {
    f = makeField(bindPose(), BUILDS[build])
    FIELDS.set(build, f)
  }
  return f
}

/** the builds the skin carries as morphs, in the order `buildOf` weights them */
const MORPHS = ['child', 'elderly'] as const

/** Each vertex of the neutral skin carried across onto a build's surface (Newton steps along that field's gradient from
 *  where it lies), and its normal there: the build's shape on the neutral skin's own triangles and weights, so one
 *  mesh draws every build and the skin blends them per figure (skin.ts). The builds differ from the neutral body by a
 *  centimetre or two, so each vertex moves straight across to the surface nearest it. */
function morphTo(f: Field, pos: Float32Array, near: Int32Array, lists: Int32Array[], h: number): { delta: Float32Array; normal: Float32Array } {
  // the prims near each of the neutral mesh's vertex lists, found again in this field over those vertices' bounds
  const lo = lists.map(() => [Infinity, Infinity, Infinity] as Vec3)
  const hi = lists.map(() => [-Infinity, -Infinity, -Infinity] as Vec3)
  for (let v = 0; v < near.length; v++) {
    const a = lo[near[v]]
    const b = hi[near[v]]
    for (let k = 0; k < 3; k++) {
      a[k] = Math.min(a[k], pos[v * 3 + k])
      b[k] = Math.max(b[k], pos[v * 3 + k])
    }
  }
  const margin = f.prims.reduce((m, p) => Math.max(m, p.k), 0) + 0.04
  const mine = lists.map((_, i) => (lo[i][0] <= hi[i][0] ? primsNear(f, lo[i], hi[i], margin) : new Int32Array(0)))
  const moved = Float32Array.from(pos)
  const normal = new Float32Array(pos.length)
  const probe = prober(f, h * 0.2)
  for (let v = 0; v < near.length; v++) settle(probe, mine[near[v]], moved, normal, v, 0.02, 4)
  for (let i = 0; i < moved.length; i++) moved[i] -= pos[i]
  return { delta: moved, normal }
}

// ---------------------------------------------------------------------------------------------------------------
// the weights

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** how far (m) a vertex's group softens into its neighbours' */
const TAU = 0.011
/** the share of the buttock's weight the pelvis keeps (the rest the hip's) */
const BUTTOCK = 0.6

interface Chain {
  s: THREE.Vector3
  e: THREE.Vector3
  w: THREE.Vector3
  u1: THREE.Vector3
  mid: THREE.Vector3
  u2: THREE.Vector3
}

function chain(rig: Rig, a: Joint, b: Joint, c: Joint, d?: Joint): Chain {
  const s = rig.j[a].getWorldPosition(new THREE.Vector3())
  const e = rig.j[b].getWorldPosition(new THREE.Vector3())
  const w = rig.j[c].getWorldPosition(new THREE.Vector3())
  const u1 = e.clone().sub(s).normalize()
  const u2 = w.clone().sub(e).normalize()
  const mid = u1.clone().add(u2).normalize()
  void d
  return { s, e, w, u1, mid, u2 }
}

/** Each vertex's joints and weights (dense, BONES a vertex), from where it lies in the bind pose. */
function weights(f: Field, rig: Rig, pos: Float32Array, near: Int32Array, lists: Int32Array[]): Float32Array {
  const n = pos.length / 3
  const out = new Float32Array(n * BONES)
  const g = new Float64Array(f.groups)
  const waist = rig.j.pelvis.getWorldPosition(new THREE.Vector3()).y
  const headY = rig.j.head.getWorldPosition(new THREE.Vector3()).y
  const arms = { L: chain(rig, 'shoulderL', 'elbowL', 'wristL'), R: chain(rig, 'shoulderR', 'elbowR', 'wristR') }
  const legs = { L: chain(rig, 'hipL', 'kneeL', 'ankleL'), R: chain(rig, 'hipR', 'kneeR', 'ankleR') }
  const p = new THREE.Vector3()
  const t = new THREE.Vector3()
  const add = (v: number, j: Joint, k: number) => {
    if (k > 0) out[v * BONES + BONE[j]] += k
  }
  const LIMBS = [G.armL, G.armR, G.legL, G.legR]
  // the groups a vertex may take its joints from: the trunk's three, and its nearest limb
  const cand = [G.trunk, G.neck, G.head, -1]
  const soft = [0, 0, 0, 0]
  for (let v = 0; v < n; v++) {
    p.set(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2])
    groupValues(f, lists[near[v]], p.x, p.y, p.z, g)
    // the limb it is nearest, if any: arms and legs never share a vertex
    let limb = -1
    for (const gi of LIMBS) if (g[gi] < BIG && (limb < 0 || g[gi] < g[limb])) limb = gi
    cand[3] = limb
    let lo = BIG
    for (const gi of cand) if (gi >= 0 && g[gi] < lo) lo = g[gi]
    let sum = 0
    for (let c = 0; c < 4; c++) {
      const gi = cand[c]
      soft[c] = gi >= 0 && g[gi] < BIG ? Math.exp(-(g[gi] - lo) / TAU) : 0
      sum += soft[c]
    }
    for (let c = 0; c < 4; c++) {
      const gi = cand[c]
      const k = soft[c] / sum
      if (k < 1e-4) continue
      if (gi === G.trunk) {
        // the waist: the pelvis below, the chest above
        const up = smoothstep(waist - 0.06, waist + 0.1, p.y)
        add(v, 'pelvis', k * (1 - up))
        add(v, 'spine', k * up)
      } else if (gi === G.neck) {
        const base = 1 - smoothstep(1.4, 1.45, p.y)
        const top = smoothstep(headY - 0.012, headY + 0.03, p.y)
        add(v, 'spine', k * base)
        add(v, 'head', k * (1 - base) * top)
        add(v, 'neck', k * (1 - base) * (1 - top))
      } else if (gi === G.head) {
        add(v, 'head', k)
      } else {
        const arm = gi === G.armL || gi === G.armR
        const side = gi === G.armL || gi === G.legL ? 'L' : 'R'
        const c = arm ? arms[side] : legs[side]
        // the root joint's blend into the trunk, then the middle joint's and the end joint's along the limb
        const ts = t.copy(p).sub(c.s).dot(c.u1)
        let root = arm ? 1 - smoothstep(-0.085, 0.02, ts) : 1 - smoothstep(-0.12, 0.05, ts)
        if (!arm) {
          // the buttock goes with the pelvis as much as with the thigh, so seated it rests on the seat, not through it
          const behind = smoothstep(0.03, 0.08, c.s.z - p.z)
          root = Math.max(root, BUTTOCK * behind * (1 - smoothstep(0.1, 0.2, ts)))
        }
        const te = t.copy(p).sub(c.e).dot(c.mid)
        const mid = arm ? smoothstep(-0.035, 0.035, te) : smoothstep(-0.045, 0.04, te)
        const tw = t.copy(p).sub(c.w).dot(c.u2)
        const end = arm ? smoothstep(-0.022, 0.022, tw) : smoothstep(-0.03, 0.012, tw)
        const [j0, j1, j2, j3] = arm
          ? (['spine', `shoulder${side}`, `elbow${side}`, `wrist${side}`] as Joint[])
          : (['pelvis', `hip${side}`, `knee${side}`, `ankle${side}`] as Joint[])
        add(v, j0, k * root)
        add(v, j1, k * (1 - root) * (1 - mid))
        add(v, j2, k * (1 - root) * mid * (1 - end))
        add(v, j3, k * (1 - root) * mid * end)
      }
    }
  }
  return out
}

/** Soften the weights over the mesh: each vertex toward its neighbours' mean, `passes` times. */
function smoothWeights(w: Float32Array, index: Uint32Array, n: number, passes: number): void {
  const nb: number[][] = Array.from({ length: n }, () => [])
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i]
    const b = index[i + 1]
    const c = index[i + 2]
    nb[a].push(b, c)
    nb[b].push(a, c)
    nb[c].push(a, b)
  }
  const tmp = new Float32Array(w.length)
  for (let p = 0; p < passes; p++) {
    for (let v = 0; v < n; v++) {
      const list = nb[v]
      for (let b = 0; b < BONES; b++) {
        let s = 0
        for (const u of list) s += w[u * BONES + b]
        tmp[v * BONES + b] = list.length ? 0.5 * w[v * BONES + b] + (0.5 * s) / list.length : w[v * BONES + b]
      }
    }
    w.set(tmp)
  }
}

/** Whether the human body wears the classic body's dark visor (docs/v2/mannequin-body.md decision 4). Without it the
 *  head's own shape (the brow, the jaw and chin forward, the skull fuller behind) and the feet carry the facing, and
 *  the glow still lights a band across the brow while a figure perceives. */
export const FACING_VISOR = false

// ---------------------------------------------------------------------------------------------------------------
// the mesh

/** m: the grid the body is found on at a detail level (1 for close-ups, less for crowds), and how much the field is
 *  swollen first so thin parts survive a coarse grid */
export function gridFor(detail: number): { h: number; swell: number } {
  const h = Math.min(0.034, 0.0086 / Math.max(0.05, detail))
  return { h, swell: h > 0.016 ? 0.22 * h : 0 }
}

/** the skin's morph attributes, the builds' in MORPHS order: each vertex's move onto that build, and its normal there */
export const MORPH_ATTRIBUTES = [
  ['keMorphA', 'keNormalA'],
  ['keMorphB', 'keNormalB'],
] as const

export interface HumanBody {
  /** the skin: position, normal, keBone (4 joints), keWeight (4 weights), in the bind pose, and the builds' morphs
   *  (MORPH_ATTRIBUTES) */
  body: THREE.BufferGeometry
  /** a thin band across the brow, lit when the figure perceives: in the head joint's frame, as the classic glow */
  glow: THREE.BufferGeometry
  /** the same band in the porcelain's place, for a visor (decision 4: not drawn by default) */
  visor: THREE.BufferGeometry
  /** each joint's bind-pose world matrix, inverted */
  inverseBind: THREE.Matrix4[]
}

/** The human body at `detail` (1 for close-ups, CROWD_DETAIL for crowds). Takes a fraction of a second; cached. */
export function buildHuman(detail = 1): HumanBody {
  const rig = bindPose()
  const f = bodyField()
  const { h, swell } = gridFor(detail)
  // the box the bind pose fits in with a cell to spare on every side (the fingertips reach 0.69 m out), so the surface
  // closes everywhere
  const mesh = polygonise(f, [-0.76, -0.05, -0.22], [0.76, 1.76, 0.28], h, swell)
  const n = mesh.positions.length / 3
  const dense = weights(f, rig, mesh.positions, mesh.near, mesh.lists)
  smoothWeights(dense, mesh.index, n, 2)
  // the four strongest joints a vertex, summing to one
  const bones = new Uint8Array(n * 4)
  const ws = new Uint8Array(n * 4)
  const order: number[] = []
  for (let v = 0; v < n; v++) {
    order.length = 0
    for (let b = 0; b < BONES; b++) order.push(b)
    order.sort((a, b) => dense[v * BONES + b] - dense[v * BONES + a])
    let s = 0
    for (let i = 0; i < 4; i++) s += dense[v * BONES + order[i]]
    // in bytes, the last taking what the first three leave, so they sum to 255 exactly
    let left = 255
    for (let i = 0; i < 4; i++) {
      const k = i < 3 ? Math.min(left, Math.round((255 * dense[v * BONES + order[i]]) / (s || 1))) : left
      bones[v * 4 + i] = order[i]
      ws[v * 4 + i] = k
      left -= k
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3))
  g.setAttribute('keBone', new THREE.BufferAttribute(bones, 4))
  g.setAttribute('keWeight', new THREE.BufferAttribute(ws, 4, true))
  MORPHS.forEach((build, i) => {
    const m = morphTo(bodyField(build), mesh.positions, mesh.near, mesh.lists, h)
    g.setAttribute(MORPH_ATTRIBUTES[i][0], new THREE.BufferAttribute(m.delta, 3))
    g.setAttribute(MORPH_ATTRIBUTES[i][1], new THREE.BufferAttribute(m.normal, 3))
  })
  g.setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(mesh.index) : mesh.index, 1))
  g.computeBoundingSphere()
  const inverseBind = JOINTS.map((j) => rig.j[j].matrixWorld.clone().invert())
  return { body: g, glow: browBand(f, rig, detail, 0.0022), visor: browBand(f, rig, detail, 0.0012), inverseBind }
}

const CACHE = new Map<number, HumanBody>()
/** The human body at `detail`, built once and shared by every crowd on the page: by a worker beforehand
 *  (`prepareHuman`; a scene waits for it with `humanReady`), here only if it was not (the tests, a worker that
 *  failed). Built here it holds the page for a few hundred ms. */
export function humanAt(detail: number): HumanBody {
  let b = CACHE.get(detail)
  if (!b) {
    b = buildHuman(detail)
    CACHE.set(detail, b)
  }
  return b
}

/** A human body as plain arrays, to pass from a worker (transferable). */
export interface PackedHuman {
  detail: number
  body: { position: Float32Array; normal: Float32Array; bone: Uint8Array; weight: Uint8Array; index: Uint16Array | Uint32Array }
  /** the morph attributes by name (MORPH_ATTRIBUTES) */
  morphs: Record<string, Float32Array>
  glow: { position: Float32Array; normal: Float32Array; index: Uint16Array | Uint32Array }
  visor: { position: Float32Array; normal: Float32Array; index: Uint16Array | Uint32Array }
  inverseBind: Float32Array
}

const arr = <T>(g: THREE.BufferGeometry, name: string) => g.getAttribute(name).array as T
const plain = (g: THREE.BufferGeometry) => ({
  position: arr<Float32Array>(g, 'position'),
  normal: arr<Float32Array>(g, 'normal'),
  index: g.index!.array as Uint16Array | Uint32Array,
})

export function packHuman(detail: number, h: HumanBody): { packed: PackedHuman; transfer: ArrayBuffer[] } {
  const inverseBind = new Float32Array(BONES * 16)
  h.inverseBind.forEach((m, i) => m.toArray(inverseBind, i * 16))
  const packed: PackedHuman = {
    detail,
    body: { ...plain(h.body), bone: arr<Uint8Array>(h.body, 'keBone'), weight: arr<Uint8Array>(h.body, 'keWeight') },
    morphs: Object.fromEntries(MORPH_ATTRIBUTES.flat().map((name) => [name, arr<Float32Array>(h.body, name)])),
    glow: plain(h.glow),
    visor: plain(h.visor),
    inverseBind,
  }
  const transfer = [
    ...Object.values(packed.body),
    ...Object.values(packed.morphs),
    ...Object.values(packed.glow),
    ...Object.values(packed.visor),
    inverseBind,
  ].map((a) => a.buffer as ArrayBuffer)
  return { packed, transfer }
}

export function unpackHuman(p: PackedHuman): HumanBody {
  const geom = (a: { position: Float32Array; normal: Float32Array; index: Uint16Array | Uint32Array }) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(a.position, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(a.normal, 3))
    g.setIndex(new THREE.BufferAttribute(a.index, 1))
    g.computeBoundingSphere()
    return g
  }
  const body = geom(p.body)
  body.setAttribute('keBone', new THREE.BufferAttribute(p.body.bone, 4))
  body.setAttribute('keWeight', new THREE.BufferAttribute(p.body.weight, 4, true))
  for (const name of MORPH_ATTRIBUTES.flat()) body.setAttribute(name, new THREE.BufferAttribute(p.morphs[name], 3))
  const inverseBind = JOINTS.map((_, i) => new THREE.Matrix4().fromArray(p.inverseBind, i * 16))
  return { body, glow: geom(p.glow), visor: geom(p.visor), inverseBind }
}

/** the levels a worker is building, each settled once it is in CACHE */
const COMING = new Map<number, { ready: Promise<void>; settle: () => void }>()

/** a turn of the page's event loop, so a body built here after another is a task of its own */
const turn = () => new Promise<void>((done) => setTimeout(done, 0))

/** Build the human body at these detail levels in a worker, in this order, off the page's frames, so the scenes
 *  that draw it find it ready instead of building it as they are made (a few hundred ms each). Levels already built
 *  or coming are skipped; without workers (the tests) it does nothing. If the worker fails, the levels it had not
 *  delivered are built here, one a task. */
export function prepareHuman(details: number[]): void {
  const todo = details.filter((d) => !CACHE.has(d) && !COMING.has(d))
  if (!todo.length || typeof Worker === 'undefined') return
  let worker: Worker
  try {
    worker = new Worker(new URL('./anatomyWorker.ts', import.meta.url), { type: 'module' })
  } catch {
    return
  }
  for (const d of todo) {
    let settle = () => {}
    const ready = new Promise<void>((done) => (settle = done))
    COMING.set(d, { ready, settle })
  }
  const deliver = (d: number, body: () => HumanBody) => {
    if (!CACHE.has(d)) CACHE.set(d, body())
    COMING.get(d)?.settle()
    COMING.delete(d)
  }
  let left = todo.length
  worker.onmessage = (e: MessageEvent<PackedHuman>) => {
    deliver(e.data.detail, () => unpackHuman(e.data))
    // all built: the worker goes (the page keeps the bodies)
    if (--left === 0) worker.terminate()
  }
  worker.onerror = worker.onmessageerror = async () => {
    worker.terminate()
    for (const d of todo) {
      if (!COMING.has(d)) continue
      await turn()
      deliver(d, () => humanAt(d))
    }
  }
  worker.postMessage(todo)
}

/** Resolves once the human body is built at every one of these detail levels: a scene waits for it before it is
 *  made, so it never builds the body itself in the middle of the page's frames. A level no worker is building is asked
 *  of one; without workers it is built here, one a task. */
export async function humanReady(details: number[]): Promise<void> {
  prepareHuman(details)
  for (const d of details) {
    if (CACHE.has(d)) continue
    const coming = COMING.get(d)
    if (coming) await coming.ready
    else {
      await turn()
      humanAt(d)
    }
  }
}

/** A thin band across the front of the head at the brow (the eyes' height, rig.ts `eyeWorld`), lying `out` m off the
 *  skin, in the head joint's frame. */
function browBand(f: Field, rig: Rig, detail: number, out: number): THREE.BufferGeometry {
  const head = rig.j.head
  const headH = rig.body.stature * rig.body.head
  const inv = head.matrixWorld.clone().invert()
  const g = new Float64Array(f.groups)
  const all = Int32Array.from(f.prims.map((_, i) => i).sort((a, b) => (f.prims[a].op === f.prims[b].op ? a - b : f.prims[a].op === 'add' ? -1 : 1)))
  const value = (x: number, y: number, z: number) => f.combine(groupValues(f, all, x, y, z, g))
  const rows = Math.max(3, Math.round(6 * detail))
  const cols = Math.max(12, Math.round(40 * detail))
  const span = Math.PI * 0.62
  const pos: number[] = []
  const o = new THREE.Vector3()
  const p = new THREE.Vector3()
  for (let i = 0; i <= rows; i++) {
    // the band's height in the head's frame: 0.55 to 0.62 of the head, the eyes at 0.6
    const y = headH * (0.555 + 0.06 * (i / rows))
    const edge = Math.sin((Math.PI * i) / rows) ** 0.35
    for (let jj = 0; jj <= cols; jj++) {
      const phi = -span / 2 + (jj / cols) * span
      // the sides sweep down toward the ears, as glasses do
      const yy = y - 0.012 * (1 - Math.cos(phi))
      o.set(0, yy, -0.015).applyMatrix4(head.matrixWorld)
      const d = new THREE.Vector3(Math.sin(phi), 0, Math.cos(phi)).transformDirection(head.matrixWorld)
      // bisect for the skin along the ray
      let a = 0
      let b = 0.16
      for (let it = 0; it < 28; it++) {
        const m = (a + b) / 2
        p.copy(d).multiplyScalar(m).add(o)
        if (value(p.x, p.y, p.z) < 0) a = m
        else b = m
      }
      const r = (a + b) / 2 + out * edge * Math.sin(Math.PI * (jj / cols)) ** 0.3
      p.copy(d).multiplyScalar(r).add(o).applyMatrix4(inv)
      pos.push(p.x, p.y, p.z)
    }
  }
  const idx: number[] = []
  const row = cols + 1
  for (let i = 0; i < rows; i++) {
    for (let jj = 0; jj < cols; jj++) {
      const a = i * row + jj
      idx.push(a, a + 1, a + row, a + row + 1, a + row, a + 1)
    }
  }
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geom.setIndex(idx)
  geom.computeVertexNormals()
  return geom
}

/** Triangles in the human body at `detail` (the skin, and the glow band shown while perceiving). */
export function humanTriangles(b: HumanBody): number {
  return b.body.index!.count / 3
}

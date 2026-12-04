import * as THREE from 'three'
import { mainAngle, type Plan } from '../data'
import type { BodyType } from '../three/body'
import { blankPose, evalPose, type PoseQ } from '../three/poses'
import type { Rig } from '../three/rig'

/** The Render window's household: v1's live-demo flat and the five people its brief names, where the demo's author
 *  placed them (web/src/demo/script.ts HOUSEHOLD_AT, ADR 0119), each posed as v1's brief reader posed it (ADR 0117), and
 *  the render v1's Render stage made of each (ADR 0140, 0143), found by its cache key. Exported once by
 *  scripts/export_household.py (public/data/household.json). Plan metres, y up (north). */

/** v1's participant types (web/src/userTypes.ts) */
export type V1Type = 'adult' | 'teenager' | 'child' | 'elderly'
/** the poses v1's brief reader deals (web/src/brief.ts) */
export type V1Pose = 'stand' | 'walk' | 'reach' | 'read' | 'crouch' | 'talk'
export type V1Joint =
  | 'pelvis'
  | 'torso'
  | 'neck'
  | 'head'
  | 'l_arm'
  | 'r_arm'
  | 'l_elbow'
  | 'r_elbow'
  | 'l_wrist'
  | 'r_wrist'
  | 'l_leg'
  | 'r_leg'
  | 'l_knee'
  | 'r_knee'
  | 'l_ankle'
  | 'r_ankle'
export type Xyz = [number, number, number]

export interface Member {
  /** the demo's seed row, the brief's order */
  row: number
  /** the brief's phrase v1 read the person from */
  phrase: string
  type: V1Type
  pose: V1Pose
  /** the figure's own appearance note for its render, in the demo author's words (ADR 0143); '' none */
  note: string
  /** m, standing height (v1's type's) */
  height: number
  x: number
  y: number
  /** rad, counter-clockwise from +x: the way the figure faces */
  heading: number
  /** the render's cache key: public/renders/<render>.png */
  render: string
  /** m: half the render's square, the body at its centre, its front up the image (v1's plan figure, planView.ts) */
  half: number
  /** v1's posed mannequin's joints, m, in its own frame: feet on y = 0, facing +z, its left +x (l_arm and l_leg are
   *  the shoulder and the hip) */
  joints: Record<V1Joint, Xyz>
  /** its line of sight, the same frame (web/src/mannequin/head.ts eyesOf) */
  gaze: Xyz
  /** the site's mannequin laid closer on this person's render (none: as v1 posed it) */
  adjust?: Adjust
  /** what v1's render cache keyed the render by (backend render/cache.py `cache_key`) */
  keyed: {
    type: V1Type
    aid: boolean
    height: number
    style: string
    model: string
    prompt: string
    note: string
    /** mannequin.js's posture record's data; null: the default posture */
    posture: unknown[] | null
  }
}

/** A member's small corrections, so the site's mannequin lies on the render v1 made of it (written by
 *  scripts/export_household.py, which says why for each). v1's render is v1's mannequin redrawn by an image model and
 *  registered onto the mannequin's box, so the person in it stands, leans and holds its hands a little differently from
 *  the joints v1 posed; each correction is measured on the render (the two silhouettes from above) and kept modest. */
export interface Adjust {
  /** m, in the figure's own frame (x its left, z its front): the body moved on its spot */
  at?: [number, number]
  /** degrees, toward its left: the body turned on its spot */
  turn?: number
  /** the body drawn this much of its size on the tile (from 0.95 to 1) */
  scale?: number
  /** degrees: the chest bent further forward, and twisted to its left, than v1's */
  chest?: [number, number]
  /** degrees: the head nodded further down, and turned to its left, than v1's line of sight */
  head?: [number, number]
  /** m, the figure's frame: where each hand reaches, moved from v1's wrist */
  wristL?: Xyz
  wristR?: Xyz
  /** degrees: each elbow swung out from the body about the line from its shoulder to its wrist */
  elbowL?: number
  elbowR?: number
  /** degrees: each hand bent at the wrist from the site's rest, as a pose's `end` bends it (three/poses.ts): + folds it
   *  toward the side its elbow folds to. A raised hand held up, as the renders draw it, rather than straight on */
  handL?: number
  handR?: number
  /** the reason, in words */
  why?: string
}

export interface Household {
  source: string
  plan_id: string
  plan: Plan
  brief: string
  style: string
  people: Member[]
  /** renders in the cache made for a member before its note was set: kept there, not shown */
  earlier: { row: number; render: string; why: string }[]
}

let loaded: Promise<Household> | null = null
export const loadHousehold = () => (loaded ??= fetch('/data/household.json').then((r) => r.json() as Promise<Household>))

/** v1's participant types as the site's bodies (three/body.ts: the same statures and widths) */
export const BODY_OF: Record<V1Type, BodyType> = { adult: 'adult', teenager: 'teen', child: 'child', elderly: 'elderly' }

// ---------------------------------------------------------------------------------------------------------------
// the site's mannequin in v1's pose

const Y = new THREE.Vector3(0, 1, 0)
const DEG = Math.PI / 180
const AHEAD = new THREE.Vector3(0, 0, 1)
const BEHIND = new THREE.Vector3(0, 0, -1)
const xyz = (v: Xyz) => new THREE.Vector3(v[0], v[1], v[2])
const fromBasis = (x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3) =>
  new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
const rotX = (a: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a)
/** `parent`'s inverse times `world`: a joint's own turn under its parent */
const under = (parent: THREE.Quaternion, world: THREE.Quaternion) => parent.clone().invert().multiply(world)

/** A limb's first joint as a frame, the bone along its -y to `d1`, and the bend of the joint below (by `a`) toward
 *  `d2`: the elbow folds the forearm toward the joint's +z (bend: +1), the knee the shin toward its -z (-1). A limb held
 *  straight bends toward `rest`, as a resting one does. */
function limb(d1: THREE.Vector3, d2: THREE.Vector3, bend: 1 | -1, rest: THREE.Vector3) {
  const y = d1.clone().negate()
  const a = Math.acos(THREE.MathUtils.clamp(d1.dot(d2), -1, 1))
  let perp = d2.clone().addScaledVector(d1, -d1.dot(d2))
  if (perp.length() < 0.03) perp = rest.clone().addScaledVector(d1, -d1.dot(rest))
  const z = perp.normalize().multiplyScalar(bend)
  const x = new THREE.Vector3().crossVectors(y, z)
  return { q: fromBasis(x, y, z), a }
}

/** Where a member's body stands on its spot: in the figure's own frame (x its left, z its front, as v1's joints are),
 *  moved by `x`, `z` (m), turned `turn` (rad, toward its left) and drawn at `scale` of its size, about the spot. */
export interface Stand {
  x: number
  z: number
  turn: number
  scale: number
}

/** `m`'s stand: its hips over v1's (v1's mannequin stands a little behind its spot, 2.5 cm for an adult; the site's
 *  stands on it), then its own adjustment to its render (`m.adjust`). */
export function standOf(m: Member): Stand {
  const a = m.adjust ?? {}
  const at = a.at ?? [0, 0]
  return {
    x: (m.joints.l_leg[0] + m.joints.r_leg[0]) / 2 + at[0],
    z: (m.joints.l_leg[2] + m.joints.r_leg[2]) / 2 + at[1],
    turn: (a.turn ?? 0) * DEG,
    scale: a.scale ?? 1,
  }
}

/** A point of the posed rig (its own frame) where the stand puts it, in the figure's frame on its spot. */
export function placed(st: Stand, p: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  const c = Math.cos(st.turn)
  const s = Math.sin(st.turn)
  const x = p.x * st.scale
  const z = p.z * st.scale
  return out.set(x * c + z * s + st.x, p.y * st.scale, -x * s + z * c + st.z)
}

/** The rig's point that `placed` puts at `q`. */
export function unplaced(st: Stand, q: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  const c = Math.cos(st.turn)
  const s = Math.sin(st.turn)
  const x = q.x - st.x
  const z = q.z - st.z
  return out.set((x * c - z * s) / st.scale, q.y / st.scale, (x * s + z * c) / st.scale)
}

/** of stature: how much nearer the body's middle than v1's wrists the hands are aimed. Every one of v1's five renders
 *  draws the hands nearer the middle than v1's mannequin held them (by 1 to 3 cm, measured on each render's silhouette
 *  against the mannequin's), so the general rule takes 1% of stature (1.7 cm for an adult). */
export const HANDS_IN = 0.01
/** how much the elbow being near v1's counts against the wrist being on v1's, when an arm cannot have both */
const ELBOW_WEIGHT = 0.25

/** The site's mannequin (`rig`) posed as v1 posed `m`'s (web/src/mannequin/poses.ts), written into `out`. v1's pose is
 *  its own joint angles on its own figure (mannequin.js), and the site's figure is built otherwise (broader shoulders,
 *  arms a fifth shorter, a longer hand), so the pose is retargeted as it is from one skeleton to another:
 *
 *  - the chest stands along v1's waist-to-neck line with its shoulders along v1's, the head looks along v1's line of
 *    sight, and each leg lays its two bones along v1's (the knee bending in the plane v1's does), the feet flat along
 *    the leg's facing; then the body is lowered (or raised) until its lower foot stands on the floor, as v1 lowers a
 *    crouch;
 *  - each arm reaches for v1's wrist (a little nearer the middle, HANDS_IN) where the body finally stands
 *    (`standOf`): its upper arm is turned to put the wrist there and the elbow near v1's, its forearm laid on the
 *    wrist, so a short arm reaches as far as it can toward v1's hand rather than falling short along v1's directions;
 *    the hands keep the site's rest;
 *  - the member's `adjust` bends and twists the chest, nods and turns the head, moves where a hand reaches, swings an
 *    elbow out and bends a hand at the wrist, by the few degrees and centimetres that lay the figure on its render. */
export function poseAs(m: Member, rig: Rig, out: PoseQ = blankPose()): PoseQ {
  evalPose({}, rig, out)
  const q = out.q
  const a = m.adjust ?? {}
  const st = standOf(m)
  const J = (k: V1Joint) => xyz(m.joints[k])
  const pelvisW = q.pelvis.clone()

  // the chest, then bent and twisted by the adjustment
  const up = J('neck').sub(J('torso')).normalize()
  const across = J('l_arm').sub(J('r_arm'))
  const x = across.addScaledVector(up, -across.dot(up)).normalize()
  const spineW = fromBasis(x, up, new THREE.Vector3().crossVectors(x, up))
  const [bend = 0, twist = 0] = a.chest ?? []
  if (bend || twist) spineW.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(bend * DEG, twist * DEG, 0, 'YXZ')))
  q.spine.copy(under(pelvisW, spineW))

  // the head, along the line of sight (nodded down and turned left by the adjustment)
  q.neck.identity()
  const gz = xyz(m.gaze).normalize()
  const [nod = 0, look = 0] = a.head ?? []
  if (nod || look) gz.applyAxisAngle(new THREE.Vector3().crossVectors(Y, gz).normalize(), nod * DEG).applyAxisAngle(Y, look * DEG)
  const hx = new THREE.Vector3().crossVectors(Y, gz).normalize()
  const headW = fromBasis(hx, new THREE.Vector3().crossVectors(gz, hx), gz)
  q.head.copy(under(spineW, headW))

  // the legs, from the pelvis, and the feet flat
  const ankleY: number[] = []
  for (const [s, side] of [
    ['L', 'l'],
    ['R', 'r'],
  ] as const) {
    const d1 = J(`${side}_knee`).sub(J(`${side}_leg`)).normalize()
    const d2 = J(`${side}_ankle`).sub(J(`${side}_knee`)).normalize()
    const leg = limb(d1, d2, -1, BEHIND)
    q[`hip${s}`].copy(under(pelvisW, leg.q))
    const knee = rotX(leg.a)
    q[`knee${s}`].copy(knee)
    const shinW = leg.q.clone().multiply(knee)
    // the knee's hinge, level: the foot points the way the knee faces
    const hinge = new THREE.Vector3(1, 0, 0).applyQuaternion(leg.q).setY(0)
    if (hinge.lengthSq() < 1e-6) hinge.set(1, 0, 0)
    hinge.normalize()
    const footW = fromBasis(hinge, Y, new THREE.Vector3().crossVectors(hinge, Y))
    q[`ankle${s}`].copy(under(shinW, footW))
    // where the ankle comes to, the pelvis where it stood
    const hip = rig.j[`hip${s}`].position.clone().applyQuaternion(pelvisW)
    const thigh = rig.j[`knee${s}`].position.clone().applyQuaternion(leg.q)
    const shin = rig.j[`ankle${s}`].position.clone().applyQuaternion(shinW)
    ankleY.push(out.pelvisY + hip.y + thigh.y + shin.y)
  }
  out.pelvisY -= Math.min(...ankleY) - rig.ankleY

  // the arms, from the chest, each reaching for v1's wrist where the body stands
  const spineAt = rig.j.spine.position.clone().applyQuaternion(pelvisW).add(new THREE.Vector3(0, out.pelvisY, 0))
  for (const [s, side, sign] of [
    ['L', 'l', 1],
    ['R', 'r', -1],
  ] as const) {
    const S = rig.j[`shoulder${s}`].position.clone().applyQuaternion(spineW).add(spineAt)
    const reach = J(`${side}_wrist`).add(xyz(a[`wrist${s}`] ?? [0, 0, 0]))
    reach.x -= sign * HANDS_IN * m.height
    const W1 = unplaced(st, reach)
    const E1 = unplaced(st, J(`${side}_elbow`))
    const u = reachFor(S, W1, E1, rig.dims.upperArm, rig.dims.forearm, J(`${side}_elbow`).sub(J(`${side}_arm`)).normalize())
    let E = S.clone().addScaledVector(u, rig.dims.upperArm)
    const W = E.clone().addScaledVector(W1.clone().sub(E).normalize(), rig.dims.forearm)
    const swing = a[`elbow${s}`] ?? 0
    if (swing) {
      // out from the body: for an arm held ahead with its elbow down, the left elbow toward +x, the right toward -x
      const axis = W.clone().sub(S).normalize()
      E = S.clone().add(E.clone().sub(S).applyAxisAngle(axis, sign * swing * DEG * (axis.z >= 0 ? 1 : -1)))
    }
    const arm = limb(E.clone().sub(S).normalize(), W.clone().sub(E).normalize(), 1, AHEAD)
    q[`shoulder${s}`].copy(under(spineW, arm.q))
    q[`elbow${s}`].copy(rotX(-arm.a))
    // the hand from its rest, bent at the wrist as a pose's `end` bends it
    const hand = a[`hand${s}`] ?? 0
    if (hand) q[`wrist${s}`].multiply(rotX(-hand * DEG))
  }
  return out
}

/** The upper arm's direction (from shoulder `S`, `a` long, its forearm `b`) that puts the wrist on `W1` and the elbow
 *  nearest `E1` (by ELBOW_WEIGHT), the forearm laid straight at `W1`: a pattern search on the sphere from `from` (v1's
 *  upper arm's direction), the step halved when no move helps. An arm that can reach `W1` lands on it with its elbow in
 *  v1's plane; one that cannot points as near it as it can. */
function reachFor(S: THREE.Vector3, W1: THREE.Vector3, E1: THREE.Vector3, a: number, b: number, from: THREE.Vector3): THREE.Vector3 {
  const E = new THREE.Vector3()
  const f = new THREE.Vector3()
  const cost = (u: THREE.Vector3) => {
    E.copy(S).addScaledVector(u, a)
    f.copy(W1).sub(E).normalize()
    const w = E.clone().addScaledVector(f, b)
    return w.distanceToSquared(W1) + ELBOW_WEIGHT * E.distanceToSquared(E1)
  }
  let u = from.clone()
  let c = cost(u)
  const t1 = new THREE.Vector3()
  const t2 = new THREE.Vector3()
  const v = new THREE.Vector3()
  for (let step = 0.4; step > 1e-4; ) {
    t1.set(Math.abs(u.x) > 0.9 ? 0 : 1, Math.abs(u.x) > 0.9 ? 1 : 0, 0)
    t1.addScaledVector(u, -u.dot(t1)).normalize()
    t2.crossVectors(u, t1)
    let moved = false
    for (const [p, k] of [
      [t1, step],
      [t1, -step],
      [t2, step],
      [t2, -step],
    ] as const) {
      v.copy(u).addScaledVector(p, k).normalize()
      const cv = cost(v)
      if (cv < c - 1e-12) {
        u = v.clone()
        c = cv
        moved = true
      }
    }
    if (!moved) step /= 2
  }
  return u
}

// ---------------------------------------------------------------------------------------------------------------
// the frame

/** m: room left round the household's squares (each square already has room round its body) */
export const MARGIN = 0.4

export interface View {
  /** rad, counter-clockwise from +x: the plan direction that points up the picture */
  up: number
  /** plan m: the picture's centre */
  cx: number
  cy: number
  /** m: half the picture's width and height */
  halfW: number
  halfH: number
}

/** A member's render square's corners (plan m). */
export function squareOf(m: Member): [number, number][] {
  const c = Math.cos(m.heading)
  const s = Math.sin(m.heading)
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([u, v]) => [m.x + m.half * (v * c + u * s), m.y + m.half * (v * s - u * c)])
}

/** The picture for a window `aspect` (width / height) wide: the flat turned square to it (its walls' main direction a
 *  quarter turn from up), whichever quarter turn shows the household's squares (and MARGIN round them) largest, north
 *  the nearer up of two that tie; them in its middle. */
export function viewOf(h: Household, aspect: number, margin = MARGIN): View {
  const theta = mainAngle(h.plan.walls)
  const pts = h.people.flatMap(squareOf)
  let best: (View & { need: number; north: number }) | null = null
  for (let k = 0; k < 4; k++) {
    const up = theta + (k * Math.PI) / 2
    const ux = Math.cos(up)
    const uy = Math.sin(up)
    // the picture's right is its up turned a quarter clockwise
    const across = pts.map(([x, y]) => x * uy - y * ux)
    const along = pts.map(([x, y]) => x * ux + y * uy)
    const [a0, a1] = [Math.min(...across) - margin, Math.max(...across) + margin]
    const [b0, b1] = [Math.min(...along) - margin, Math.max(...along) + margin]
    const need = Math.max(b1 - b0, (a1 - a0) / aspect)
    const north = Math.sin(up)
    const am = (a0 + a1) / 2
    const bm = (b0 + b1) / 2
    if (best && (need > best.need + 1e-6 || (need > best.need - 1e-6 && north <= best.north))) continue
    best = { up, cx: am * uy + bm * ux, cy: -am * ux + bm * uy, halfH: need / 2, halfW: (need / 2) * aspect, need, north }
  }
  const { up, cx, cy, halfW, halfH } = best!
  return { up, cx, cy, halfW, halfH }
}

/** m: room left round the flat's walls when the whole of it is shown */
export const WHOLE_MARGIN = 0.6

/** The whole flat for a window `aspect` wide, turned as `near` is (the household's frame, viewOf), so the picture can
 *  close in on the household without turning: every wall point inside it, with WHOLE_MARGIN round them. */
export function wholeOf(h: Household, aspect: number, near: View, margin = WHOLE_MARGIN): View {
  const ux = Math.cos(near.up)
  const uy = Math.sin(near.up)
  const pts = h.plan.walls.flatMap((p) => p.flat())
  const across = pts.map(([x, y]) => x * uy - y * ux)
  const along = pts.map(([x, y]) => x * ux + y * uy)
  const [a0, a1] = [Math.min(...across) - margin, Math.max(...across) + margin]
  const [b0, b1] = [Math.min(...along) - margin, Math.max(...along) + margin]
  const need = Math.max(b1 - b0, (a1 - a0) / aspect)
  const am = (a0 + a1) / 2
  const bm = (b0 + b1) / 2
  return { up: near.up, cx: am * uy + bm * ux, cy: -am * ux + bm * uy, halfH: need / 2, halfW: (need / 2) * aspect }
}

/** The frame `k` of the way from `a` to `b` (the same turn): its middle moved evenly, its size scaled evenly (so a zoom
 *  reads as steady), the turn `a`'s. */
export function between(a: View, b: View, k: number): View {
  const s = (b.halfH / a.halfH) ** k
  return { up: a.up, cx: a.cx + (b.cx - a.cx) * k, cy: a.cy + (b.cy - a.cy) * k, halfH: a.halfH * s, halfW: a.halfW * s }
}

/** The frame over some of the household (`rows`) for a window `aspect` wide, turned as `near` is: their squares in its
 *  middle, with `margin` round them. */
export function groupOf(h: Household, rows: readonly number[], near: View, aspect: number, margin = MARGIN): View {
  const ux = Math.cos(near.up)
  const uy = Math.sin(near.up)
  const pts = rows.flatMap((r) => squareOf(h.people[r]))
  const across = pts.map(([x, y]) => x * uy - y * ux)
  const along = pts.map(([x, y]) => x * ux + y * uy)
  const [a0, a1] = [Math.min(...across) - margin, Math.max(...across) + margin]
  const [b0, b1] = [Math.min(...along) - margin, Math.max(...along) + margin]
  const need = Math.max(b1 - b0, (a1 - a0) / aspect)
  const am = (a0 + a1) / 2
  const bm = (b0 + b1) / 2
  return { up: near.up, cx: am * uy + bm * ux, cy: -am * ux + bm * uy, halfH: need / 2, halfW: (need / 2) * aspect }
}

/** half the close frame's shorter side, per the figure's render square's half side: each figure, child or adult, fills
 *  the same share of the picture (2.3: its square a little under half the shorter side) */
export const CLOSE = 2.3

/** The frame close on `m`, turned as `near` is (the household's frame): the figure in its middle, the picture's shorter
 *  side 2 * `half` m. */
export function closeOf(m: Member, near: View, aspect: number, half = CLOSE * m.half): View {
  const halfH = aspect >= 1 ? half : half / aspect
  return { up: near.up, cx: m.x, cy: m.y, halfH, halfW: halfH * aspect }
}

/** the hop's curvature: how far it rises for the way it travels (van Wijk and Nuij's rho; d3's default) */
export const RHO = Math.SQRT2

/** The frame `k` of the way from `a` to `b` (the same turn, the same shape) as a hop: the smooth zoom and pan of van
 *  Wijk and Nuij (2003, as d3-interpolate's interpolateZoom draws it), which opens out as it travels and closes in as
 *  it lands, so a long move keeps its pace on the screen and both ends show at its middle. */
export function hop(a: View, b: View, k: number): View {
  // the frame's size: its shorter side
  const w0 = 2 * Math.min(a.halfW, a.halfH)
  const w1 = 2 * Math.min(b.halfW, b.halfH)
  const dx = b.cx - a.cx
  const dy = b.cy - a.cy
  const d2 = dx * dx + dy * dy
  const r2 = RHO * RHO
  let u: number
  let w: number
  if (d2 < 1e-12) {
    u = k
    w = w0 * (w1 / w0) ** k
  } else {
    const d1 = Math.sqrt(d2)
    const b0 = (w1 * w1 - w0 * w0 + r2 * r2 * d2) / (2 * w0 * r2 * d1)
    const b1 = (w1 * w1 - w0 * w0 - r2 * r2 * d2) / (2 * w1 * r2 * d1)
    const q0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0)
    const q1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1)
    const s = (k * (q1 - q0)) / RHO
    u = (w0 / (r2 * d1)) * (Math.cosh(q0) * Math.tanh(RHO * s + q0) - Math.sinh(q0))
    w = (w0 * Math.cosh(q0)) / Math.cosh(RHO * s + q0)
  }
  // the ends exactly
  if (k <= 0) return a
  if (k >= 1) return b
  const f = w / w0
  return { up: a.up, cx: a.cx + u * dx, cy: a.cy + u * dy, halfH: a.halfH * f, halfW: a.halfW * f }
}

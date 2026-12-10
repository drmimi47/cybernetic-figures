import { BODIES, type BodyType } from '../three/body'
import { Gait } from '../three/gait'
import { LIMITS, POSES, walkPose, type Limb, type PoseSpec } from '../three/poses'
import { Rig } from '../three/rig'
import { WALK_V } from '../walk/motion'
import type { V1Pose } from './data'
import type { EyeDelta } from './live'
import { baseSpec, eyeDelta } from './poseEdit'

/** The Pose panel's behaviours (demo/DemoApp.tsx PosePanel, the author's ask, 2026-12-09): what a figure can be set
 *  doing, each a loop of FRAMES frames played on the panel's mannequin and on that figure on the plan, any frame of it
 *  held as the figure's pose. All of it procedural, from the site's own rig and poses (three/poses.ts): no motion data.
 *
 *  - Walking is the walk every figure on the site walks (three/crowd.ts, walk/motion.ts): the arms, trunk and head from
 *    `walkPose`, the legs and the pelvis's height from the gait (three/gait.ts `Gait.legs`, two-bone IK, the planted
 *    foot held), one cycle (two steps) at v1's pace (walk/motion.ts WALK_V, 1.2 m/s; an elderly body 0.95 m/s and its
 *    stoop), on the spot: the loop is as long as the body's stride takes at that pace.
 *  - The others are loops between the context poses as key frames (KEYS, each documented), eased (smoothstep) from one
 *    to the next, with secondary motion laid over them as whole cycles of the loop so it closes on itself: a breath
 *    (the chest lifting, the arms easing out), a weight shift (the pelvis rolling over one leg), a head's drift, a
 *    gesture, a page turned, a reach and its return.
 *  - A wheelchair user gets only what a seated body does (SEATED): seated, looking around, talking, reading and reaching
 *    up, each on the wheelchair's seat with its legs as they rest; never a walk or a crouch.
 *
 *  Every frame is held within the rig's joint limits (three/poses.ts LIMITS; tests/demo_pose.test.ts checks them all).
 *  The brief's activity word picks only which behaviour a figure starts on (`defaultBehaviour`, by its v1 pose, ADR
 *  0117); nothing here reads where a figure is or what is near it. Pure but for the rigs the gait is solved on. */

/** frames in every loop */
export const FRAMES = 32

export type BehaviourId = 'stand' | 'sit' | 'look' | 'walk' | 'talk' | 'read' | 'reach' | 'crouch'

export interface Behaviour {
  id: BehaviourId
  /** its name in the dropdown */
  name: string
  /** the v1 pose a figure takes for it (what its eyes are read from, data.ts `eyes`); a seated body keeps its own */
  pose: V1Pose
}

/** what a standing body can do, in the dropdown's order */
export const STANDING: readonly Behaviour[] = [
  { id: 'stand', name: 'Standing', pose: 'stand' },
  { id: 'look', name: 'Looking around', pose: 'stand' },
  { id: 'walk', name: 'Walking', pose: 'walk' },
  { id: 'talk', name: 'Talking', pose: 'talk' },
  { id: 'read', name: 'Reading', pose: 'read' },
  { id: 'reach', name: 'Reaching up', pose: 'reach' },
  { id: 'crouch', name: 'Crouching', pose: 'crouch' },
]

/** what a wheelchair user can do: a seated body's only */
export const SEATED: readonly Behaviour[] = [
  { id: 'sit', name: 'Seated', pose: 'stand' },
  { id: 'look', name: 'Looking around', pose: 'stand' },
  { id: 'talk', name: 'Talking', pose: 'talk' },
  { id: 'read', name: 'Reading', pose: 'read' },
  { id: 'reach', name: 'Reaching up', pose: 'reach' },
]

/** The behaviours a body of `type` is offered. */
export const behavioursFor = (type: BodyType): readonly Behaviour[] => (type === 'wheelchair' ? SEATED : STANDING)

/** The behaviour a figure starts on: a wheelchair user seated, anyone else the one of its v1 pose (the brief's activity
 *  word, as v1's reader dealt it). */
export function defaultBehaviour(type: BodyType, pose: V1Pose): BehaviourId {
  if (type === 'wheelchair') return 'sit'
  return STANDING.find((b) => b.pose === pose && b.id !== 'look')?.id ?? 'stand'
}

/** The behaviour named `id` for a body of `type`, or null where that body cannot do it (a wheelchair user's walk). */
export function behaviourOf(type: BodyType, id: BehaviourId): Behaviour | null {
  return behavioursFor(type).find((b) => b.id === id) ?? null
}

/* ---- a pose as numbers, to ease between and lay motion over -------------------------------------------------------- */

const ARM_REST: Required<Limb> = { flex: 4, abd: 7, twist: 0, bend: 10, end: 4 }
const LEG_REST: Required<Limb> = { flex: 0, abd: 2, twist: 4, bend: 2, end: 0 }
const TRIOS = ['pelvis', 'spine', 'neck', 'head'] as const
const LIMBS = ['armL', 'armR', 'legL', 'legR'] as const
const LIMB_KEYS = ['flex', 'abd', 'twist', 'bend', 'end'] as const

/** every angle of a pose by name ("spine.0", "armR.bend"), the ones it leaves out as evalPose reads them; and `seat`,
 *  `crouch`, `bob` (m), `seat` only for a seated pose */
type Flat = Record<string, number>

function flat(s: PoseSpec): Flat {
  const f: Flat = {}
  for (const t of TRIOS) {
    const a = s[t] ?? [0, 0, 0]
    for (let i = 0; i < 3; i++) f[`${t}.${i}`] = a[i]
  }
  for (const l of LIMBS) {
    const rest = l.startsWith('arm') ? ARM_REST : LEG_REST
    const v = s[l] ?? {}
    for (const k of LIMB_KEYS) f[`${l}.${k}`] = v[k] ?? rest[k]
  }
  if (s.seat !== undefined) f.seat = s.seat
  f.crouch = s.crouch ?? 0
  f.bob = s.bob ?? 0
  return f
}

const clampTo = (v: number, [lo, hi]: readonly [number, number]) => Math.max(lo, Math.min(hi, v))

/** A pose from its numbers, held within the rig's limits (the pelvis is free: it carries the body). */
function spec(f: Flat): PoseSpec {
  const s: PoseSpec = {}
  for (const t of TRIOS) {
    const a: [number, number, number] = [f[`${t}.0`], f[`${t}.1`], f[`${t}.2`]]
    s[t] = t === 'pelvis' ? a : (a.map((v, i) => clampTo(v, LIMITS[t][i])) as [number, number, number])
  }
  for (const l of LIMBS) {
    const lim = l.startsWith('arm') ? LIMITS.arm : LIMITS.leg
    const v: Required<Limb> = { flex: 0, abd: 0, twist: 0, bend: 0, end: 0 }
    for (const k of LIMB_KEYS) v[k] = clampTo(f[`${l}.${k}`], lim[k])
    s[l] = v
  }
  if (f.seat !== undefined) s.seat = f.seat
  if (f.crouch) s.crouch = f.crouch
  if (f.bob) s.bob = f.bob
  return s
}

const ease = (t: number) => t * t * (3 - 2 * t)
const TAU = Math.PI * 2
/** 0 at the loop's start and end, `k` whole waves in it */
const wave = (u: number, k = 1) => Math.sin(TAU * k * u)
/** 0 at the loop's start and end, 1 at its middle, `k` times over */
const hump = (u: number, k = 1) => (1 - Math.cos(TAU * k * u)) / 2
/** a single hump from `a` to `b` of the loop (0 outside) */
function bump(u: number, a: number, b: number): number {
  if (u <= a || u >= b) return 0
  return (1 - Math.cos((TAU * (u - a)) / (b - a))) / 2
}

/** `u` (0..1) through key frames, from the first to the last and back to the first at 1, each eased into the next */
function keyed(keys: readonly { at: number; f: Flat }[], u: number): Flat {
  let k = keys.length - 1
  while (k > 0 && keys[k].at > u) k--
  const a = keys[k]
  const b = keys[k + 1] ?? { at: 1, f: keys[0].f }
  const t = b.at > a.at ? ease((u - a.at) / (b.at - a.at)) : 0
  const out: Flat = {}
  for (const name of Object.keys(a.f)) out[name] = a.f[name] + ((b.f[name] ?? a.f[name]) - a.f[name]) * t
  return out
}

/** `f` with `by` added, name by name */
function add(f: Flat, by: Flat): Flat {
  const out = { ...f }
  for (const [k, v] of Object.entries(by)) out[k] = (out[k] ?? 0) + v
  return out
}

/** a pose with some of its parts set anew (a limb's angles laid over its own) */
function over(base: PoseSpec, parts: PoseSpec): PoseSpec {
  const s: PoseSpec = { ...base, ...parts }
  for (const l of LIMBS) if (parts[l]) s[l] = { ...base[l], ...parts[l] }
  return s
}

/** a breath: the chest lifting a little and the arms easing out, once a loop (a loop of 4 to 6 s: 10 to 15 breaths a
 *  minute, a body at rest) */
const breath = (u: number): Flat => {
  const b = hump(u)
  return { 'spine.0': -1.2 * b, 'neck.0': 0.6 * b, 'armL.abd': 1.4 * b, 'armR.abd': 1.4 * b, 'armL.bend': 1.5 * b, 'armR.bend': 1.5 * b }
}

/** the weight shifted from one leg to the other and back (the pelvis rolling, the trunk and the legs taking it up) */
const shift = (u: number, deg = 1.4): Flat => {
  const w = deg * wave(u)
  return { 'pelvis.1': w, 'spine.1': -w, 'legL.abd': -0.6 * w, 'legR.abd': 0.6 * w }
}

/* ---- the key poses ------------------------------------------------------------------------------------------------- */

/** the seated body every seated behaviour starts from: the wheelchair's (three/poses.ts POSES.wheel, hands on the rims) */
const WHEEL = POSES.wheel as PoseSpec
/** a hand raised a little and open, as the talk pose holds its right (POSES.talk) */
const TALK_HAND: Limb = { flex: 18, abd: 10, bend: 74, twist: -16, end: 6 }
/** a hand at the chest, holding what was taken down (the chart's right arm, POSES.chart) */
const AT_CHEST: Limb = { flex: 34, abd: 9, bend: 96, twist: -20, end: -6 }

/** The key frames of each behaviour but the walk (at: share of the loop), each a pose and what it is. A behaviour that
 *  a v1 pose starts (Standing, Talking, Reading, Reaching up, Crouching, Seated) opens on that pose as the plan shows it
 *  (poseEdit.ts `baseSpec`), so a figure set going starts where it stood. */
const KEYS: Record<Exclude<BehaviourId, 'walk'>, { standing: { at: number; spec: PoseSpec }[]; seated?: { at: number; spec: PoseSpec }[] }> = {
  // standing: the stand pose throughout; the breath, the weight shift and the head's drift move it
  stand: { standing: [{ at: 0, spec: POSES.stand as PoseSpec }] },
  // seated: the wheelchair's pose throughout; the breath and the head's drift move it
  sit: { standing: [{ at: 0, spec: WHEEL }], seated: [{ at: 0, spec: WHEEL }] },
  // looking around: from ahead, the head and neck turned to the left with the trunk a little after them (0.3), held,
  // across to the right (0.62), held, and back ahead (1)
  look: {
    standing: [
      { at: 0, spec: POSES.stand as PoseSpec },
      { at: 0.12, spec: POSES.stand as PoseSpec },
      { at: 0.3, spec: over(POSES.stand as PoseSpec, { pelvis: [0, -1.5, 5], spine: [1, 1, 12], neck: [-2, 0, 18], head: [-4, 0, 22] }) },
      { at: 0.44, spec: over(POSES.stand as PoseSpec, { pelvis: [0, -1.5, 5], spine: [1, 1, 12], neck: [-2, 0, 18], head: [-2, 2, 24] }) },
      { at: 0.62, spec: over(POSES.stand as PoseSpec, { pelvis: [0, -1.5, -5], spine: [1, 1, -12], neck: [2, 0, -18], head: [4, 0, -22] }) },
      { at: 0.8, spec: over(POSES.stand as PoseSpec, { pelvis: [0, -1.5, -5], spine: [1, 1, -12], neck: [2, 0, -18], head: [6, -2, -24] }) },
    ],
    seated: [
      { at: 0, spec: WHEEL },
      { at: 0.12, spec: WHEEL },
      { at: 0.3, spec: over(WHEEL, { spine: [3, 0, 14], neck: [-2, 0, 18], head: [-2, 0, 24] }) },
      { at: 0.44, spec: over(WHEEL, { spine: [3, 0, 14], neck: [-2, 0, 18], head: [0, 2, 26] }) },
      { at: 0.62, spec: over(WHEEL, { spine: [3, 0, -14], neck: [2, 0, -18], head: [6, 0, -24] }) },
      { at: 0.8, spec: over(WHEEL, { spine: [3, 0, -14], neck: [2, 0, -18], head: [8, -2, -26] }) },
    ],
  },
  // talking: the talk pose throughout (one hand up, open, the head to the listener); the hand's gesture, the nods and
  // the head turning between two listeners move it. Seated: the right hand off its rim and up, as the talk pose's
  talk: {
    standing: [{ at: 0, spec: POSES.talk as PoseSpec }],
    seated: [{ at: 0, spec: over(WHEEL, { armR: TALK_HAND, head: [0, 2, 12], spine: [2, -2, -6] }) }],
  },
  // reading: the chart held at the chest throughout (v1's read); the eyes' lines, the head sinking a little as the
  // page is read and the right hand turning the page move it. Seated: the same hold, on the wheelchair's seat
  read: {
    standing: [{ at: 0, spec: POSES.chart as PoseSpec }],
    seated: [{ at: 0, spec: over(WHEEL, { armL: POSES.chart.armL, armR: POSES.chart.armR, spine: [8, 0, 0], neck: [10, 0, 0], head: [20, 0, 0] }) }],
  },
  // reaching up: the reach (0), up a little higher on the stretch (0.16), the hand brought down to the chest with what
  // it took (0.38), held there (0.6), and up again to put it back (0.86 to 1)
  reach: {
    standing: [
      { at: 0, spec: POSES.reach as PoseSpec },
      { at: 0.16, spec: over(POSES.reach as PoseSpec, { armR: { flex: 146, abd: 14, bend: 8, twist: 10 }, spine: [-5, -4, 0], head: [-20, 0, 0] }) },
      { at: 0.38, spec: over(POSES.stand as PoseSpec, { armR: AT_CHEST, head: [10, 0, 0], spine: [3, 0, 0] }) },
      { at: 0.6, spec: over(POSES.stand as PoseSpec, { armR: AT_CHEST, head: [12, 0, 4], spine: [3, 0, 0] }) },
      { at: 0.86, spec: POSES.reach as PoseSpec },
    ],
    seated: [
      { at: 0, spec: over(WHEEL, { armR: { flex: 128, abd: 18, bend: 14, twist: 10 }, spine: [-2, -4, 0], head: [-16, 0, 0] }) },
      { at: 0.16, spec: over(WHEEL, { armR: { flex: 140, abd: 16, bend: 8, twist: 10 }, spine: [-4, -6, 0], head: [-20, 0, 0] }) },
      { at: 0.38, spec: over(WHEEL, { armR: AT_CHEST, head: [10, 0, 0], spine: [4, 0, 0] }) },
      { at: 0.6, spec: over(WHEEL, { armR: AT_CHEST, head: [12, 0, 4], spine: [4, 0, 0] }) },
      { at: 0.86, spec: over(WHEEL, { armR: { flex: 128, abd: 18, bend: 14, twist: 10 }, spine: [-2, -4, 0], head: [-16, 0, 0] }) },
    ],
  },
  // crouching: the crouch at play throughout (v1's crouch); the hands at play on the floor in turn, the trunk and the
  // head following them, move it
  crouch: { standing: [{ at: 0, spec: POSES.play as PoseSpec }] },
}

/** loop lengths, s */
const SECONDS: Record<Exclude<BehaviourId, 'walk'>, number> = { stand: 4.5, sit: 4.5, look: 6, talk: 4, read: 5, reach: 4.5, crouch: 3.5 }

/** each behaviour's key frames as numbers, made once */
const flats = new Map<string, { at: number; f: Flat }[]>()
function keysOf(id: Exclude<BehaviourId, 'walk'>, seated: boolean): { at: number; f: Flat }[] {
  const name = `${id}|${seated}`
  let k = flats.get(name)
  if (!k) {
    const keys = (seated ? KEYS[id].seated : null) ?? KEYS[id].standing
    flats.set(name, (k = keys.map((x) => ({ at: x.at, f: flat(x.spec) }))))
  }
  return k
}

/** the motion laid over each behaviour's key frames at `u`: whole waves of the loop, so frame 0 is its first key frame */
function motionOf(id: Exclude<BehaviourId, 'walk'>, u: number, seated: boolean): Flat {
  switch (id) {
    case 'stand':
      // a breath, the weight shifted and back, the head drifting a little to a side and back
      return add(add(breath(u), shift(u)), { 'head.2': 5 * wave(u), 'head.0': 1.2 * wave(u, 2) })
    case 'sit':
      return add(breath(u), { 'head.2': 5 * wave(u), 'head.0': 1.5 * wave(u, 2), 'armL.end': 2 * wave(u), 'armR.end': -2 * wave(u) })
    case 'look':
      return seated ? breath(u) : add(breath(u), shift(u, 1))
    case 'talk': {
      // the hand's gesture, two beats a loop; a nod on each phrase; the head between two listeners
      const g = wave(u, 2)
      const m = { 'armR.bend': 12 * g, 'armR.flex': 6 * hump(u, 2), 'armR.twist': -8 * hump(u, 2), 'armR.end': 6 * g, 'head.0': 3 * wave(u, 3), 'head.2': 8 * wave(u), 'spine.2': -3 * wave(u) }
      return seated ? add(breath(u), m) : add(add(breath(u), shift(u, 1.2)), m)
    }
    case 'read': {
      // the eyes down three lines (the head's small turns), the head sinking as the page goes on, and the page turned
      // by the right hand from 0.55 to 0.8
      const p = bump(u, 0.55, 0.8)
      return add(breath(u), { 'head.2': 3 * wave(u, 3), 'head.0': 3 * hump(u), 'armR.abd': -8 * p, 'armR.twist': 18 * p, 'armR.flex': 6 * p, 'armR.end': 10 * p, 'spine.2': 2 * p })
    }
    case 'reach':
      return seated ? breath(u) : shift(u, 0.8)
    case 'crouch': {
      // the hands at play on the floor in turn, the trunk and the head following them
      const w = wave(u)
      return { 'armR.flex': 12 * w, 'armR.bend': -8 * w, 'armL.flex': -10 * w, 'armL.bend': 8 * w, 'spine.2': 6 * w, 'head.2': 10 * w, 'head.0': 3 * hump(u, 2), 'spine.0': 2 * hump(u, 2) }
    }
  }
}

/* ---- the walk ----------------------------------------------------------------------------------------------------- */

/** m/s: v1's pace (walk/motion.ts WALK_V), an elderly body's slower */
const PACE: Partial<Record<BodyType, number>> = { elderly: 0.95 }
const gaits = new Map<BodyType, { gait: Gait; stride: number }>()
function gaitOf(type: BodyType): { gait: Gait; stride: number } {
  let g = gaits.get(type)
  if (!g) {
    const gait = new Gait(new Rig(BODIES[type]), PACE[type] ?? WALK_V)
    gaits.set(type, (g = { gait, stride: gait.strideLength }))
  }
  return g
}

/** A walk's pose `u` (0..1) through one cycle, on the spot (as three/crowd.ts walks a figure). */
function walkAt(type: BodyType, u: number): PoseSpec {
  const elderly = type === 'elderly'
  const s = walkPose(u + 0.25, 1, elderly)
  const pitch = elderly ? 4 : 1
  s.pelvis = [pitch, 0, 0]
  gaitOf(type).gait.legs(u, s, pitch)
  return spec(flat(s))
}

/* ---- frames -------------------------------------------------------------------------------------------------------- */

/** s: one loop of `id` for a body of `type` (a walk: the body's stride at its pace) */
export function loopSeconds(type: BodyType, id: BehaviourId): number {
  if (id === 'walk') return gaitOf(type).stride / (PACE[type] ?? WALK_V)
  return SECONDS[id]
}

/** The pose of `id` for a body of `type`, `u` (0..1, wrapping) through its loop. */
export function poseAt(type: BodyType, id: BehaviourId, u: number): PoseSpec {
  u -= Math.floor(u)
  const seated = type === 'wheelchair'
  if (id === 'walk') return seated ? spec(flat(WHEEL)) : walkAt(type, u)
  return spec(add(keyed(keysOf(id, seated), u), motionOf(id, u, seated)))
}

/** The pose at frame `k` (0..FRAMES - 1, wrapping) of `id`. */
export const frameAt = (type: BodyType, id: BehaviourId, k: number): PoseSpec => poseAt(type, id, (((Math.round(k) % FRAMES) + FRAMES) % FRAMES) / FRAMES)

/** frames a second while it plays */
export const framesPerSecond = (type: BodyType, id: BehaviourId): number => FRAMES / loopSeconds(type, id)

/** the counter's words: frame `k` (from 0) of FRAMES, as "08/32" */
export const counterOf = (k: number): string => `${String(k + 1).padStart(2, '0')}/${FRAMES}`

/** frame `k` stepped by `by`, round the loop */
export const stepFrame = (k: number, by: number): number => (((k + by) % FRAMES) + FRAMES) % FRAMES

/** A figure of `type` (`aid`: in a wheelchair, `own` its v1 pose now) `u` through `id`'s loop: the v1 pose it takes
 *  (its eyes are read from v1's for that pose: data.ts `eyes`; a seated body keeps its own, its eyes being the
 *  wheelchair's whatever it does), its joints, and how its eyes move from that pose's (poseEdit.ts `eyeDelta`, what
 *  live.ts `eyesOf` lays on v1's eyes): so a frame held moves its eye height and its view on the plan. */
export function figureAt(type: BodyType, aid: boolean, own: V1Pose, id: BehaviourId, u: number): { pose: V1Pose; spec: PoseSpec; delta: EyeDelta | null } {
  const b = behaviourOf(type, id) ?? behavioursFor(type)[0]
  const pose = aid ? own : b.pose
  const s = poseAt(type, b.id, u)
  return { pose, spec: s, delta: eyeDelta(type, baseSpec(type, pose), s) }
}

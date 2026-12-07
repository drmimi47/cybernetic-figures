import { easeTurn, mixKey, solveLegs, type FootAt, type Key, type Posed, type Stance } from '../pose/moves'
import { blankPose, evalPose, mixPose, type Limb, type PoseQ, type PoseSpec } from '../three/poses'
import type { Rig } from '../three/rig'
import type { Spot } from './spot'
import { wavePose } from './wave'

/** What the Posable window's figure does when it is clicked (scene.ts, mode `react`): a short scripted reaction, then
 *  back to waving. A click on the head or the face makes it flinch; on the chest or a shoulder it stumbles back;
 *  anywhere else on the body it waves back (`reactionFor`, spot.ts). Each is a few keyframes, the body above the legs in a PoseSpec's angles and the legs as a
 *  stance (where the feet stand, how far the pelvis is carried and lowered), eased from one to the next (pose/moves.ts `mixKey`, with `footPath` for a foot that steps, and `easeTurn`) and the legs solved to the
 *  feet by two-bone IK (moves.ts `solveLegs`), as the Pose window plays its loop. Every keyframe and every moment
 *  between is inside the rig's joint limits, and each ends standing as the wave stands, looking at the reader
 *  (tests/ragdoll.test.ts). Nothing here balances: a stumble is caught because the keys say so.
 *
 *  - `stumble`: struck, it rocks back, the right foot steps back, the spine tips back and the arms fly up; it catches
 *    itself over the back foot, the trunk coming forward, steadies, looks at the reader and steps back in.
 *  - `flinch`: startled, a quick shrink of the shoulders and the head (the chest bent, the chin down, the arms drawn
 *    in, the knees giving), a beat held, then a look at the reader and easing out.
 *  - `wave`: a bigger, happier wave back: the near hand high, a few quick swings with a bounce in the knees, the other
 *    hand open at its side, the chin up and the head tipped toward the hand.
 *
 *  A reaction is baked once into frames at a fixed rate (`bake`), so playing one makes nothing new: a frame is two
 *  baked poses mixed (`sample`). */

export type ReactionName = 'stumble' | 'flinch' | 'wave'
/** every clip played this way: the click reactions, and the idle mood's (sad.ts) */
export type ClipName = ReactionName | 'sad' | 'sigh' | 'kick' | 'perk'

/** One move: to `key`, over `s` seconds, eased `ease` (`turn`: in and out; `out`: a snap, fast then settling; `in`:
 *  speeding up all the way, as a foot swings into a kick); `step` names the foot that leaves where it stood. */
export interface Move {
  key: Key
  s: number
  ease?: 'turn' | 'out' | 'in'
  step?: 'L' | 'R'
}

export interface Reaction {
  name: ClipName
  /** where it starts: standing as the wave stands */
  start: Key
  moves: Move[]
}

const foot = (z: number, pitch = 0): FootAt => ({ z, y: 0, pitch })
const arm = (flex: number, abd: number, bend: number, twist = 0, end = 4): Limb => ({ flex, abd, bend, twist, end })

/** standing: the feet side by side under the hips, the pelvis over them */
export const STANCE: Stance = { z: 0, drop: 0.002, L: foot(0), R: foot(0) }

/** The wave's standing pose above the legs (wave.ts at the start of its loop, the hand down), looking at the reader. */
function standUpper(): PoseSpec {
  const w = wavePose(0)
  return { pelvis: [...w.pelvis], spine: [...w.spine], neck: [...w.neck], head: [...w.head], armL: { ...w.armL }, armR: { ...w.armR } }
}

export const STAND: Key = { name: 'standing', upper: standUpper(), stance: STANCE }

const STUMBLE: Reaction = {
  name: 'stumble',
  start: STAND,
  moves: [
    {
      // struck: the chest rocks back, the chin lifts, the arms start up
      key: {
        name: 'struck',
        upper: { pelvis: [-5, 0, 0], spine: [-14, 0, -5], neck: [-8, 0, 4], head: [-12, 0, 8], armL: arm(30, 44, 40, 10, 10), armR: arm(34, 40, 36, 0, 10) },
        stance: { z: -0.05, drop: 0.012, L: foot(0), R: foot(0) },
      },
      s: 0.16,
      ease: 'out',
    },
    {
      // the right foot steps back, the spine tips back, the arms fly up and out
      key: {
        name: 'step back',
        upper: { pelvis: [-7, 0, 0], spine: [-19, 0, -7], neck: [-10, 0, 5], head: [-12, 0, 8], armL: arm(72, 70, 52, 20, 14), armR: arm(78, 64, 48, 10, 14) },
        stance: { z: -0.17, drop: 0.05, L: foot(0, 12), R: foot(-0.34) },
      },
      s: 0.3,
      step: 'R',
    },
    {
      // caught over the back foot: the knees give, the trunk comes forward over the hips, the arms out in front
      key: {
        name: 'catch',
        upper: { pelvis: [4, 0, 0], spine: [10, 0, -3], neck: [2, 0, 4], head: [6, 0, 6], armL: arm(44, 38, 44, 10, 6), armR: arm(48, 34, 40, 0, 6) },
        stance: { z: -0.2, drop: 0.085, L: foot(0), R: foot(-0.34) },
      },
      s: 0.34,
    },
    {
      // steady, and a look at the reader
      key: {
        name: 'steady',
        upper: { pelvis: [0, -1, 0], spine: [2, 0, 2], neck: [0, 0, 8], head: [4, -3, 18], armL: arm(14, 16, 24), armR: arm(12, 14, 20) },
        stance: { z: -0.16, drop: 0.035, L: foot(0), R: foot(-0.34) },
      },
      s: 0.38,
    },
    // the right foot steps back in, and it stands as it waves
    { key: STAND, s: 0.5, step: 'R' },
    { key: STAND, s: 0.22 },
  ],
}

const FLINCH: Reaction = {
  name: 'flinch',
  start: STAND,
  moves: [
    {
      // a quick shrink: the chest bent, the head drawn down and turned a little away, the arms in, the knees giving
      key: {
        name: 'shrink',
        upper: { pelvis: [6, 0, 0], spine: [14, 0, -4], neck: [20, 0, -6], head: [16, 0, -8], armL: arm(36, 4, 112, -30, -20), armR: arm(40, 6, 116, -30, -20) },
        stance: { z: -0.03, drop: 0.07, L: foot(0), R: foot(0) },
      },
      s: 0.1,
      ease: 'out',
    },
    {
      // held a beat, a little tighter
      key: {
        name: 'held',
        upper: { pelvis: [7, 0, 0], spine: [16, 2, -4], neck: [22, 0, -6], head: [16, 2, -8], armL: arm(40, 2, 118, -32, -22), armR: arm(44, 4, 120, -32, -22) },
        stance: { z: -0.035, drop: 0.078, L: foot(0), R: foot(0) },
      },
      s: 0.22,
    },
    {
      // a look at the reader, still a little drawn in
      key: {
        name: 'look',
        upper: { pelvis: [3, 0, 0], spine: [8, 0, 2], neck: [4, 0, 8], head: [0, -3, 20], armL: arm(26, 8, 80, -20, -10), armR: arm(28, 8, 84, -20, -10) },
        stance: { z: -0.02, drop: 0.04, L: foot(0), R: foot(0) },
      },
      s: 0.28,
    },
    { key: STAND, s: 0.5 },
    { key: STAND, s: 0.2 },
  ],
}

/** the big wave's arm, its elbow folded `bend` (the swing) */
const high = (bend: number): Limb => ({ flex: 18, abd: 150, twist: 84, bend, end: -6 })
/** the other hand, open at its side */
const OPEN = arm(18, 30, 24, 0, 8)
const waveKey = (name: string, bend: number, drop: number, side: number): Key => ({
  name,
  upper: { pelvis: [0, -1.5, 0], spine: [-4, 4 + side, 6], neck: [0, 0, 8], head: [-6, -8, 18], armL: high(bend), armR: OPEN },
  stance: { z: 0, drop, L: foot(0), R: foot(0) },
})

const WAVE_BACK: Reaction = {
  name: 'wave',
  start: STAND,
  moves: [
    { key: waveKey('hand up', 44, 0.01, 0), s: 0.34 },
    { key: waveKey('swing in', 74, 0.04, 2), s: 0.2 },
    { key: waveKey('swing out', 18, 0.006, -2), s: 0.2 },
    { key: waveKey('swing in', 74, 0.04, 2), s: 0.2 },
    { key: waveKey('swing out', 18, 0.006, -2), s: 0.2 },
    { key: waveKey('swing in', 74, 0.04, 2), s: 0.2 },
    { key: waveKey('swing out', 22, 0.006, -1), s: 0.2 },
    { key: STAND, s: 0.46 },
    { key: STAND, s: 0.2 },
  ],
}

export const REACTIONS: Reaction[] = [STUMBLE, FLINCH, WAVE_BACK]

/** The reaction a click plays, by where it lands (spot.ts): on the head or the face, the flinch; on the chest or a
 *  shoulder, the stumble back; anywhere else, the wave back (the author, 2026-12-06: until then a click off the head
 *  played the stumble and the wave in turn). */
export function reactionFor(spot: Spot): ReactionName {
  return spot === 'face' ? 'flinch' : spot === 'chest' ? 'stumble' : 'wave'
}

/** s: a reaction's length */
export const lengthOf = (r: Reaction) => r.moves.reduce((s, m) => s + m.s, 0)

/** a snap: fast, then settling */
const easeOut = (t: number) => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t
  return 1 - (1 - c) ** 3
}
/** speeding up all the way */
const easeIn = (t: number) => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t
  return c * c
}

/** The reaction at `t` s (clamped to its length), before its legs are solved. */
export function reactionAt(r: Reaction, t: number): Posed {
  let from = r.start
  let at = 0
  for (const m of r.moves) {
    if (t < at + m.s || m === r.moves[r.moves.length - 1]) {
      const u = Math.min(1, Math.max(0, (t - at) / m.s))
      return mixKey(from, m.key, m.ease === 'out' ? easeOut(u) : m.ease === 'in' ? easeIn(u) : easeTurn(u), m.step)
    }
    at += m.s
    from = m.key
  }
  return mixKey(from, from, 1)
}

/** The reaction at `t` s on `rig`, its legs solved: the whole pose, and how far the pelvis is carried forward (m). */
export function solvedReaction(r: Reaction, t: number, rig: Rig): { spec: PoseSpec; z: number } {
  return solveLegs(rig, reactionAt(r, t))
}

/** A reaction baked at `hz` frames a second: each frame's joint turns and pelvis height, and how far it is carried
 *  forward of where it stands. */
export interface Baked {
  name: ClipName
  /** s */
  s: number
  hz: number
  frames: PoseQ[]
  z: Float64Array
}

export function bake(r: Reaction, rig: Rig, hz = 60): Baked {
  const s = lengthOf(r)
  const count = Math.ceil(s * hz) + 1
  const frames: PoseQ[] = []
  const z = new Float64Array(count)
  for (let i = 0; i < count; i++) {
    const solved = solvedReaction(r, Math.min(s, i / hz), rig)
    frames.push(evalPose(solved.spec, rig, blankPose()))
    z[i] = solved.z
  }
  return { name: r.name, s, hz, frames, z }
}

/** The baked reaction at `t` s, into `out`; returns how far it is carried forward (m). */
export function sample(b: Baked, t: number, out: PoseQ): number {
  const f = Math.min(b.frames.length - 1, Math.max(0, t * b.hz))
  const i = Math.min(b.frames.length - 2, Math.floor(f))
  const k = f - i
  mixPose(b.frames[i], b.frames[i + 1], k, out)
  return b.z[i] + (b.z[i + 1] - b.z[i]) * k
}

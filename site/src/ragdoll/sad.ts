import type { FootAt, Key, Stance } from '../pose/moves'
import type { Limb } from '../three/poses'
import { STAND, type Reaction } from './react'

/** The Posable window's figure left alone (idle.ts, scene.ts mode `sad`): it goes sad, kicks a little stone away, again
 *  and again, and perks up when the reader comes back. Keyframed as the click reactions are (react.ts: the body above
 *  the legs in a PoseSpec's angles, the legs as a stance solved by two-bone IK, every key and every moment between
 *  inside the rig's joint limits, tests/ragdoll.test.ts), and baked the same way.
 *
 *  - `SAD_IN`: from standing as the wave stands, the head drops, a breath in and a sigh out, into the sad stance: the
 *    head down and turned a little toward the stone at its right foot, the chest bent so the shoulders come forward,
 *    the arms hanging, the knees soft.
 *  - `SIGH`: the sad stance held, breathing: a slow breath in (the chest and the head lift a little) and a sigh out,
 *    a touch lower; it starts and ends on the sad stance, so it loops.
 *  - `KICK`: still sad, the right foot draws back, swings forward into the stone (speeding up all the way, so it meets
 *    the stone at its fastest: `KICK_CONTACT`), follows through and comes back down; the arms swing against the leg.
 *  - `PERK`: the head comes up to the reader, the chest lifts, and a small happy wave with the near hand, then
 *    standing as the wave stands, so the wave takes over without a jump. */

const foot = (z: number, pitch = 0): FootAt => ({ z, y: 0, pitch })
/** a foot off the floor: its sole `y` m up */
const air = (z: number, y: number, pitch: number): FootAt => ({ z, y, pitch })
const arm = (flex: number, abd: number, bend: number, twist = 0, end = 4): Limb => ({ flex, abd, bend, twist, end })
const feet = (z: number, drop: number): Stance => ({ z, drop, L: foot(0), R: foot(0) })

/** the sad stance: the head down and toward the stone, the shoulders forward, the arms hanging, the knees soft */
export const SAD: Key = {
  name: 'sad',
  upper: { pelvis: [2, -1, 0], spine: [16, 0, -4], neck: [24, 0, -4], head: [14, -2, -6], armL: arm(15, 5, 10, -10, 2), armR: arm(14, 4, 11, -10, 2) },
  stance: feet(-0.01, 0.014),
}

const DROOP: Key = {
  name: 'droop',
  upper: { pelvis: [0, -1.5, 0], spine: [5, 1, 0], neck: [16, 0, 4], head: [12, 0, 8], armL: arm(6, 7, 12), armR: arm(4, 6, 10) },
  stance: feet(0, 0.006),
}

const BREATH_IN: Key = {
  name: 'breath in',
  upper: { pelvis: [1, -1, 0], spine: [9, 0, -3], neck: [18, 0, -3], head: [8, -2, -5], armL: arm(11, 9, 9, -8, 2), armR: arm(10, 8, 10, -8, 2) },
  stance: feet(-0.005, 0.006),
}

const SIGH_OUT: Key = {
  name: 'sigh out',
  upper: { pelvis: [3, -1, 0], spine: [19, 0, -4], neck: [27, 0, -4], head: [15, -2, -6], armL: arm(18, 4, 10, -11, 2), armR: arm(17, 3, 11, -11, 2) },
  stance: feet(-0.012, 0.02),
}

export const SAD_IN: Reaction = {
  name: 'sad',
  start: STAND,
  moves: [
    { key: DROOP, s: 0.8 },
    { key: BREATH_IN, s: 0.9 },
    { key: SIGH_OUT, s: 0.8 },
    { key: SAD, s: 0.7 },
  ],
}

export const SIGH: Reaction = {
  name: 'sigh',
  start: SAD,
  moves: [
    { key: SAD, s: 0.6 },
    { key: BREATH_IN, s: 1.2 },
    { key: SIGH_OUT, s: 1.0 },
    { key: SAD, s: 1.2 },
  ],
}

/** the right foot drawn back, toe down; the right arm forward, the left back */
const WIND: Key = {
  name: 'wind up',
  upper: { pelvis: [3, -1, 0], spine: [13, 0, -3], neck: [24, 0, -5], head: [14, -2, -8], armL: arm(-6, 9, 14, -8, 2), armR: arm(22, 8, 20, -8, 2) },
  stance: { z: -0.03, drop: 0.035, L: foot(0), R: air(-0.2, 0.06, -30) },
}

/** the foot low and fast, meeting the stone */
const STRIKE: Key = {
  name: 'strike',
  upper: { pelvis: [1, -1, 0], spine: [10, 0, -5], neck: [22, 0, -6], head: [13, -2, -9], armL: arm(18, 10, 18, -8, 2), armR: arm(-8, 9, 14, -8, 2) },
  stance: { z: -0.02, drop: 0.04, L: foot(0), R: air(0.1, 0.012, -4) },
}

const FOLLOW: Key = {
  name: 'follow through',
  upper: { pelvis: [0, -1, 0], spine: [8, 0, -6], neck: [20, 0, -7], head: [12, -2, -10], armL: arm(24, 10, 20, -8, 2), armR: arm(-14, 9, 14, -8, 2) },
  stance: { z: -0.03, drop: 0.045, L: foot(0), R: air(0.36, 0.12, 12) },
}

export const KICK: Reaction = {
  name: 'kick',
  start: SAD,
  moves: [
    { key: WIND, s: 0.42 },
    { key: STRIKE, s: 0.18, ease: 'in' },
    { key: FOLLOW, s: 0.2, ease: 'out' },
    { key: SAD, s: 0.55 },
    { key: SAD, s: 0.3 },
  ],
}

/** s into the kick: the foot meets the stone (the end of the strike) */
export const KICK_CONTACT = KICK.moves[0].s + KICK.moves[1].s

/** the near hand up for a small happy wave, its elbow folded `bend` */
const hi = (bend: number): Limb => ({ flex: 14, abd: 112, twist: 84, bend, end: -6 })
const happy = (name: string, bend: number, drop: number, side: number): Key => ({
  name,
  upper: { pelvis: [0, -1.5, 0], spine: [-3, 3 + side, 5], neck: [-2, 0, 8], head: [-6, -6, 18], armL: hi(bend), armR: arm(10, 16, 20) },
  stance: feet(0, drop),
})

const LIFT: Key = {
  name: 'lift',
  upper: { pelvis: [0, -1.5, 0], spine: [-3, 1, 3], neck: [-2, 0, 8], head: [-6, -4, 18], armL: arm(8, 12, 18), armR: arm(6, 10, 16) },
  stance: feet(0, 0),
}

export const PERK: Reaction = {
  name: 'perk',
  start: SAD,
  moves: [
    { key: LIFT, s: 0.34, ease: 'out' },
    { key: happy('hand up', 62, 0.012, 0), s: 0.28 },
    { key: happy('swing out', 28, 0.002, -1), s: 0.17 },
    { key: happy('swing in', 72, 0.014, 1), s: 0.17 },
    { key: happy('swing out', 28, 0.002, -1), s: 0.17 },
    { key: STAND, s: 0.45 },
    { key: STAND, s: 0.15 },
  ],
}

/** the mood's clips, in the order idle.ts names them */
export const MOOD_CLIPS = { sadIn: SAD_IN, sigh: SIGH, kick: KICK, perk: PERK }

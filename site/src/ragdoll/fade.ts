/** The Posable window's figure going and a fresh one coming (scene.ts), in place of getting up: once it has lain still
 *  on the floor a moment (puppet.ts `REST_S`), or once the reader has held it up in the air too long (`HOLD_AIR_S`),
 *  it fades out where it is, and a new figure fades in at the room's middle, waving.
 *
 *  - `shown`: whole, as usual.
 *  - `out`: fading away (`FADE.out` s); presses pass through it.
 *  - `in`: the fresh figure fading in (`FADE.in` s), waving; it can be taken hold of again once it is half there.
 *
 *  A reader who asks for less motion sees both fades over `FADE.still` s, all but a swap. Pure state, stepped by the
 *  scene each frame; nothing made per frame. */

import type { Next } from './puppet'

export const FADE = {
  /** s: the figure fading away where it lies, or in the reader's grip */
  out: 0.5,
  /** s: the fresh figure fading in, waving */
  in: 0.6,
  /** s: either, for a reader who asks for less motion */
  still: 0.1,
  /** how much of the fresh figure shows before a press takes hold of it */
  press: 0.5,
}

/** s the reader may hold the figure up in the air (no part of it on the floor) before it fades in their grip */
export const HOLD_AIR_S = 4
/** m: the figure is in the air while the lowest of its surface is this far above the floor (it touches it below) */
export const AIR_CLEAR = 0.05

export type FadePhase = 'shown' | 'out' | 'in'

export interface FadeState {
  phase: FadePhase
  /** s into the phase */
  t: number
  /** 0..1: how much of the figure shows */
  vis: number
  /** s the figure has been held up in the air without a break */
  air: number
}

export function fadeState(): FadeState {
  return { phase: 'shown', t: 0, vis: 1, air: 0 }
}

const smooth = (t: number) => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t
  return c * c * (3 - 2 * c)
}

/** Start fading the figure away (from whole, or from fading in). Returns whether it started. */
export function fadeOut(s: FadeState): boolean {
  if (s.phase === 'out') return false
  // from part-way in: on from about as much as shows, not from whole
  s.t = s.phase === 'in' ? FADE.out * (1 - s.vis) : 0
  s.phase = 'out'
  s.air = 0
  return true
}

/** What a step of the fade asks of the scene: put a fresh figure in (`swap`, the old one gone), or nothing. */
export type FadeStep = 'swap' | null

/** Move the fade on by `dt` s (`still`: the reader asks for less motion). Returns `swap` the frame the figure is gone:
 *  the scene puts the fresh one in then, and it fades in from there. */
export function stepFade(s: FadeState, dt: number, still: boolean): FadeStep {
  if (s.phase === 'shown') return null
  s.t += dt
  const len = still ? FADE.still : s.phase === 'out' ? FADE.out : FADE.in
  const k = smooth(s.t / len)
  if (s.phase === 'out') {
    s.vis = 1 - k
    if (s.t < len) return null
    s.phase = 'in'
    s.t = 0
    s.vis = 0
    return 'swap'
  }
  s.vis = k
  if (s.t >= len) {
    s.phase = 'shown'
    s.t = 0
    s.vis = 1
  }
  return null
}

/** Whether a press may take hold of the figure: not while it fades away, and only once a fresh one is half there. */
export function canPress(s: FadeState): boolean {
  return s.phase !== 'out' && s.vis >= FADE.press
}

/** Count the time the figure is held up in the air (`held`: a drag in progress; `clear`: m between the floor and the
 *  lowest of the body's surface). It counts only while both hold, and starts again from nothing whenever the figure is
 *  let go or touches the floor. Returns whether it has been held up too long (it should fade now). */
export function stepAir(s: FadeState, dt: number, held: boolean, clear: number): boolean {
  s.air = held && clear > AIR_CLEAR && s.phase === 'shown' ? s.air + dt : 0
  return s.air > HOLD_AIR_S
}

/** What the figure in the reader's hands (or let go of) does next, as the scene asks each frame: settle to standing
 *  (it caught itself), go (fade away: it lies at rest on the floor, puppet.ts `REST_S`, or it has been held up in the
 *  air past `HOLD_AIR_S`), or carry on. `next`: the puppet's say; `held`: a drag in progress; `clear`: m between the
 *  floor and the lowest of its surface. Fading away already, it carries on as it is. */
export type DollStep = 'settle' | 'go' | null

export function dollStep(s: FadeState, dt: number, next: Next, held: boolean, clear: number): DollStep {
  const tooLong = stepAir(s, dt, held, clear)
  if (s.phase === 'out') return null
  if (next === 'stand') return 'settle'
  if (next === 'rest' || tooLong) return 'go'
  return null
}

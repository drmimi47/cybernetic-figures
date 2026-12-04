import { BODIES, seatedEye, type BodyType } from '../three/body'

/** Which body the Every body lineup shows (`Lineup.tsx`), how a pointer or a key picks one, and what each caption
 *  says. Pure: a state and an event give the next state.
 *
 *  Left alone, the lineup moves on to the next body every TURN_S seconds, from the adult, while it is well in view;
 *  the reader's click, tap, drag or arrow key picks a body and keeps it. Once the lineup has been off the screen and
 *  comes back, it moves on by itself again from the one shown. Asking for less motion, it starts on the adult and
 *  never moves on by itself. */

/** s each body is shown while the lineup moves on by itself (the pace the lineup kept before 2026-12-04) */
export const TURN_S = 2.6
/** the body shown first: the adult, the one default the headline sets the others against */
export const FIRST = 2
/** px: a press that has moved this far, further across than down, is a drag along the row (not a tap, not a scroll) */
export const SCRUB_PX = 6

export interface LineupCycle {
  /** the body shown */
  at: number
  /** moving on by itself */
  auto: boolean
  /** s it has been shown, while moving on by itself */
  t: number
}

export const startLineup = (reduced: boolean): LineupCycle => ({ at: FIRST, auto: !reduced, t: 0 })

/** `dt` s on, of `n` bodies: the next after each TURN_S, round to the first after the last */
export function advance(c: LineupCycle, dt: number, n: number): LineupCycle {
  if (!c.auto || n <= 0 || dt <= 0) return c
  let t = c.t + dt
  let at = c.at
  while (t >= TURN_S) {
    t -= TURN_S
    at = (at + 1) % n
  }
  return { at, auto: true, t }
}

/** the reader picks body `i`: shown, and kept */
export const pick = (_c: LineupCycle, i: number): LineupCycle => ({ at: i, auto: false, t: 0 })

/** it stops where it is (asking for less motion) */
export const hold = (c: LineupCycle): LineupCycle => (c.auto ? { at: c.at, auto: false, t: 0 } : c)

/** back on the screen after it left it: it moves on by itself again, from the one shown (never asking for less motion) */
export const wake = (c: LineupCycle, reduced: boolean): LineupCycle => (reduced || c.auto ? c : { at: c.at, auto: true, t: 0 })

/** 0..1: the line under the one shown, filling through its turn while it moves on by itself, full once kept */
export const progress = (c: LineupCycle): number => (c.auto ? Math.min(1, c.t / TURN_S) : 1)

/** The body a key moves to from `at`, of `n` (a radio group's keys: the arrows step and wrap round the ends, Home
 *  and End go to them), or -1 for any other key. */
export function keyTo(key: string, at: number, n: number): number {
  if (n <= 0) return -1
  const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[key]
  if (d) return (((at + d) % n) + n) % n
  if (key === 'Home') return 0
  if (key === 'End') return n - 1
  return -1
}

/** The column under a pointer `x` px from the lineup's left edge, of `w` px and `n` equal columns (the figures stand
 *  one to a column, at its middle), held to the row's ends. */
export function columnAt(x: number, w: number, n: number): number {
  if (!(w > 0) || n <= 0) return 0
  return Math.max(0, Math.min(n - 1, Math.floor((x / w) * n)))
}

/** a press moved `dx`, `dy` px has become a drag along the row */
export const isScrub = (dx: number, dy: number): boolean => Math.abs(dx) >= SCRUB_PX && Math.abs(dx) > Math.abs(dy)

// ---- the captions ------------------------------------------------------------------------------------------------

/** the bodies along the row, left to right */
export const ORDER: BodyType[] = ['child', 'teen', 'adult', 'elderly', 'wheelchair']

/** m: eye height in the pose shown: standing, or seated in the chair */
export const eyeOf = (t: BodyType): number => (t === 'wheelchair' ? seatedEye(BODIES[t], 0.5) : BODIES[t].eye)

/** A caption is the body's name, then these words and its eye height: the key to the dashed line drawn across the
 *  figures at the eye height of the one shown. (Until 2026-12-04 a second line gave each stature, the chair's clear
 *  width for the wheelchair user, and a short dash stood for the words.) */
export const EYE_KEY = 'Eye level'

/** a caption's eye height, as the line is drawn at it */
export const eyeText = (t: BodyType): string => `${eyeOf(t).toFixed(2)} m`

/** What a screen reader hears for a body: its caption, the name and the eye level. */
export const spokenOf = (t: BodyType): string => `${BODIES[t].label}, ${EYE_KEY.toLowerCase()} ${eyeText(t)}`

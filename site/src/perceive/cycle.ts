/** Which perceptant the Perceive window shows. Left alone, it moves on to the next every CYCLE_S seconds, so the tab
 *  plays as the others do; the reader's first click, tap or key stops it there, and from then on the window shows
 *  whoever the reader picks. Asking for less motion, it starts stopped, on the first. Pure: a state and an event give
 *  the next state. */

/** s each perceptant is shown while the window plays by itself: its sightlines drawn on and its report read (3.2 s
 *  until 2026-12-08, when the reports became messages and the field of view sightlines) */
export const CYCLE_S = 4.8
/** s the Perceive tab is shown before the row of plugins moves on by itself: all five perceptants, each kept for a
 *  point of its own (the row moves on a moment before the first would come round again). Until 2026-12-03, four of
 *  seven. */
export const PERCEIVE_HOLD = CYCLE_S * 5 - 0.2

export interface Cycle {
  /** the perceptant shown */
  at: number
  /** moving on by itself */
  auto: boolean
  /** s it has been shown, while moving on by itself */
  t: number
}

export const startCycle = (reduced: boolean): Cycle => ({ at: 0, auto: !reduced, t: 0 })

/** `dt` s on, of `n` perceptants: the next one after each CYCLE_S, round to the first after the last */
export function advance(c: Cycle, dt: number, n: number): Cycle {
  if (!c.auto || n <= 0 || dt <= 0) return c
  let t = c.t + dt
  let at = c.at
  while (t >= CYCLE_S) {
    t -= CYCLE_S
    at = (at + 1) % n
  }
  return { at, auto: true, t }
}

/** the reader picks perceptant `i`: shown, and the window stops moving on */
export const choose = (_c: Cycle, i: number): Cycle => ({ at: i, auto: false, t: 0 })

/** the reader has touched the window (a click, a tap, a key) without picking anyone: it stops where it is */
export const hold = (c: Cycle): Cycle => (c.auto ? { at: c.at, auto: false, t: 0 } : c)

/** `d` steps on from the one shown (an arrow key), round the ends */
export const step = (c: Cycle, d: number, n: number): Cycle => choose(c, (((c.at + d) % n) + n) % n)

/** 0..1: how far through its turn the one shown is, while moving on by itself */
export const progress = (c: Cycle) => (c.auto ? Math.min(1, c.t / CYCLE_S) : 0)

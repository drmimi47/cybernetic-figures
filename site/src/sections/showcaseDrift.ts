/** The showcase strip's motion (sections/Showcase.tsx), as pure maths so tests/showcase.test.ts can hold it: where the
 *  track stands (x, px, its translateX) and how fast it moves (v, px/s; negative is leftwards), wrapped to one copy of
 *  the drawings so the loop never shows a seam.
 *
 *  The track holds the drawings two or more times over, one copy `period` px wide (its gap after it included), so
 *  standing at x or at x - period looks the same: x is kept in (-period, 0]. Between drags the speed relaxes toward a
 *  target (the drift, or 0 while it rests) at `decay` per second, exponentially, and the step integrates that exactly,
 *  so a fling glides out and eases back into the drift alike at any frame rate. Nothing here allocates: `advance`
 *  writes into the state it is given, once a frame. */

export interface Drift {
  /** px, the track's translateX, kept in (-period, 0] */
  x: number
  /** px/s, negative leftwards */
  v: number
}

/** px/s the drawings drift at, leftwards (the brief: about 20-30) */
export const DRIFT_SPEED = 24
/** per second: how fast a fling's speed (or a rest's) relaxes to its target; a fling of v px/s glides about v / DECAY px */
export const DECAY = 2.6
/** px/s: the fastest a fling can leave the hand */
export const MAX_FLING = 4200
/** px a pointer must travel before a press counts as a drag (and its click is swallowed) */
export const DRAG_SLOP = 5
/** ms: a release this long after the last move carries no fling (the hand had stopped) */
export const FLING_STALE_MS = 90
/** px an arrow key moves the strip by */
export const KEY_STEP = 280

/** x wrapped into (-period, 0]: the same picture, as the track repeats every `period` px. */
export function wrap(x: number, period: number): number {
  if (!(period > 0)) return 0
  let r = x % period
  if (r > 0) r -= period
  if (r <= -period) r += period
  return r === 0 ? 0 : r // no -0
}

/** Move `s` on by `dt` seconds, its speed relaxing toward `target` px/s at `decay` per second, exactly:
 *  v(t) = target + (v0 - target) e^(-decay t), and x gains its integral. Wraps x to the period. Writes into `s`. */
export function advance(s: Drift, dt: number, target: number, decay: number, period: number): void {
  if (dt <= 0) return
  const k = Math.exp(-decay * dt)
  const excess = s.v - target
  s.x = wrap(s.x + target * dt + (excess * (1 - k)) / decay, period)
  s.v = target + excess * k
}

/** The hand's speed (px/s) after a move of `dx` px over `dt` s, smoothed with the speed before it so one jittery move
 *  does not decide a fling; clamped to MAX_FLING. */
export function handSpeed(prev: number, dx: number, dt: number): number {
  if (dt <= 0) return prev
  const now = dx / dt
  const v = 0.75 * now + 0.25 * prev
  return Math.max(-MAX_FLING, Math.min(MAX_FLING, v))
}

/** The fling a release leaves: the hand's speed, or none if the hand had stopped before letting go. */
export function releaseSpeed(hand: number, msSinceMove: number): number {
  return msSinceMove > FLING_STALE_MS ? 0 : Math.max(-MAX_FLING, Math.min(MAX_FLING, hand))
}

/** How many copies of the drawings the track needs so a window `viewport` px wide never runs past its end, at any x in
 *  (-period, 0]: one period of slack plus the window, and never fewer than two. */
export function copiesFor(viewport: number, period: number): number {
  if (!(period > 0)) return 2
  return Math.max(2, Math.ceil(viewport / period) + 1)
}

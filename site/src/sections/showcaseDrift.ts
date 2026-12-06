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

/** Where the track must stand to bring an item of the first copy into the window (the keyboard's focus on it): its
 *  middle in the window's middle, kept in (-period, 0] so it is the first copy that shows. `offset` is the item's left
 *  edge in its copy, `width` its width, `viewport` the window's. */
export function bringIntoView(offset: number, width: number, viewport: number, period: number): number {
  if (!(period > 0)) return 0
  const x = (viewport - width) / 2 - offset
  return Math.min(0, Math.max(-period + 1e-6, x))
}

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

/* ---- the wheel and the trackpad ----------------------------------------------------------------------------------
   Over the strip, a wheel or a trackpad moves it sideways instead of the page. A trackpad's fine steps move it 1:1, as
   a finger would; a mouse wheel's coarse notches (or any step given in lines or pages) are owed to the strip and paid
   out over a short exponential ease, so a notch glides instead of jumping and quick notches add up. */

/** px a line of a wheel step (deltaMode 1) stands for: three lines, about a notch of Chrome's 100 px */
export const WHEEL_LINE = 33
/** px: a pixel step this big or bigger is a mouse wheel's notch (it glides); smaller is a trackpad's (1:1) */
export const WHEEL_COARSE = 40
/** a notch moves the strip this many times its own px: a drawing is about five notches wide */
export const WHEEL_GAIN = 1.5
/** per second: how fast the px a notch owes are paid out (95% within about 0.2 s) */
export const WHEEL_EASE = 14

export interface WheelStep {
  /** px the track moves, positive rightwards */
  px: number
  /** a notch's step, paid out over the ease; otherwise a trackpad's, moved at once */
  glide: boolean
}

/** A wheel event's step: the larger of its two axes, so a sideways swipe moves the strip and so does the wheel, whose
 *  turn down (deltaY > 0) moves the drawings left, forward. Lines and pages are turned into px (`page`, the strip's
 *  width, for a page). A notch, or any step given in lines or pages, glides and takes WHEEL_GAIN. */
export function wheelDelta(dx: number, dy: number, mode: number, page: number): WheelStep {
  const d = Math.abs(dx) > Math.abs(dy) ? dx : dy
  if (!d) return { px: 0, glide: false }
  const px = d * (mode === 1 ? WHEEL_LINE : mode === 2 ? page : 1)
  const glide = mode !== 0 || Math.abs(px) >= WHEEL_COARSE
  return { px: -(glide ? px * WHEEL_GAIN : px), glide }
}

/** The shortest move that brings the track from one stand to another a whole number of periods away from `d`: a glide
 *  to an item never spins the long way round the loop. */
export function shortest(d: number, period: number): number {
  if (!(period > 0)) return d
  return d - period * Math.round(d / period)
}

/** The part of `owed` px paid out over `dt` s at `rate` per second, exactly, so the glide is the same at any frame rate:
 *  what remains falls as e^(-rate t). */
export function wheelStep(owed: number, dt: number, rate: number): number {
  if (dt <= 0) return 0
  return owed * (1 - Math.exp(-rate * dt))
}

/* ---- the enlarged drawing ----------------------------------------------------------------------------------------
   A click opens a drawing large over the page: it grows from its place in the strip (a FLIP: measured where it stands
   and where it will stand, then moved and scaled from the one to the other). */

/** ms and easing of the growth out of the strip and back into it; a gentle ease-out */
export const LIGHTBOX_MS = 500
export const LIGHTBOX_CLOSE_MS = 440
export const LIGHTBOX_EASE = 'cubic-bezier(0.25, 0.8, 0.25, 1)'
/** ms of the fade alone, with less motion asked for */
export const LIGHTBOX_FADE_MS = 160
/** ms and px of the crossfade to the drawing before or after, with the arrow keys */
export const LIGHTBOX_SWAP_MS = 340
export const LIGHTBOX_SWAP_PX = 36
/** the share of the window the enlarged drawing may fill */
export const LIGHTBOX_W = 0.92
export const LIGHTBOX_H = 0.86

export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/** Where the enlarged drawing stands: its own proportions, as large as fits LIGHTBOX_W x LIGHTBOX_H of the window but
 *  never past its natural size (so it never blurs), in the window's middle. */
export function fitLightbox(natW: number, natH: number, vw: number, vh: number): Rect {
  if (!(natW > 0 && natH > 0 && vw > 0 && vh > 0)) return { left: vw / 2, top: vh / 2, width: 0, height: 0 }
  const k = Math.min(1, (vw * LIGHTBOX_W) / natW, (vh * LIGHTBOX_H) / natH)
  const width = natW * k
  const height = natH * k
  return { left: (vw - width) / 2, top: (vh - height) / 2, width, height }
}

/** The transform (origin top left) that lays a box standing at `to` over `from`: the first frame of a FLIP. */
export function flipFrom(from: Rect, to: Rect): string {
  if (!(to.width > 0 && to.height > 0)) return 'none'
  const dx = from.left - to.left
  const dy = from.top - to.top
  return `translate(${dx}px, ${dy}px) scale(${from.width / to.width}, ${from.height / to.height})`
}

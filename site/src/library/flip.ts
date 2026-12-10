/** The hero's flipping word (story/FlipWord.tsx, story.css `.flip`), played by the film's time rather than by CSS
 *  animations, so the film can be sought to any moment and the word drawn the same (library/FlipLine.tsx): the same
 *  keyframes, durations, delays and easings as the opening's title (tokens.css --flip-*), each letter turning about the
 *  middle of its line a beat after the one before it, the word going out upwards and the next coming in from below.
 *  Pure. */

/** ms: as tokens.css --flip-in-ms, --flip-out-ms, --flip-step-ms, --flip-lead-ms */
export const FLIP_MS = { in: 620, out: 360, step: 32, lead: 140 } as const

/** degrees a letter is turned from as it comes in (-) and to as it goes out (+): story.css @keyframes flip-in, flip-out */
export const FLIP_TURN = 95

/** `cubic-bezier(x1, y1, x2, y2)` as CSS evaluates it: the curve's y at x (Newton's steps, then halving). Pure. */
export function bezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const X = (t: number) => ((ax * t + bx) * t + cx) * t
  const dX = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  const Y = (t: number) => ((ay * t + by) * t + cy) * t
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let t = x
    for (let i = 0; i < 8; i++) {
      const e = X(t) - x
      if (Math.abs(e) < 1e-6) return Y(t)
      const d = dX(t)
      if (Math.abs(d) < 1e-6) break
      t -= e / d
    }
    let lo = 0
    let hi = 1
    t = x
    for (let i = 0; i < 40; i++) {
      const v = X(t)
      if (Math.abs(v - x) < 1e-6) break
      if (v < x) lo = t
      else hi = t
      t = (lo + hi) / 2
    }
    return Y(t)
  }
}

/** tokens.css --flip-ease (coming in) and --flip-ease-out (going out) */
export const flipEase = bezier(0.2, 0.75, 0.25, 1)
export const flipEaseOut = bezier(0.5, 0, 0.75, 0)

/** A letter's look: 0..1 shown, and degrees it is turned about its line (rotateX) */
export interface Letter {
  o: number
  rot: number
}

/** Letter `i` of a word coming in from `at` s: story.css flip-in (opacity eased over its first 45%, the turn over the
 *  whole), `--flip-lead-ms` and a step a letter later. Pure. */
export function letterIn(t: number, at: number, i: number): Letter {
  const p = (t - at - (FLIP_MS.lead + i * FLIP_MS.step) / 1000) / (FLIP_MS.in / 1000)
  if (p <= 0) return { o: 0, rot: -FLIP_TURN }
  if (p >= 1) return { o: 1, rot: 0 }
  return { o: p < 0.45 ? flipEase(p / 0.45) : 1, rot: -FLIP_TURN * (1 - flipEase(p)) }
}

/** Letter `i` of a word going out from `at` s: story.css flip-out. Pure. */
export function letterOut(t: number, at: number, i: number): Letter {
  const p = (t - at - (i * FLIP_MS.step) / 1000) / (FLIP_MS.out / 1000)
  if (p <= 0) return { o: 1, rot: 0 }
  if (p >= 1) return { o: 0, rot: FLIP_TURN }
  const e = flipEaseOut(p)
  return { o: 1 - e, rot: FLIP_TURN * e }
}

/** Letter `i` of word `w` of a flipping word whose words come in at `at` (s each; the first is there from the start, as
 *  the hero's first word is), at `t`: each word goes out as the next comes in. Pure. */
export function flipLetter(t: number, at: readonly number[], w: number, i: number): Letter {
  const next = at[w + 1]
  if (next !== undefined && t >= next) return letterOut(t, next, i)
  if (w === 0) return { o: 1, rot: 0 }
  return letterIn(t, at[w], i)
}

/** The word on the line at `t`: the latest to have started coming in. Pure. */
export function flipWordAt(t: number, at: readonly number[]): number {
  let w = 0
  for (let i = 1; i < at.length; i++) if (t >= at[i]) w = i
  return w
}

/** s a whole flip takes, from the old word starting out to the new one's last letter in, for a word of `n` letters */
export const flipSpan = (n: number): number => (FLIP_MS.lead + (n - 1) * FLIP_MS.step + FLIP_MS.in) / 1000

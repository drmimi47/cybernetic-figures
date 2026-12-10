/** The demo's brief, typed into its pill the first time the window comes into view, as the opening types its own
 *  (story/Opening.tsx; the author's ask, 2026-12-09). Pure: how many of the brief's characters stand at a moment. */

/** s before the first character, once the window is in view (a beat to see the empty pill) */
export const TYPE_DELAY_S = 0.5
/** characters a second: about the opening's pace (the clinic's brief over 3.25 s) */
export const TYPE_CPS = 34
/** s the whole brief takes at most, however long it is (a long brief types faster) */
export const TYPE_MAX_S = 5
/** the share of the window that must be in view before it starts */
export const TYPE_IN_VIEW = 0.45

/** s the brief of `length` characters takes to type, from the first character to the last */
export function typeSeconds(length: number): number {
  return Math.min(length / TYPE_CPS, TYPE_MAX_S)
}

/** characters of a brief of `length` typed `t` s after the window came into view: none during the delay, then at an
 *  even pace to all of them */
export function typedCount(length: number, t: number): number {
  const s = t - TYPE_DELAY_S
  if (s <= 0) return 0
  const d = typeSeconds(length)
  if (d <= 0 || s >= d) return length
  return Math.min(length, Math.floor((length * s) / d))
}

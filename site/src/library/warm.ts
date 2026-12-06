import { nearMargin } from '../components/useNear'

/** When the library section (sections/Library.tsx) gets itself ready, so that a reader who scrolls fast from the story
 *  does not arrive at a bare night. Measured 2026-12-05 on the dev server, a scroll of 6000 px/s from the top: the
 *  section began 1.5 screens ahead (0.25 s of that scroll), painted its atlas only in the page's idle moments (0.5 s of
 *  work, which a busy page stretched to 1.5 to 5.7 s) and gave each of its nine posters a frame of its own, so the
 *  stage was a black screen for 0.9 to 1.9 s after the section came on screen (headless, the GPU free) and 3 to 9 s in
 *  a window sharing the GPU (18 fps). Now the atlas is painted from soon after the page loads, the stage is built
 *  eight screens ahead, and the words, the night and the drawing play from the start; the crowd fades in over them. */

/** ms after the page is set up before the atlas begins, in its idle moments: the opening's own build goes first */
export const PREPARE_AFTER_MS = 2500

/** screens ahead of the reader the stage (its WebGL context, the library, the figure) is built: at a fast scroll
 *  (6000 px/s) eight screens are over a second, more than the build takes once the atlas is painted (0.5 to 0.7 s) */
export const LIBRARY_WARM_SCREENS = 8

/** the rootMargin the stage is built at */
export const LIBRARY_WARM_MARGIN = nearMargin(LIBRARY_WARM_SCREENS)

/** ms of painting a step takes at most in the page's idle moments, and once the stage is wanted (a step a task then,
 *  not only when the page is idle, so a busy page cannot stretch it) */
export const IDLE_STEP_MS = 12
export const URGENT_STEP_MS = 12

/** ms of painting the next step may take: once wanted, URGENT_STEP_MS; else as long as the idle moment has left
 *  (`idleLeft`, ms, from requestIdleCallback's deadline), at least 1, at most IDLE_STEP_MS. Pure. */
export function stepBudget(urgent: boolean, idleLeft?: number): number {
  if (urgent || idleLeft === undefined) return URGENT_STEP_MS
  return Math.max(1, Math.min(IDLE_STEP_MS, idleLeft - 1))
}

/** The access plan's own clock (sections/AccessPlan.tsx): the walking adult's floor, then the wheelchair user's.
 *  Moved here from library/reel.ts on 2026-12-09, when the film was re-cut (the author's storyboard) and the access plan
 *  left it; AccessPlan.tsx is kept, out of the film, with its clock. */

const smooth = (v: number) => {
  const c = Math.max(0, Math.min(1, v))
  return c * c * (3 - 2 * c)
}

/** s into the access layer: the walking adult's floor alone until the first, the wheelchair's from the second */
export const ACCESS_TURN: [number, number] = [2.4, 3.9]

/** 0 the walking adult's floor .. 1 the wheelchair user's, `local` s into the access layer. Pure. */
export const accessK = (local: number): number => smooth((local - ACCESS_TURN[0]) / (ACCESS_TURN[1] - ACCESS_TURN[0]))

/** %: the share of the walking adult's floor reached at `k` (accessK), from the two bodies' shares (0..1). Pure. */
export const accessShare = (k: number, adult: number, wheelchair: number): number => Math.round((adult + (wheelchair - adult) * k) * 100)

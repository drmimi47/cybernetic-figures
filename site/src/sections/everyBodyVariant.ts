/** Which version of Every body (chapter 12, `sections/EveryBody.tsx`) the page shows: the one switch.
 *
 *  - `new`: the lineup as one row of five bodies to pick from, each column (the figure and its caption) one target:
 *    point to look, click or tap to keep, drag across to compare, arrow keys along the row; it moves on by itself
 *    until the reader picks, a line filling under the one shown (`Lineup.tsx`, `lineupCycle.ts`). The access plan's
 *    two buttons answer the arrow keys and its number counts with the floor (`AccessPlan.tsx`). Since 2026-12-04.
 *  - `previous`: the section as it was until then (`LineupPrevious.tsx`, `AccessPlanPrevious.tsx`): the captions
 *    answer the pointer only while it is over them, and the lineup moves on by itself again as soon as it leaves.
 *
 *  To go back, set `EVERY_BODY` to `'previous'`. To compare without changing it, add `?everybody=previous` or
 *  `?everybody=new` to the page's address. */
export type EveryBodyVariant = 'new' | 'previous'

/** the version the page shows: `new` since 2026-12-04; `'previous'` puts back the section as it was before */
export const EVERY_BODY: EveryBodyVariant = 'new'

/** The version an address's query names (`?everybody=previous` or `?everybody=new`), else `dflt`. Pure. */
export function variantOf(search: string, dflt: EveryBodyVariant = EVERY_BODY): EveryBodyVariant {
  try {
    const q = new URLSearchParams(search).get('everybody')
    return q === 'previous' || q === 'new' ? q : dflt
  } catch {
    return dflt
  }
}

/** The version this page shows: the address's `?everybody=` if it names one, else `EVERY_BODY`. */
export const everyBodyVariant = (): EveryBodyVariant => variantOf(globalThis.location?.search ?? '')

/** The Plugins row's timer. Left alone, the row moves on to the next tab once the one shown has played one pass of its
 *  loop (each tab's `hold`). A touch (a tab picked, a click, tap or key in the section) stops it there; once the reader
 *  has left it alone for IDLE_S, it moves on by itself again (decided 2026-12-02; until then the first touch stopped it
 *  for good). Asking for less motion, it never moves on by itself. Pure. */

/** s without a touch before the row plays by itself again */
export const IDLE_S = 8

/** The row plays by itself: the reader asks for motion and has not touched it for IDLE_S s. */
export const rowPlays = (idle: number, reduced: boolean): boolean => !reduced && idle >= IDLE_S

/** The row moves on from the tab shown for `since` s, which holds `hold` s, the reader's last touch `idle` s ago. */
export const rowMovesOn = (since: number, hold: number, idle: number, reduced: boolean): boolean =>
  rowPlays(idle, reduced) && since >= hold

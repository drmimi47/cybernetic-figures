import { isZoomChord, withCommand } from '../zoom'

/** The new demo window's undo and redo (demo/DemoApp.tsx): each edit records the window as it stood before it (a
 *  Populate, a plan picked, a figure moved or turned, a joint bent, a pose picked, the style, the lens, a layer's
 *  influence or eye, a walk), a drag one step however long. Undo steps back to the last one recorded and keeps where it
 *  stood for redo; a new edit after an undo drops what could be redone. Pure: tests/demo_ui.test.ts holds it. */

export interface History<T> {
  past: T[]
  future: T[]
}

/** steps kept back; older ones are let go */
export const HISTORY_MAX = 80

export const emptyHistory = <T>(): History<T> => ({ past: [], future: [] })

/** An edit is about to be made: `now` (the window before it) is kept to go back to, and nothing can be redone. */
export function record<T>(h: History<T>, now: T, max = HISTORY_MAX): History<T> {
  const past = [...h.past, now]
  return { past: past.length > max ? past.slice(past.length - max) : past, future: [] }
}

/** Back one step from `now`: the history after it and the window to show, or null if there is nothing to undo. */
export function undo<T>(h: History<T>, now: T): { h: History<T>; to: T } | null {
  if (!h.past.length) return null
  const to = h.past[h.past.length - 1]
  return { h: { past: h.past.slice(0, -1), future: [now, ...h.future] }, to }
}

/** Forward one step from `now`, or null if there is nothing to redo. */
export function redo<T>(h: History<T>, now: T): { h: History<T>; to: T } | null {
  if (!h.future.length) return null
  const [to, ...future] = h.future
  return { h: { past: [...h.past, now], future }, to }
}

/** The key chord's meaning: Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z and Ctrl+Y redo; anything else (a zoom chord above
 *  all, src/zoom.ts) null, left to the browser. */
export function chordOf(e: { key: string; code?: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey?: boolean }): 'undo' | 'redo' | null {
  if (!withCommand(e) || isZoomChord(e) || e.altKey) return null
  const k = e.key.toLowerCase()
  if (k === 'z') return e.shiftKey ? 'redo' : 'undo'
  if (k === 'y' && e.ctrlKey && !e.metaKey && !e.shiftKey) return 'redo'
  return null
}

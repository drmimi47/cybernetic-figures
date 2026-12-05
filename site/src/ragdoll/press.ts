/** A press on the Posable window's figure (sections/Posable.tsx), told as a click or a drag: a drag once the pointer
 *  has moved a few pixels from where it went down, or once it has been held there a moment (taken hold of and still);
 *  a click if it comes up before either. */

export const PRESS = {
  /** CSS px a mouse, and a finger, may move before a press is a drag */
  mouse: 5,
  touch: 10,
  /** ms a press may be held still before it is a drag (taken hold of) */
  holdMs: 260,
}

export type PressKind = 'click' | 'drag' | 'pending'

/** A press that has moved `movedPx` from where it went down and been held `heldMs`; `ended`: it has come up. */
export function classifyPress(movedPx: number, heldMs: number, ended: boolean, touch = false): PressKind {
  if (movedPx > (touch ? PRESS.touch : PRESS.mouse)) return 'drag'
  if (heldMs >= PRESS.holdMs) return 'drag'
  return ended ? 'click' : 'pending'
}

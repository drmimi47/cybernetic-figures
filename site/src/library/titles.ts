/** The film's words (sections/Library.tsx, library/reel.ts): each line comes in a word at a time, as a title in a product
 *  film does (after motif.io's film, studied 2026-12-08: its lines typed in on the picture, never a card sliding up),
 *  each word rising a little out of a soft blur into place, eased out; and goes out all at once, quicker, drifting up a
 *  touch. Everything here is a pure function of the film's time, so a line can be sought to and drawn the same; the
 *  page writes each word's style only when it changes (`paintWords`). */

/** s: a word coming in, the wait before the next starts, and a line going out */
export const WORD_IN = 0.7
export const WORD_STAGGER = 0.055
export const LINE_OUT = 0.45
/** em a word rises from as it comes in, and drifts up by as its line goes */
export const WORD_RISE = 0.32
export const LINE_DRIFT = 0.12
/** px of blur a word comes in from */
export const WORD_BLUR = 6

/** A line on the film: when its first word starts in, and when it starts out (s, on the clock it is painted by) */
export interface Cue {
  in: number
  out: number
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
/** eased out, fast then settling (cubic) */
export const easeOut = (v: number) => 1 - (1 - clamp01(v)) ** 3
/** eased in and out (the smoothstep) */
export const smooth = (v: number) => {
  const c = clamp01(v)
  return c * c * (3 - 2 * c)
}
/** eased in and out, stronger at the ends than `smooth` (quintic): for the camera and the frame's moves */
export const ease = (v: number) => {
  const c = clamp01(v)
  return c * c * c * (c * (c * 6 - 15) + 10)
}

/** Word `i`'s look at `t` on cue `c`: opacity, em it sits below its place (negative: above), px of blur. Pure. */
export function wordAt(t: number, c: Cue, i: number): { o: number; y: number; blur: number } {
  const k = easeOut((t - c.in - i * WORD_STAGGER) / WORD_IN)
  const g = smooth((t - c.out) / LINE_OUT)
  return { o: k * (1 - g), y: (1 - k) * WORD_RISE - g * LINE_DRIFT, blur: (1 - k) * WORD_BLUR }
}

/** 0..1: how far a line of `n` words is on the film at `t`, its last word's coming in against its going out: what
 *  quietens the library under it (scene.ts `hush`). Pure. */
export function lineShown(t: number, c: Cue, n = 1): number {
  const first = easeOut((t - c.in) / WORD_IN)
  const last = easeOut((t - c.in - (n - 1) * WORD_STAGGER) / WORD_IN)
  return clamp01(Math.max(first * 0.6, last) * (1 - smooth((t - c.out) / LINE_OUT)))
}

/** s: when the last word of a line of `n` words is whole */
export const lineIn = (c: Cue, n: number) => c.in + (n - 1) * WORD_STAGGER + WORD_IN

/** the words of a line, as it is split on the page */
export const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean)

/** Each word of `el` (its `.w` spans, in order) styled for `t` on cue `c`; written only where it changed. */
export function paintWords(el: HTMLElement | null, t: number, c: Cue): void {
  if (!el) return
  const ws = el.querySelectorAll<HTMLElement>('.w')
  ws.forEach((w, i) => {
    const { o, y, blur } = wordAt(t, c, i)
    const key = `${o.toFixed(3)}|${y.toFixed(3)}|${blur.toFixed(1)}`
    if (w.dataset.k === key) return
    w.dataset.k = key
    w.style.opacity = o.toFixed(3)
    w.style.transform = y ? `translate3d(0, ${y.toFixed(3)}em, 0)` : ''
    w.style.filter = blur > 0.05 ? `blur(${blur.toFixed(1)}px)` : ''
  })
  const on = ws.length ? Number(ws[0].style.opacity) > 0.001 || Number(ws[ws.length - 1].style.opacity) > 0.001 : false
  if (el.dataset.on !== String(on)) {
    el.dataset.on = String(on)
    el.style.visibility = on ? 'visible' : 'hidden'
  }
}

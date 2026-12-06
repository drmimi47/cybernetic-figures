/** The browser's own page zoom (Ctrl/Cmd with -, + or =, 0, and Ctrl + wheel) is left to the browser everywhere on the
 *  site. A key handler steps aside when Ctrl or Cmd is held (`withCommand`), so it never takes a chord the browser
 *  means for itself, a zoom chord least of all (`isZoomChord`); a wheel handler lets a wheel with Ctrl held pass
 *  (a mouse's Ctrl + wheel, a trackpad's pinch). Zooming changes the CSS size of the page and `devicePixelRatio`: a
 *  canvas follows both (`watchSize`, `syncPixelRatio`), so it is redrawn sharp at every zoom. */

/** the modifier keys a keyboard or wheel event carries */
export interface Modifiers {
  ctrlKey: boolean
  metaKey: boolean
}

/** Ctrl or Cmd held: the browser's chords (zoom, find, tabs, history), which a page's own keys leave alone. Pure. */
export function withCommand(e: Modifiers): boolean {
  return e.ctrlKey || e.metaKey
}

/** the keys of the page zoom chords: out (- and its shifted _), in (= and its shifted +), and back to 100% (0) */
export const ZOOM_KEYS: readonly string[] = ['-', '_', '=', '+', '0']
/** the same keys by their place on the keyboard (any layout), the number pad's among them */
export const ZOOM_CODES: readonly string[] = ['Minus', 'Equal', 'Digit0', 'NumpadSubtract', 'NumpadAdd', 'Numpad0']

/** A page zoom chord: Ctrl or Cmd with -, + or =, or 0 (by key or by its place on the keyboard). Pure. */
export function isZoomChord(e: Modifiers & { key: string; code?: string }): boolean {
  return withCommand(e) && (ZOOM_KEYS.includes(e.key) || ZOOM_CODES.includes(e.code ?? ''))
}

/** device px a CSS px, held to `cap` (the most a view draws at): it changes as the page is zoomed */
export function pixelRatio(cap: number): number {
  return Math.min(cap, window.devicePixelRatio || 1)
}

/** a renderer's pixel ratio, read and set (three.js's WebGLRenderer, an EffectComposer) */
export interface HasPixelRatio {
  getPixelRatio(): number
  setPixelRatio(value: number): void
}

/** Set `r`'s pixel ratio to the page's as it is now, held to `cap`; true if it changed. Set only on a change, as
 *  setting it clears the canvas. Call it before the renderer's `setSize`. */
export function syncPixelRatio(r: HasPixelRatio, cap: number): boolean {
  const want = pixelRatio(cap)
  if (r.getPixelRatio() === want) return false
  r.setPixelRatio(want)
  return true
}

/** Call `cb` each time `devicePixelRatio` changes (the page zoomed, the window moved to another screen), until the
 *  returned function is called. A media query matches the ratio as it is, and is made again for the new one. */
export function onPixelRatioChange(cb: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  let mq: MediaQueryList | null = null
  const fire = () => {
    arm()
    cb()
  }
  const arm = () => {
    mq?.removeEventListener('change', fire)
    mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
    mq.addEventListener('change', fire)
  }
  arm()
  return () => {
    mq?.removeEventListener('change', fire)
    mq = null
  }
}

/** Call `fit` now, whenever `el`'s box changes size, and whenever `devicePixelRatio` changes (a zoom may leave a box
 *  set in CSS px its size, and still want its canvas drawn at the new ratio); returns the function that stops it. */
export function watchSize(el: Element, fit: () => void, { now = true }: { now?: boolean } = {}): () => void {
  const ro = new ResizeObserver(() => fit())
  ro.observe(el)
  const off = onPixelRatioChange(fit)
  if (now) fit()
  return () => {
    ro.disconnect()
    off()
  }
}

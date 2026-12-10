/** The demo window in the browser's full screen (demo/DemoApp.tsx, the round button at the bottom right): the Fullscreen
 *  API on the window's frame (sections/Demo.tsx `.demo__frame`), with Safari's prefixed calls where the plain ones are
 *  missing. A request the browser refuses (no user gesture, a frame that forbids it) changes nothing and says nothing. */

type FullDoc = Pick<Document, 'fullscreenElement' | 'exitFullscreen' | 'addEventListener' | 'removeEventListener'> & {
  webkitFullscreenElement?: Element | null
  webkitExitFullscreen?: () => void
}
type FullEl = Pick<Element, 'requestFullscreen'> & { webkitRequestFullscreen?: () => void }

/** the element shown full screen now, if any */
export function fullElement(doc: FullDoc = document): Element | null {
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null
}

/** a promise or a plain call, its refusal swallowed */
function quietly(call: () => unknown): void {
  try {
    const r = call()
    if (r && typeof (r as Promise<unknown>).catch === 'function') (r as Promise<unknown>).catch(() => {})
  } catch {
    // refused: the window stays as it was
  }
}

/** `el` into full screen, or out of it if it is shown so now */
export function toggleFull(el: Element | null, doc: FullDoc = document): void {
  if (!el) return
  if (fullElement(doc)) {
    if (typeof doc.exitFullscreen === 'function') quietly(() => doc.exitFullscreen())
    else if (doc.webkitExitFullscreen) quietly(() => doc.webkitExitFullscreen!())
    return
  }
  const e = el as unknown as FullEl
  if (typeof e.requestFullscreen === 'function') quietly(() => e.requestFullscreen({ navigationUI: 'hide' }))
  else if (e.webkitRequestFullscreen) quietly(() => e.webkitRequestFullscreen!())
}

/** calls back with whether `el` is the one shown full screen, on each change (Esc, the button, the browser); returns a stop */
export function watchFull(el: () => Element | null, on: (full: boolean) => void, doc: FullDoc = document): () => void {
  const changed = () => {
    const at = el()
    on(!!at && fullElement(doc) === at)
  }
  doc.addEventListener('fullscreenchange', changed)
  doc.addEventListener('webkitfullscreenchange', changed)
  return () => {
    doc.removeEventListener('fullscreenchange', changed)
    doc.removeEventListener('webkitfullscreenchange', changed)
  }
}

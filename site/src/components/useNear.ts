import { useEffect, useState, type RefObject } from 'react'
import { openingAllows } from '../story/progress'

/** Screens ahead of the reader a section's 3D scene starts to be built (its WebGL context, light and shaders, about
 *  0.5 to 1 s of steps, three/build.ts). One screen (900 px, until 2026-12-05) was 0.15 s of a fast scroll: the reader
 *  arrived at an empty window that filled in up to a second later. Three screens give the build its time at a fast
 *  flick, and the builds still start one after another, the one nearest the screen first (three/build.ts `queued`). */
export const WARM_SCREENS = 3

/** An IntersectionObserver's rootMargin that reaches `screens` screen heights above and below the screen. Pure. */
export function nearMargin(screens: number): string {
  return `${Math.round(Math.max(0, screens) * 100)}% 0px`
}

/** the rootMargin a section's scene is built at: WARM_SCREENS ahead */
export const WARM_MARGIN = nearMargin(WARM_SCREENS)

/** True once the element has come within `margin` of the screen, and from then on. A 3D scene is built then rather
 *  than on mount, so the page's first second goes to the opening; and, wherever the page's order puts it, not before
 *  the opening's first play allows (story/progress.ts `openingAllows`: at once unless the opening is on the screen). */
export function useNear(ref: RefObject<Element | null>, margin = WARM_MARGIN): boolean {
  const [near, setNear] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || near) return
    let alive = true
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        void openingAllows().then(() => alive && setNear(true))
      },
      { rootMargin: margin },
    )
    io.observe(el)
    return () => {
      alive = false
      io.disconnect()
    }
  }, [ref, margin, near])
  return near
}

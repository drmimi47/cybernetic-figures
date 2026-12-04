import { useEffect, useState, type RefObject } from 'react'

/** True once the element has come within `margin` of the screen, and from then on. A 3D scene below the story is
 *  built then rather than on mount, so the page's first second goes to the story's opening. */
export function useNear(ref: RefObject<Element | null>, margin = '100% 0px'): boolean {
  const [near, setNear] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || near) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        setNear(true)
      },
      { rootMargin: margin },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [ref, margin, near])
  return near
}

import { useEffect, useState } from 'react'

export interface PageAt {
  /** a `[data-theme="dark"]` section lies under the line */
  dark: boolean
  /** the `[data-label]` section under the line, if any */
  label: string | null
  id: string | null
}

/** What lies under a horizontal line of the screen (px from the top, or from the bottom when negative), updated
 *  on scroll and resize. The nav and the pill use it to match the section beneath them. */
export function usePageAt(y: number): PageAt {
  const [at, setAt] = useState<PageAt>({ dark: false, label: null, id: null })
  useEffect(() => {
    let raf = 0
    const check = () => {
      raf = 0
      const line = y >= 0 ? y : window.innerHeight + y
      const under = (sel: string) => {
        for (const el of document.querySelectorAll<HTMLElement>(sel)) {
          const r = el.getBoundingClientRect()
          if (r.top <= line && r.bottom > line) return el
        }
        return null
      }
      const dark = under('[data-theme="dark"]') !== null
      // the last labelled section begun above the line, so a margin between two sections keeps the one before
      let sec: HTMLElement | null = null
      for (const el of document.querySelectorAll<HTMLElement>('[data-label]')) {
        if (el.getBoundingClientRect().top <= line) sec = el
      }
      const label = sec?.dataset.label ?? null
      const id = sec?.id || null
      setAt((a) => (a.dark === dark && a.label === label && a.id === id ? a : { dark, label, id }))
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(check)
    }
    check()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [y])
  return at
}

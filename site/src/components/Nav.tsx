import { useEffect, useRef, useState } from 'react'
import { NAME, PILOT, PILOT_HREF } from '../brand'
import { go } from '../App'
import Mark from './Mark'
import { usePageAt } from './usePageAt'
import './chrome.css'

/** (A "How it works" link to the story's Pose chapter was here until 2026-12-02, and a Manifesto link until
 *  2026-12-10, when the manifesto page went: the call to action stands alone.) */

/** the page's top 8 px, unseen: once it is off the screen the reader is more than 8 px down */
const TOP_STRIP: React.CSSProperties = { position: 'absolute', top: 0, left: 0, width: 1, height: 8, pointerEvents: 'none', visibility: 'hidden' }

export default function Nav({ solid = false }: { solid?: boolean }) {
  // frosted once the reader starts down the page (chrome.css: the floating pill): more than 8 px down, told by an
  // observer of the page's top 8 px going off the screen. Reading window.scrollY on every scroll laid the page out
  // there and then, before the frame's own layout: 0.34 ms a scrolled frame (measured 2026-12-08, the build).
  const [scrolled, setScrolled] = useState(false)
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = top.current
    if (!el) return
    const io = new IntersectionObserver((entries) => setScrolled(!entries[entries.length - 1].isIntersecting))
    io.observe(el)
    return () => io.disconnect()
  }, [])
  // dark only over a dark section (Values)
  const under = usePageAt(30)
  return (
    <>
      <div ref={top} aria-hidden="true" style={TOP_STRIP} />
      <header className={`nav${scrolled || solid ? ' is-scrolled' : ''}${under.dark ? ' is-dark' : ''}`}>
        <div className="nav__inner">
          <a className="nav__brand" href="/" onClick={link('/')} aria-label={`${NAME}, home`}>
            <Mark size={26} />
            <span>{NAME}</span>
          </a>
          <nav className="nav__links" aria-label="Main">
            {/* the one call to action (brand.ts: a placeholder until the author has the real one) */}
            <a className="btn btn--accent btn--sm nav__cta" {...to(PILOT_HREF)}>
              {PILOT}
            </a>
          </nav>
        </div>
      </header>
    </>
  )
}

/** A link's href and, for one of the site's own ('/...'), its click (`link`); any other (a mail link, another site)
 *  is left to the browser. */
export function to(href: string) {
  return href.startsWith('/') ? { href, onClick: link(href) } : { href }
}

/** In-page anchors scroll smoothly; other paths change the page without a reload. */
export function link(href: string) {
  return (e: React.MouseEvent) => {
    const [path, hash] = href.split('#')
    if (e.metaKey || e.ctrlKey) return
    e.preventDefault()
    const here = window.location.pathname
    if ((path || '/') !== here) {
      go(path || '/')
      if (hash) requestAnimationFrame(() => setTimeout(() => scrollToId(hash), 60))
      return
    }
    if (hash) scrollToId(hash)
    else window.scrollTo({ top: 0, behavior: 'smooth' })
  }
}

export function scrollToId(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // a chapter is read with its middle at the screen's middle
  const r = el.getBoundingClientRect()
  const top = window.scrollY + r.top + (el.classList.contains('chapter') ? r.height / 2 - window.innerHeight / 2 : -72)
  window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' })
}

import { useEffect, useState } from 'react'
import { NAME, PILOT, PILOT_HREF } from '../brand'
import { go } from '../App'
import Mark from './Mark'
import { usePageAt } from './usePageAt'
import './chrome.css'

/** (A "How it works" link to the story's Pose chapter was here until 2026-12-02.) */
const LINKS = [{ href: '/manifesto', label: 'Manifesto' }]

export default function Nav({ solid = false }: { solid?: boolean }) {
  // frosted once the reader starts down the page (chrome.css: the floating pill)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  // dark only over a dark section (Values)
  const under = usePageAt(30)
  return (
    <header className={`nav${scrolled || solid ? ' is-scrolled' : ''}${under.dark ? ' is-dark' : ''}`}>
      <div className="nav__inner">
        <a className="nav__brand" href="/" onClick={link('/')} aria-label={`${NAME}, home`}>
          <Mark size={26} />
          <span>{NAME}</span>
        </a>
        <nav className="nav__links" aria-label="Main">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} onClick={link(l.href)}>
              {l.label}
            </a>
          ))}
          {/* the one call to action (brand.ts: a placeholder until the author has the real one) */}
          <a className="btn btn--accent btn--sm nav__cta" {...to(PILOT_HREF)}>
            {PILOT}
          </a>
        </nav>
      </div>
    </header>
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

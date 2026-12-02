import { useEffect, useState } from 'react'
import { NAME } from '../brand'
import { go } from '../App'
import { useStory } from '../story/progress'
import Mark from './Mark'
import { usePageAt } from './usePageAt'
import './chrome.css'

/** The links; on the other order of the story (/next) its in-page links stay on it, "How it works" at its tilt. */
function links(path: string) {
  const next = path.startsWith('/next')
  const home = next ? '/next' : '/'
  return [
    { href: `${home}#${next ? 'pose' : 'read'}`, label: 'How it works' },
    { href: `${home}#every-body`, label: 'Every body' },
    { href: `${home}#plugins`, label: 'Plugins' },
    { href: '/manifesto', label: 'Manifesto' },
  ]
}

export default function Nav({ solid = false }: { solid?: boolean }) {
  const { dark, inStory } = useStory()
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  const under = usePageAt(30)
  const isDark = (!solid && dark && inStory) || under.dark
  return (
    <header className={`nav${scrolled || solid ? ' is-scrolled' : ''}${isDark ? ' is-dark' : ''}`}>
      <div className="nav__inner">
        <a className="nav__brand" href="/" onClick={link('/')} aria-label={`${NAME}, home`}>
          <Mark size={26} />
          <span>{NAME}</span>
        </a>
        <nav className="nav__links" aria-label="Main">
          {links(window.location.pathname).map((l) => (
            <a key={l.href} href={l.href} onClick={link(l.href)}>
              {l.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  )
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

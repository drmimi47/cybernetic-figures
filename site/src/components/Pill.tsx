import { useEffect, useRef, useState } from 'react'
import { NAME } from '../brand'
import { CHAPTERS } from '../story/script'
import { story, useStory } from '../story/progress'
import { link, scrollToId } from './Nav'
import { usePageAt } from './usePageAt'
import './chrome.css'

/** The sections after the story, in order, for the pill's step button. */
const AFTER = ['library', 'every-body', 'plugins', 'render-prompt', 'system', 'compare', 'values', 'closing']

/** The small bar at the foot of the screen: where the reader is, a way to step on, and the one action. */
export default function Pill() {
  const { chapter, inStory } = useStory()
  const under = usePageAt(-40)
  const bar = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      raf = requestAnimationFrame(tick)
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, Math.max(0, story.progress)).toFixed(4)})`
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  // out of the way while the opening (#top) fills the screen: the band showing at its foot points on
  const [onOpening, setOnOpening] = useState(true)
  useEffect(() => {
    const check = () => {
      const el = document.getElementById('top')
      setOnOpening(!!el && el.getBoundingClientRect().bottom > window.innerHeight * 0.6)
    }
    check()
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    return () => {
      window.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
    }
  }, [])
  const c = CHAPTERS[chapter]
  const next = CHAPTERS[chapter + 1]
  // after the story: the section's own label, and a step to the next section (back to the start from the last)
  const after = !inStory && under.id ? AFTER.indexOf(under.id) : -1
  const atEnd = under.id === 'footer'
  const nextAfter = after >= 0 ? AFTER[after + 1] : inStory || atEnd ? null : AFTER[0]
  const step = () => {
    if (inStory) scrollToId(next ? next.id : AFTER[0])
    else if (nextAfter) scrollToId(nextAfter)
    else window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const label = inStory ? (chapter > 0 ? c.label : NAME) : (under.label ?? NAME)
  const index = inStory ? String(chapter).padStart(2, '0') : after >= 0 ? String(CHAPTERS.length + after).padStart(2, '0') : '↺'
  const toTop = !inStory && !nextAfter
  // the chapter or section under the pill, which gives its index the ink that place owns (styles/tokens.css)
  const at = inStory ? c.id : (under.id ?? undefined)
  return (
    <div
      className={`pill${under.dark ? ' is-dark' : ''}${onOpening ? ' is-away' : ''}`}
      data-at={at}
      role="navigation"
      aria-label="Page progress"
    >
      <button className="pill__step" type="button" onClick={step} aria-label={toTop ? 'Back to the top' : 'Next section'}>
        <span className="pill__index">{index}</span>
        <span className="pill__label">{label}</span>
        <span className={`pill__next${toTop ? ' is-up' : ''}`} aria-hidden="true">
          ↓
        </span>
        <span className="pill__track" aria-hidden="true">
          <span className="pill__bar" ref={bar} />
        </span>
      </button>
      <a className="pill__cta" href="/manifesto" onClick={link('/manifesto')}>
        Manifesto
      </a>
    </div>
  )
}

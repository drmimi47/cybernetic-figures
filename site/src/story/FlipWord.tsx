import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/** A word that flips to another, letter by letter, as a split-flap board does (the opening's title, 2026-12-08: the
 *  author's "Figures designed for your projects", its last word swapping with the drawing on screen). The word going out
 *  and the word coming in stand in one cell, each letter turning on its own a beat after the one before it
 *  (story.css `.flip`); the one going out is dropped once it has turned, so the line is as wide as the word it says.
 *  Drawn only: the h1 says its line once for a screen reader (Opening.tsx). Each letter carries the inks' sweep across
 *  the whole word (its offset and the word's width, measured), so the word reads as one stroke of the gradient. */
export default function FlipWord({ word, className = '' }: { word: string; className?: string }) {
  const [now, setNow] = useState(word)
  const [was, setWas] = useState<string | null>(null)
  const [turn, setTurn] = useState(0)
  // a new word: the one on screen goes out as it comes in (state adjusted while rendering, React's way for this)
  if (word !== now) {
    setWas(now)
    setNow(word)
    setTurn(turn + 1)
  }

  const box = useRef<HTMLSpanElement>(null)
  // the sweep across each word: every letter's own offset in it, and the word's width
  useLayoutEffect(() => {
    for (const w of box.current?.querySelectorAll<HTMLElement>('.flip__word') ?? []) {
      w.style.setProperty('--w', `${w.offsetWidth}px`)
      for (const c of w.children as HTMLCollectionOf<HTMLElement>) c.style.setProperty('--x', `${c.offsetLeft}px`)
    }
  }, [now, was])

  // The cell's width eases from the word going out to the word coming in, so the line round it (the opening's "your",
  // centred with it) glides to its new place instead of jumping when the old word is dropped (2026-12-08, the author:
  // "a strange stutter since the cycling word varies in length"). Held in em, so it scales with the title's type as
  // the window does; measured once a word changes and once the serif has loaded, never in a frame loop.
  const width = useRef<number | null>(null)
  useLayoutEffect(() => {
    const el = box.current
    const to = el && wordWidth(el)
    if (!el || to === null) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (width.current !== null && width.current !== to && !still) {
      el.style.transition = 'none'
      el.style.width = `${width.current}em`
      void el.offsetWidth // the old width laid out before the glide starts
      el.style.transition = 'width calc(var(--flip-lead-ms) + var(--flip-in-ms)) var(--flip-ease)'
    } else el.style.transition = 'none'
    el.style.width = `${to}em`
    width.current = to
  }, [now])
  // a word measured in the fallback face while the serif was still loading: measured again once it has (not while a
  // glide is under way, which it would cut short)
  useEffect(() => {
    let alive = true
    document.fonts?.ready.then(() => {
      const el = box.current
      const to = el && wordWidth(el)
      if (!alive || !el || to === null || el.style.transition !== 'none') return
      el.style.width = `${to}em`
      width.current = to
    })
    return () => {
      alive = false
    }
  }, [])

  return (
    <span className={`flip ${className}`} ref={box} aria-hidden="true">
      {was !== null && (
        <span
          key={`out-${turn}`}
          className="flip__word flip__word--out"
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget.lastElementChild) setWas(null)
          }}
        >
          {letters(was)}
        </span>
      )}
      <span key={`in-${turn}`} className={`flip__word${turn > 0 ? ' flip__word--in' : ''}`}>
        {letters(now)}
      </span>
    </span>
  )
}

function letters(w: string) {
  return [...w].map((c, i) => (
    <span key={i} className="flip__ch" style={{ '--i': i } as React.CSSProperties}>
      {c === ' ' ? ' ' : c}
    </span>
  ))
}

/** em: the width of the word coming in (the one not going out), in the cell's own type size; null before it is laid out */
function wordWidth(el: HTMLElement): number | null {
  const word = el.querySelector<HTMLElement>('.flip__word:not(.flip__word--out)')
  const em = parseFloat(getComputedStyle(el).fontSize)
  return word && em ? word.offsetWidth / em : null
}

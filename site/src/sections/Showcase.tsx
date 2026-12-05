import { useEffect, useRef, useState, type CSSProperties } from 'react'
import Reveal from '../components/Reveal'
import { useReducedMotion } from '../components/useReducedMotion'
import { SHOWCASE_COPY, SHOWCASE_ITEMS, type ShowcaseItem } from './showcaseCopy'
import {
  advance,
  copiesFor,
  DECAY,
  DRAG_SLOP,
  DRIFT_SPEED,
  handSpeed,
  KEY_STEP,
  releaseSpeed,
  wrap,
  type Drift,
} from './showcaseDrift'
import './showcase.css'

/** Drawn with Figurant (added 2026-12-05), after Rayon's "Made by interior designers with Rayon.": a centred heading
 *  and one line over a row of drawings that runs off both edges of the window and drifts slowly leftwards, forever.
 *  Placed after Render and before the system: by then the reader has seen a figure placed, posed and drawn, and the row
 *  shows how many more there are (pages/order.ts). No button under the heading: there is no gallery page yet.
 *
 *  The row is one track, moved by a transform each frame (showcaseDrift.ts holds the maths): the drawings two or more
 *  times over, wrapped every copy's width so the loop has no seam, the copies after the first hidden from a screen
 *  reader. A press grabs it, a drag scrubs it either way, and a fling glides out and eases back into the drift; a drag
 *  never fires a click. A touch swipes it sideways and still scrolls the page up and down (touch-action: pan-y). It
 *  rests while a mouse is over it, while the keyboard is on it (the arrow keys move it) and while it is off the
 *  screen (the frame loop stops); with less motion asked for it never drifts, but still drags. Its drawings and words
 *  are showcaseCopy.ts's. */
export default function Showcase() {
  const reduced = useReducedMotion()
  const reducedRef = useRef(reduced)
  const wakeRef = useRef<() => void>(() => {})
  const viewport = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const firstSet = useRef<HTMLUListElement>(null)
  const [copies, setCopies] = useState(2)

  useEffect(() => {
    reducedRef.current = reduced
    wakeRef.current()
  }, [reduced])

  useEffect(() => {
    const vp = viewport.current
    const tr = track.current
    const set = firstSet.current
    if (!vp || !tr || !set) return

    const s: Drift = { x: 0, v: reducedRef.current ? 0 : -DRIFT_SPEED }
    let period = 0
    let raf = 0
    let last = 0
    let visible = false
    let hovered = false
    let focused = false
    let swallowClick = false
    // the press under way: its pointer, where the track and the pointer stood at the press, the last move
    let press: { id: number; x0: number; p0: number; p: number; t: number; hand: number; moved: boolean } | null =
      null

    const target = () => (reducedRef.current || hovered || focused ? 0 : -DRIFT_SPEED)
    const paint = () => {
      tr.style.transform = `translate3d(${s.x}px, 0, 0)`
    }

    const frame = (t: number) => {
      raf = 0
      const dt = last ? Math.min((t - last) / 1000, 0.1) : 0
      last = t
      if (!press) advance(s, dt, target(), DECAY, period)
      paint()
      // at rest with nothing to do: stop the loop until something wakes it
      if (!press && target() === 0 && Math.abs(s.v) < 0.5) {
        s.v = 0
        return
      }
      if (visible) raf = requestAnimationFrame(frame)
    }
    const wake = () => {
      if (raf || !visible) return
      last = 0
      raf = requestAnimationFrame(frame)
    }
    const sleep = () => {
      cancelAnimationFrame(raf)
      raf = 0
    }
    wakeRef.current = wake

    // one copy's width (its trailing gap included) and how many copies fill the window: on resize, never per frame
    const measure = () => {
      period = set.getBoundingClientRect().width
      s.x = wrap(s.x, period)
      setCopies(copiesFor(vp.clientWidth, period))
      paint()
    }
    const ro = new ResizeObserver(measure)
    ro.observe(set)
    ro.observe(vp)

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (visible) wake()
      else sleep()
    })
    io.observe(vp)

    const onDown = (e: PointerEvent) => {
      if (press || (e.pointerType === 'mouse' && e.button !== 0)) return
      press = { id: e.pointerId, x0: s.x, p0: e.clientX, p: e.clientX, t: e.timeStamp, hand: 0, moved: false }
      s.v = 0 // the hand holds it still
      wake()
    }
    const onMove = (e: PointerEvent) => {
      if (!press || e.pointerId !== press.id) return
      const dx = e.clientX - press.p
      const dt = (e.timeStamp - press.t) / 1000
      if (!press.moved && Math.abs(e.clientX - press.p0) > DRAG_SLOP) {
        press.moved = true
        vp.classList.add('is-dragging')
        try {
          vp.setPointerCapture(e.pointerId)
        } catch {
          // the pointer is gone already
        }
      }
      press.hand = handSpeed(press.hand, dx, dt)
      press.p = e.clientX
      press.t = e.timeStamp
      s.x = wrap(press.x0 + (e.clientX - press.p0), period)
      wake()
    }
    const onUp = (e: PointerEvent) => {
      if (!press || e.pointerId !== press.id) return
      // a cancel (the page took the touch to scroll it) leaves no fling
      s.v = press.moved && e.type === 'pointerup' ? releaseSpeed(press.hand, e.timeStamp - press.t) : 0
      swallowClick = press.moved
      press = null
      vp.classList.remove('is-dragging')
      if (vp.hasPointerCapture(e.pointerId)) vp.releasePointerCapture(e.pointerId)
      wake()
    }
    // a drag ends in a click where it is let go: swallow it (clicks open nothing yet; later they may open a drawing)
    const onClick = (e: MouseEvent) => {
      if (!swallowClick) return
      swallowClick = false
      e.preventDefault()
      e.stopPropagation()
    }
    const onEnter = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      hovered = true
      wake()
    }
    const onLeave = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      hovered = false
      wake()
    }
    // only the keyboard's focus rests it: a mouse press focuses the strip too, and must not stop the drift for good
    const onFocus = () => {
      focused = vp.matches(':focus-visible')
      wake()
    }
    const onBlur = () => {
      focused = false
      wake()
    }
    const onKey = (e: KeyboardEvent) => {
      const dir = e.key === 'ArrowRight' ? -1 : e.key === 'ArrowLeft' ? 1 : 0
      if (!dir || e.altKey || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      focused = true
      if (reducedRef.current) {
        s.x = wrap(s.x + dir * KEY_STEP, period)
        paint()
      } else {
        // a push that glides KEY_STEP px to rest (a speed of v relaxes over v / DECAY px)
        s.v += dir * KEY_STEP * DECAY
        wake()
      }
    }
    const noDrag = (e: Event) => e.preventDefault()

    vp.addEventListener('pointerdown', onDown)
    vp.addEventListener('pointermove', onMove)
    vp.addEventListener('pointerup', onUp)
    vp.addEventListener('pointercancel', onUp)
    vp.addEventListener('pointerenter', onEnter)
    vp.addEventListener('pointerleave', onLeave)
    vp.addEventListener('click', onClick, true)
    vp.addEventListener('focus', onFocus)
    vp.addEventListener('blur', onBlur)
    vp.addEventListener('keydown', onKey)
    vp.addEventListener('dragstart', noDrag)
    return () => {
      sleep()
      ro.disconnect()
      io.disconnect()
      wakeRef.current = () => {}
      vp.removeEventListener('pointerdown', onDown)
      vp.removeEventListener('pointermove', onMove)
      vp.removeEventListener('pointerup', onUp)
      vp.removeEventListener('pointercancel', onUp)
      vp.removeEventListener('pointerenter', onEnter)
      vp.removeEventListener('pointerleave', onLeave)
      vp.removeEventListener('click', onClick, true)
      vp.removeEventListener('focus', onFocus)
      vp.removeEventListener('blur', onBlur)
      vp.removeEventListener('keydown', onKey)
      vp.removeEventListener('dragstart', noDrag)
    }
  }, [])

  return (
    <section className="section showcase" id="showcase" data-label="Showcase" aria-labelledby="showcase-title">
      <div className="wrap">
        <Reveal className="showcase__head">
          <h2 className="h1 showcase__title" id="showcase-title">
            {SHOWCASE_COPY.title}
          </h2>
          <p className="lead showcase__sub">{SHOWCASE_COPY.sub}</p>
        </Reveal>
      </div>
      <Reveal className="showcase__strip" threshold={0.1}>
        <div
          className="showcase__viewport"
          ref={viewport}
          role="region"
          aria-label={SHOWCASE_COPY.region}
          aria-describedby="showcase-hint"
          tabIndex={0}
        >
          <div className="showcase__track" ref={track}>
            {Array.from({ length: copies }, (_, c) => (
              <ul className="showcase__set" key={c} ref={c === 0 ? firstSet : undefined} aria-hidden={c > 0 || undefined}>
                {SHOWCASE_ITEMS.map((it) => (
                  <ShowcaseCard key={it.id} item={it} />
                ))}
              </ul>
            ))}
          </div>
        </div>
        <p className="visually-hidden" id="showcase-hint">
          {SHOWCASE_COPY.hint}
        </p>
      </Reveal>
    </section>
  )
}

/** One drawing at the strip's height and its own proportions: its picture, cropped to fill, or a black placeholder
 *  (marked with its kind) until it has one. */
function ShowcaseCard({ item }: { item: ShowcaseItem }) {
  return (
    <li
      className="showcase__item"
      data-kind={item.kind}
      style={{ '--showcase-ar': `${item.w} / ${item.h}` } as CSSProperties}
    >
      {item.src ? (
        <img
          className="showcase__img"
          src={item.src}
          alt={item.credit ? `${item.alt}. Image: ${item.credit}` : item.alt}
          title={item.credit}
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      ) : (
        <div className="showcase__placeholder" role="img" aria-label={item.alt}>
          <span className="showcase__kind" aria-hidden="true">
            {item.kind}
          </span>
        </div>
      )}
    </li>
  )
}

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import Reveal from '../components/Reveal'
import { useReducedMotion } from '../components/useReducedMotion'
import { SHOWCASE_COPY, SHOWCASE_ITEMS, type ShowcaseItem } from './showcaseCopy'
import {
  advance,
  bringIntoView,
  copiesFor,
  DECAY,
  DRAG_SLOP,
  DRIFT_SPEED,
  fitLightbox,
  flipFrom,
  handSpeed,
  KEY_STEP,
  LIGHTBOX_CLOSE_MS,
  LIGHTBOX_EASE,
  LIGHTBOX_FADE_MS,
  LIGHTBOX_MS,
  LIGHTBOX_SWAP_MS,
  LIGHTBOX_SWAP_PX,
  releaseSpeed,
  shortest,
  WHEEL_EASE,
  wheelDelta,
  wheelStep,
  wrap,
  type Drift,
  type Rect,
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
 *  never fires a click. A touch swipes it sideways and still scrolls the page up and down (touch-action: pan-y). Over
 *  it, a wheel or a trackpad moves it sideways instead of the page (a notch glides, a trackpad's steps move it 1:1;
 *  pinch-zoom passes through). It rests while a mouse is over it, while the keyboard is on it (the arrow keys move it,
 *  Tab steps through its drawings and brings each into view) and while it is off the screen (the frame loop stops);
 *  with less motion asked for it never drifts, but still drags.
 *
 *  A click on a drawing (or Enter on it) opens it large over the page: it grows out of its place in the strip, over a
 *  scrim, and shrinks back into its place on a click, Esc or the close button; the left and right arrows cross to the
 *  drawing before or after (ShowcaseLightbox). Its drawings and words are showcaseCopy.ts's. */
export default function Showcase() {
  const reduced = useReducedMotion()
  const reducedRef = useRef(reduced)
  const wakeRef = useRef<() => void>(() => {})
  const holdRef = useRef<(on: boolean) => void>(() => {})
  const viewport = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const firstSet = useRef<HTMLUListElement>(null)
  const [copies, setCopies] = useState(2)
  const [open, setOpen] = useState<{ index: number; origin: HTMLElement } | null>(null)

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
    let held = false // a drawing is open over the page
    let owed = 0 // px a wheel's notches (or a focus move) still owe the track, paid out over WHEEL_EASE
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
      if (held) return
      const dt = last ? Math.min((t - last) / 1000, 0.1) : 0
      last = t
      if (!press) {
        advance(s, dt, target(), DECAY, period)
        if (owed) {
          let step = wheelStep(owed, dt, WHEEL_EASE)
          if (Math.abs(owed - step) < 0.25) step = owed
          owed -= step
          s.x = wrap(s.x + step, period)
        }
      }
      paint()
      // at rest with nothing to do: stop the loop until something wakes it
      if (!press && !owed && target() === 0 && Math.abs(s.v) < 0.5) {
        s.v = 0
        return
      }
      if (visible) raf = requestAnimationFrame(frame)
    }
    const wake = () => {
      if (raf || !visible || held) return
      last = 0
      raf = requestAnimationFrame(frame)
    }
    const sleep = () => {
      cancelAnimationFrame(raf)
      raf = 0
    }
    wakeRef.current = wake
    // a drawing open over the page holds the strip where it stands, so it closes back into the same place
    const hold = (on: boolean) => {
      if (on === held) return
      held = on
      if (on) {
        sleep()
        s.v = 0
        owed = 0
        paint()
      } else wake()
    }
    holdRef.current = hold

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
      if (press || held || (e.pointerType === 'mouse' && e.button !== 0)) return
      press = { id: e.pointerId, x0: s.x, p0: e.clientX, p: e.clientX, t: e.timeStamp, hand: 0, moved: false }
      s.v = 0 // the hand holds it still
      owed = 0
      swallowClick = false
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
    // a drag ends in a click where it is let go: swallow it. Any other click on a drawing (or Enter on one) opens it.
    const onClick = (e: MouseEvent) => {
      if (swallowClick) {
        swallowClick = false
        e.preventDefault()
        e.stopPropagation()
        return
      }
      const li = (e.target as Element).closest<HTMLElement>('[data-index]')
      if (!li || !vp.contains(li) || held) return
      hold(true)
      setOpen({ index: Number(li.dataset.index), origin: li })
    }
    // over the strip, a wheel or a trackpad moves it sideways, not the page; pinch-zoom (ctrl + wheel) passes through
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || held) return
      const w = wheelDelta(e.deltaX, e.deltaY, e.deltaMode, vp.clientWidth)
      if (!w.px) return
      e.preventDefault()
      hovered = true // only a pointer over the strip wheels it: it rests after, as under a still mouse
      if (press) return
      if (w.glide && !reducedRef.current) owed += w.px
      else {
        s.x = wrap(s.x + w.px, period)
        paint()
      }
      wake()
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
    // only the keyboard's focus rests it: a mouse press focuses the strip too, and must not stop the drift for good.
    // Tab onto a drawing out of sight glides the strip to bring it into the middle (the strip clips, it never scrolls).
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as HTMLElement
      focused = el.matches(':focus-visible')
      // a mouse press focuses a drawing too: only the keyboard's focus moves the strip
      const li = el === vp || !focused ? null : el.closest<HTMLElement>('.showcase__item')
      if (li && set.contains(li) && period > 0 && !held) {
        const r = li.getBoundingClientRect()
        const v = vp.getBoundingClientRect()
        if (r.left < v.left || r.right > v.right) {
          const d = shortest(bringIntoView(li.offsetLeft, r.width, v.width, period) - s.x, period)
          if (reducedRef.current) {
            s.x = wrap(s.x + d, period)
            paint()
          } else {
            s.v = 0
            owed = d
          }
        }
      }
      wake()
    }
    const onFocusOut = (e: FocusEvent) => {
      if (e.relatedTarget instanceof Node && vp.contains(e.relatedTarget)) return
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
    vp.addEventListener('wheel', onWheel, { passive: false })
    vp.addEventListener('focusin', onFocusIn)
    vp.addEventListener('focusout', onFocusOut)
    vp.addEventListener('keydown', onKey)
    vp.addEventListener('dragstart', noDrag)
    return () => {
      sleep()
      ro.disconnect()
      io.disconnect()
      wakeRef.current = () => {}
      holdRef.current = () => {}
      vp.removeEventListener('pointerdown', onDown)
      vp.removeEventListener('pointermove', onMove)
      vp.removeEventListener('pointerup', onUp)
      vp.removeEventListener('pointercancel', onUp)
      vp.removeEventListener('pointerenter', onEnter)
      vp.removeEventListener('pointerleave', onLeave)
      vp.removeEventListener('click', onClick, true)
      vp.removeEventListener('wheel', onWheel)
      vp.removeEventListener('focusin', onFocusIn)
      vp.removeEventListener('focusout', onFocusOut)
      vp.removeEventListener('keydown', onKey)
      vp.removeEventListener('dragstart', noDrag)
    }
  }, [])

  // the lightbox has shrunk back into `li` (or faded, with no copy of its drawing in sight): let the strip go, and
  // give the keyboard back to the drawing it closed into (the first copy's, the only one Tab reaches) or the strip
  const onClosed = (li: HTMLElement | null, index: number) => {
    const vp = viewport.current
    const set = firstSet.current
    setOpen(null)
    holdRef.current(false)
    if (!vp || !set) return
    const own = li && set.contains(li) ? li : li ? null : set.querySelector<HTMLElement>(`[data-index="${index}"]`)
    const to = own?.querySelector<HTMLElement>('button') ?? vp
    to.focus({ preventScroll: true })
  }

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
                {SHOWCASE_ITEMS.map((it, i) => (
                  <ShowcaseCard key={it.id} item={it} index={i} focusable={c === 0} />
                ))}
              </ul>
            ))}
          </div>
        </div>
        <p className="visually-hidden" id="showcase-hint">
          {SHOWCASE_COPY.hint}
        </p>
      </Reveal>
      {open &&
        createPortal(
          <ShowcaseLightbox
            start={open.index}
            origin={open.origin}
            viewport={viewport.current}
            reduced={reduced}
            onClosed={onClosed}
          />,
          document.body,
        )}
    </section>
  )
}

/** The words a drawing is read by: its alt, then its credit where its licence asks for one. */
const altOf = (item: ShowcaseItem) => (item.credit ? `${item.alt}. Image: ${item.credit}` : item.alt)

/** One drawing at the strip's height and its own proportions: its picture, cropped to fill, or a black placeholder
 *  (marked with its kind) until it has one. A drawing opens large on a click; in the first copy it is a button, so
 *  Tab reaches it and Enter opens it, and in the copies after (hidden from a screen reader) it is only clickable. */
function ShowcaseCard({ item, index, focusable }: { item: ShowcaseItem; index: number; focusable: boolean }) {
  const img = item.src ? (
    <img
      className="showcase__img"
      src={item.src}
      alt={focusable ? altOf(item) : ''}
      title={item.credit}
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  ) : null
  return (
    <li
      className="showcase__item"
      data-kind={item.kind}
      data-index={item.src ? index : undefined}
      style={{ '--showcase-ar': `${item.w} / ${item.h}` } as CSSProperties}
    >
      {!img ? (
        <div className="showcase__placeholder" role="img" aria-label={item.alt}>
          <span className="showcase__kind" aria-hidden="true">
            {item.kind}
          </span>
        </div>
      ) : focusable ? (
        <button type="button" className="showcase__open" aria-haspopup="dialog">
          {img}
        </button>
      ) : (
        <div className="showcase__open">{img}</div>
      )}
    </li>
  )
}

/** The window's size as a fixed box sees it (its scrollbar left out): the lightbox's own box once it stands (while the
 *  page is held, Chrome counts the kept scrollbar room into the root's clientWidth), the root's before. */
const windowSize = (box?: HTMLElement | null) =>
  box && box.clientWidth
    ? { vw: box.clientWidth, vh: box.clientHeight }
    : { vw: document.documentElement.clientWidth, vh: document.documentElement.clientHeight }

/** The copy of drawing `index` in the strip that shows most of itself in the window, or none if no copy is in sight. */
function inSight(viewport: HTMLElement | null, index: number): HTMLElement | null {
  if (!viewport) return null
  const v = viewport.getBoundingClientRect()
  const left = Math.max(0, v.left)
  const right = Math.min(document.documentElement.clientWidth, v.right)
  if (v.bottom <= 0 || v.top >= window.innerHeight) return null
  let best: HTMLElement | null = null
  let most = 0
  for (const li of viewport.querySelectorAll<HTMLElement>(`[data-index="${index}"]`)) {
    const r = li.getBoundingClientRect()
    const shown = Math.min(r.right, right) - Math.max(r.left, left)
    if (shown > most) {
      most = shown
      best = li
    }
  }
  return best
}

const asRect = (r: DOMRect): Rect => ({ left: r.left, top: r.top, width: r.width, height: r.height })

/** A drawing open large over the page (a dialog, in a portal at the body so the strip's transform and clip leave it
 *  whole). It grows out of its place in the strip (a FLIP on transform alone, LIGHTBOX_MS on LIGHTBOX_EASE) over a
 *  scrim that fades in, at its own proportions within 92 x 86% of the window and never past its natural size; it
 *  shrinks back into its copy in the strip (measured as it closes) on a click anywhere, Esc or the close button. The
 *  left and right arrows cross to the drawing before or after, sliding a little the way they go. With less motion
 *  asked for, it only fades. The page under it does not scroll (its scrollbar's room is kept, so nothing shifts), and
 *  the keyboard stays inside. No caption: a credit stays the picture's hover title and the end of its alt. */
function ShowcaseLightbox({
  start,
  origin,
  viewport,
  reduced,
  onClosed,
}: {
  start: number
  origin: HTMLElement
  viewport: HTMLElement | null
  reduced: boolean
  onClosed: (li: HTMLElement | null, index: number) => void
}) {
  const [index, setIndex] = useState(start)
  const [size, setSize] = useState(windowSize)
  const root = useRef<HTMLDivElement>(null)
  const scrim = useRef<HTMLDivElement>(null)
  const img = useRef<HTMLImageElement>(null)
  const ghosts = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const closing = useRef(false)
  const lifted = useRef<HTMLElement | null>(null) // the strip's copy of the drawing, hidden while it is out
  const swapDir = useRef(0)
  const indexRef = useRef(index)
  const item = SHOWCASE_ITEMS[index]
  const rect = fitLightbox(item.w, item.h, size.vw, size.vh)
  const n = SHOWCASE_ITEMS.length

  const lift = (li: HTMLElement | null) => {
    if (lifted.current && lifted.current !== li) lifted.current.style.visibility = ''
    lifted.current = li
    if (li) li.style.visibility = 'hidden'
  }

  // open: hold the page still (keeping its scrollbar's room), grow out of the strip, and take the keyboard
  useLayoutEffect(() => {
    const html = document.documentElement
    const was = { overflow: html.style.overflow, gutter: html.style.scrollbarGutter }
    if (window.innerWidth > html.clientWidth) html.style.scrollbarGutter = 'stable'
    html.style.overflow = 'hidden'

    const el = img.current
    const bg = scrim.current
    const btn = closeBtn.current
    const box = root.current
    const anims: Animation[] = []
    if (el && bg && btn && box) {
      const it = SHOWCASE_ITEMS[start]
      const { vw, vh } = windowSize(box)
      const to = fitLightbox(it.w, it.h, vw, vh)
      const from = asRect(origin.getBoundingClientRect())
      lift(origin)
      if (reduced) {
        anims.push(box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: LIGHTBOX_FADE_MS, easing: 'ease-out' }))
      } else {
        anims.push(
          el.animate([{ transform: flipFrom(from, to) }, { transform: 'none' }], {
            duration: LIGHTBOX_MS,
            easing: LIGHTBOX_EASE,
          }),
          bg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: LIGHTBOX_MS * 0.8, easing: 'ease-out' }),
          btn.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: LIGHTBOX_MS * 0.6,
            delay: LIGHTBOX_MS * 0.4,
            easing: 'ease-out',
            fill: 'backwards',
          }),
        )
      }
      btn.focus({ preventScroll: true })
    }
    // the drawings either side, ready for the arrows
    for (const d of [-1, 1]) {
      const src = SHOWCASE_ITEMS[(start + d + n) % n].src
      if (src) new Image().src = src
    }
    return () => {
      for (const a of anims) a.cancel()
      html.style.overflow = was.overflow
      html.style.scrollbarGutter = was.gutter
      lift(null)
    }
    // once, on opening: the drawing it opened on, from where it stood
  }, [])

  // a crossing to the drawing before or after: the new one slides in a little the way the arrow points
  useLayoutEffect(() => {
    indexRef.current = index
    const dir = swapDir.current
    const el = img.current
    if (!dir || !el) return
    swapDir.current = 0
    const a = el.animate(
      reduced
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: `translateX(${dir * LIGHTBOX_SWAP_PX}px)` },
            { opacity: 1, transform: 'none' },
          ],
      { duration: reduced ? LIGHTBOX_FADE_MS : LIGHTBOX_SWAP_MS, easing: LIGHTBOX_EASE },
    )
    return () => a.cancel()
  }, [index, reduced])

  // close: shrink back into the copy of the drawing in sight (the strip is held, so where it stands now), or fade
  const close = () => {
    const el = img.current
    const bg = scrim.current
    const btn = closeBtn.current
    const box = root.current
    if (closing.current || !el || !bg || !btn || !box) return
    closing.current = true
    const now = indexRef.current
    const li = inSight(viewport, now)
    // where the drawing stands this instant, even mid-growth, before its running animations are let go
    const at = getComputedStyle(el).transform
    const fade = Number(getComputedStyle(bg).opacity)
    for (const a of el.getAnimations()) a.cancel()
    for (const a of bg.getAnimations()) a.cancel()
    const anims: Animation[] = []
    const opts = { duration: LIGHTBOX_CLOSE_MS, easing: LIGHTBOX_EASE, fill: 'forwards' } as const
    if (reduced || !li) {
      anims.push(
        box.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: reduced ? LIGHTBOX_FADE_MS : LIGHTBOX_CLOSE_MS * 0.7,
          easing: 'ease-out',
          fill: 'forwards',
        }),
      )
      if (!reduced) el.animate([{ transform: at }, { transform: 'scale(0.96)' }], opts)
    } else {
      lift(li)
      const to = asRect(li.getBoundingClientRect())
      const { vw, vh } = windowSize(box)
      const from = fitLightbox(SHOWCASE_ITEMS[now].w, SHOWCASE_ITEMS[now].h, vw, vh)
      anims.push(
        el.animate([{ transform: at === 'none' ? 'none' : at }, { transform: flipFrom(to, from) }], opts),
        bg.animate([{ opacity: fade }, { opacity: 0 }], { ...opts, duration: LIGHTBOX_CLOSE_MS * 0.9 }),
        btn.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-out', fill: 'forwards' }),
      )
    }
    void Promise.all(anims.map((a) => a.finished.catch(() => {}))).then(() => {
      lift(null)
      onClosed(li, now)
    })
  }

  const go = (dir: 1 | -1) => {
    const el = img.current
    const layer = ghosts.current
    if (closing.current || n < 2 || !el || !layer) return
    for (const a of el.getAnimations()) a.finish()
    // the drawing going out fades and slides the other way, as a copy laid over where it stood
    const ghost = el.cloneNode() as HTMLImageElement
    ghost.removeAttribute('title')
    ghost.alt = ''
    layer.appendChild(ghost)
    ghost
      .animate(
        reduced
          ? [{ opacity: 1 }, { opacity: 0 }]
          : [
              { opacity: 1, transform: 'none' },
              { opacity: 0, transform: `translateX(${-dir * LIGHTBOX_SWAP_PX}px)` },
            ],
        { duration: reduced ? LIGHTBOX_FADE_MS : LIGHTBOX_SWAP_MS, easing: LIGHTBOX_EASE, fill: 'forwards' },
      )
      .finished.catch(() => {})
      .finally(() => ghost.remove())
    lift(null) // the strip's copy of the first drawing is back in its place
    swapDir.current = dir
    const next = (indexRef.current + dir + n) % n
    const src = SHOWCASE_ITEMS[(next + dir + n) % n].src
    if (src) new Image().src = src
    setIndex(next)
  }

  // the keys while it is open: Esc closes, the arrows cross, Tab stays on the close button (the one stop inside)
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    keyRef.current = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        go(e.key === 'ArrowRight' ? 1 : -1)
      } else if (e.key === 'Tab') {
        e.preventDefault()
        closeBtn.current?.focus()
      }
    }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e)
    const onResize = () => setSize(windowSize(root.current))
    // a wheel over it moves nothing under it; pinch-zoom passes through
    const box = root.current
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) e.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    box?.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
      box?.removeEventListener('wheel', onWheel)
    }
  }, [])

  const label = altOf(item)
  return (
    <div className="showcase-lb" ref={root} role="dialog" aria-modal="true" aria-label={label} onClick={close}>
      <div className="showcase-lb__scrim" ref={scrim} />
      <div className="showcase-lb__ghosts" ref={ghosts} />
      <img
        className="showcase-lb__img"
        ref={img}
        src={item.src}
        alt={label}
        title={item.credit}
        width={item.w}
        height={item.h}
        draggable={false}
        style={rectStyle(rect)}
      />
      <button
        type="button"
        className="showcase-lb__close"
        ref={closeBtn}
        aria-label="Close"
        onClick={(e) => {
          e.stopPropagation()
          close()
        }}
      >
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M3 3l10 10M13 3L3 13" />
        </svg>
      </button>
    </div>
  )
}

const rectStyle = (r: Rect): CSSProperties => ({ left: r.left, top: r.top, width: r.width, height: r.height })

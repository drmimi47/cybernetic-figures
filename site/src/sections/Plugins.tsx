import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { PICTURE } from '../compose/picture'
import Reveal from '../components/Reveal'
import { scrollToId } from '../components/Nav'
import { anchorOf, arrowTo } from '../pages/order'
import type { PluginId } from '../story/loops'
import { withCommand } from '../zoom'
import ComposeWindow from './ComposeWindow'
import PerceiveWindow from './PerceiveWindow'
import PluginsStage from './PluginsStage'
import PoseWindow from './PoseWindow'
import { RenderSent } from './RenderPrompt'
import RenderWindow from './RenderWindow'
import {
  CLOSE_DROP,
  CLOSE_EASE,
  CLOSE_GRACE_MS,
  CLOSE_MS,
  OPEN_EASE,
  OPEN_FADE_MS,
  OPEN_MS,
  OPEN_RISE,
  PLUGINS,
  PLUGINS_TITLE,
  POSTERS,
  RENDER_SENT,
  REVEAL_EASE,
  REVEAL_MS,
  REVEAL_RISE,
  REVEAL_STAGGER,
  STILLS,
  WASH_EASE,
  WASH_MS,
  type Plugin,
  type Still,
} from './pluginsCopy'
import '../story/story.css'
import './plugins.css'

/** The six capabilities (docs/v2/review-and-brief.md §0b, Plugins; working names; their words and sizes in
 *  pluginsCopy.ts) as tiled cards, after motif.io's "It's time for AI to do the heavy lifting." (decided 2026-12-07:
 *  until then a row of tabs over one window, one plugin at a time, after Cascadeur). Each card is the plugin's name and
 *  its own live window under it, all playing at once (the author's ask: "when just scrolling all you should see is the
 *  videos and the titles"): Populate and Animate a stage of the story's each (PluginsStage), Compose, Perceive, Pose
 *  and Render windows of their own. Every scene is built as the section comes near (useNear, the build queue in
 *  three/build.ts) and drawn only while it is on screen; until it is drawn the card's window shows its poster.
 *
 *  Three sizes, after stripe.com's bento (the night of 2026-12-07, the author's ask: "perceive is the largest and the
 *  rest are more balanced"): Perceive the one large card, the others medium or small (pluginsCopy.ts `tile`,
 *  plugins.css). Under the pointer a card opens out a little from its resting clip, as Stripe's do, and its corner mark
 *  fills (plugins.css). A click anywhere on it, or Enter or Space on its mark, opens it as Stripe's open (2026-12-08;
 *  the night before it grew out of its place): the card stays, and a larger view rises over a pale wash (`Sheet`, a
 *  modal dialog) with the plugin's line as its title, how it works, the way to its own section, what powers it, its
 *  window larger beside a still, and a few details; the Render card's view carries what reaches the image model
 *  (RenderPrompt.tsx `RenderSent`) too. Its "×", Escape or a click on the wash closes it. One is open at a time.
 *
 *  Each scene is drawn once, in a box of its own (`hosts`, React portals into it) that is moved, not copied, between
 *  its card's window and the open view (`Slot`): opening a card adds no WebGL context, and the scene plays on in its
 *  new size. While a card is open the other cards' scenes rest (`active` false, as nobody sees them). */
export default function Plugins() {
  const reduced = useReducedMotion()
  const [open, setOpen] = useState<PluginId | null>(null)
  const [hosts] = useState(makeHosts)
  /** the card whose mark takes the focus back once its view has closed (the page is inert until then) */
  const returnTo = useRef<PluginId | null>(null)
  /** what the view was closed for, done once the page is back (a link in it: the scroll to its section) */
  const then = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (open) return
    if (returnTo.current) document.getElementById(openButtonId(returnTo.current))?.focus({ preventScroll: true })
    returnTo.current = null
    const next = then.current
    then.current = null
    next?.()
  }, [open])

  const shown = open ? PLUGINS.find((p) => p.id === open) : undefined
  return (
    <section className="section plugins" {...anchorOf('plugins')} aria-labelledby="plugins-title">
      <div className="wrap">
        <Reveal className="section__head plugins__head">
          <h2 className="h1" id="plugins-title">
            {PLUGINS_TITLE.head}
          </h2>
        </Reveal>
        <ul className="plugins__grid">
          {PLUGINS.map((p) => (
            <Card key={p.id} p={p} open={open === p.id} host={hosts[p.id]} onOpen={() => setOpen(p.id)} />
          ))}
        </ul>
      </div>
      {PLUGINS.map((p) =>
        createPortal(<Scene p={p} reduced={reduced} active={!open || open === p.id} />, hosts[p.id], p.id),
      )}
      {shown &&
        createPortal(
          <Sheet
            p={shown}
            host={hosts[shown.id]}
            reduced={reduced}
            onClosed={(after) => {
              returnTo.current = shown.id
              then.current = after ?? null
              setOpen(null)
            }}
          />,
          document.body,
        )}
    </section>
  )
}

const cardId = (id: PluginId) => `plugin-${id}`
const openButtonId = (id: PluginId) => `plugin-${id}-open`

/** each plugin's scene's own box, moved between its card and the open view */
function makeHosts(): Record<PluginId, HTMLDivElement> {
  return Object.fromEntries(
    PLUGINS.map((p) => {
      const el = document.createElement('div')
      el.className = 'plugin-host'
      return [p.id, el]
    }),
  ) as Record<PluginId, HTMLDivElement>
}

/** Where a scene's box sits: in `here`'s slot it is moved in (out of wherever it was). A WebGL canvas is cleared as
 *  its box takes the new size, so for two frames after a move the canvases are hidden, until the scene has drawn
 *  itself again (the poster or the window's ground shows meanwhile), rather than one frame of black. The open view's
 *  slot takes it as the view mounts, before the view's first frame, while the view is still clear (its fade starts at
 *  0), so the move never shows. */
function Slot({ host, here, className, inert }: { host: HTMLDivElement; here: boolean; className: string; inert?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!here || !el || host.parentNode === el) return
    // (its first place, on the page's first draw, is no move: nothing is drawn in it yet)
    const moved = host.dataset.placed === '1'
    host.dataset.placed = '1'
    el.appendChild(host)
    if (!moved) return
    // (left to run out even if the slot goes first: the class must not stay on)
    host.classList.add('is-moving')
    requestAnimationFrame(() => requestAnimationFrame(() => host.classList.remove('is-moving')))
  }, [here, host])
  return <div className={className} ref={ref} inert={inert} />
}

/** One card: its name, the mark that opens it, and the plugin's window under it, over its poster (pluginsCopy.ts
 *  `POSTERS`) until the scene is drawn. The mark is the card's one control: its hit area is stretched over the whole
 *  card, so a click anywhere opens it, and the window takes no input here (it is inert: Perceive's numbers and feed are
 *  the open view's). The window is named for a screen reader by the plugin's name and line. While the card is open it
 *  stays in its place behind the wash, its window showing its poster: its scene is in the open view. */
function Card({ p, open, host, onOpen }: { p: Plugin; open: boolean; host: HTMLDivElement; onOpen: () => void }) {
  const head = `plugin-${p.id}-name`
  return (
    <li className={`plugin-card plugin-card--${p.tile} plugin-card--${p.id}${open ? ' is-open' : ''}`} id={cardId(p.id)} data-at={p.id}>
      <article className="plugin-card__in" aria-labelledby={head}>
        <div className="plugin-card__head">
          <h3 className="plugin-card__name" id={head}>
            {p.name}
          </h3>
          <button
            type="button"
            id={openButtonId(p.id)}
            className="plugin-plus"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={onOpen}
          >
            <span className="visually-hidden">Open {p.name}</span>
            <span className="plugin-plus__box">
              <ExpandIcon />
            </span>
          </button>
        </div>
        <div className="plugin-card__window" role="img" aria-label={`${p.name}: ${p.more.line}`}>
          <Poster p={p} />
          <Slot host={host} here={!open} className="plugin-card__slot" inert />
        </div>
      </article>
    </li>
  )
}

/** The open view: a modal dialog over a pale wash (portalled to the body), laid out as stripe.com's bento dialog
 *  (measured 2026-12-08). At its head the plugin's name, small, its line as the title, how it works under it, and two
 *  buttons: the pilot (the nav's call to action) and, for a plugin with a section of its own, the way there (the view
 *  closes, then the page scrolls to it); beside them what powers it, a ticked list. Under the head its window, larger
 *  (the card's own scene, moved in), beside a still (`STILLS`: a real output, never a second scene; Compose's window
 *  takes the row alone, and Perceive's the row's whole width, its feed inside it, since 2026-12-08); under them its details in columns, each a mono label over its sentence; on the Render card,
 *  last, what reaches the image model. Its "×" is a square in the corner, kept there as the view scrolls.
 *
 *  Opening: the page is held still (its scrollbar's room kept) and made inert, and the focus goes to the "×". The wash
 *  and the view fade in (`WASH_MS`) as the view rises into place (`OPEN_RISE` px, `OPEN_MS` on `OPEN_EASE`; transform
 *  and opacity only, so the window is sized once), its pictures fading up after it one by one (`REVEAL_*`); asking for
 *  less motion, it fades in. Closing (the "×", Escape, a click on the wash, or one of its links) fades it out as the view
 *  drops (`CLOSE_DROP` px, `CLOSE_MS`), then the page comes back and the focus returns to the card's mark. The page
 *  scrolls the view on a wide screen; on a phone it is a sheet from near the top of the screen, with a grab handle,
 *  that scrolls inside. */
function Sheet({ p, host, reduced, onClosed }: { p: Plugin; host: HTMLDivElement; reduced: boolean; onClosed: (after?: () => void) => void }) {
  const root = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  const closing = useRef(false)
  const anims = useRef<Animation[]>([])
  const nameId = `plugin-${p.id}-open-name`
  const howId = `plugin-${p.id}-open-how`
  const techId = `plugin-${p.id}-open-tech`

  // open: hold the page still and inert, fade in and rise, and take the keyboard
  useLayoutEffect(() => {
    const html = document.documentElement
    const was = { overflow: html.style.overflow, gutter: html.style.scrollbarGutter }
    if (window.innerWidth > html.clientWidth) html.style.scrollbarGutter = 'stable'
    html.style.overflow = 'hidden'
    const others = [...document.body.children].filter((el) => el !== root.current && !el.hasAttribute('inert'))
    for (const el of others) el.setAttribute('inert', '')

    const box = root.current!
    const el = sheet.current!
    if (reduced) {
      anims.current = [box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: OPEN_FADE_MS, easing: 'ease-out' })]
    } else {
      anims.current = [
        box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: WASH_MS, easing: WASH_EASE }),
        el.animate([{ transform: `translateY(${OPEN_RISE}px)` }, { transform: 'translateY(0px)' }], { duration: OPEN_MS, easing: OPEN_EASE }),
        // its pictures fade up after it, one by one
        ...[...el.querySelectorAll('.plugin-open__reveal')].map((part, i) =>
          part.animate(
            [
              { opacity: 0, transform: `translateY(${REVEAL_RISE}px)` },
              { opacity: 1, transform: 'translateY(0px)' },
            ],
            { duration: REVEAL_MS, delay: i * REVEAL_STAGGER, easing: REVEAL_EASE, fill: 'backwards' },
          ),
        ),
      ]
    }
    closeBtn.current?.focus({ preventScroll: true })
    return () => {
      for (const a of anims.current) a.cancel()
      html.style.overflow = was.overflow
      html.style.scrollbarGutter = was.gutter
      for (const o of others) o.removeAttribute('inert')
    }
    // once, on opening
  }, [])

  /** close it, then (once the page is back) `after` */
  const close = (after?: () => void) => {
    if (closing.current) return
    closing.current = true
    const box = root.current!
    const el = sheet.current!
    // once, when the fade ends, or a little after it should have (an animation cancelled under it never finishes)
    let gone = false
    const done = () => {
      if (gone) return
      gone = true
      onClosed(after)
    }
    window.setTimeout(done, (reduced ? OPEN_FADE_MS : CLOSE_MS) + CLOSE_GRACE_MS)
    if (reduced) {
      for (const a of anims.current) a.finish()
      const a = box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OPEN_FADE_MS, easing: 'ease-in', fill: 'forwards' })
      anims.current = [a]
      a.finished.then(done, () => {})
      return
    }
    // from wherever the opening had got to (a close during the rise drops from there)
    const from = { opacity: getComputedStyle(box).opacity, transform: getComputedStyle(el).transform }
    for (const a of anims.current) a.cancel()
    const drop = `translateY(${CLOSE_DROP}px)`
    const a = box.animate([{ opacity: from.opacity }, { opacity: 0 }], { duration: CLOSE_MS, easing: CLOSE_EASE, fill: 'forwards' })
    anims.current = [
      a,
      el.animate([{ transform: from.transform === 'none' ? 'translateY(0px)' : from.transform }, { transform: drop }], {
        duration: CLOSE_MS,
        easing: CLOSE_EASE,
        fill: 'forwards',
      }),
    ]
    a.finished.then(done, () => {})
  }

  // Escape closes it (Ctrl/Cmd chords, the page zoom among them, are the browser's)
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || withCommand(e)) return
      e.preventDefault()
      closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  /** A link in the view to somewhere on this page: the view closes, then the page scrolls there. A modified click (a
   *  new tab) is the browser's. */
  const leave = (href: string) => (e: React.MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    const [path, hash] = href.split('#')
    if (!hash || (path || '/') !== window.location.pathname) return
    e.preventDefault()
    close(() => scrollToId(hash))
  }

  const { more } = p
  const still = STILLS[p.id]
  const goto = more.goto && { id: anchorOf(more.goto.to).id, arrow: arrowTo('plugins', more.goto.to), label: more.goto.label }
  return (
    <div className="plugin-open" ref={root}>
      <div className="plugin-open__wash" />
      <div
        className="plugin-open__scroll"
        // a click on the wash, beside the view, closes it
        onClick={(e) => {
          if (e.target === e.currentTarget) close()
        }}
      >
        <div
          className={`plugin-open__sheet plugin-open__sheet--${p.id}`}
          ref={sheet}
          role="dialog"
          aria-modal="true"
          aria-labelledby={nameId}
          aria-describedby={more.how ? howId : undefined}
          data-at={p.id}
        >
          <span className="plugin-open__handle" aria-hidden="true" />
          <div className="plugin-open__bar">
            <button type="button" className="plugin-plus plugin-plus--close" ref={closeBtn} onClick={() => close()}>
              <span className="visually-hidden">Close {p.name}</span>
              <span className="plugin-plus__box">
                <CloseIcon />
              </span>
            </button>
          </div>
          <header className="plugin-open__head">
            <div className="plugin-open__intro">
              <div className="plugin-open__copy">
                <p className="plugin-open__name" id={nameId}>
                  {p.name}
                </p>
                <h2 className="plugin-open__title">{more.line}</h2>
                {more.how && (
                  <p className="plugin-open__how" id={howId}>
                    {more.how}
                  </p>
                )}
              </div>
              {/* no "Join the pilot" in the view (the author, 2026-12-08): only the way to the plugin's own section */}
              {goto && (
                <div className="plugin-open__actions">
                  <a className="btn btn--ghost plugin-open__btn" href={`/#${goto.id}`} onClick={leave(`/#${goto.id}`)}>
                    {goto.label}
                    <span aria-hidden="true">{goto.arrow}</span>
                  </a>
                </div>
              )}
            </div>
            <section className="plugin-open__powers" aria-labelledby={techId}>
              <h3 className="plugin-open__tag" id={techId}>
                What powers it
              </h3>
              <TechList p={p} />
            </section>
          </header>
          <div className={`plugin-open__visuals${still ? '' : ' is-single'}`}>
            <div className="plugin-open__window plugin-open__reveal" role={p.id === 'perceive' ? 'group' : 'img'} aria-label={`${p.name}: ${more.line}`}>
              <Poster p={p} />
              <Slot host={host} here className="plugin-open__slot" />
            </div>
            {still && <StillPanel still={still} />}
          </div>
          <dl className="plugin-open__details">
            {more.details.map((d) => (
              <div key={d.label} className="plugin-open__detail">
                <dt className="plugin-open__tag">{d.label}</dt>
                <dd>{d.text}</dd>
              </div>
            ))}
          </dl>
          {p.id === 'render' && <RenderPane />}
        </div>
      </div>
    </div>
  )
}

/** what a plugin runs on: a ticked list, each its name and a few soft words */
function TechList({ p }: { p: Plugin }) {
  return (
    <ul className="plugin-open__tech">
      {p.more.tech.map((t) => (
        <li key={t.tech} className="plugin-open__item">
          <TickIcon />
          <span>
            <span className="plugin-open__tech-tag">{t.tech}</span> <span className="plugin-open__gloss">{t.gloss}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

/** The still beside the window (pluginsCopy.ts `STILLS`): a picture, v1's layer maps toned to the paper, or one figure
 *  in the four styles; each part of it fades up in turn after the window (`plugin-open__reveal`). */
function StillPanel({ still }: { still: Still }) {
  switch (still.kind) {
    case 'picture':
      return (
        <figure className="plugin-open__still plugin-open__still--picture plugin-open__reveal">
          <img src={still.src} alt={still.alt} decoding="async" draggable={false} style={{ objectPosition: still.focus }} />
          {still.caption && <figcaption className="plugin-open__caption">{still.caption}</figcaption>}
        </figure>
      )
    case 'layers':
      return (
        <div className="plugin-open__still plugin-open__still--layers">
          {still.maps.map((m) => (
            <figure key={m.src} className="plugin-open__map plugin-open__reveal">
              <img src={m.src} alt={`${m.name}, on the clinic’s plan`} decoding="async" draggable={false} />
              <figcaption className="plugin-open__caption">{m.name}</figcaption>
            </figure>
          ))}
        </div>
      )
    case 'styles':
      return (
        <div className="plugin-open__still plugin-open__still--styles">
          {still.looks.map((l) => (
            <figure key={l.look} className="plugin-open__look plugin-open__reveal">
              <img src={l.src} alt={`One figure, as ${l.name}`} decoding="async" draggable={false} />
              <figcaption className="plugin-open__caption">{l.name}</figcaption>
            </figure>
          ))}
        </div>
      )
  }
}

/** The Render card's open view, under its details: what reaches the image model, under its headline (pluginsCopy.ts
 *  `RENDER_SENT`), a band of its own. Its pictures and words (RenderSent's JSON and images) are asked for only as the
 *  card opens; the mannequin's wipe into the person plays as it comes into view. */
function RenderPane() {
  return (
    <div className="plugin-open__sent rp">
      <p className="plugin-open__sub">
        {RENDER_SENT.head}
        <span className="soft"> {RENDER_SENT.soft}</span>
      </p>
      <RenderSent idBase="plugin-render" row shown />
    </div>
  )
}

/** The card's mark, after stripe.com's: two small arrows out of opposite corners, which spread under the pointer */
function ExpandIcon() {
  return (
    <svg className="plugin-plus__icon" viewBox="0 0 12 12" aria-hidden="true">
      <path className="plugin-plus__arrow plugin-plus__arrow--ne" d="M7.5 1H11V4.5M11 1 7.5 4.5" />
      <path className="plugin-plus__arrow plugin-plus__arrow--sw" d="M4.5 11H1V7.5M1 11 4.5 7.5" />
    </svg>
  )
}

/** the open view's "×" */
function CloseIcon() {
  return (
    <svg className="plugin-plus__icon" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M1.5 1.5l9 9M10.5 1.5l-9 9" />
    </svg>
  )
}

/** the small tick before each thing a plugin runs on */
function TickIcon() {
  return (
    <svg className="plugin-open__tick" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M2 6.4 4.8 9 10 3" />
    </svg>
  )
}

/** the card's still, under its live window until that is drawn over it (and while its scene is in the open view);
 *  Compose's is its photo, cropped as its window crops it */
function Poster({ p }: { p: Plugin }) {
  const src = p.id === 'compose' ? PICTURE.src : POSTERS.includes(p.id) ? `/posters/plugins/${p.id}.webp` : null
  if (!src) return null
  return (
    <img
      className={`plugin-card__poster plugin-card__poster--${p.id}`}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={(e) => e.currentTarget.classList.add('is-missing')}
    />
  )
}

/** The plugin's own live window: each plays by itself while it is on screen, rests while another card is open, and
 *  rests on its still when the reader asks for less motion. */
function Scene({ p, reduced, active }: { p: Plugin; reduced: boolean; active: boolean }) {
  switch (p.id) {
    case 'populate':
    case 'animate':
      return <PluginsStage loop={p.id} reduced={reduced} active={active} />
    case 'compose':
      return <ComposeWindow active={active} reduced={reduced} />
    case 'perceive':
      return <PerceiveWindow active={active} reduced={reduced} />
    case 'pose':
      return <PoseWindow active={active} reduced={reduced} />
    case 'render':
      return <RenderWindow active={active} reduced={reduced} />
  }
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

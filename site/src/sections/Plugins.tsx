import { Fragment, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import Reveal from '../components/Reveal'
import { anchorOf } from '../pages/order'
import type { PluginId } from '../story/loops'
import { withCommand } from '../zoom'
import ComposeWindow from './ComposeWindow'
import PerceiveWindow from './PerceiveWindow'
import PluginsStage from './PluginsStage'
import PoseWindow from './PoseWindow'
import { RenderSent } from './RenderPrompt'
import RenderWindow from './RenderWindow'
import { FLIP_MS, PLUGINS, PLUGINS_RUN, PLUGINS_TITLE, POSTERS, RENDER_SENT, type Plugin } from './pluginsCopy'
import '../story/story.css'
import './plugins.css'

/** The six capabilities (docs/v2/review-and-brief.md §0b, Plugins; working names; their words and sizes in
 *  pluginsCopy.ts) as tiled cards, after motif.io's "It's time for AI to do the heavy lifting." (decided 2026-12-07:
 *  until then a row of tabs over one window, one plugin at a time, after Cascadeur). Each card is the plugin's name, its
 *  line, and its own live window under them, all playing at once: Populate and Animate a stage of the story's each
 *  (PluginsStage), Compose, Perceive, Pose and Render windows of their own. Every scene is built as the section comes
 *  near (useNear, the build queue in three/build.ts) and drawn only while its card is on screen; until it is drawn
 *  the card's window shows its ground. The Render card is the large one: beside the household's live window it
 *  carries what was the Render section until 2026-12-07, what reaches the image model (RenderPrompt.tsx
 *  `RenderSent`).
 *
 *  Each card turns over to what powers it (2026-12-07; its back's words are pluginsCopy.ts `back`), so the page can do
 *  without Under the hood. The rule: a click anywhere on a card's front turns it, except on a part that takes input of
 *  its own (Perceive's window, the Render card's window and pane, any button, link or field); the "+" in its corner turns it from
 *  the keyboard (Enter or Space) or a touch anywhere. A click anywhere on the back, its "×", or Escape turns it back.
 *  One card is turned at a time; the face turned away is inert, and a focus that was in the card goes to the "+" or
 *  the "×" of the face turned up. While a card shows its back, its live window rests and resumes when it turns back. Under the cards, one
 *  quiet line says what every plugin runs on (Under the hood's Run). */
export default function Plugins() {
  const reduced = useReducedMotion()
  const [turned, setTurned] = useState<PluginId | null>(null)
  /** the id of the button to focus once the turn is drawn (the face it was on goes inert) */
  const focusNext = useRef<string | null>(null)

  /** Turn card `to` over (null: none), `from` the card turned back. If the focus is in either card (a key, or a click
   *  on its button), it follows to the button of the face turned up, rather than being lost with the face turned
   *  away; a click elsewhere on a card leaves the focus where it was (no ring appears where nobody used a key). */
  const turn = (to: PluginId | null, from: PluginId | null) => {
    const inCard = [to, from].some((id) => id && document.getElementById(cardId(id))?.contains(document.activeElement))
    focusNext.current = !inCard ? null : to ? backButtonId(to) : from ? frontButtonId(from) : null
    setTurned(to)
  }

  useEffect(() => {
    const id = focusNext.current
    focusNext.current = null
    if (id) document.getElementById(id)?.focus({ preventScroll: true })
  }, [turned])

  // Escape turns the card back
  useEffect(() => {
    if (!turned) return
    const onKey = (e: KeyboardEvent) => {
      // Ctrl/Cmd chords (the page zoom among them) are the browser's
      if (e.key !== 'Escape' || e.defaultPrevented || withCommand(e)) return
      turn(null, turned)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [turned])

  return (
    <section className="section plugins" {...anchorOf('plugins')} aria-labelledby="plugins-title">
      <div className="wrap">
        <Reveal className="section__head plugins__head">
          <h2 className="h1" id="plugins-title">
            {PLUGINS_TITLE.head}
            <span className="soft"> {PLUGINS_TITLE.soft}</span>
          </h2>
        </Reveal>
        <ul className="plugins__grid">
          {PLUGINS.map((p) => (
            <Card
              key={p.id}
              p={p}
              turned={turned === p.id}
              onTurn={(over) => turn(over ? p.id : null, over ? turned : p.id)}
            >
              {(active) => <Scene p={p} reduced={reduced} active={active} />}
            </Card>
          ))}
        </ul>
        <p className="plugins__run">
          <span className="plugins__run-line">{PLUGINS_RUN.line}</span>{' '}
          <span className="plugins__run-tech">
            {/* each part kept whole with the dot after it, so the line breaks only after a middle dot */}
            {PLUGINS_RUN.tech.map((t, i) => (
              <Fragment key={t}>
                {i > 0 && ' '}
                <span className="plugins__run-part">{i < PLUGINS_RUN.tech.length - 1 ? `${t} ·` : t}</span>
              </Fragment>
            ))}
          </span>
        </p>
      </div>
    </section>
  )
}

const cardId = (id: PluginId) => `plugin-${id}`
const frontButtonId = (id: PluginId) => `plugin-${id}-turn`
const backButtonId = (id: PluginId) => `plugin-${id}-back`

/** what on a card's front keeps its clicks: the parts that take input of their own */
const OWN_INPUT = '[data-own-input], button, a, input, select, textarea, label, [role="slider"], [tabindex]'

/** One card: on its front the name and the line, and the plugin's window under them, over its poster (pluginsCopy.ts
 *  `POSTERS`) until the scene is drawn; on its back what powers it. The window is named for a screen reader by the
 *  card's line (its canvas is hidden from it); Perceive's, which takes input, is a group. Its scene is told to rest
 *  (`active` false) once the back is all the way up, and to play again as soon as the card turns back. */
function Card({
  p,
  turned,
  onTurn,
  children,
}: {
  p: Plugin
  turned: boolean
  onTurn: (over: boolean) => void
  children: (active: boolean) => ReactNode
}) {
  const head = `plugin-${p.id}-name`
  const line = `plugin-${p.id}-line`
  const back = `plugin-${p.id}-back-face`
  const backHead = `plugin-${p.id}-back-name`
  const takesInput = p.id === 'perceive'
  const [resting, setResting] = useState(false)

  // the back all the way up: the window rests; turned back, it plays at once
  useEffect(() => {
    if (!turned) return
    const t = window.setTimeout(() => setResting(true), FLIP_MS)
    return () => {
      window.clearTimeout(t)
      setResting(false)
    }
  }, [turned])

  /** a click on the front turns the card, unless it lands on a part that takes it */
  const onFront = (e: MouseEvent<HTMLElement>) => {
    const t = e.target
    if (!(t instanceof Element) || !e.currentTarget.contains(t) || t.closest(OWN_INPUT)) return
    if (window.getSelection()?.toString()) return
    onTurn(true)
  }

  const scene = children(!resting)
  return (
    <li
      className={`plugin-card plugin-card--${p.tile} plugin-card--${p.id}${turned ? ' is-turned' : ''}`}
      id={cardId(p.id)}
      data-at={p.id}
    >
      <article
        className="plugin-card__in plugin-card__face"
        aria-labelledby={head}
        aria-describedby={line}
        inert={turned}
        aria-hidden={turned || undefined}
        onClick={onFront}
      >
        <header className="plugin-card__head">
          <h3 className="plugin-card__name" id={head}>
            {p.name}
          </h3>
          <p className="plugin-card__line" id={line}>
            {p.line}
          </p>
        </header>
        <TurnButton id={frontButtonId(p.id)} over={false} name={p.name} controls={back} onClick={() => onTurn(true)} />
        {p.id === 'render' ? (
          // the whole body keeps its clicks, so a click that just misses one of the pane's controls (whose height
          // changes with the figure picked) does not turn the card
          <div className="plugin-card__body" data-own-input>
            <div className="plugin-card__window" role="img" aria-label={`${p.name}: ${p.line}`}>
              <Poster p={p} />
              {scene}
            </div>
            <div className="plugin-card__sent rp">
              <p className="plugin-card__sub">
                {RENDER_SENT.head}
                <span className="soft"> {RENDER_SENT.soft}</span>
              </p>
              <RenderSent idBase="plugin-render" row />
            </div>
          </div>
        ) : (
          <div
            className="plugin-card__window"
            role={takesInput ? 'group' : 'img'}
            aria-label={`${p.name}: ${p.line}`}
            data-own-input={takesInput || undefined}
          >
            <Poster p={p} />
            {scene}
          </div>
        )}
      </article>
      <div
        className="plugin-back plugin-card__face"
        id={back}
        role="region"
        aria-labelledby={backHead}
        inert={!turned}
        aria-hidden={!turned || undefined}
        onClick={() => onTurn(false)}
      >
        <h3 className="plugin-card__name plugin-back__name" id={backHead}>
          {p.name}
          <span className="visually-hidden">: what powers it</span>
        </h3>
        <TurnButton id={backButtonId(p.id)} over name={p.name} controls={back} onClick={() => onTurn(false)} />
        <p className="plugin-back__how">{p.back.how}</p>
        <ul className="plugin-back__tech">
          {p.back.tech.map((t) => (
            <li key={t.tech} className="plugin-back__item">
              <span className="plugin-back__tag">{t.tech}</span>
              <span className="plugin-back__gloss">{t.gloss}</span>
            </li>
          ))}
        </ul>
      </div>
    </li>
  )
}

/** The card's corner button: on the front a "+" ("What powers it", its words shown beside it under a pointer), on the
 *  back a "×" ("Back"). Both say whether the back is up (`aria-expanded`) and name the back they turn (`aria-controls`). */
function TurnButton({
  id,
  over,
  name,
  controls,
  onClick,
}: {
  id: string
  over: boolean
  name: string
  controls: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      id={id}
      className={`plugin-turn${over ? ' plugin-turn--back' : ''}`}
      aria-expanded={over}
      aria-controls={controls}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
    >
      <span className="plugin-turn__label">{over ? 'Back' : 'What powers it'}</span>
      <span className="visually-hidden">{over ? ` to ${name}` : `: ${name}`}</span>
      <svg className="plugin-turn__icon" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M6 0v12M0 6h12" />
      </svg>
    </button>
  )
}

/** the card's still, under its live window until that is drawn over it */
function Poster({ p }: { p: Plugin }) {
  if (!POSTERS.includes(p.id)) return null
  return (
    <img
      className="plugin-card__poster"
      src={`/posters/plugins/${p.id}.webp`}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={(e) => e.currentTarget.classList.add('is-missing')}
    />
  )
}

/** The plugin's own live window, as the row of tabs showed it, now always on: each plays by itself while its card is on
 *  screen and its front up, and rests on its still when the reader asks for less motion. */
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

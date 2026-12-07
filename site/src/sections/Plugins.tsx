import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import Reveal from '../components/Reveal'
import { anchorOf } from '../pages/order'
import { openingAllows } from '../story/progress'
import { WARM_MARGIN } from '../components/useNear'
import { loadClinic } from '../data'
import { hourOf } from '../story/script'
import { LOOPS } from '../story/loops'
import { RENDERS, Stage } from '../story/stage'
import { loopWhileVisible, mountCanvas } from '../three/studio'
import { COMPOSE_HOLD } from '../compose/motion'
import { PERCEIVE_HOLD } from '../perceive/cycle'
import { POSE_HOLD } from '../pose/moves'
import { RENDER_HOLD } from '../render/wipe'
import ComposeWindow from './ComposeWindow'
import PerceiveWindow from './PerceiveWindow'
import PoseWindow from './PoseWindow'
import RenderWindow from './RenderWindow'
import { PLUGINS, PLUGINS_TITLE } from './pluginsCopy'
import { rowMovesOn, rowPlays } from './rowTimer'
import { withCommand } from '../zoom'
import '../story/story.css'

/** The six capabilities (docs/v2/review-and-brief.md §0b, Plugins; working names; the row and its words in
 *  pluginsCopy.ts) as a row of tabs over one window onto the product, the way Cascadeur shows its solutions: the window
 *  is the story's stage again, each tab playing a short loop of it (story/loops.ts), but for Pose, Compose, Perceive and
 *  Render, which draw windows of their own over it. The row moves on by itself while it is in view, one pass of each
 *  tab's loop; a touch stops it, and it moves on again once the reader has left it alone for a few seconds
 *  (rowTimer.ts).
 *  Each tab carries the ink its stage owns (styles/tokens.css, by `data-at`). The window carries no caption: each
 *  plugin's line is read out to a screen reader only. */

/** the plugins whose windows are their own, drawn over the story's stage once built (the panel's ground covers the
 *  resting stage until then) */
type OwnWindow = 'pose' | 'compose' | 'render'
const OWN: Record<OwnWindow, number> = { pose: POSE_HOLD, compose: COMPOSE_HOLD, render: RENDER_HOLD }
const isOwn = (id: string): id is OwnWindow => id in OWN

/** the clock's twelve hour marks, the quarters longer */
const TICKS = Array.from({ length: 12 }, (_, i) => i)

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
/** s: the fade in from the panel's ground when the tab changes, over the cut between two loops */
const SWITCH_S = 0.45

export default function Plugins() {
  const [active, setActive] = useState(0)
  /** the reader touched the row lately, so it waits (rowTimer.ts) */
  const [waiting, setWaiting] = useState(false)
  const waitingRef = useRef(waiting)
  waitingRef.current = waiting
  const [edges, setEdges] = useState({ start: true, end: true })
  const reduced = useReducedMotion()
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced
  const activeRef = useRef(active)
  /** ms (performance.now): the reader's last touch */
  const lastTouch = useRef(-Infinity)
  const section = useRef<HTMLElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const curtain = useRef<HTMLDivElement>(null)
  const clock = useRef<HTMLDivElement>(null)
  const hourHand = useRef<SVGLineElement>(null)
  const minuteHand = useRef<SVGLineElement>(null)
  const bars = useRef<(HTMLSpanElement | null)[]>([])
  /** s since the active tab was chosen, counted only while the panel is in view */
  const since = useRef(0)
  /** Perceive's own window is drawn (PerceiveWindow): while its tab is shown, the story's stage under it rests */
  const perceiveOn = useRef(false)
  /** Pose's own window is drawn (PoseWindow); until it is, the panel's ground covers the resting stage */
  const poseOn = useRef(false)
  /** Render's own window is drawn (RenderWindow); until it is, the panel's ground covers the resting stage */
  const renderOn = useRef(false)
  /** Compose's own window is drawn (ComposeWindow); until it is, the panel's ground covers the resting stage */
  const composeOn = useRef(false)

  /** a click, tap or key in the section: the row waits, and moves on again once left alone */
  const touch = () => {
    lastTouch.current = performance.now()
    setWaiting(true)
  }

  const choose = (i: number, byReader: boolean) => {
    if (byReader) touch()
    setActive(i)
  }

  useEffect(() => {
    activeRef.current = active
    since.current = 0
    // keep the chosen tab in view on a row that runs off the screen: centred, as far as the row allows
    const r = row.current
    const tab = r?.children[active] as HTMLElement | undefined
    if (r && tab && r.scrollWidth > r.clientWidth + 1) {
      r.scrollTo({ left: tab.offsetLeft + tab.offsetWidth / 2 - r.clientWidth / 2, behavior: reduced ? 'auto' : 'smooth' })
    }
  }, [active, reduced])

  // the row's ends fade where more tabs run off the screen
  useEffect(() => {
    const r = row.current
    if (!r) return
    const on = () => {
      const start = r.scrollLeft <= 2
      const end = r.scrollLeft + r.clientWidth >= r.scrollWidth - 2
      setEdges((e) => (e.start === start && e.end === end ? e : { start, end }))
    }
    on()
    r.addEventListener('scroll', on, { passive: true })
    const ro = new ResizeObserver(on)
    ro.observe(r)
    return () => {
      r.removeEventListener('scroll', on)
      ro.disconnect()
    }
  }, [])

  // the window: a second stage, built once the section comes near (WARM_SCREENS ahead), drawn only while the panel is on
  // screen
  useEffect(() => {
    let alive = true
    let stage: Stage | null = null
    let mount: ReturnType<typeof mountCanvas> | null = null
    let stopLoop: (() => void) | null = null
    let ro: ResizeObserver | null = null
    const build = async () => {
      const clinic = await loadClinic()
      const loader = new THREE.TextureLoader()
      const [fieldTex, pathTex, viewTex, ...renderTex] = await Promise.all([
        loader.loadAsync('/data/field.png'),
        loader.loadAsync('/data/path_activity.png'),
        loader.loadAsync('/data/exterior_visibility.png'),
        ...RENDERS.map((r) => loader.loadAsync(`/renders/${r.file}.png`)),
      ])
      if (!alive || !host.current || !overlay.current || !panel.current) return
      mount = mountCanvas(host.current, 'plugins__canvas')
      const built = await Stage.create(mount.canvas, overlay.current, clinic, { field: fieldTex, path: pathTex, view: viewTex }, renderTex)
      if (!alive || !host.current || !panel.current) {
        built.dispose()
        mount.release(built.renderer)
        return
      }
      stage = built
      stage.panel = true
      const reducedNow = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      stage.reducedMotion = reducedNow
      const box = host.current
      const fit = () => stage!.resize(box.clientWidth, box.clientHeight)
      ro = new ResizeObserver(fit)
      ro.observe(box)
      fit()
      let shownTab = -1
      let switchT = 0
      const el = panel.current
      stopLoop = loopWhileVisible(el, (dt) => {
        // drawn only while some of it is on the screen (the loop wakes 200 px early), so the story's stage above and
        // this one overlap as little as they can
        const r = el.getBoundingClientRect()
        if (r.bottom <= 0 || r.top >= window.innerHeight) return
        const i = activeRef.current
        const p = PLUGINS[i]
        // Pose, Compose and Render play no loop of the story's: their windows are their own
        const loop = isOwn(p.id) ? null : LOOPS[p.id]
        if (i !== shownTab) {
          shownTab = i
          switchT = 0
        }
        switchT += dt
        // time runs on the tab only while the panel is well in view; the row moves on after one pass of its loop
        const inView = r.top < window.innerHeight * 0.85 && r.bottom > window.innerHeight * 0.15
        if (inView) since.current += dt
        const still = reducedNow
        const t = still ? (loop?.still ?? 0) : since.current
        const s = loop?.state(t) ?? null
        // Perceive has its own window over the stage once it is drawn; until then the stage plays the story's loop
        const rest = p.id === 'perceive' && perceiveOn.current
        if (s && !rest) stage!.frame(s, dt, dt)
        const hold = p.id === 'perceive' ? PERCEIVE_HOLD : isOwn(p.id) ? OWN[p.id] : loop ? loop.hold : RENDER_HOLD
        const own = p.id === 'pose' ? poseOn : p.id === 'compose' ? composeOn : renderOn
        const veil = loop ? (still ? 0 : loop.curtain(t)) : own.current ? 0 : 1
        const k = Math.max(veil, 1 - smooth(switchT / SWITCH_S))
        if (curtain.current) {
          curtain.current.style.opacity = k.toFixed(3)
          curtain.current.dataset.ink = loop?.curtainInk ?? 'paper'
        }
        // Animate's hour on the clock: the hands turn with the afternoon, and the clock fades with the curtain over the
        // loop's jump from 16:30 back to 13:30
        const ck = clock.current
        if (ck) {
          const on = p.id === 'animate' && s && s.day >= 0 ? 1 - k : 0
          ck.style.opacity = on.toFixed(3)
          if (on > 0 && s) {
            const h = hourOf(s.day)
            hourHand.current?.setAttribute('transform', `rotate(${((h % 12) * 30).toFixed(2)} 50 50)`)
            minuteHand.current?.setAttribute('transform', `rotate(${((h % 1) * 360).toFixed(2)} 50 50)`)
          }
        }
        // the active tab's progress line, while the row moves on by itself
        const idle = (performance.now() - lastTouch.current) / 1000
        const auto = rowPlays(idle, reducedRef.current)
        if (auto && waitingRef.current) setWaiting(false)
        bars.current.forEach((b, k) => {
          if (!b) return
          const v = auto && k === i ? clamp01(since.current / hold) : 0
          b.style.transform = `scaleX(${v.toFixed(4)})`
        })
        if (rowMovesOn(since.current, hold, idle, reducedRef.current)) {
          setActive((a) => (a === i ? (i + 1) % PLUGINS.length : a))
        }
      })
      requestAnimationFrame(() => mount?.canvas.classList.add('is-ready'))
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        // not before the opening's first play allows, should the page's order put this near it (as useNear)
        void openingAllows().then(() => {
          if (alive) void build()
        })
      },
      { rootMargin: WARM_MARGIN },
    )
    if (section.current) io.observe(section.current)
    return () => {
      alive = false
      io.disconnect()
      stopLoop?.()
      ro?.disconnect()
      if (stage && mount) {
        stage.dispose()
        mount.release(stage.renderer)
      }
    }
  }, [])

  const onKey = (e: React.KeyboardEvent) => {
    if (withCommand(e)) return // Ctrl/Cmd chords (the page zoom among them) are the browser's
    const n = PLUGINS.length
    const keys: Record<string, number> = {
      ArrowRight: (active + 1) % n,
      ArrowLeft: (active - 1 + n) % n,
      Home: 0,
      End: n - 1,
    }
    const to = keys[e.key] ?? -1
    if (to < 0) return
    e.preventDefault()
    choose(to, true)
    ;(row.current?.children[to] as HTMLElement | undefined)?.focus()
  }

  const p = PLUGINS[active]
  const auto = !waiting && !reduced
  return (
    <section
      className="section plugins"
      {...anchorOf('plugins')}
      aria-labelledby="plugins-title"
      ref={section}
      onPointerDown={touch}
      onKeyDown={(e) => withCommand(e) || touch()}
    >
      <div className="wrap">
        <Reveal className="section__head plugins__head">
          <h2 className="h1" id="plugins-title">
            {PLUGINS_TITLE.head}
            <span className="soft"> {PLUGINS_TITLE.soft}</span>
          </h2>
        </Reveal>
      </div>
      <div
        className={`plugins__tabs${edges.start ? ' is-at-start' : ''}${edges.end ? ' is-at-end' : ''}${auto ? ' is-auto' : ''}`}
        role="tablist"
        aria-label="Plugins"
        ref={row}
        onKeyDown={onKey}
      >
        {PLUGINS.map((q, i) => (
          <button
            key={q.id}
            type="button"
            role="tab"
            id={`plugin-tab-${q.id}`}
            className={`plugins__tab${i === active ? ' is-active' : ''}`}
            data-at={q.id}
            aria-selected={i === active}
            aria-controls="plugin-panel"
            tabIndex={i === active ? 0 : -1}
            onClick={() => choose(i, true)}
          >
            {q.name}
            <span className="plugins__progress" aria-hidden="true">
              <span
                className="plugins__bar"
                ref={(b) => {
                  bars.current[i] = b
                }}
              />
            </span>
          </button>
        ))}
      </div>
      <div className="wrap">
        <Reveal>
          <div
            className="plugins__frame"
            id="plugin-panel"
            role="tabpanel"
            aria-labelledby={`plugin-tab-${p.id}`}
            aria-describedby="plugin-line"
            data-at={p.id}
            tabIndex={0}
          >
            <div className="plugins__window" ref={panel}>
              <div className="plugins__host" ref={host} />
              <div className="plugins__overlay" ref={overlay} aria-hidden="true" />
              <div className="plugins__curtain" ref={curtain} aria-hidden="true" />
              <div className="plugins__clock" ref={clock} aria-hidden="true">
                <svg viewBox="0 0 100 100">
                  {TICKS.map((i) => (
                    <line
                      key={i}
                      className={`plugins__tick${i % 3 === 0 ? ' is-quarter' : ''}`}
                      x1="50"
                      y1="9"
                      x2="50"
                      y2={i % 3 === 0 ? 17 : 14}
                      transform={`rotate(${i * 30} 50 50)`}
                    />
                  ))}
                  <line className="plugins__hand plugins__hand--hour" ref={hourHand} x1="50" y1="50" x2="50" y2="30" />
                  <line className="plugins__hand plugins__hand--minute" ref={minuteHand} x1="50" y1="57" x2="50" y2="16" />
                  <circle className="plugins__pin" cx="50" cy="50" r="3.6" />
                </svg>
              </div>
              <PoseWindow
                active={p.id === 'pose'}
                reduced={reduced}
                onReady={() => {
                  poseOn.current = true
                }}
              />
              <ComposeWindow
                active={p.id === 'compose'}
                reduced={reduced}
                onReady={() => {
                  composeOn.current = true
                }}
              />
              <PerceiveWindow
                active={p.id === 'perceive'}
                reduced={reduced}
                rowPlays={auto}
                onInteract={touch}
                onReady={() => {
                  perceiveOn.current = true
                }}
              />
              <RenderWindow
                active={p.id === 'render'}
                reduced={reduced}
                onReady={() => {
                  renderOn.current = true
                }}
              />
            </div>
            <p className="visually-hidden" id="plugin-line">
              {p.line}
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  )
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

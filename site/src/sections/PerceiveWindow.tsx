import { useEffect, useMemo, useRef, useState } from 'react'
import { useNear } from '../components/useNear'
import { loadClinic } from '../data'
import { advance, choose, hold, progress, startCycle, step, type Cycle } from '../perceive/cycle'
import {
  loadPerceptants,
  meterOf,
  nameOf,
  remarksOf,
  type MeasureName,
  type Perceptant,
  type Perceptants,
} from '../perceive/perceptants'
import { PerceiveScene } from '../perceive/scene'
import { sightMark } from '../perceive/sight'
import { loopWhileVisible, mountCanvas } from '../three/studio'
import { watchSize, withCommand } from '../zoom'
import './perceive.css'

interface Props {
  /** the Perceive tab is the one shown */
  active: boolean
  /** the reader asks for less motion: nothing moves on by itself */
  reduced: boolean
  /** the row of plugins is moving on by itself (nobody has touched it lately): shown again, it plays from the first */
  rowPlays: boolean
  /** a click, tap or key in the window (the row of plugins waits too) */
  onInteract: () => void
  /** the picture is built and drawn, so the window shows it over the story's stage */
  onReady: () => void
}

/** The Perceive tab's window: a part of the clinic drawn as an axonometric, five perceptants in it, a "!" over each
 *  head, and beside it the agent log, each perceptant's Umwelt report as v1's Sense step gives it (ADR 0087; web/src/
 *  components/ReportsPanel.tsx). The log gives each one a line: a small mark of what it sees (perceive/sight.ts), who
 *  and where it is, its eye height, and the one remark it was placed for; the entry shown opens to its other remarks,
 *  each with a small meter of its number. Choosing someone, by their "!" or their line in the log, draws their field of
 *  view and opens their entry, the others receding; pointing at one of their remarks draws what its number counts.
 *  Left alone, it moves on to the next every few seconds (perceive/cycle.ts) until the reader touches it; shown again
 *  by the row moving on by itself, it plays from the first again. */
export default function PerceiveWindow({ active, reduced, rowPlays, onInteract, onReady }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const log = useRef<HTMLOListElement>(null)
  const pins = useRef<(HTMLButtonElement | null)[]>([])
  const entries = useRef<(HTMLLIElement | null)[]>([])
  const [data, setData] = useState<Perceptants | null>(null)
  const [ready, setReady] = useState(false)
  // the cycle runs in a ref, frame by frame; React hears of it when the one shown, or whether it moves on, changes
  const cyc = useRef<Cycle>(startCycle(reduced))
  const [shown, setShown] = useState({ at: 0, auto: !reduced })
  const [hover, setHover] = useState<number | null>(null)
  /** the remark pointed at (hovered or focused) and the one tapped, held */
  const [pointed, setPointed] = useState<MeasureName | null>(null)
  const [held, setHeld] = useState<MeasureName | null>(null)
  const measure = pointed ?? held
  const live = useRef({ active, reduced, rowPlays, measure, onInteract, onReady })
  live.current = { active, reduced, rowPlays, measure, onInteract, onReady }
  const near = useNear(root)
  /** the pointer is over the window, or the focus in it: it waits where it is (and moves on again after) */
  const resting = useRef({ pointer: false, focus: false })

  const set = (c: Cycle) => {
    const prev = cyc.current
    cyc.current = c
    if (prev.at !== c.at || prev.auto !== c.auto) setShown({ at: c.at, auto: c.auto })
  }
  /** the reader touched the window: it stops moving on, and so does the row of plugins */
  const touched = () => {
    set(hold(cyc.current))
    live.current.onInteract()
  }
  const pick = (i: number) => {
    set(choose(cyc.current, i))
    live.current.onInteract()
  }

  // a new one shown: its remark's marks go, and its entry is scrolled to in the log (the log's own scroll, never the
  // page's)
  useEffect(() => {
    setHeld(null)
    setPointed(null)
    const box = log.current
    const el = entries.current[shown.at]
    if (!active || !box || !el) return
    box.scrollTo({ top: Math.max(0, el.offsetTop - 6), behavior: reduced ? 'auto' : 'smooth' })
  }, [shown.at, active, reduced])

  // shown again while nobody has touched it, or by the row moving on by itself: it plays from the first again
  useEffect(() => {
    if (active && (cyc.current.auto || live.current.rowPlays)) set(startCycle(reduced))
    // asking for less motion: stopped on the one shown
    if (reduced && cyc.current.auto) set(hold(cyc.current))
  }, [active, reduced])

  // the picture: built once the section comes near, drawn only while the tab is shown and the window on screen
  useEffect(() => {
    if (!near) return
    let alive = true
    let scene: PerceiveScene | null = null
    let mount: ReturnType<typeof mountCanvas> | null = null
    let stop: (() => void) | null = null
    let unfit: (() => void) | null = null
    const build = async () => {
      const [clinic, d] = await Promise.all([loadClinic(), loadPerceptants()])
      if (!alive || !host.current || !root.current) return
      setData(d)
      mount = mountCanvas(host.current, 'perceive__canvas')
      const built = await PerceiveScene.create(mount.canvas, clinic, d)
      if (!alive || !host.current || !root.current) {
        built.dispose()
        mount.release(built.renderer)
        return
      }
      scene = built
      const box = host.current
      const fit = () => scene!.resize(box.clientWidth, box.clientHeight)
      unfit = watchSize(box, fit)
      const at: { x: number; y: number }[] = []
      const el = root.current
      let first = true
      stop = loopWhileVisible(el, (dt) => {
        const L = live.current
        if (!L.active) return
        const r = el.getBoundingClientRect()
        if (r.bottom <= 0 || r.top >= window.innerHeight) return
        // it moves on only while it is well in view
        const inView = r.top < window.innerHeight * 0.85 && r.bottom > window.innerHeight * 0.15
        const rest = resting.current.pointer || resting.current.focus
        if (inView && !L.reduced && !rest) set(advance(cyc.current, dt, d.perceptants.length))
        const c = cyc.current
        scene!.frame(dt, c.at, L.measure, L.reduced)
        scene!.pins(at)
        const p = progress(c).toFixed(3)
        pins.current.forEach((b, i) => {
          if (!b || !at[i]) return
          b.style.transform = `translate3d(${at[i].x.toFixed(1)}px, ${at[i].y.toFixed(1)}px, 0) translate(-50%, -100%)`
          if (i === c.at) b.style.setProperty('--p', p)
        })
        // the open entry's line fills as its pin's ring does
        entries.current[c.at]?.style.setProperty('--p', p)
        if (first) {
          first = false
          setReady(true)
          L.onReady()
        }
      })
    }
    void build()
    return () => {
      alive = false
      stop?.()
      unfit?.()
      if (scene && mount) {
        scene.dispose()
        mount.release(scene.renderer)
      }
    }
  }, [near])

  const onKey = (e: React.KeyboardEvent) => {
    if (withCommand(e)) return // Ctrl/Cmd chords (the page zoom among them) are the browser's
    const n = data?.perceptants.length ?? 0
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    // arrows move along the "!"s; any other key only stops the window moving on
    if (d && n && (e.target as HTMLElement).classList.contains('perceive__pin')) {
      e.preventDefault()
      const next = step(cyc.current, d, n)
      set(next)
      live.current.onInteract()
      pins.current[next.at]?.focus()
      return
    }
    touched()
  }

  const list = data?.perceptants ?? []
  const on = active && ready
  return (
    <div
      className={`perceive${on ? ' is-on' : ''}${shown.auto ? ' is-auto' : ''}`}
      ref={root}
      aria-hidden={!on}
      inert={!on}
      onPointerDown={touched}
      onKeyDown={onKey}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') resting.current.pointer = true
      }}
      onPointerLeave={() => {
        resting.current.pointer = false
      }}
      onFocus={() => {
        resting.current.focus = true
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) resting.current.focus = false
      }}
    >
      <div className="perceive__view">
        <div className="perceive__host" ref={host} />
        <div className="perceive__pins">
          {list.map((p, i) => (
            <button
              key={p.id}
              type="button"
              className={`perceive__pin${i === shown.at ? ' is-on' : ''}${i === hover ? ' is-hover' : ''}`}
              ref={(b) => {
                pins.current[i] = b
              }}
              aria-label={`What ${p.who} sees`}
              aria-pressed={i === shown.at}
              onClick={() => pick(i)}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              <span className="perceive__badge" aria-hidden="true">
                !
              </span>
            </button>
          ))}
        </div>
      </div>
      <section className="perceive__side" aria-label="Agent log">
        <p className="perceive__title">
          Agent log
          <span>
            {list.length} perceptants · {data?.measures.length ?? 0} measures
          </span>
        </p>
        <ol className="perceive__log" ref={log}>
          {list.map((p, i) => {
            const open = i === shown.at
            const [lead, ...rest] = remarksOf(p)
            const id = `perceive-${p.id}`
            return (
              <li
                key={p.id}
                ref={(el) => {
                  entries.current[i] = el
                }}
                className={`plog${open ? ' is-on' : ''}${i === hover ? ' is-hover' : ''}`}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              >
                {/* the whole line picks it; what it says is read from the line itself */}
                <button type="button" className="plog__pick" aria-expanded={open} aria-controls={id} onClick={() => pick(i)}>
                  <span className="visually-hidden">
                    {nameOf(p)}: {p.label}, {p.place}, eyes {p.eye_height.toFixed(2)} m
                  </span>
                </button>
                <Sight p={p} />
                <p className="plog__who" aria-hidden="true">
                  <b>{p.label}</b> {p.place}
                </p>
                <Eyes h={p.eye_height} />
                <ul className="plog__remarks" id={id}>
                  {lead && (
                    <Remark
                      p={p}
                      measure={lead.measure}
                      text={lead.text}
                      open={open}
                      lead
                      on={open && measure === lead.measure}
                      held={open && held === lead.measure}
                      point={setPointed}
                      hold={setHeld}
                    />
                  )}
                  {open &&
                    rest.map((rm) => (
                      <Remark
                        key={rm.measure}
                        p={p}
                        measure={rm.measure}
                        text={rm.text}
                        open
                        on={measure === rm.measure}
                        held={held === rm.measure}
                        point={setPointed}
                        hold={setHeld}
                      />
                    ))}
                </ul>
              </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}

/** px: the sight mark's radius */
const SIGHT_R = 20

/** A perceptant's sight mark (perceive/sight.ts): the floor it sees and the part both eyes see, its line of sight and
 *  where it ends, about its eyes, on one log scale for all of them and turned as the drawing is. */
function Sight({ p }: { p: Perceptant }) {
  const m = useMemo(() => sightMark(p, SIGHT_R), [p])
  const box = SIGHT_R + 1.5
  return (
    <svg className="plog__sight" viewBox={`${-box} ${-box} ${2 * box} ${2 * box}`} aria-hidden="true">
      <circle className="plog__rim" r={SIGHT_R} />
      {m.rings.map((r) => (
        <circle key={r} className="plog__ring" r={r} />
      ))}
      <path className="plog__field" d={m.field} />
      <path className="plog__both" d={m.both} />
      <line className="plog__line" x1={0} y1={0} x2={m.end[0]} y2={m.end[1]} />
      <circle className="plog__end" cx={m.end[0]} cy={m.end[1]} r={1.5} />
      <circle className="plog__eye" r={2} />
    </svg>
  )
}

/** Its eye height, under a label as the log's title is set */
function Eyes({ h }: { h: number }) {
  return (
    <span className="plog__eyes" aria-hidden="true">
      <span className="plog__eyes-k">Eyes</span>
      {h.toFixed(2)} m
    </span>
  )
}

interface RemarkProps {
  p: Perceptant
  measure: MeasureName
  text: string
  /** its entry is the one shown */
  open: boolean
  /** the remark its entry leads with */
  lead?: boolean
  /** its marks are drawn */
  on: boolean
  /** pressed: its marks stay drawn */
  held: boolean
  point: (m: MeasureName | null) => void
  hold: React.Dispatch<React.SetStateAction<MeasureName | null>>
}

/** One remark in an entry: v1's phrase, and beside it a small meter of its number (perceptants.ts `meterOf`; display
 *  only, the number is the phrase's). In an entry not shown only its lead stands, as words; in the one shown each is a
 *  button: pointing at it draws what its number counts, pressing it keeps that drawn. */
function Remark({ p, measure, text, open, lead = false, on, held, point, hold }: RemarkProps) {
  const r = p.readings.find((x) => x.measure === measure)
  const cls = `plog__remark${lead ? ' is-lead' : ''}${on ? ' is-on' : ''}`
  const meter = (
    <span
      className="plog__meter"
      aria-hidden="true"
      style={{ '--v': (r ? meterOf(r) : 0).toFixed(3) } as React.CSSProperties}
    />
  )
  if (!open) {
    return (
      <li>
        <p className={cls}>
          <span className="plog__text">{text}</span>
          {meter}
        </p>
      </li>
    )
  }
  return (
    <li className={lead ? undefined : 'plog__more'}>
      <button
        type="button"
        className={cls}
        title={r?.label}
        aria-pressed={held}
        onMouseEnter={() => point(measure)}
        onMouseLeave={() => point(null)}
        onFocus={() => point(measure)}
        onBlur={() => point(null)}
        onClick={() => hold((h) => (h === measure ? null : measure))}
      >
        <span className="plog__text">{text}</span>
        {meter}
      </button>
    </li>
  )
}

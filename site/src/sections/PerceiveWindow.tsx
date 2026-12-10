import { useEffect, useRef, useState } from 'react'
import { useNear } from '../components/useNear'
import { loadClinic } from '../data'
import { advance, choose, hold, progress, startCycle, step, type Cycle } from '../perceive/cycle'
import { loadPerceptants, nameOf, type Perceptants } from '../perceive/perceptants'
import { FEED_KEEP, LENS_DEFAULT, LENSES, reportOf, tagOf, type LensId } from '../perceive/reports'
import { pinBox, placeTags, TAG_CHAR, TAG_PAD, type Box } from '../perceive/tags'
import { PerceiveScene } from '../perceive/scene'
import { loopWhileVisible, mountCanvas, watchView } from '../three/studio'
import { watchSize, withCommand } from '../zoom'
import ReportTree from './ReportTree'
import './perceive.css'

const noop = () => {}

/** the most sightline tags a window draws (a perceptant has four to six sightlines) */
const TAGS = 6

interface Props {
  /** the Perceive tab is the one shown */
  active: boolean
  /** the reader asks for less motion: nothing moves on by itself */
  reduced: boolean
  /** shown again, it plays from the first (as the row of tabs did when it moved on by itself, until 2026-12-07) */
  rowPlays?: boolean
  /** a click, tap or key in the window */
  onInteract?: () => void
  /** the picture is built and drawn */
  onReady?: () => void
}

/** The feed: the perceptants in the order their messages came in, newest first, and how many times each has come in
 *  (a message coming in again is a new one, and comes in as one) */
interface Feed {
  order: number[]
  n: number[]
}

const firstFeed = (count: number, reduced: boolean): Feed => ({
  // asking for less motion, every message is there from the start, the first on top
  order: reduced ? Array.from({ length: count }, (_, i) => i) : count ? [0] : [],
  n: Array.from({ length: count }, () => 0),
})

/** `at` comes in at the top of the feed (if it is not there already) */
function arrive(f: Feed, at: number): Feed {
  if (f.order[0] === at) return f
  const n = f.n.slice()
  n[at] += 1
  return { order: [at, ...f.order.filter((i) => i !== at)], n }
}

/** The Perceive card's window: the east of the clinic's Central Waiting as an axonometric, five perceptants in it, its
 *  number over each head (a "!" until the author's ask of 2026-12-08: "so that the messages on the right side are
 *  correlated to each agent easier"), and the agent feed (the author's ask, 2026-12-08: "think of it more like messages
 *  that get reported"; until then an agent log of v1's four measures per perceptant). The one shown draws its
 *  sightlines on from its face to what it takes in (perceive/scene.ts, three/sightlines.ts), a small tag over each
 *  marker saying what it is and how far, and reports in: a message at the top of the feed, its sender (the same number,
 *  who, the eye height) over its log entry's tree: the lens, its readings, a check, where it stands against a code and
 *  a suggestion (perceive/reports.ts, sections/ReportTree.tsx), the older messages moving down under it, their
 *  suggestion only. A small lens switch at the feed's head picks what every message looks for (General first); it
 *  changes the words only, never the sightlines, and does not stop the window moving on. Choosing someone, by their number or their message, draws their sightlines;
 *  pointing at one brings theirs up a little. Left alone, it moves on to
 *  the next every few seconds (perceive/cycle.ts) until the reader touches it; shown again by the row moving on by
 *  itself, it plays from the first again. On a wide window the feed lies over the drawing's right side, the drawing
 *  fitted beside it; on a narrow one it is under the drawing. */
export default function PerceiveWindow({ active, reduced, rowPlays = false, onInteract = noop, onReady }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const side = useRef<HTMLElement>(null)
  const feedList = useRef<HTMLOListElement>(null)
  const pins = useRef<(HTMLButtonElement | null)[]>([])
  const tags = useRef<(HTMLSpanElement | null)[]>([])
  /** px: the chosen one's tags' widths, estimated from their words */
  const tagW = useRef<number[]>([])
  const [data, setData] = useState<Perceptants | null>(null)
  const [ready, setReady] = useState(false)
  // the cycle runs in a ref, frame by frame; React hears of it when the one shown, or whether it moves on, changes
  const cyc = useRef<Cycle>(startCycle(reduced))
  const [shown, setShown] = useState({ at: 0, auto: !reduced })
  const [hover, setHover] = useState<number | null>(null)
  const [feed, setFeed] = useState<Feed>(() => firstFeed(0, reduced))
  /** what every message looks for (perceive/reports.ts LENSES) */
  const [lens, setLens] = useState<LensId>(LENS_DEFAULT)
  /** the one shown was picked from the feed: its message stays where it is */
  const fromFeed = useRef(false)
  const live = useRef({ active, reduced, rowPlays, hover, onInteract, onReady })
  live.current = { active, reduced, rowPlays, hover, onInteract, onReady }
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
  const pick = (i: number, inFeed = false) => {
    fromFeed.current = inFeed
    set(choose(cyc.current, i))
    live.current.onInteract()
  }

  // a new one shown reports in at the top of the feed (one picked in the feed stays where it is)
  const count = data?.perceptants.length ?? 0
  useEffect(() => {
    if (!count) return
    if (fromFeed.current) {
      fromFeed.current = false
      setFeed((f) => (f.order.includes(shown.at) ? f : arrive(f, shown.at)))
      return
    }
    setFeed((f) => arrive(f, shown.at))
  }, [shown.at, count])

  // shown again while nobody has touched it, or by the row moving on by itself: it plays from the first again, the
  // feed starting over
  useEffect(() => {
    if (active && (cyc.current.auto || live.current.rowPlays)) {
      set(startCycle(reduced))
      setFeed(firstFeed(count, reduced))
    }
    // asking for less motion: stopped on the one shown
    if (reduced && cyc.current.auto) set(hold(cyc.current))
  }, [active, reduced, count])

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
      setFeed(firstFeed(d.perceptants.length, live.current.reduced))
      mount = mountCanvas(host.current, 'perceive__canvas')
      const built = await PerceiveScene.create(mount.canvas, clinic, d)
      if (!alive || !host.current || !root.current) {
        built.dispose()
        mount.release(built.renderer)
        return
      }
      scene = built
      const box = host.current
      // the feed lies over the drawing's right side on a wide window (its box is placed over it, plugins' container
      // query): the drawing is fitted beside it, and the tags kept off the messages. Read as the window takes its size
      // and as a message comes in, never in the loop.
      const within: Box = { x: 0, y: 0, w: 1, h: 1 }
      const feedBox: Box = { x: 0, y: 0, w: 0, h: 0 }
      const fit = () => {
        const s = side.current
        const over = s && getComputedStyle(s).position === 'absolute' ? box.clientWidth - s.offsetLeft : 0
        scene!.resize(box.clientWidth, box.clientHeight, over)
        Object.assign(within, { x: 4, y: 4, w: box.clientWidth - 8, h: box.clientHeight - 8 })
        const list = feedList.current
        const tall = over && s && list ? Math.min(box.clientHeight, s.offsetTop + list.offsetTop + list.offsetHeight) : 0
        Object.assign(feedBox, { x: box.clientWidth - over, y: 0, w: over, h: tall })
      }
      const unbox = watchSize(box, fit)
      const unlist = feedList.current ? watchSize(feedList.current, fit, { now: false }) : noop
      unfit = () => {
        unbox()
        unlist()
      }
      const at: { x: number; y: number }[] = []
      const ends: { x: number; y: number; k: number }[] = []
      const boxes: Box[] = []
      const avoid: Box[] = d.perceptants.map(() => ({ x: 0, y: 0, w: 0, h: 0 }))
      const keepOff = [feedBox]
      const el = root.current
      const view = watchView(el)
      let first = true
      const loop = loopWhileVisible(el, (dt) => {
        const L = live.current
        if (!L.active) return
        if (!view.on) return
        // it moves on only while it is well in view
        const rest = resting.current.pointer || resting.current.focus
        if (view.inView && !L.reduced && !rest) set(advance(cyc.current, dt, d.perceptants.length))
        const c = cyc.current
        scene!.frame(dt, c.at, L.hover, L.reduced)
        scene!.pins(at)
        // the ring round the shown one's number fills as it goes (the only cue that it moves on by itself)
        const p = progress(c).toFixed(3)
        pins.current.forEach((b, i) => {
          if (!b || !at[i]) return
          b.style.transform = `translate3d(${at[i].x.toFixed(1)}px, ${at[i].y.toFixed(1)}px, 0) translate(-50%, -100%)`
          if (i === c.at) b.style.setProperty('--p', p)
        })
        // a tag over each of the chosen one's markers, shown as its line lands
        const n = scene!.ends(c.at, ends)
        at.forEach((q, i) => pinBox(q.x, q.y, avoid[i]))
        placeTags(ends.slice(0, n), tagW.current.slice(0, n), boxes, avoid, within, keepOff)
        tags.current.forEach((t, i) => {
          if (!t) return
          if (i >= n || !boxes[i]) {
            t.style.opacity = '0'
            return
          }
          t.style.transform = `translate3d(${boxes[i].x.toFixed(1)}px, ${boxes[i].y.toFixed(1)}px, 0)`
          t.style.opacity = ends[i].k.toFixed(3)
        })
        if (first) {
          first = false
          setReady(true)
          L.onReady?.()
        }
      })
      stop = () => {
        loop()
        view.stop()
      }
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
    // arrows move along the numbers; any other key only stops the window moving on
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
  const chosen = list[shown.at]
  tagW.current = (chosen?.sights ?? []).map((x) => tagOf(x).length * TAG_CHAR + TAG_PAD)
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
        {/* what the chosen one's sightlines land on, a tag over each marker (its message says it in words) */}
        <div className="perceive__tags" aria-hidden="true">
          {Array.from({ length: TAGS }, (_, i) => {
            const s = chosen?.sights[i]
            return (
              <span
                key={i}
                className={`perceive__tag${s?.kind === 'figure' ? ' is-figure' : ''}`}
                ref={(t) => {
                  tags.current[i] = t
                }}
              >
                {s ? <span className="perceive__tag-in">{tagOf(s)}</span> : null}
              </span>
            )
          })}
        </div>
        <div className="perceive__pins">
          {list.map((p, i) => (
            <button
              key={p.id}
              type="button"
              className={`perceive__pin${i === shown.at ? ' is-on' : ''}${i === hover ? ' is-hover' : ''}`}
              ref={(b) => {
                pins.current[i] = b
              }}
              aria-label={`${nameOf(p)}: what ${p.who} sees`}
              aria-pressed={i === shown.at}
              onClick={() => pick(i)}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            >
              {/* its number, the same as on its message */}
              <span className="perceive__badge" aria-hidden="true">
                {p.n}
              </span>
            </button>
          ))}
        </div>
      </div>
      <section className="perceive__side" ref={side} aria-label="Agent feed">
        {/* the lens: what the messages look for; picking one does not stop the window moving on (only the row) */}
        <label
          className="perceive__lens"
          onPointerDown={(e) => {
            e.stopPropagation()
            live.current.onInteract()
          }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <span className="perceive__lens-k">Lens</span>
          <span className="perceive__lens-pick">
            <select value={lens} onChange={(e) => setLens(e.target.value as LensId)}>
              {LENSES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </span>
        </label>
        <ol className="perceive__feed" ref={feedList} aria-live="off">
          {feed.order.slice(0, FEED_KEEP).map((i) => {
            const p = list[i]
            if (!p) return null
            const r = reportOf(p, lens)
            const open = i === shown.at
            return (
              <li
                key={`${p.id}-${feed.n[i]}`}
                className={`pmsg${open ? ' is-on' : ''}${i === hover ? ' is-hover' : ''}`}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              >
                <button type="button" className="pmsg__in" aria-pressed={open} onClick={() => pick(i, true)}>
                  {/* the sender: its number (as over its head), who, its eye height */}
                  <span className="pmsg__from">
                    <span className="pmsg__n" aria-hidden="true">
                      {r.n}
                    </span>
                    <span className="visually-hidden">{nameOf(p)}: </span>
                    <b className="pmsg__who">{r.who}</b>
                    <span className="pmsg__eyes">
                      <span className="visually-hidden">, eyes </span>
                      {r.eyes}
                    </span>
                  </span>
                  {/* its log entry: the whole tree for the one shown, the suggestion alone for the others */}
                  <span className="pmsg__body">
                    <ReportTree r={r} brief={!open} />
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import Reveal from '../components/Reveal'
import { anchorOf } from '../pages/order'
import { useReducedMotion } from '../components/useReducedMotion'
import {
  CHEVRONS,
  EDGES,
  GROUPS,
  JUNCTIONS,
  LOOPS,
  NODES,
  TALL,
  WIDE,
  chevronText,
  headD,
  hitSegments,
  isJunction,
  linesOf,
  nodeText,
  pathD,
  plain,
  routeLength,
  shorten,
  soleLoop,
  type Layout,
  type Loop,
  type Run,
} from '../flow/graph'
import { INTRO, SEQUENCE, delays, litOf, nextIndex } from '../flow/sequence'
import { withCommand } from '../zoom'
import './flow.css'

/** The system as the author drew it (flow/graph.ts): three ways in, LIVE from a working drawing in Rhinoceros,
 *  STATIC from a finished one in Revit, INTERACTIVE from a person in a room, each through Data ingestion to the same
 *  heatmap and kinematic steps, and back out by its own loop. In the same frame as Plugins' window and Render's panel
 *  (the --frame-* tokens). As it scrolls into view the whole diagram fades in at once, quiet; then the loops light up
 *  in turn, alone and together (the cycle in flow/sequence.ts): the lit loops' boxes and chevrons come to full ink,
 *  their lines drawn in ink along their direction, a step down the loop at a time, and the rest stays quiet; what goes
 *  out dims, its ink running off its lines forwards. The cycle stops while the section is off the screen or the tab is
 *  hidden. Pointing at a piece of only one loop (its chevron, a box or a line of it) or focusing its chevron shows that
 *  loop and holds the cycle; a click or tap keeps it, again or anywhere else lets it go, and the cycle goes on; a piece
 *  shared by loops does nothing. Two layouts of the same graph: wide on a desktop, scaled to the frame's width, tall on
 *  a phone, swapped by CSS. SVG and CSS only: each part's state is a class, its change a CSS transition or a one-shot
 *  animation. Asking for less motion, it does not cycle: all three loops stay lit. */

/** after leaving a piece, how long its loop stays shown before the cycle comes back (so crossing a gap between two
 *  pieces of one loop does not flicker), ms */
const GRACE = 350

const DELAY = delays()
const ALL_LIT = litOf(LOOPS)
const ms = (v: number | undefined) => `${Math.round(v ?? 0)}ms`

function Runs({ runs }: { runs: Run[] }) {
  return runs.map((r, i) => (
    <tspan key={i} className={`${r.bold ? 'is-b' : ''}${r.italic ? ' is-i' : ''}`.trim() || undefined}>
      {r.text}
    </tspan>
  ))
}

/** Lines of text centred on (cx, cy). */
function Lines({ text, cx, cy, line, font }: { text: string; cx: number; cy: number; line: number; font: number }) {
  const lines = linesOf(text)
  const y0 = cy - ((lines.length - 1) * line) / 2 + font * 0.34
  return (
    <text x={cx} y={y0} textAnchor="middle">
      {lines.map((l, i) => (
        <tspan key={i} x={cx} dy={i === 0 ? 0 : line}>
          <Runs runs={l} />
        </tspan>
      ))}
    </text>
  )
}

function chevronPath(c: { x: number; y: number; w: number; h: number; dir: 'right' | 'down' }): string {
  const { x, y, w, h } = c
  if (c.dir === 'right') {
    const pt = 34
    const i = Math.round(h * 0.16)
    return `M${x} ${y + i} H${x + w - pt} V${y} L${x + w} ${y + h / 2} L${x + w - pt} ${y + h} V${y + h - i} H${x} Z`
  }
  const pt = 16
  const i = Math.round(w * 0.08)
  return `M${x + i} ${y} H${x + w - i} V${y + h - pt} H${x + w} L${x + w / 2} ${y + h} L${x} ${y + h - pt} H${x + i} Z`
}

interface DiagramProps {
  layout: Layout
  /** what is lit now, and what was lit in the state before (its lines run their ink off) */
  lit: Set<string>
  was: Set<string>
  shown: Loop | null
  onShow: (loop: Loop | null) => void
  onPin: (loop: Loop) => void
  onLeave: () => void
}

function Diagram({ layout, lit, was, shown, onShow, onPin, onLeave }: DiagramProps) {
  const on = (id: string) => (lit.has(id) ? ' is-lit' : was.has(id) ? ' is-dim is-leaving' : ' is-dim')
  /** a piece of one loop: pointing at it shows that loop, a click or tap keeps it; a shared piece does nothing */
  const point = (loop: Loop | null) =>
    loop
      ? {
          'data-loop': loop,
          onPointerEnter: (e: ReactPointerEvent) => e.pointerType === 'mouse' && onShow(loop),
          onPointerLeave: (e: ReactPointerEvent) => e.pointerType === 'mouse' && onLeave(),
          onClick: () => onPin(loop),
        }
      : {}
  const keyOn = (loop: Loop) => (e: KeyboardEvent) => {
    if (withCommand(e)) return // Ctrl/Cmd chords (the page zoom among them) are the browser's
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onPin(loop)
    } else if (e.key === 'Escape') onShow(null)
  }
  return (
    <svg
      className={`flow__svg flow__svg--${layout.name}`}
      viewBox={`-4 -4 ${layout.w + 8} ${layout.h + 8}`}
      role="group"
      aria-label="The system: three loops from the drawing or the room, through data ingestion and kinematic adaptation, to human entourage, and back"
      style={{ '--font': `${layout.font}px`, '--cfont': `${layout.chevronFont}px`, '--tfont': `${layout.titleFont}px` } as CSSProperties}
    >
      {/* the groups: dashed panels, their titles above */}
      {GROUPS.map((g) =>
        layout.groups[g.id].map((p, i) => (
          <g key={`${g.id}${i}`} className={`fg fg--${g.id}${g.product ? ' fg--product' : ''}${on(g.id)}`} style={{ '--nd': ms(DELAY.get(g.id)) } as CSSProperties}>
            <rect className="fg__panel" x={p.x} y={p.y} width={p.w} height={p.h} rx={layout.radius * 2} />
            {g.product && <circle className="fg__mark" cx={p.x + 13} cy={p.y - 7 - layout.titleFont * 0.34} r={3.4} />}
            <text className="fg__title" x={p.x + (g.product ? 21 : 10)} y={p.y - 7}>
              <Runs runs={linesOf(g.title)[0]} />
            </text>
          </g>
        )),
      )}
      {/* the three loops' chevrons: the tab stops */}
      {CHEVRONS.map((c) => {
        const box = layout.chevrons[c.loop]
        const right = box.dir === 'right'
        const cx = right ? box.x + (box.w - 34) / 2 : box.x + box.w / 2
        const cy = right ? box.y + box.h / 2 : box.y + (box.h - 16) / 2
        return (
          <g
            key={c.loop}
            className={`fc fc--${c.loop} is-hot${on(`chevron:${c.loop}`)}`}
            tabIndex={0}
            role="button"
            aria-pressed={shown === c.loop}
            aria-label={`${plain(c.text)}: show this loop`}
            {...point(c.loop)}
            onFocus={() => onShow(c.loop)}
            onBlur={onLeave}
            onKeyDown={keyOn(c.loop)}
          >
            <path className="fc__shape" d={chevronPath(box)} />
            <g className="fc__text">
              <Lines text={chevronText(c, layout)} cx={cx} cy={cy} line={layout.chevronFont * 1.2} font={layout.chevronFont} />
            </g>
          </g>
        )
      })}
      {/* the lines: a dotted route always there, the quiet line along it, the ink drawn over it while its loop is lit,
          the arrowhead; a line of one loop has a wide unseen stroke along it to point at */}
      {EDGES.map((e) => {
        const pts = layout.routes[e.id]
        const head = e.head === 'end'
        const line = shorten(pts, head ? layout.head.len - layout.head.notch : 0)
        const d = pathD(line, layout.radius)
        const loop = soleLoop(e.id)
        return (
          <g
            key={e.id}
            className={`fe${e.back ? ' fe--back' : ''}${loop ? ' is-hot' : ''}${on(e.id)}`}
            style={{ '--dl': ms(DELAY.get(e.id)), '--len': `${(routeLength(line) + 1).toFixed(1)}px` } as CSSProperties}
            {...point(loop)}
          >
            {loop && <path className="fe__hit" d={hitSegments(layout, e.id).map(([a, b]) => `M${a[0]} ${a[1]} L${b[0]} ${b[1]}`).join(' ')} />}
            <path className="fe__base" d={d} />
            <path className="fe__line" d={d} />
            <path className="fe__ink" d={d} />
            {head && <path className="fe__head" d={headD(pts, layout.head)} />}
          </g>
        )
      })}
      {/* the nodes */}
      {NODES.map((n) => {
        const b = layout.nodes[n.id]
        const loop = soleLoop(n.id)
        return (
          <g key={n.id} className={`fn fn--${n.category}${loop ? ' is-hot' : ''}${on(n.id)}`} style={{ '--nd': ms(DELAY.get(n.id)) } as CSSProperties} {...point(loop)}>
            <rect className="fn__box" x={b.x} y={b.y} width={b.w} height={b.h} rx={layout.radius} />
            <Lines text={nodeText(n, layout)} cx={b.x + b.w / 2} cy={b.y + b.h / 2} line={layout.line} font={layout.font} />
          </g>
        )
      })}
    </svg>
  )
}

export default function SystemFlow() {
  const reduced = useReducedMotion()
  const fig = useRef<HTMLElement>(null)
  // in view once (it fades in), and in view now (the cycle runs only then)
  const [isIn, setIn] = useState(false)
  const [inView, setInView] = useState(false)
  const [hidden, setHidden] = useState(() => document.hidden)
  // the cycle's state: all three lit as it comes in (the last state), then LIVE alone, never nothing lit
  const [step, setStep] = useState(SEQUENCE.length - 1)
  // the loop shown by pointing or focus (holding the cycle), and whether a click or tap keeps it
  const [shown, setShown] = useState<Loop | null>(null)
  const [pinned, setPinned] = useState(false)
  const grace = useRef<number | undefined>(undefined)

  useEffect(() => {
    const el = fig.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        const on = e.isIntersecting && e.intersectionRatio > 0.15
        setInView(on)
        if (on) setIn(true)
      },
      { threshold: [0, 0.15, 0.3] },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    const on = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])

  // the cycle: each state holds, then the next; held while off the screen, the tab hidden or a loop shown, and on
  // coming back the state it was at holds again in full (the first time, a shorter wait as the diagram fades in)
  const first = useRef(true)
  const [quick, setQuick] = useState(false)
  const running = isIn && inView && !hidden && !shown && !reduced
  useEffect(() => {
    if (!running) return
    const wait = first.current ? INTRO : SEQUENCE[step].hold
    const id = window.setTimeout(() => {
      first.current = false
      // the cycle takes over again at its own slow pace
      setQuick(false)
      setStep(nextIndex)
    }, wait)
    return () => window.clearTimeout(id)
  }, [running, step])

  useEffect(() => () => window.clearTimeout(grace.current), [])

  // a kept loop goes when the reader clicks or taps anywhere but a piece of a loop
  useEffect(() => {
    if (!pinned) return
    const off = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.('[data-loop]')) {
        setPinned(false)
        setShown(null)
      }
    }
    document.addEventListener('pointerdown', off)
    return () => document.removeEventListener('pointerdown', off)
  }, [pinned])

  // what is lit: the loop shown, or the cycle's state, or with less motion all three; and what was lit before it
  const lit = useMemo(() => (shown ? litOf([shown]) : reduced ? ALL_LIT : litOf(SEQUENCE[step].loops)), [shown, reduced, step])
  const [prev, setPrev] = useState<{ now: Set<string>; was: Set<string> }>({ now: lit, was: new Set() })
  if (prev.now !== lit) setPrev({ now: lit, was: prev.now })
  const was = prev.now === lit ? prev.was : prev.now

  const show = (loop: Loop) => {
    window.clearTimeout(grace.current)
    // the reader's own choice answers quickly, and so does letting it go (until the cycle's next step)
    setQuick(true)
    setShown(loop)
  }
  const onShow = (loop: Loop | null) => {
    if (loop === null) {
      window.clearTimeout(grace.current)
      setPinned(false)
      setShown(null)
    } else if (!pinned) show(loop)
  }
  const onPin = (loop: Loop) => {
    const same = pinned && shown === loop
    setPinned(!same)
    if (same) setShown(null)
    else show(loop)
  }
  const onLeave = () => {
    if (pinned) return
    window.clearTimeout(grace.current)
    grace.current = window.setTimeout(() => setShown(null), GRACE)
  }

  const cls = ['flow', isIn || reduced ? 'is-in' : '', quick ? 'is-quick' : ''].filter(Boolean).join(' ')
  const props = { lit, was, shown, onShow, onPin, onLeave }
  return (
    <section className="section system" {...anchorOf('system')} aria-labelledby="system-title">
      <div className="wrap">
        {/* the author's words, in motif's two columns (sections.css .band2): the title since 2026-12-09 (2026-12-08's
            "A drawing that answers back." until then); until 2026-12-08 "One system. Three
            loops." over "A drawing in progress, a finished set, a person in the room: three ways into the same figures,
            and back out." Its grey paragraph, "Draw, and the figures report; redraw, and they report again, before
            anything is built.", went on 2026-12-09 (the author's edit). */}
        <Reveal className="band2 band2--head">
          <h2 className="band2__head" id="system-title">
            Built around how you work.
          </h2>
        </Reveal>
        {/* the frame Plugins' window and Render's panel sit in (the --frame-* tokens) */}
        <Reveal className="flow__frame">
          <figure className={cls} ref={fig} data-state={shown ? `shown:${shown}` : reduced ? 'all' : SEQUENCE[step].id}>
            <div className="flow__stage flow__stage--wide">
              <Diagram layout={WIDE} {...props} />
            </div>
            <div className="flow__stage flow__stage--tall">
              <Diagram layout={TALL} {...props} />
            </div>
            <figcaption className="visually-hidden">
              The system's connections:
              <ul>
                {EDGES.filter((e) => !isJunction(e.from)).map((e) => {
                  // a line that merges at a junction is read on to where the merged line goes
                  const j = JUNCTIONS.find((x) => x.id === e.to)
                  const to = j ? EDGES.find((x) => x.id === j.joins)!.to : e.to
                  return (
                    <li key={e.id}>
                      {name(e.from)} to {name(to)}
                    </li>
                  )
                })}
              </ul>
            </figcaption>
          </figure>
        </Reveal>
      </div>
    </section>
  )
}

function name(id: string): string {
  const n = NODES.find((x) => x.id === id)
  if (n) return plain(n.text)
  const g = GROUPS.find((x) => x.id === id)
  if (g) return plain(g.title)
  return id
}

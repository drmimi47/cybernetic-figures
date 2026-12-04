import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import Reveal from '../components/Reveal'
import { useReducedMotion } from '../components/useReducedMotion'
import {
  CHEVRONS,
  EDGES,
  GROUPS,
  JUNCTIONS,
  NODES,
  TALL,
  WIDE,
  chevronText,
  headD,
  hitSegments,
  isJunction,
  linesOf,
  litByLoop,
  nodeText,
  pathD,
  plain,
  ranks,
  routeLength,
  shorten,
  soleLoop,
  type Layout,
  type Loop,
  type Run,
} from '../flow/graph'
import './flow.css'

/** The system as the author drew it (flow/graph.ts): three ways in, LIVE from a working drawing in Rhinoceros,
 *  STATIC from a finished one in Revit, INTERACTIVE from a person in a room, each through Data ingestion to the same
 *  heatmap and kinematic steps, and back out by its own loop. In the same frame as Plugins' window and Render's panel
 *  (the --frame-* tokens). After Stripe's animated integration diagrams (the note of how they are made: the README's
 *  System section): it draws itself in once as it scrolls into view, the groups and chevrons, then each node popping
 *  in as the lines reach it, the lines drawn along their routes with their arrowheads arriving last, the feedback
 *  lines after the forward flow; then it holds still. It has three highlights, one a loop: pointing at a piece of only
 *  one loop (its chevron, a box or a line of it) or focusing its chevron lights that loop and dims the rest, a click or
 *  tap keeps it; a piece shared by loops (the heatmap, the kinematic steps, the output, User refinement and the lines
 *  between them) does nothing. Two layouts of the same graph: wide on a desktop, scaled to
 *  the frame's width, tall on a phone, swapped by CSS. SVG and CSS only; asking for less motion, it is the finished
 *  diagram. */

/** seconds: the forward flow, a rank at a time */
const STEP = 0.36
const FIRST = 0.15
/** units a second a line draws at, and its least and most time */
const DRAW_SPEED = 560
const BACK_SPEED = 720

interface Timing {
  node: Map<string, number>
  edge: Map<string, { d: number; t: number }>
}

/** When each part comes in (s), from the forward flow's ranks and the lines' lengths in this layout. */
function timing(layout: Layout): Timing {
  const rank = ranks()
  const node = new Map<string, number>()
  const edge = new Map<string, { d: number; t: number }>()
  for (const [id, k] of rank) node.set(id, FIRST + k * STEP)
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
  for (const e of EDGES.filter((x) => !x.back)) {
    const len = routeLength(layout.routes[e.id])
    const d = (node.get(e.from) ?? 0) + 0.16
    const t = clamp(len / DRAW_SPEED, 0.22, 0.7)
    edge.set(e.id, { d, t })
    // a node comes in as its first line reaches it
    if (!node.has(e.to) || node.get(e.to)! > d + t) node.set(e.to, d + t)
  }
  // the kinematic group comes in with its first step
  node.set('kinematic', (node.get('seed') ?? 0) - 0.12)
  const fwdEnd = Math.max(...[...edge.values()].map((v) => v.d + v.t))
  let i = 0
  for (const e of EDGES.filter((x) => x.back)) {
    const len = routeLength(layout.routes[e.id])
    const d = Math.max(fwdEnd + 0.1 + i * 0.12, (node.get(e.from) ?? fwdEnd) + 0.08)
    const t = clamp(len / BACK_SPEED, 0.4, 1.3)
    edge.set(e.id, { d, t })
    if (!rank.has(e.to) && !node.has(e.to)) node.set(e.to, d + t)
    i++
  }
  // feedback nodes not on the forward flow (Dynamic viewport feedback, User refinement, Spatial projection)
  for (const n of NODES) if (!node.has(n.id)) node.set(n.id, fwdEnd)
  return { node, edge }
}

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
  lit: Set<string> | null
  shown: Loop | null
  onShow: (loop: Loop | null) => void
  onPin: (loop: Loop) => void
  onLeave: () => void
}

function Diagram({ layout, lit, shown, onShow, onPin, onLeave }: DiagramProps) {
  const t = useMemo(() => timing(layout), [layout])
  const on = (id: string) => (lit ? (lit.has(id) ? ' is-lit' : ' is-dim') : '')
  const s = (d: number, extra?: Record<string, number>): CSSProperties =>
    ({ '--d': `${d.toFixed(2)}s`, ...Object.fromEntries(Object.entries(extra ?? {}).map(([k, v]) => [k, `${v.toFixed(2)}s`])) }) as CSSProperties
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
          <g key={`${g.id}${i}`} className={`fg fg--${g.id}${g.product ? ' fg--product' : ''}${lit ? (lit.has(g.id) || g.members.some((m) => lit.has(m)) ? ' is-lit' : ' is-dim') : ''}`} style={s(g.id === 'kinematic' ? t.node.get('kinematic')! : 0.05)}>
            <rect className="fg__panel" x={p.x} y={p.y} width={p.w} height={p.h} rx={layout.radius * 2} />
            {g.product && <circle className="fg__mark" cx={p.x + 13} cy={p.y - 7 - layout.titleFont * 0.34} r={3.4} />}
            <text className="fg__title" x={p.x + (g.product ? 21 : 10)} y={p.y - 7}>
              <Runs runs={linesOf(g.title)[0]} />
            </text>
          </g>
        )),
      )}
      {/* the three loops' chevrons: the tab stops */}
      {CHEVRONS.map((c, i) => {
        const box = layout.chevrons[c.loop]
        const right = box.dir === 'right'
        const cx = right ? box.x + (box.w - 34) / 2 : box.x + box.w / 2
        const cy = right ? box.y + box.h / 2 : box.y + (box.h - 16) / 2
        return (
          <g
            key={c.loop}
            className={`fc fc--${c.loop} is-hot${on(`chevron:${c.loop}`)}`}
            style={s(0.1 + i * 0.1)}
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
      {/* the lines: a dotted route always there, the solid line drawn along it, the arrowhead; a line of one loop has a
          wide unseen stroke along it to point at */}
      {EDGES.map((e) => {
        const pts = layout.routes[e.id]
        const head = e.head === 'end'
        const line = shorten(pts, head ? layout.head.len - layout.head.notch : 0)
        const d = pathD(line, layout.radius)
        const tm = t.edge.get(e.id)!
        const loop = soleLoop(e.id)
        return (
          <g
            key={e.id}
            className={`fe${e.back ? ' fe--back' : ''}${loop ? ' is-hot' : ''}${on(e.id)}`}
            style={{ ...s(tm.d, { '--t': tm.t }), '--len': `${(routeLength(line) + 1).toFixed(1)}px` } as CSSProperties}
            {...point(loop)}
          >
            {loop && <path className="fe__hit" d={hitSegments(layout, e.id).map(([a, b]) => `M${a[0]} ${a[1]} L${b[0]} ${b[1]}`).join(' ')} />}
            <path className="fe__base" d={d} />
            <path className="fe__line" d={d} />
            {head && <path className="fe__head" d={headD(pts, layout.head)} />}
          </g>
        )
      })}
      {/* the nodes: an empty dashed slot where each will be, then the chip */}
      {NODES.map((n) => {
        const b = layout.nodes[n.id]
        const loop = soleLoop(n.id)
        return (
          <g key={n.id} className={`fn fn--${n.category}${loop ? ' is-hot' : ''}${on(n.id)}`} style={s(t.node.get(n.id)!)} {...point(loop)}>
            <rect className="fn__slot" x={b.x} y={b.y} width={b.w} height={b.h} rx={layout.radius} />
            <g className="fn__chip">
              <rect className="fn__box" x={b.x} y={b.y} width={b.w} height={b.h} rx={layout.radius} />
              <Lines text={nodeText(n, layout)} cx={b.x + b.w / 2} cy={b.y + b.h / 2} line={layout.line} font={layout.font} />
            </g>
          </g>
        )
      })}
    </svg>
  )
}

export default function SystemFlow() {
  const reduced = useReducedMotion()
  const fig = useRef<HTMLElement>(null)
  const [isIn, setIn] = useState(false)
  // the loop shown (none, LIVE, STATIC or INTERACTIVE: the only four states), and whether a click or tap keeps it
  const [shown, setShown] = useState<Loop | null>(null)
  const [pinned, setPinned] = useState(false)

  // in view: draw in, once
  useEffect(() => {
    const el = fig.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && e.intersectionRatio > 0.15) {
          setIn(true)
          io.disconnect()
        }
      },
      { threshold: [0.15, 0.3] },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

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

  const lit = useMemo(() => (shown ? litByLoop(shown) : null), [shown])

  const onShow = (loop: Loop | null) => {
    if (loop === null) {
      setPinned(false)
      setShown(null)
    } else if (!pinned) setShown(loop)
  }
  const onPin = (loop: Loop) => {
    const same = pinned && shown === loop
    setPinned(!same)
    setShown(same ? null : loop)
  }
  const onLeave = () => {
    if (!pinned) setShown(null)
  }

  const cls = ['flow', isIn || reduced ? 'is-in' : '', shown ? 'has-focus' : ''].filter(Boolean).join(' ')
  const props = { lit, shown, onShow, onPin, onLeave }
  return (
    <section className="section system" id="system" data-label="The system" aria-labelledby="system-title">
      <div className="wrap">
        <Reveal className="section__head">
          <h2 className="h1" id="system-title">
            One system. <span className="soft">Three loops.</span>
          </h2>
          <p className="lead section__lead">
            A drawing in progress, a finished set, a person in the room: three ways into the same figures, and back out.
          </p>
        </Reveal>
        {/* the frame Plugins' window and Render's panel sit in (the --frame-* tokens) */}
        <Reveal className="flow__frame">
          <figure className={cls} ref={fig}>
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

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import Reveal from '../components/Reveal'
import { anchorOf } from '../pages/order'
import { AXES, BY_ID, CRIT, KINDS, TOOLS, US, isAim, reading, val, type Tool } from '../positioning/data'
import { layoutChart, type Measure, type TextBlock } from '../positioning/layout'
import { uiScale } from '../scale'
import { withCommand } from '../zoom'
import './positioning.css'

/** Text measured in the page's own fonts, on a canvas. */
function canvasMeasure(): Measure {
  const ctx = document.createElement('canvas').getContext('2d')
  const css = getComputedStyle(document.body)
  const family = { sans: css.getPropertyValue('--sans').trim(), mono: css.getPropertyValue('--mono').trim() }
  return (text, px, fam, weight) => {
    if (!ctx) return text.length * px * 0.6
    ctx.font = `${weight} ${px}px ${family[fam]}`
    return ctx.measureText(text).width
  }
}

/** The chart's editor (positioning/editor.tsx), TEMPORARY: loaded only in dev with `?edit` in the address, through
 *  the dynamic import below, so a production build carries none of it. */
type EditorModule = typeof import('../positioning/editor')

/** Where the product stands among 18 tools: the author's reading of each, for one job, putting people into
 *  architectural drawings, on two fixed axes, skill needed across and control up. Hover, focus or a tap shows a
 *  tool's name, kind and one line. */
export default function Positioning() {
  const [W, setW] = useState(0)
  const [scale, setScale] = useState(uiScale)
  const [measure, setMeasure] = useState<Measure>(canvasMeasure)
  const [st, setSt] = useState<{ hover: string | null; pin: string | null; focus: string | null; muted: boolean }>({
    hover: null,
    pin: null,
    focus: null,
    muted: false,
  })
  const chart = useRef<HTMLDivElement>(null)
  const section = useRef<HTMLElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const leave = useRef(0)
  // the editor's hooks: the tools it has moved or taken out, the dot being dragged, the dots fading out
  const [ed, setEd] = useState<EditorModule | null>(null)
  const [tools, setTools] = useState<readonly Tool[]>(TOOLS)
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null)
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set())

  useEffect(() => {
    if (import.meta.env.DEV) {
      if (!new URLSearchParams(window.location.search).has('edit')) return
      let on = true
      import('../positioning/editor').then((m) => on && setEd(m))
      return () => {
        on = false
      }
    }
  }, [])

  // the chart's width and the page's scale, and the fonts once they have loaded (names are measured in them)
  useEffect(() => {
    const el = chart.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      setW((w) => (Math.abs(el.clientWidth - w) < 0.5 ? w : el.clientWidth))
      setScale(uiScale())
    })
    ro.observe(el)
    let live = true
    // as an updater, canvasMeasure ignores the old measure and returns a new one, in the loaded fonts
    document.fonts?.ready.then(() => live && setMeasure(canvasMeasure))
    return () => {
      live = false
      ro.disconnect()
      clearTimeout(leave.current)
    }
  }, [])

  // The chart is laid out in the px of the page at 100% and drawn at the page's scale (styles/tokens.css, the scale),
  // so on a desktop it is the chart at 100% made smaller, as the browser's zoom makes it: its names, dots and margins
  // with the rest. Not while the editor is open (its dragging reads the chart's px as they are).
  const k = ed ? 1 : scale
  const L = useMemo(() => (W ? layoutChart(W / k, AXES, measure, tools) : null), [W, k, measure, tools])
  // a dot being dragged sits under the pointer, its name moved with it
  const dots = useMemo(() => L?.dots.map((d) => (drag?.id === d.id ? { ...d, x: drag.x, y: drag.y } : d)) ?? [], [L, drag])
  const labels = useMemo(() => {
    const d = drag && L?.dots.find((o) => o.id === drag.id)
    if (!L || !drag || !d) return L?.labels ?? []
    return L.labels.map((l) => (l.id === drag.id ? { ...l, x: l.x + drag.x - d.x, y: l.y + drag.y - d.y } : l))
  }, [L, drag])
  const pos = useMemo(() => new Map(dots.map((d) => [d.id, d])), [dots])

  const shown = st.hover || st.pin || (st.muted ? null : st.focus)

  // the tooltip beside its dot (above it on a phone), kept inside the chart
  useLayoutEffect(() => {
    const el = tip.current
    const p = shown ? pos.get(shown) : undefined
    if (!el || !L) return
    if (!p) {
      // hidden, it still takes room: after a resize, keep it inside the narrower chart (no sideways scroll)
      el.style.left = `${Math.max(0, Math.min(el.offsetLeft, L.W * k - el.offsetWidth))}px`
      el.style.top = `${Math.max(0, Math.min(el.offsetTop, L.H * k - el.offsetHeight))}px`
      return
    }
    // worked out in the chart's own units (the page at 100%), set in the page's px
    const tw = el.offsetWidth / k
    const th = el.offsetHeight / k
    let x: number
    let y: number
    if (!L.phone) {
      x = p.x + p.r + 14
      if (x + tw > L.W) x = p.x - p.r - 14 - tw
      y = p.y - th / 2
    } else {
      x = p.x - tw / 2
      y = p.y - p.r - 12 - th
      if (y < 0) y = p.y + p.r + 12
    }
    el.style.left = `${Math.max(0, Math.min(L.W - tw, x)) * k}px`
    el.style.top = `${Math.max(0, Math.min(L.H - th, y)) * k}px`
  }, [shown, pos, L, k])

  // Escape, or a tap or click outside the chart, lets go
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || withCommand(e)) return
      setSt((s) => (s.hover || s.pin || (!s.muted && s.focus) ? { ...s, hover: null, pin: null, muted: true } : s))
    }
    const down = (e: PointerEvent) => {
      if (chart.current?.contains(e.target as Node)) return
      setSt((s) => (s.pin || s.hover ? { ...s, hover: null, pin: null } : s))
    }
    document.addEventListener('keydown', key)
    document.addEventListener('pointerdown', down)
    return () => {
      document.removeEventListener('keydown', key)
      document.removeEventListener('pointerdown', down)
    }
  }, [])

  const dotOf = (t: EventTarget) => (t as Element).closest?.('.pos__dot') as SVGGElement | null
  const onOver = (e: ReactPointerEvent) => {
    const d = dotOf(e.target)
    if (!d || e.pointerType === 'touch') return
    clearTimeout(leave.current)
    const id = d.dataset.id ?? null
    setSt((s) => ({ ...s, hover: id }))
  }
  const onOut = (e: ReactPointerEvent) => {
    if (!dotOf(e.target) || e.pointerType === 'touch') return
    clearTimeout(leave.current)
    leave.current = window.setTimeout(() => setSt((s) => ({ ...s, hover: null })), 120)
  }
  const onClick = (e: ReactMouseEvent) => {
    const d = dotOf(e.target)
    const type = (e.nativeEvent as PointerEvent).pointerType
    setSt((s) => {
      if (!d) return { ...s, pin: null, hover: null }
      const pin = s.pin === d.dataset.id ? null : (d.dataset.id ?? null)
      return { ...s, pin, hover: !pin && type !== 'mouse' ? null : s.hover, muted: false }
    })
  }
  const onFocus = (e: ReactFocusEvent) => {
    const d = dotOf(e.target)
    if (!d) return
    const id = d.dataset.id ?? null
    setSt((s) => ({ ...s, focus: id, muted: false }))
  }
  const onBlur = () => setSt((s) => ({ ...s, focus: null }))
  const onKey = (e: ReactKeyboardEvent) => {
    const d = dotOf(e.target)
    if (!d || withCommand(e) || (e.key !== 'Enter' && e.key !== ' ')) return
    e.preventDefault()
    setSt((s) => {
      const pin = s.pin === d.dataset.id ? null : (d.dataset.id ?? null)
      return { ...s, pin, muted: !pin }
    })
  }

  const phone = L?.phone ?? false
  const tool = shown ? BY_ID.get(shown) : undefined
  // the last tool shown stays in the tooltip while it fades out
  const last = useRef(tool)
  if (tool) last.current = tool
  const inTip = tool ?? last.current
  const X = CRIT[AXES.x]
  const Y = CRIT[AXES.y]

  const text = (b: TextBlock, cls: string, key: string) =>
    b.lines.map((ln, i) => (
      <text key={`${key}${i}`} className={cls} x={b.x} y={b.y + i * b.lh} textAnchor={b.anchor} fontSize={b.size}>
        {ln}
      </text>
    ))

  return (
    <section className="section" {...anchorOf('compare')} aria-labelledby="compare-title" ref={section}>
      <div className="wrap">
        <Reveal className="section__head">
          <h2 className="h1" id="compare-title">
            {/* the author's since 2026-12-09, saved with the text editor (a "Lorem ipsum" placeholder for an hour before;
                until then "Easy to start, yours to change. No one else does both.", and until 2026-12-06 "Everyone else
                does half.") */}
            Precision and ease of use.
          </h2>
        </Reveal>
        <Reveal className="pos__frame" threshold={0.15}>
          <div className="pos__chart" ref={chart} data-names={L ? `${L.labels.length}/${tools.length}` : undefined}>
            {L && (
              <svg
                className={`pos__plane${shown ? ' has-on' : ''}`}
                role="group"
                aria-label={`Tools placed by ${X.name.toLowerCase()} (across) and ${Y.name.toLowerCase()} (up)`}
                viewBox={`0 0 ${L.W} ${L.H}`}
                width={L.W * k}
                height={L.H * k}
                onPointerOver={onOver}
                onPointerOut={onOut}
                onClick={onClick}
                onFocus={onFocus}
                onBlur={onBlur}
                onKeyDown={onKey}
              >
                <g aria-hidden="true">
                  {/* the corner that has both, washed; two axes crossing in the middle, arrows at both ends */}
                  <rect className="pos__wash" x={L.cx} y={L.top} width={Math.max(0, L.W - L.cx)} height={Math.max(0, L.cy - L.top)} />
                  <line className="pos__axis" x1={2} x2={L.W - 2} y1={L.cy} y2={L.cy} />
                  <line className="pos__axis" x1={L.cx} x2={L.cx} y1={L.top + 2} y2={L.bot - 2} />
                  {L.arrows.map((d) => (
                    <path key={d} className="pos__arrow" d={d} />
                  ))}
                  {L.axisEnds.map((b, i) => text(b, 'pos__end', `e${i}`))}
                </g>
                <g>
                  {dots.map((d) => {
                    const t = BY_ID.get(d.id)!
                    const us = d.id === US
                    const cls = ['pos__dot', us && 'pos__dot--us', d.hollow && 'is-hollow', d.id === shown && 'is-on', gone.has(d.id) && 'is-gone']
                    return (
                      <g
                        key={d.id}
                        className={cls.filter(Boolean).join(' ')}
                        data-kind={t.kind}
                        data-id={d.id}
                        tabIndex={0}
                        role="button"
                        aria-pressed={d.id === st.pin}
                        aria-label={reading(t, AXES)}
                        aria-describedby={d.id === shown ? 'pos-tip' : undefined}
                        style={{ transform: `translate(${d.x.toFixed(1)}px, ${d.y.toFixed(1)}px)` } as CSSProperties}
                      >
                        <circle className="pos__hit" r={Math.max(d.r + 6, phone ? 12 : 11)} />
                        <circle className="pos__ring" r={d.r + 4} />
                        <circle className="pos__mark" r={d.r} />
                      </g>
                    )
                  })}
                </g>
                <g className="pos__names" aria-hidden="true">
                  {labels.map((l) => {
                    const us = l.id === US
                    const cls = [us && 'pos__name--us', l.cross && 'pos__name--x', l.id === shown && 'is-on', gone.has(l.id) && 'is-gone']
                    return (
                      <text
                        key={l.id}
                        className={cls.filter(Boolean).join(' ') || undefined}
                        x={l.x + 1}
                        y={l.y + l.h / 2}
                        dominantBaseline="central"
                        fontSize={us ? L.fl + 1.5 : L.fl}
                      >
                        {l.text}
                      </text>
                    )
                  })}
                </g>
              </svg>
            )}
            <div
              ref={tip}
              id="pos-tip"
              role="tooltip"
              className={`pos__tip${tool ? ' is-open' : ''}${tool?.id === US ? ' pos__tip--us' : ''}`}
            >
              {inTip && (
                <>
                  <p className="pos__tip-name">{inTip.name}</p>
                  <p className="pos__tip-kind">{KINDS[inTip.kind]}</p>
                  <p>{inTip.one}</p>
                </>
              )}
            </div>
          </div>
          {/* a table does not clip to the hidden box itself: its wrapper does */}
          <div className="visually-hidden">
            <table>
              <caption>Each tool’s readings, 0 to 10, on the two axes shown</caption>
              <thead>
                <tr>
                  <th scope="col">Tool</th>
                  {[X, Y].map((c) => (
                    <th key={c.key} scope="col">
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tools.map((t) => (
                  <tr key={t.id}>
                    <th scope="row">{t.name}</th>
                    {[X, Y].map((c) => (
                      <td key={c.key}>
                        {val(t, c.key)}
                        {isAim(t, c.key) && ', an aim'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Reveal>
      </div>
      {ed && chart.current && section.current && (
        <ed.default
          chart={chart.current}
          section={section.current}
          layout={L}
          shown={shown}
          onTools={setTools}
          onDrag={setDrag}
          onGone={setGone}
        />
      )}
    </section>
  )
}

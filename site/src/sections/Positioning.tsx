import {
  useCallback,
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
import { useReducedMotion } from '../components/useReducedMotion'
import {
  AIM_NOTE,
  BY_ID,
  CRIT,
  DEFAULT_AXES,
  DEFAULT_Z,
  DEPTHS,
  FOOTNOTE,
  KINDS,
  TOOLS,
  US,
  isAim,
  reading,
  readingOf,
  val,
  type Axes3,
  type CritKey,
} from '../positioning/data'
import {
  HEAD_ON,
  byDepth,
  clampView,
  cubeFrame,
  depthCue,
  layoutCube,
  nearHeadOn,
  wrapYaw,
  type View,
} from '../positioning/cube'
import { type Measure, type TextBlock } from '../positioning/layout'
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

/** degrees turned per px dragged, and per arrow key */
const DRAG_DEG = 0.45
const KEY_YAW = 15
const KEY_PITCH = 10
/** a touch turns the cube about its upright axis only; as it turns, the cube tips to this pitch to show its top */
const TOUCH_TILT = 20
/** where a new depth turns a head-on cube to, so the depth shows */
const THREE_QUARTER: View = { yaw: 32, pitch: 18 }

const easeInOut = (u: number) => 0.5 - Math.cos(Math.PI * u) / 2
const easeOut = (u: number) => 1 - (1 - u) ** 3

/** Where the product stands among 30 tools, as a cube: skill needed across and control up, as the author chose them,
 *  and any third criterion in depth. It opens head-on, reading as the plane did, and turns once, gently, when it
 *  first comes into view (not when asking for less motion). Dragging, or the arrow keys, turn it; the names fade
 *  while it turns and settle when it stops. Hover, focus or a tap shows a tool's name, kind, one line and its depth. */
export default function Positioning() {
  const [z, setZ] = useState<CritKey>(DEFAULT_Z)
  const ax = useMemo<Axes3>(() => ({ ...DEFAULT_AXES, z }), [z])
  const [W, setW] = useState(0)
  const [measure, setMeasure] = useState<Measure>(canvasMeasure)
  const [view, setView] = useState<View>(HEAD_ON)
  const [restView, setRestView] = useState<View>(HEAD_ON)
  const [turning, setTurning] = useState(false)
  const [sliding, setSliding] = useState(false)
  const [st, setSt] = useState<{ hover: string | null; pin: string | null; focus: string | null; muted: boolean }>({
    hover: null,
    pin: null,
    focus: null,
    muted: false,
  })
  const reduced = useReducedMotion()
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced
  const chart = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const leave = useRef(0)
  const slide = useRef(0)
  const anim = useRef(0)
  const frame = useRef(0)
  const viewRef = useRef<View>(HEAD_ON)
  const goal = useRef<View | null>(null)
  const touched = useRef(false)
  const dragged = useRef(false)
  const drag = useRef<{ id: number; x: number; y: number; v: View; moved: boolean; touch: boolean } | null>(null)

  // the chart's width, and the fonts once they have loaded (names are measured in them)
  useEffect(() => {
    const el = chart.current
    if (!el) return
    const ro = new ResizeObserver(() => setW((w) => (Math.abs(el.clientWidth - w) < 0.5 ? w : el.clientWidth)))
    ro.observe(el)
    let live = true
    // as an updater, canvasMeasure ignores the old measure and returns a new one, in the loaded fonts
    document.fonts?.ready.then(() => live && setMeasure(canvasMeasure))
    return () => {
      live = false
      ro.disconnect()
    }
  }, [])
  useEffect(
    () => () => {
      clearTimeout(slide.current)
      clearTimeout(leave.current)
      cancelAnimationFrame(anim.current)
      cancelAnimationFrame(frame.current)
    },
    [],
  )

  // at rest: the dots nudged apart and named; while turning, only the frame and the readings projected
  const rest = useMemo(() => (W ? layoutCube(W, ax, restView, measure) : null), [W, ax, restView, measure])
  const live = useMemo(() => (W && turning ? cubeFrame(W, ax, view, measure) : null), [W, ax, view, measure, turning])
  const F = live ?? rest
  const restPos = useMemo(() => new Map(rest?.dots.map((d) => [d.id, d])), [rest])

  const shown = turning ? null : st.hover || st.pin || (st.muted ? null : st.focus)

  // the tooltip beside its dot (above it on a phone), kept inside the chart
  useLayoutEffect(() => {
    const el = tip.current
    const p = shown ? restPos.get(shown) : undefined
    if (!el || !p || !rest) return
    const tw = el.offsetWidth
    const th = el.offsetHeight
    let x: number
    let y: number
    if (!rest.G.phone) {
      x = p.x + p.r + 14
      if (x + tw > rest.G.W) x = p.x - p.r - 14 - tw
      y = p.y - th / 2
    } else {
      x = p.x - tw / 2
      y = p.y - p.r - 12 - th
      if (y < 0) y = p.y + p.r + 12
    }
    el.style.left = `${Math.max(0, Math.min(rest.G.W - tw, x))}px`
    el.style.top = `${Math.max(0, Math.min(rest.G.H - th, y))}px`
  }, [shown, restPos, rest])

  // Escape, or a tap or click outside the chart, lets go
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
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

  // ---- turning ----

  /** stop turning at a view: within a few degrees of head-on it settles on head-on */
  const settleAt = useCallback((v: View) => {
    cancelAnimationFrame(anim.current)
    cancelAnimationFrame(frame.current)
    goal.current = null
    let to = clampView({ yaw: wrapYaw(v.yaw), pitch: v.pitch })
    if (nearHeadOn(to)) to = HEAD_ON
    viewRef.current = to
    setView(to)
    setRestView(to)
    setTurning(false)
  }, [])

  const show = useCallback((v: View) => {
    viewRef.current = v
    setView(v)
  }, [])

  const startTurning = useCallback(() => {
    setTurning(true)
    setSt((s) => ({ ...s, hover: null, pin: null, muted: true }))
  }, [])

  /** ease to a view (the short way round), or along a path of views; at once when asking for less motion */
  const animate = useCallback(
    (to: View, ms: number, path?: (u: number) => View) => {
      cancelAnimationFrame(anim.current)
      const from = viewRef.current
      if (reducedRef.current) return settleAt(path ? path(1) : to)
      const dy = wrapYaw(to.yaw - from.yaw)
      startTurning()
      const t0 = performance.now()
      const step = (now: number) => {
        const u = Math.min(1, (now - t0) / ms)
        const e = easeOut(u)
        show(path ? path(u) : clampView({ yaw: from.yaw + dy * e, pitch: from.pitch + (to.pitch - from.pitch) * e }))
        if (u < 1) anim.current = requestAnimationFrame(step)
        else settleAt(path ? path(1) : to)
      }
      anim.current = requestAnimationFrame(step)
    },
    [settleAt, show, startTurning],
  )

  const reset = useCallback(() => {
    touched.current = true
    animate(HEAD_ON, 650)
  }, [animate])

  // once, when the chart is first well in view: a gentle turn and back, so it reads as a cube
  const sized = W > 0
  useEffect(() => {
    const el = chart.current
    if (!el || !sized) return
    let timer = 0
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        if (reducedRef.current || touched.current) return
        timer = window.setTimeout(() => {
          if (touched.current || !nearHeadOn(viewRef.current)) return
          animate(HEAD_ON, 2600, (u) => {
            const k = Math.sin(Math.PI * easeInOut(u))
            return { yaw: 28 * k, pitch: 12 * k }
          })
        }, 500)
      },
      { threshold: 0.6 },
    )
    io.observe(el)
    return () => {
      io.disconnect()
      clearTimeout(timer)
    }
  }, [sized, animate])

  const pickZ = (k: CritKey) => {
    if (k === z) return
    touched.current = true
    setZ(k)
    setSt((s) => ({ ...s, hover: null, pin: null, muted: true }))
    // head-on, depth does not show: turn to three-quarters; turned, the dots slide to their new depth
    if (nearHeadOn(viewRef.current) && !drag.current) return animate(THREE_QUARTER, 900)
    clearTimeout(slide.current)
    if (reducedRef.current) return setSliding(false)
    setSliding(true)
    slide.current = window.setTimeout(() => setSliding(false), 720)
  }

  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    dragged.current = false
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, v: viewRef.current, moved: false, touch: e.pointerType === 'touch' }
  }
  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const g = drag.current
    if (!g || e.pointerId !== g.id) return
    const dx = e.clientX - g.x
    const dy = e.clientY - g.y
    if (!g.moved) {
      if (Math.hypot(dx, dy) < 5) return
      g.moved = true
      touched.current = true
      cancelAnimationFrame(anim.current)
      g.v = viewRef.current
      g.x = e.clientX
      g.y = e.clientY
      try {
        svg.current?.setPointerCapture(e.pointerId)
      } catch {
        // the pointer has already gone (a cancelled touch): turn without capture
      }
      startTurning()
      return
    }
    const yaw = g.v.yaw + dx * DRAG_DEG
    let pitch = g.v.pitch + dy * DRAG_DEG
    if (g.touch) {
      // a touch drags across only (up and down scroll the page): tip toward the top as it turns
      const k = Math.min(1, Math.abs(dx * DRAG_DEG) / 40)
      pitch = Math.abs(g.v.pitch) >= TOUCH_TILT ? g.v.pitch : g.v.pitch + ((g.v.pitch < 0 ? -1 : 1) * TOUCH_TILT - g.v.pitch) * k
    }
    const v = clampView({ yaw, pitch })
    viewRef.current = v
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => setView(v))
  }
  const onUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const g = drag.current
    if (!g || e.pointerId !== g.id) return
    drag.current = null
    if (g.moved) {
      dragged.current = true
      settleAt(viewRef.current)
    }
  }

  const onChartKey = (e: ReactKeyboardEvent) => {
    const k = e.key
    if (k === 'Home') {
      e.preventDefault()
      return reset()
    }
    const turnBy: Record<string, [number, number]> = {
      ArrowLeft: [-KEY_YAW, 0],
      ArrowRight: [KEY_YAW, 0],
      ArrowUp: [0, -KEY_PITCH],
      ArrowDown: [0, KEY_PITCH],
    }
    const d = turnBy[k]
    if (!d) return
    e.preventDefault()
    touched.current = true
    const from = goal.current ?? viewRef.current
    const to = clampView({ yaw: from.yaw + d[0], pitch: from.pitch + d[1] })
    animate(to, 260)
    goal.current = to
  }

  // ---- dots: hover, tap, focus ----

  const dotOf = (t: EventTarget) => (t as Element).closest?.('.pos__dot') as SVGGElement | null
  const onOver = (e: ReactPointerEvent) => {
    const d = dotOf(e.target)
    if (!d || e.pointerType === 'touch' || drag.current?.moved) return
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
    if (dragged.current) {
      dragged.current = false
      return
    }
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
    onChartKey(e)
    if (e.defaultPrevented) return
    const d = dotOf(e.target)
    if (!d || (e.key !== 'Enter' && e.key !== ' ')) return
    e.preventDefault()
    setSt((s) => {
      const pin = s.pin === d.dataset.id ? null : (d.dataset.id ?? null)
      return { ...s, pin, muted: !pin }
    })
  }

  const phone = F?.G.phone ?? false
  const tool = shown ? BY_ID.get(shown) : undefined
  // the last tool shown stays in the tooltip while it fades out
  const last = useRef(tool)
  if (tool) last.current = tool
  const inTip = tool ?? last.current
  const X = CRIT[ax.x]
  const Y = CRIT[ax.y]
  const Z = CRIT[ax.z]
  const atRest = !turning && nearHeadOn(restView)

  // depth shows as the cube turns: the far dots and lines a little fainter and smaller; none head-on
  const cue = F ? depthCue(F.view) : 0
  const fade = (t: number, us: boolean) => 1 - cue * (us ? 0.2 : 0.55) * (1 - t)
  const grow = (t: number) => 1 + cue * 0.26 * (t - 0.5)

  // where each dot is drawn: its settled place at rest, its reading projected while turning
  const pts = useMemo(() => {
    if (!F || !rest) return []
    if (!live) return rest.dots
    return live.points.map((p) => {
      const d = restPos.get(p.id)!
      return { ...d, x: p.x, y: p.y, t: p.t }
    })
  }, [F, rest, live, restPos])

  const text = (b: TextBlock, cls: string, key: string, style?: CSSProperties) =>
    b.lines.map((ln, i) => (
      <text key={`${key}${i}`} className={cls} x={b.x} y={b.y + i * b.lh} textAnchor={b.anchor} fontSize={b.size} style={style}>
        {ln}
      </text>
    ))

  const planeCls = ['pos__plane', turning && 'is-turning', sliding && 'is-moving', shown && 'has-on'].filter(Boolean).join(' ')
  const turned = !nearHeadOn(restView) || turning

  return (
    <section className="section" id="compare" data-label="Where it stands" aria-labelledby="compare-title">
      <div className="wrap">
        <Reveal className="section__head">
          <h2 className="h1" id="compare-title">
            Everyone else does half.
          </h2>
        </Reveal>
        <Reveal className="pos__frame" threshold={0.15}>
          <div className="pos__axes">
            <label className="pos__pick">
              <span className="pos__pick-name label">Depth</span>
              <span className="pos__sel">
                <select value={z} onChange={(e) => pickZ(e.target.value as CritKey)}>
                  {DEPTHS.map((c) => (
                    <option key={c.key} value={c.key}>
                      {phone ? c.short : c.name}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            <button className="pos__reset" type="button" onClick={reset} disabled={!turned}>
              Reset view
            </button>
            <p className="pos__hint">Drag to turn it. Hover or tap a dot.</p>
          </div>
          <div className="pos__chart" ref={chart} data-names={rest ? `${rest.labels.length}/${TOOLS.length}` : undefined}>
            {F && rest && (
              <svg
                ref={svg}
                className={planeCls}
                tabIndex={0}
                role="group"
                aria-label={`Tools placed by ${X.name.toLowerCase()} (across), ${Y.name.toLowerCase()} (up) and ${Z.name.toLowerCase()} (depth). Arrow keys turn it; Home turns it back.`}
                viewBox={`0 0 ${F.G.W} ${F.G.H}`}
                width={F.G.W}
                height={F.G.H}
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                onPointerOver={onOver}
                onPointerOut={onOut}
                onClick={onClick}
                onFocus={onFocus}
                onBlur={onBlur}
                onKeyDown={onKey}
              >
                <g aria-hidden="true">
                  {/* the corner where both fixed axes are high, washed on the middle plane */}
                  <polygon className="pos__wash" points={F.wash} />
                  {F.lines.map((l, i) => (
                    <line
                      key={i}
                      className={`pos__ln pos__ln--${l.kind}`}
                      x1={l.x1}
                      y1={l.y1}
                      x2={l.x2}
                      y2={l.y2}
                      style={{ opacity: 1 - cue * 0.65 * (1 - l.t) }}
                    />
                  ))}
                  {F.words.map((w) => text(w, `pos__end pos__end--${w.axis}`, `${w.axis}${w.end}`, { opacity: w.op }))}
                  <g className={`pos__quads${atRest ? '' : ' is-hidden'}`}>
                    {F.quads.map((q) => text(q, q.corner === 'tr' ? 'pos__quad pos__quad--us' : 'pos__quad', q.corner))}
                  </g>
                </g>
                {/* the marks, far first so the near draw over them */}
                <g className="pos__marks" aria-hidden="true">
                  {byDepth(pts).map((d) => {
                    const t = BY_ID.get(d.id)!
                    const us = d.id === US
                    const h = d.r * 0.92 * grow(d.t)
                    const cls = ['pos__mk', us && 'pos__mk--us', d.hollow && 'is-hollow', d.id === shown && 'is-on']
                    return (
                      <g
                        key={d.id}
                        className={cls.filter(Boolean).join(' ')}
                        data-kind={t.kind}
                        style={
                          {
                            transform: `translate(${d.x.toFixed(1)}px, ${d.y.toFixed(1)}px)`,
                            '--d': fade(d.t, us).toFixed(3),
                          } as CSSProperties
                        }
                      >
                        <rect x={-h} y={-h} width={2 * h} height={2 * h} />
                      </g>
                    )
                  })}
                </g>
                {/* what a pointer, a tap or the keyboard reaches: every tool in tab order */}
                <g>
                  {pts.map((d) => {
                    const t = BY_ID.get(d.id)!
                    const cls = ['pos__dot', d.id === shown && 'is-on']
                    return (
                      <g
                        key={d.id}
                        className={cls.filter(Boolean).join(' ')}
                        data-id={d.id}
                        tabIndex={0}
                        role="button"
                        aria-pressed={d.id === st.pin}
                        aria-label={reading(t, ax)}
                        aria-describedby={d.id === shown ? 'pos-tip' : undefined}
                        style={{ transform: `translate(${d.x.toFixed(1)}px, ${d.y.toFixed(1)}px)` } as CSSProperties}
                      >
                        <circle className="pos__hit" r={Math.max(d.r + 6, phone ? 12 : 11)} />
                        <rect className="pos__ring" x={-d.r - 4} y={-d.r - 4} width={2 * d.r + 8} height={2 * d.r + 8} />
                      </g>
                    )
                  })}
                </g>
                <g className={`pos__names${turning ? ' is-hidden' : ''}${nearHeadOn(restView) ? '' : ' is-turned'}`} aria-hidden="true">
                  {rest.labels.map((l) => {
                    const us = l.id === US
                    const cls = [us && 'pos__name--us', l.cross && 'pos__name--x', l.id === shown && 'is-on']
                    return (
                      <text
                        key={l.id}
                        className={cls.filter(Boolean).join(' ') || undefined}
                        x={l.x + 1}
                        y={l.y + l.h / 2}
                        dominantBaseline="central"
                        fontSize={us ? rest.fl + 1.5 : rest.fl}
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
                  <p className="pos__tip-z">{readingOf(inTip, ax.z)}</p>
                </>
              )}
            </div>
          </div>
          {/* a table does not clip to the hidden box itself: its wrapper does */}
          <div className="visually-hidden">
            <table>
              <caption>Each tool’s readings, 0 to 10, on the three axes shown</caption>
              <thead>
                <tr>
                  <th scope="col">Tool</th>
                  {[X, Y, Z].map((c) => (
                    <th key={c.key} scope="col">
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {TOOLS.map((t) => (
                  <tr key={t.id}>
                    <th scope="row">{t.name}</th>
                    {[X, Y, Z].map((c) => (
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
        <p className="pos__foot">
          {FOOTNOTE}
          {F?.aim && <> {AIM_NOTE}</>}
        </p>
      </div>
    </section>
  )
}

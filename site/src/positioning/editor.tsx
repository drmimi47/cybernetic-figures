import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AXES, BY_ID, CRIT, TOOLS, type Tool } from './data'
import {
  EMPTY,
  applyEdits,
  clampPx,
  isEmpty,
  loadState,
  nudge,
  pxToData,
  report,
  round2,
  saveState,
  toSnippet,
  type EditState,
} from './edit'
import type { Layout } from './layout'
import { withCommand } from '../zoom'
import './editor.css'

/** Where it stands' editor: TEMPORARY and dev only. sections/Positioning.tsx loads this module only when
 *  `import.meta.env.DEV` and the address has `?edit` (http://127.0.0.1:5190/?edit#compare), so a production build
 *  carries none of it. Drag a point (mouse or touch), × / double-click / Delete removes one, arrow keys move a focused
 *  one (0.1, Shift 0.5), Ctrl+Z undoes. Kept in localStorage (edit.ts STORE_KEY); `window.__positioningEdit` returns
 *  the arrangement as plain data, `snippet` being the TOOLS block for data.ts. */

export interface Drag {
  id: string
  x: number
  y: number
}

interface Props {
  chart: HTMLDivElement
  section: HTMLElement
  layout: Layout | null
  /** the dot whose name is shown (hover, focus or tap) */
  shown: string | null
  onTools: (tools: readonly Tool[]) => void
  onDrag: (d: Drag | null) => void
  onGone: (ids: ReadonlySet<string>) => void
}

const STEP = 0.1
const STEP_BIG = 0.5
const FADE_MS = 200
const X = CRIT[AXES.x]
const Y = CRIT[AXES.y]

declare global {
  interface Window {
    __positioningEdit?: ReturnType<typeof report>
  }
}

const dotOf = (t: EventTarget | null) => ((t as Element | null)?.closest?.('.pos__dot') as SVGGElement | null) ?? null

/** a reading as the tooltip shows it */
const f2 = (v: number) => v.toFixed(2)

export default function PositioningEditor({ chart, section, layout, shown, onTools, onDrag, onGone }: Props) {
  const [st, setSt] = useState<EditState>(loadState)
  // the undo history: kept in a ref, its length in state for the panel
  const hist = useRef<EditState[]>([])
  const [histN, setHistN] = useState(0)
  const [fading, setFading] = useState<ReadonlySet<string>>(new Set())
  const [drag, setDrag] = useState<(Drag & { v: { x: number; y: number } }) | null>(null)
  const [kbd, setKbd] = useState<string | null>(null)
  const [xId, setXId] = useState<string | null>(null)
  const [whole, setWhole] = useState(false)
  const [copied, setCopied] = useState(false)

  // the latest of everything, for the native listeners
  const live = useRef({ st, layout, whole, shown, onTools, onDrag, onGone, fading })
  live.current = { st, layout, whole, shown, onTools, onDrag, onGone, fading }
  const overX = useRef(false)
  const valEl = useRef<HTMLDivElement>(null)

  const tools = useMemo(() => applyEdits(TOOLS, AXES, st), [st])
  const snippet = useMemo(() => toSnippet(tools), [tools])

  /** the one way the edits change: the chart gets its tools in the same event, so a drop never flashes back */
  const put = (next: EditState, remember = true) => {
    if (remember) {
      hist.current = [...hist.current, live.current.st].slice(-200)
      setHistN(hist.current.length)
    }
    live.current.st = next
    setSt(next)
    saveState(next)
    live.current.onTools(applyEdits(TOOLS, AXES, next))
  }
  const putRef = useRef(put)
  putRef.current = put

  const reading = (id: string) => {
    const p = live.current.st.pos[id]
    if (p) return p
    const t = BY_ID.get(id)!
    return { x: t.s[X.i], y: t.s[Y.i] }
  }
  const move = (id: string, x: number, y: number) => {
    const w = live.current.whole
    const s = live.current.st
    putRef.current({ ...s, pos: { ...s.pos, [id]: { x: w ? Math.round(x) : round2(x), y: w ? Math.round(y) : round2(y) } } })
  }
  const remove = (id: string) => {
    if (live.current.fading.has(id) || live.current.st.removed.includes(id)) return
    const add = new Set(live.current.fading).add(id)
    live.current.fading = add
    setFading(add)
    live.current.onGone(add)
    window.setTimeout(() => {
      const left = new Set(live.current.fading)
      left.delete(id)
      live.current.fading = left
      setFading(left)
      live.current.onGone(left)
      const s = live.current.st
      putRef.current({ ...s, removed: [...s.removed, id] })
    }, FADE_MS)
  }
  const undo = () => {
    const prev = hist.current.at(-1)
    if (!prev) return
    hist.current = hist.current.slice(0, -1)
    setHistN(hist.current.length)
    putRef.current(prev, false)
  }
  const actions = useRef({ move, remove, undo, reading })
  actions.current = { move, remove, undo, reading }

  // the stored arrangement reaches the chart once loaded
  useEffect(() => {
    // only on mount: later changes go through put()
    live.current.onTools(applyEdits(TOOLS, AXES, live.current.st))
  }, [])

  // window.__positioningEdit: the arrangement as plain data, read live
  useEffect(() => {
    Object.defineProperty(window, '__positioningEdit', {
      configurable: true,
      get: () => report(TOOLS, AXES, live.current.st),
    })
    return () => {
      delete window.__positioningEdit
    }
  }, [])

  // drag, double-click, Delete and the arrow keys on the dots; Ctrl+Z anywhere
  useEffect(() => {
    let g: {
      id: string
      pointer: number
      cx: number
      cy: number
      ox: number
      oy: number
      moved: boolean
      v: { x: number; y: number }
    } | null = null
    let kbdTimer = 0
    const svgPoint = (e: PointerEvent) => {
      const svg = chart.querySelector('svg')
      const L = live.current.layout
      if (!svg || !L) return null
      const r = svg.getBoundingClientRect()
      return { x: ((e.clientX - r.left) * L.W) / r.width, y: ((e.clientY - r.top) * L.H) / r.height }
    }
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return
      const el = dotOf(e.target)
      const id = el?.dataset.id
      const d = id ? live.current.layout?.dots.find((o) => o.id === id) : undefined
      const p = svgPoint(e)
      if (!el || !id || !d || !p || live.current.fading.has(id)) return
      g = { id, pointer: e.pointerId, cx: e.clientX, cy: e.clientY, ox: d.x - p.x, oy: d.y - p.y, moved: false, v: actions.current.reading(id) }
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        // a pointer the browser no longer knows (a synthetic one): the drag still follows it over the chart
      }
    }
    const moveP = (e: PointerEvent) => {
      if (!g || e.pointerId !== g.pointer) return
      if (!g.moved && Math.hypot(e.clientX - g.cx, e.clientY - g.cy) < 3) return
      const L = live.current.layout
      const p = svgPoint(e)
      if (!L || !p) return
      g.moved = true
      const c = clampPx(L.W, p.x + g.ox, p.y + g.oy)
      g.v = pxToData(L.W, c.x, c.y)
      const dr = { id: g.id, x: c.x, y: c.y }
      setDrag({ ...dr, v: g.v })
      live.current.onDrag(dr)
    }
    // a drag is not a click: the next click (the drop's) goes nowhere
    const swallow = (e: MouseEvent) => {
      e.stopPropagation()
      e.preventDefault()
    }
    const up = (e: PointerEvent) => {
      if (!g || e.pointerId !== g.pointer) return
      const done = g
      g = null
      if (!done.moved) return
      if (e.type === 'pointerup') {
        actions.current.move(done.id, done.v.x, done.v.y)
        window.addEventListener('click', swallow, { capture: true, once: true })
        // a drop off the chart may give no click: stop waiting after this event
        window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
      }
      setDrag(null)
      live.current.onDrag(null)
    }
    const dbl = (e: MouseEvent) => {
      const id = dotOf(e.target)?.dataset.id
      if (id) actions.current.remove(id)
    }
    const key = (e: KeyboardEvent) => {
      const id = dotOf(e.target)?.dataset.id
      if (!id || withCommand(e)) return // Ctrl/Cmd chords (the page zoom among them) are the browser's
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        actions.current.remove(id)
        return
      }
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
      if (!dir) return
      e.preventDefault()
      const step = live.current.whole ? 1 : e.shiftKey ? STEP_BIG : STEP
      const r = actions.current.reading(id)
      actions.current.move(id, nudge(r.x, dir[0] * step), nudge(r.y, dir[1] * step))
      setKbd(id)
      clearTimeout(kbdTimer)
      kbdTimer = window.setTimeout(() => setKbd(null), 1400)
    }
    const undoKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t?.closest?.('input, textarea, [contenteditable="true"]')) return
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        actions.current.undo()
      }
    }
    chart.addEventListener('pointerdown', down)
    chart.addEventListener('pointermove', moveP)
    chart.addEventListener('pointerup', up)
    chart.addEventListener('pointercancel', up)
    chart.addEventListener('dblclick', dbl)
    chart.addEventListener('keydown', key)
    document.addEventListener('keydown', undoKey)
    return () => {
      chart.removeEventListener('pointerdown', down)
      chart.removeEventListener('pointermove', moveP)
      chart.removeEventListener('pointerup', up)
      chart.removeEventListener('pointercancel', up)
      chart.removeEventListener('dblclick', dbl)
      chart.removeEventListener('keydown', key)
      document.removeEventListener('keydown', undoKey)
      window.removeEventListener('click', swallow, { capture: true })
      clearTimeout(kbdTimer)
    }
  }, [chart])

  // the × follows the dot whose name is shown, and stays a moment after, so the pointer can reach it
  useEffect(() => {
    if (shown) {
      setXId(shown)
      return
    }
    const t = window.setTimeout(() => !overX.current && setXId(null), 700)
    return () => clearTimeout(t)
  }, [shown])

  const dotAt = (id: string | null) => {
    if (!id || !layout) return undefined
    const d = layout.dots.find((o) => o.id === id)
    if (!d) return undefined
    return drag?.id === id ? { ...d, x: drag.x, y: drag.y } : d
  }

  const xDot = drag || fading.has(xId ?? '') ? undefined : dotAt(xId)
  const tipId = drag?.id ?? kbd
  const tipDot = dotAt(tipId)
  const tipV = drag ? drag.v : tipId ? (st.pos[tipId] ?? actions.current.reading(tipId)) : null

  // the readings' box under its dot, kept inside the chart
  useLayoutEffect(() => {
    const el = valEl.current
    if (!el || !tipDot || !layout) return
    const w = el.offsetWidth
    el.style.left = `${Math.max(0, Math.min(layout.W - w, tipDot.x - w / 2))}px`
    el.style.top = `${tipDot.y + tipDot.r + 9}px`
  })

  const moved = Object.keys(st.pos).filter((id) => !st.removed.includes(id)).length

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1200)
    } catch {
      // no clipboard here: select the text instead, for Ctrl+C
      const pre = section.querySelector('.pos-edit__pre')
      if (pre) window.getSelection()?.selectAllChildren(pre)
    }
  }

  return (
    <>
      {createPortal(
        <>
          {xDot && (
            <button
              type="button"
              className="pos-edit__x"
              aria-label={`Remove ${BY_ID.get(xDot.id)?.name ?? xDot.id}`}
              style={{ left: xDot.x + xDot.r * 0.7 + 3, top: xDot.y - xDot.r - 17 }}
              onPointerEnter={() => (overX.current = true)}
              onPointerLeave={() => {
                overX.current = false
                window.setTimeout(() => !overX.current && !live.current.shown && setXId(null), 300)
              }}
              onClick={() => {
                overX.current = false
                setXId(null)
                remove(xDot.id)
              }}
            >
              ×
            </button>
          )}
          {tipDot && tipV && (
            <div className="pos-edit__val" ref={valEl}>
              {BY_ID.get(tipDot.id)?.name} · {X.short.toLowerCase()} {f2(tipV.x)} · {Y.short.toLowerCase()} {f2(tipV.y)}
            </div>
          )}
        </>,
        chart,
      )}
      {createPortal(
        <div className="pos-edit__panel" role="region" aria-label="Chart editor (dev only)">
          <p className="pos-edit__title">Edit mode: drag points, × to remove</p>
          <p className="pos-edit__hint">
            Readings 0 to 10 ({X.short.toLowerCase()} across, {Y.short.toLowerCase()} up). Arrows {STEP}, Shift {STEP_BIG}. Delete or
            double-click removes. Ctrl+Z undoes. Saved in this browser.
          </p>
          <div className="pos-edit__row">
            <button type="button" onClick={undo} disabled={!histN}>
              Undo{histN ? ` (${histN})` : ''}
            </button>
            <button type="button" onClick={() => !isEmpty(st) && put(EMPTY)} disabled={isEmpty(st)}>
              Reset to original
            </button>
            <button type="button" onClick={copy}>
              {copied ? 'Copied' : 'Copy data'}
            </button>
          </div>
          <label className="pos-edit__row">
            <input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} /> Whole numbers (snap on drop)
          </label>
          <p className="pos-edit__hint">
            {moved} moved · {st.removed.length} removed · {tools.length} shown
          </p>
          {st.removed.length > 0 && (
            <div className="pos-edit__row pos-edit__removed">
              {st.removed.map((id) => (
                <button
                  key={id}
                  type="button"
                  title="Put back"
                  onClick={() => put({ ...st, removed: st.removed.filter((r) => r !== id) })}
                >
                  + {BY_ID.get(id)?.name ?? id}
                </button>
              ))}
            </div>
          )}
          <details>
            <summary>TOOLS for data.ts</summary>
            <pre className="pos-edit__pre">{snippet}</pre>
          </details>
        </div>,
        section,
      )}
    </>
  )
}

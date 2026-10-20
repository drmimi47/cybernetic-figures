import { useCallback, useEffect, useRef, useState } from 'react'
import type { Entrance, Grid, LayerData, Level, Population } from '../api'
import { fitBox, fitInto, type Inset, type ViewBox } from '../geometry'
import { PeopleLayer } from './People'
import { PlanOverlay, SpaceLabels, type OverlayOptions } from './PlanOverlay'

export interface Cell { ix: number; iy: number; x: number; y: number }

type VB = ViewBox

// wheel and pointer tuning (see the handlers)
const WHEEL_RATE = 0.0015 // zoom per wheel pixel (a 100 px notch zooms ~16%)
const PINCH_RATE = 0.01 // zoom per pinch pixel
const PINCH_MAX = 30 // px: caps one Ctrl + wheel notch at ~35%
const NOTCH_MIN = 40 // px: a gesture's first delta below this (or sideways) reads as a trackpad
const GESTURE_GAP = 200 // ms between wheel events that start a new gesture
const LINE_PX = 16 // px per line when the browser reports wheel lines
const CLICK_SLOP = 4 // px a press may move and still count as a click
// bottom-right hint: action and what it does
const HINT: [string, string][] = [['Drag', 'pan'], ['Pinch / wheel', 'zoom'], ['Double-click', 'fit']]
const HINT_PEOPLE: [string, string][] = [['Drag', 'pan'], ['Pinch / wheel', 'zoom'], ['Click', 'select'], ['Shift-drag', 'box select'], ['Double-click', 'fit']]

interface Props {
  grid: Grid
  image: string | null
  level: Level
  entrances: Entrance[]
  doorStatus: LayerData['doorStatus']
  population: Population | null
  /** Body radius (m) to draw each placed person at. */
  radii: number[]
  /** Placement indices selected (outlined) and overlapping a neighbour (marked). */
  selected: ReadonlySet<number>
  overlaps: ReadonlySet<number>
  /** Placement indices not drawn (hidden in Layers > Entourage); they cannot be picked on the plan. */
  hidden: ReadonlySet<number>
  /** People picked by a click or a drag box (placement indices); `add` = Shift / Ctrl / Cmd held. */
  onPick: (ids: number[], add: boolean) => void
  /** Delete / Backspace with people selected. */
  onDelete: (ids: number[]) => void
  overlay: OverlayOptions
  opacity: number
  hover: Cell | null
  onHover: (c: Cell | null) => void
  /** Screen margins covered by floating HUD cards; the fitted plan stays clear of them. */
  inset: Inset
}

export function Viewport(p: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [vb, setVb] = useState<VB>(() => fitBox(p.grid))
  // the fitted view (double-click returns here); the zoom readout is relative to it
  const [home, setHome] = useState<VB>(() => fitBox(p.grid))
  const fitted = useRef(false)
  // one press on the plan: where it started, whether it has moved past a click, and the pan it drives
  // (null while it draws a selection box)
  const press = useRef<{ x: number; y: number; moved: boolean; pan: { vb: VB; m: DOMMatrix } | null } | null>(null)
  const [panning, setPanning] = useState(false)
  // selection box being dragged (Shift + drag), in SVG coordinates (y flipped), from where it started
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number; add: boolean; moved: boolean } | null>(null)
  // Shift held over the plan: the cursor shows that a drag draws a box
  const [shift, setShift] = useState(false)
  const selecting = p.population !== null && p.population.placements.length > 0
  const [size, setSize] = useState<[number, number]>([0, 0])
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    // measure now too: the observer only reports on a rendered frame
    const r = svg.getBoundingClientRect()
    setSize([r.width, r.height])
    const ro = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height]))
    ro.observe(svg)
    return () => ro.disconnect()
  }, [])

  const g = p.grid
  const fit = useCallback(() => {
    const f = fitInto(g, size[0], size[1], p.inset)
    setHome(f)
    setVb(f)
  }, [g, size, p.inset])
  // keys (not while typing in a field): Esc clears the selection, Delete / Backspace deletes it,
  // Shift + 1 fits the plan (Figma's zoom to fit)
  const keys = useRef({ fit, selected: p.selected, onPick: p.onPick, onDelete: p.onDelete })
  useEffect(() => { keys.current = { fit, selected: p.selected, onPick: p.onPick, onDelete: p.onDelete } })
  useEffect(() => {
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShift(true)
      if (typing(e)) return
      const k = keys.current
      if (e.key === 'Escape' && k.selected.size) k.onPick([], false)
      else if ((e.key === 'Delete' || e.key === 'Backspace') && k.selected.size) { e.preventDefault(); k.onDelete([...k.selected]) }
      else if (e.code === 'Digit1' && e.shiftKey) k.fit()
    }
    const up = (e: KeyboardEvent) => { if (e.key === 'Shift') setShift(false) }
    const blur = () => setShift(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur) }
  }, [])
  // fit once the canvas has a size
  useEffect(() => {
    if (fitted.current || !size[0] || !size[1]) return
    fitted.current = true
    fit()
  }, [size, fit])

  const toSvg = useCallback((cx: number, cy: number, m?: DOMMatrix) => {
    const svg = svgRef.current!
    const inv = (m ?? svg.getScreenCTM()!).inverse()
    const pt = new DOMPoint(cx, cy).matrixTransform(inv)
    return { x: pt.x, y: pt.y }
  }, [])

  // wheel, as in Figma / Miro: a pinch (the browser sends it as Ctrl + wheel) zooms at the cursor; a
  // trackpad's two-finger scroll pans; a mouse wheel zooms at the cursor. A gesture is told apart by
  // its first event (pixel deltas, sideways or small: trackpad; whole notches: mouse) and keeps that
  // reading until it pauses, so a fast flick does not switch to zooming halfway.
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const gesture = { pad: false, t: -Infinity }
    const zoomAt = (e: WheelEvent, f: number) => {
      const pt = toSvg(e.clientX, e.clientY)
      setVb(([x, y, w, h]) => [pt.x - (pt.x - x) * f, pt.y - (pt.y - y) * f, w * f, h * f])
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const px = e.deltaMode === 1 ? LINE_PX : 1 // Firefox may report lines
      const dx = e.deltaX * px, dy = e.deltaY * px
      if (e.ctrlKey) { zoomAt(e, Math.exp(Math.max(-PINCH_MAX, Math.min(PINCH_MAX, dy)) * PINCH_RATE)); return }
      if (e.timeStamp - gesture.t > GESTURE_GAP) gesture.pad = e.deltaMode === 0 && (dx !== 0 || Math.abs(dy) < NOTCH_MIN)
      gesture.t = e.timeStamp
      if (!gesture.pad) { zoomAt(e, Math.exp(dy * WHEEL_RATE)); return }
      const a = toSvg(0, 0), b = toSvg(dx, dy)
      setVb(([x, y, w, h]) => [x + (b.x - a.x), y + (b.y - a.y), w, h])
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [toSvg])

  // pointer, the same before and after Populate (Google Maps / Miro): drag pans (any button: left,
  // right = a two-finger click on a trackpad, middle); a click on a person selects them (Shift / Ctrl /
  // Cmd adds or removes one), a click on empty floor clears the selection; Shift + drag draws a box
  // that selects the people in it (with Ctrl / Cmd it adds to the selection).
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 1) e.preventDefault() // no middle-click autoscroll
    // the plan takes the keyboard (Esc / Delete / Shift + 1), so a focused field lets go of it
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    if (selecting && e.button === 0 && e.shiftKey) {
      const pt = toSvg(e.clientX, e.clientY)
      press.current = { x: e.clientX, y: e.clientY, moved: false, pan: null }
      setBox({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y, add: e.ctrlKey || e.metaKey, moved: false })
      return
    }
    press.current = { x: e.clientX, y: e.clientY, moved: false, pan: { vb, m: svgRef.current!.getScreenCTM()! } }
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const pr = press.current
    press.current = null
    setPanning(false)
    if (!pr) return
    if (box) {
      setBox(null)
      if (!pr.moved) { // Shift-click: adds or removes the person under it
        const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-person]')
        if (hit) p.onPick([Number(hit.getAttribute('data-person'))], true)
        return
      }
      const [xa, xb] = [Math.min(box.x0, box.x1), Math.max(box.x0, box.x1)]
      const [ya, yb] = [Math.min(box.y0, box.y1), Math.max(box.y0, box.y1)]
      p.onPick(p.population!.placements.flatMap((q, i) => (!p.hidden.has(i) && q.x >= xa && q.x <= xb && -q.y >= ya && -q.y <= yb ? [i] : [])), box.add)
      return
    }
    if (pr.moved || e.button !== 0 || !selecting) return
    // a click: on a person selects them, on empty floor clears
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-person]')
    const add = e.shiftKey || e.ctrlKey || e.metaKey
    if (hit) p.onPick([Number(hit.getAttribute('data-person'))], add)
    else if (!add && p.selected.size) p.onPick([], false)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const pr = press.current
    if (pr) {
      if (!pr.moved && Math.hypot(e.clientX - pr.x, e.clientY - pr.y) > CLICK_SLOP) {
        pr.moved = true
        if (pr.pan) setPanning(true)
      }
      if (box) {
        const pt = toSvg(e.clientX, e.clientY)
        setBox({ ...box, x1: pt.x, y1: pt.y, moved: pr.moved })
      } else if (pr.pan && pr.moved) {
        const a = toSvg(pr.x, pr.y, pr.pan.m), b = toSvg(e.clientX, e.clientY, pr.pan.m)
        setVb([pr.pan.vb[0] - (b.x - a.x), pr.pan.vb[1] - (b.y - a.y), pr.pan.vb[2], pr.pan.vb[3]])
      }
      return
    }
    const pt = toSvg(e.clientX, e.clientY)
    const x = pt.x, y = -pt.y
    const ix = Math.floor((x - g.x0) / g.res), iy = Math.floor((y - g.y0) / g.res)
    if (ix < 0 || iy < 0 || ix >= g.nx || iy >= g.ny) p.onHover(null)
    else if (!p.hover || p.hover.ix !== ix || p.hover.iy !== iy) p.onHover({ ix, iy, x, y })
  }

  const w = g.nx * g.res, h = g.ny * g.res
  const zoom = home[2] / vb[2]
  const pxPerM = Math.min(size[0] / vb[2], size[1] / vb[3]) // viewBox is fitted with 'meet'
  return (
    <div className="viewport">
      <svg
        ref={svgRef}
        viewBox={vb.join(' ')}
        className={panning ? 'panning' : box || (shift && selecting) ? 'boxing' : undefined}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerMove={onPointerMove}
        onContextMenu={(e) => e.preventDefault()} // right / two-finger drag pans, never opens a menu
        onMouseDown={(e) => { if (e.detail > 1) e.preventDefault() }} // a double-click fits; it selects no page text
        onPointerCancel={() => { press.current = null; setPanning(false); setBox(null) }}
        onPointerLeave={() => { if (!press.current) p.onHover(null) }}
        onDoubleClick={(e) => { if (!(e.target as Element).closest('[data-person]')) fit() }}
      >
        {p.image && (
          <image
            href={p.image}
            x={g.x0}
            y={-(g.y0 + h)}
            width={w}
            height={h}
            preserveAspectRatio="none"
            opacity={p.opacity}
            style={{ imageRendering: 'pixelated' }}
          />
        )}
        <PlanOverlay level={p.level} entrances={p.entrances} doorStatus={p.doorStatus} options={p.overlay} />
        {p.overlay.labels && <SpaceLabels level={p.level} scale={pxPerM} />}
        {p.population && <PeopleLayer population={p.population} radii={p.radii} selected={p.selected} overlaps={p.overlaps} hidden={p.hidden} pxPerM={pxPerM} />}
        {box?.moved && (
          <rect
            className="select-box"
            x={Math.min(box.x0, box.x1)} y={Math.min(box.y0, box.y1)}
            width={Math.abs(box.x1 - box.x0)} height={Math.abs(box.y1 - box.y0)}
            vectorEffect="non-scaling-stroke"
          />
        )}
        {p.hover && (
          <rect
            className="hover-cell"
            x={g.x0 + p.hover.ix * g.res}
            y={-(g.y0 + (p.hover.iy + 1) * g.res)}
            width={g.res}
            height={g.res}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      <div className="viewport-hint" title="Two-finger scroll or right-drag also pans · Shift + 1 fits · Esc clears the selection · Delete removes it">
        {(selecting ? HINT_PEOPLE : HINT).map(([k, v]) => <span key={k}><b>{k}</b> {v}</span>)}
        <span className="mono">{zoom.toFixed(2)}×</span>
      </div>
    </div>
  )
}

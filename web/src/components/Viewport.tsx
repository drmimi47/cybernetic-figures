import { useCallback, useEffect, useRef, useState } from 'react'
import type { Entrance, Grid, LayerData, Level, Population } from '../api'
import { fitBox, fitInto, type Inset, type ViewBox } from '../geometry'
import { PeopleLayer } from './People'
import { PlanOverlay, SpaceLabels, type OverlayOptions } from './PlanOverlay'

export interface Cell { ix: number; iy: number; x: number; y: number }

type VB = ViewBox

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
  /** People picked by a click or a drag box (placement indices); `add` = Shift / Ctrl / Cmd held. */
  onPick: (ids: number[], add: boolean) => void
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
  const drag = useRef<{ x: number; y: number; vb: VB; m: DOMMatrix } | null>(null)
  // selection box being dragged, in SVG coordinates (y flipped), from where the drag started
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number; add: boolean; moved: boolean } | null>(null)
  // Space held: left-drag pans even while people are on the plan
  const space = useRef(false)
  useEffect(() => {
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement
    const down = (e: KeyboardEvent) => { if (e.code === 'Space' && !typing(e)) { space.current = true; e.preventDefault() } }
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') space.current = false }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [])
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

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const pt = toSvg(e.clientX, e.clientY)
      const f = Math.exp(e.deltaY * 0.0015)
      setVb(([x, y, w, h]) => [pt.x - (pt.x - x) * f, pt.y - (pt.y - y) * f, w * f, h * f])
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [toSvg])

  // with people on the plan, left-drag selects (click a person, or drag a box); right drag (a
  // two-finger click and drag on a trackpad), middle drag or Space + drag pans. Without people,
  // left-drag pans too.
  const selecting = p.population !== null && p.population.placements.length > 0
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 1) e.preventDefault() // no middle-click autoscroll: middle-drag pans
    ;(e.target as Element).setPointerCapture(e.pointerId)
    const add = e.shiftKey || e.ctrlKey || e.metaKey
    if (selecting && e.button === 0 && !space.current) {
      const hit = (e.target as Element).closest('[data-person]')
      if (hit) { p.onPick([Number(hit.getAttribute('data-person'))], add); return }
      const pt = toSvg(e.clientX, e.clientY)
      setBox({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y, add, moved: false })
      return
    }
    drag.current = { x: e.clientX, y: e.clientY, vb, m: svgRef.current!.getScreenCTM()! }
  }
  const onPointerUp = () => {
    drag.current = null
    if (!box) return
    setBox(null)
    if (!box.moved) { if (!box.add) p.onPick([], false); return } // a click on empty floor clears
    const [xa, xb] = [Math.min(box.x0, box.x1), Math.max(box.x0, box.x1)]
    const [ya, yb] = [Math.min(box.y0, box.y1), Math.max(box.y0, box.y1)]
    const ids = p.population!.placements.flatMap((q, i) => (q.x >= xa && q.x <= xb && -q.y >= ya && -q.y <= yb ? [i] : []))
    p.onPick(ids, box.add)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (box) {
      const pt = toSvg(e.clientX, e.clientY)
      const px = Math.hypot(pt.x - box.x0, pt.y - box.y0) * pxPerM
      setBox({ ...box, x1: pt.x, y1: pt.y, moved: box.moved || px > 3 })
      return
    }
    if (drag.current) {
      const d = drag.current
      const a = toSvg(d.x, d.y, d.m), b = toSvg(e.clientX, e.clientY, d.m)
      setVb([d.vb[0] - (b.x - a.x), d.vb[1] - (b.y - a.y), d.vb[2], d.vb[3]])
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
        className={selecting ? 'selecting' : undefined}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerMove={onPointerMove}
        onContextMenu={(e) => e.preventDefault()} // right / two-finger drag pans, never opens a menu
        onPointerLeave={() => { if (!drag.current) p.onHover(null) }}
        onDoubleClick={fit}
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
        {p.population && <PeopleLayer population={p.population} radii={p.radii} selected={p.selected} overlaps={p.overlaps} pxPerM={pxPerM} />}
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
      <div className="viewport-hint mono">
        {selecting ? 'click / drag select people · two-finger or right-drag pan' : 'drag pan'} · scroll zoom · dbl-click fit · {zoom.toFixed(2)}×
      </div>
    </div>
  )
}

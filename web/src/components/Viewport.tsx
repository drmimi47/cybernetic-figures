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
  /** Body radius to draw the people at (shoulder width being changed); default: as placed. */
  peopleRadius?: number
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

  const onPointerMove = (e: React.PointerEvent) => {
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
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, vb, m: svgRef.current!.getScreenCTM()! }
        }}
        onPointerUp={() => { drag.current = null }}
        onPointerMove={onPointerMove}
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
        {p.population && <PeopleLayer population={p.population} radius={p.peopleRadius} />}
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
      <div className="viewport-hint mono">scroll zoom · drag pan · dbl-click fit · {zoom.toFixed(2)}×</div>
    </div>
  )
}

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Entrance, Grid, LayerData, Level, Population } from '../api'
import { fitBox, fitInto, type Inset, type ViewBox } from '../geometry'
import { PeopleLayer } from './PeopleLayer'
import { PlanOverlay, SpaceLabels, type OverlayOptions } from './PlanOverlay'
import type { Tool } from './Tools'

export interface Cell {
  ix: number
  iy: number
  x: number
  y: number
}

/** What one press on the plan drives. */
type PressMode = 'pan' | 'zoom' | 'box' | 'none'

// wheel and pointer tuning (see the handlers)
const WHEEL_RATE = 0.0015 // zoom per wheel pixel (a 100 px notch zooms ~16%)
const PINCH_RATE = 0.01 // zoom per pinch pixel
const PINCH_MAX = 30 // px: caps one Ctrl + wheel notch at ~35%
const NOTCH_MIN = 40 // px: a gesture's first delta below this (or sideways) reads as a trackpad
const GESTURE_GAP = 200 // ms between wheel events that start a new gesture
const LINE_PX = 16 // px per line when the browser reports wheel lines
const CLICK_SLOP = 4 // px a press may move and still count as a click
const ZOOM_DRAG_RATE = 0.006 // zoom tool: zoom per px dragged (up / right in, down / left out; 115 px = 2x)
const ZOOM_CLICK = 2 // zoom tool: a click zooms in this much (Alt-click out)

/** The view `vb` zoomed by f about the SVG point (px, py). */
const zoomed = ([x, y, w, h]: ViewBox, f: number, px: number, py: number): ViewBox => [
  px - (px - x) * f,
  py - (py - y) * f,
  w * f,
  h * f,
]

interface Props {
  grid: Grid
  image: string | null
  level: Level
  entrances: Entrance[]
  doorStatus: LayerData['doorStatus']
  population: Population | null
  /** Body radius (m) to draw each placed person at. */
  radii: number[]
  /** Per person: uses a mobility aid (ADR 0043). */
  aids: boolean[]
  /** Placement indices selected (outlined) and overlapping a neighbour (marked). */
  selected: ReadonlySet<number>
  overlaps: ReadonlySet<number>
  /** Placement indices not drawn (hidden in the Seed list); they cannot be picked on the plan. */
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
  /** What a left-button drag does (bottom toolbar, ADR 0048). */
  tool: Tool
  onTool: (t: Tool) => void
  /** Changes when the toolbar's Fit is pressed: the plan is fitted to the screen. */
  fitKey: number
}

export function Viewport(p: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [vb, setVb] = useState<ViewBox>(() => fitBox(p.grid))
  const fitted = useRef(false)
  // one press on the plan: where it started, whether it has moved past a click, and what it drives: a
  // pan or a zoom (from the view at the press), or a selection box (`box`)
  const press = useRef<{ x: number; y: number; moved: boolean; mode: PressMode; vb: ViewBox; m: DOMMatrix } | null>(
    null,
  )
  const [panning, setPanning] = useState(false)
  // selection box being dragged (select tool), in SVG coordinates (y flipped), from where it started
  const [box, setBox] = useState<{
    x0: number
    y0: number
    x1: number
    y1: number
    add: boolean
    moved: boolean
  } | null>(null)
  // Space held: a drag pans with any tool; Alt held: the zoom tool zooms out (cursor)
  const [space, setSpace] = useState(false)
  const [alt, setAlt] = useState(false)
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
  const fit = useCallback(() => setVb(fitInto(g, size[0], size[1], p.inset)), [g, size, p.inset])
  // keys (not while typing in a field), as in Figma: Space held pans, V / H / Z pick the select / pan /
  // zoom tool, Esc clears the selection (then returns to select), Delete / Backspace deletes it, Shift + 1
  // fits the plan
  const keys = useRef({
    fit,
    selected: p.selected,
    onPick: p.onPick,
    onDelete: p.onDelete,
    tool: p.tool,
    onTool: p.onTool,
  })
  useEffect(() => {
    keys.current = { fit, selected: p.selected, onPick: p.onPick, onDelete: p.onDelete, tool: p.tool, onTool: p.onTool }
  })
  useEffect(() => {
    const typing = (e: KeyboardEvent) =>
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLSelectElement ||
      e.target instanceof HTMLTextAreaElement
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAlt(true)
      if (typing(e)) return
      const k = keys.current
      // Space pans only from the page itself (pressing on the plan blurs any field): on a focused button or
      // checkbox it keeps pressing it
      if (e.code === 'Space') {
        if (e.target === document.body) {
          e.preventDefault()
          setSpace(true)
        }
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape') {
        if (k.selected.size) k.onPick([], false)
        else k.onTool('select')
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && k.selected.size) {
        e.preventDefault()
        k.onDelete([...k.selected])
      } else if (e.code === 'Digit1' && e.shiftKey) k.fit()
      else if (e.code === 'KeyV' && !e.shiftKey) k.onTool('select')
      else if (e.code === 'KeyH' && !e.shiftKey) k.onTool('pan')
      else if (e.code === 'KeyZ' && !e.shiftKey) k.onTool('zoom')
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAlt(false)
      if (e.code === 'Space') setSpace(false)
    }
    const blur = () => {
      setSpace(false)
      setAlt(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])
  // fit once the canvas has a size
  useEffect(() => {
    if (fitted.current || !size[0] || !size[1]) return
    fitted.current = true
    fit()
  }, [size, fit])
  // the toolbar's Fit
  const fitKey = useRef(p.fitKey)
  useEffect(() => {
    if (p.fitKey === fitKey.current) return
    fitKey.current = p.fitKey
    fit()
  }, [p.fitKey, fit])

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
      setVb((v) => zoomed(v, f, pt.x, pt.y))
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const px = e.deltaMode === 1 ? LINE_PX : 1 // Firefox may report lines
      const dx = e.deltaX * px,
        dy = e.deltaY * px
      if (e.ctrlKey) {
        zoomAt(e, Math.exp(Math.max(-PINCH_MAX, Math.min(PINCH_MAX, dy)) * PINCH_RATE))
        return
      }
      if (e.timeStamp - gesture.t > GESTURE_GAP)
        gesture.pad = e.deltaMode === 0 && (dx !== 0 || Math.abs(dy) < NOTCH_MIN)
      gesture.t = e.timeStamp
      if (!gesture.pad) {
        zoomAt(e, Math.exp(dy * WHEEL_RATE))
        return
      }
      const a = toSvg(0, 0),
        b = toSvg(dx, dy)
      setVb(([x, y, w, h]) => [x + (b.x - a.x), y + (b.y - a.y), w, h])
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [toSvg])

  // pointer, by the bottom toolbar's tool (ADR 0048), before and after Populate alike. Select (default): a
  // click on a person selects them (Shift / Ctrl / Cmd adds or removes one), a click on empty floor clears
  // the selection, a drag draws a box that selects the people in it (Shift / Ctrl / Cmd adds). Pan: a
  // drag moves the plan, as does a drag with Space held or the middle button whatever the tool. Zoom: a
  // drag up / right zooms in at the press, down / left out; a click zooms in, Alt-click out.
  const mode = (e: ReactPointerEvent): PressMode => {
    if (e.button === 1 || space) return 'pan'
    if (e.button !== 0) return 'none'
    if (p.tool === 'pan') return 'pan'
    if (p.tool === 'zoom') return 'zoom'
    return p.tool === 'select' ? 'box' : 'none'
  }
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button === 1) e.preventDefault() // no middle-click autoscroll
    // the plan takes the keyboard (Space / Esc / Delete / tool keys), so a focused field lets go of it
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    const m = mode(e)
    press.current = { x: e.clientX, y: e.clientY, moved: false, mode: m, vb, m: svgRef.current!.getScreenCTM()! }
    if (m === 'box' && selecting) {
      const pt = toSvg(e.clientX, e.clientY)
      setBox({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y, add: e.shiftKey || e.ctrlKey || e.metaKey, moved: false })
    }
  }
  const onPointerUp = (e: ReactPointerEvent) => {
    const pr = press.current
    press.current = null
    setPanning(false)
    if (!pr) return
    if (pr.mode === 'zoom' && !pr.moved) {
      // a click with the zoom tool
      const pt = toSvg(e.clientX, e.clientY, pr.m)
      setVb(zoomed(pr.vb, e.altKey ? ZOOM_CLICK : 1 / ZOOM_CLICK, pt.x, pt.y))
      return
    }
    if (box) {
      setBox(null)
      if (pr.moved) {
        const [xa, xb] = [Math.min(box.x0, box.x1), Math.max(box.x0, box.x1)]
        const [ya, yb] = [Math.min(box.y0, box.y1), Math.max(box.y0, box.y1)]
        p.onPick(
          p.population!.placements.flatMap((q, i) =>
            !p.hidden.has(i) && q.x >= xa && q.x <= xb && -q.y >= ya && -q.y <= yb ? [i] : [],
          ),
          box.add,
        )
        return
      }
    }
    if (pr.moved || pr.mode !== 'box' || !selecting) return
    // a click: on a person selects them, on empty floor clears
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-person]')
    const add = e.shiftKey || e.ctrlKey || e.metaKey
    if (hit) p.onPick([Number(hit.getAttribute('data-person'))], add)
    else if (!add && p.selected.size) p.onPick([], false)
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    const pr = press.current
    if (pr) {
      if (!pr.moved && Math.hypot(e.clientX - pr.x, e.clientY - pr.y) > CLICK_SLOP) {
        pr.moved = true
        if (pr.mode === 'pan') setPanning(true)
      }
      if (!pr.moved) return
      if (box) {
        const pt = toSvg(e.clientX, e.clientY)
        setBox({ ...box, x1: pt.x, y1: pt.y, moved: true })
      } else if (pr.mode === 'pan') {
        const a = toSvg(pr.x, pr.y, pr.m),
          b = toSvg(e.clientX, e.clientY, pr.m)
        setVb([pr.vb[0] - (b.x - a.x), pr.vb[1] - (b.y - a.y), pr.vb[2], pr.vb[3]])
      } else if (pr.mode === 'zoom') {
        const a = toSvg(pr.x, pr.y, pr.m)
        setVb(zoomed(pr.vb, Math.exp(-(e.clientX - pr.x - (e.clientY - pr.y)) * ZOOM_DRAG_RATE), a.x, a.y))
      }
      return
    }
    const pt = toSvg(e.clientX, e.clientY)
    const x = pt.x,
      y = -pt.y
    const ix = Math.floor((x - g.x0) / g.res),
      iy = Math.floor((y - g.y0) / g.res)
    if (ix < 0 || iy < 0 || ix >= g.nx || iy >= g.ny) p.onHover(null)
    else if (!p.hover || p.hover.ix !== ix || p.hover.iy !== iy) p.onHover({ ix, iy, x, y })
  }

  const w = g.nx * g.res,
    h = g.ny * g.res
  const pxPerM = Math.min(size[0] / vb[2], size[1] / vb[3]) // viewBox is fitted with 'meet'
  return (
    <div className="viewport">
      <svg
        ref={svgRef}
        viewBox={vb.join(' ')}
        className={`tool-${space ? 'pan' : p.tool}${panning ? ' panning' : ''}${box?.moved ? ' boxing' : ''}${alt ? ' alt' : ''}`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerMove={onPointerMove}
        onContextMenu={(e) => e.preventDefault()} // a right / two-finger click opens no menu over the plan
        onMouseDown={(e) => {
          if (e.detail > 1) e.preventDefault()
        }} // a double-click selects no page text
        onPointerCancel={() => {
          press.current = null
          setPanning(false)
          setBox(null)
        }}
        onPointerLeave={() => {
          if (!press.current) p.onHover(null)
        }}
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
        {p.population && (
          <PeopleLayer
            population={p.population}
            radii={p.radii}
            aids={p.aids}
            selected={p.selected}
            overlaps={p.overlaps}
            hidden={p.hidden}
            pxPerM={pxPerM}
          />
        )}
        {box?.moved && (
          <rect
            className="select-box"
            x={Math.min(box.x0, box.x1)}
            y={Math.min(box.y0, box.y1)}
            width={Math.abs(box.x1 - box.x0)}
            height={Math.abs(box.y1 - box.y0)}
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
    </div>
  )
}

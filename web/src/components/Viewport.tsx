import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Entrance, Fits, Geometry, Grid, LayerData, Level, Placement, Polyline, Population } from '../api'
import { fitBox, fitInto, type Inset, type ViewBox } from '../geometry'
import { wallSnapper, type Snap } from '../measure'
import { fitsFor, fitsKey, movedTo, walk } from '../move'
import { feetInches } from '../units'
import { PeopleLayer } from './PeopleLayer'
import { PlanOverlay, SpaceLabels, type OverlayOptions } from './PlanOverlay'
import type { Tool } from './Tools'
import type { Posture } from '../mannequin/posture'
import type { UserTypeId } from '../userTypes'
import { wheelReader } from '../wheel'

export interface Cell {
  ix: number
  iy: number
  x: number
  y: number
}

/** What one press on the plan drives. */
type PressMode = 'pan' | 'zoom' | 'box' | 'move' | 'measure' | 'none'

// pointer tuning (see the handlers; wheel tuning is in wheel.ts)
const CLICK_SLOP = 4 // px a press may move and still count as a click
const ZOOM_DRAG_RATE = 0.006 // zoom tool: zoom per px dragged (up / right in, down / left out; 115 px = 2x)
const ZOOM_CLICK = 2 // zoom tool: a click zooms in this much (Alt-click out)
// zoom limits (ADR 0073): in until the view's shorter side is NEAREST m (a figure and its circle fill it),
// out until the plan's box spans 1 / FURTHEST of the view's width or height, whichever it fills more of
const NEAREST = 1.2 // m
const FURTHEST = 4
// Measure (ADR 0075): the dimension line's end ticks and its label's offset from the line, px on screen (the
// label's size is in index.css)
const TICK = 5,
  LABEL_OFF = 10

/** Where the Move tool may put bodies of these radii on `plan` (move.ts), fetched while `on`. */
function useFits(plan: string | null, res: number, radii: number[], on: boolean): Map<string, Fits> {
  const [fits, setFits] = useState<Map<string, Fits>>(() => new Map())
  const wanted = plan && on ? [...new Set(radii.map((r) => fitsKey(plan, r)))].sort() : []
  const key = wanted.join(';')
  useEffect(() => {
    if (!plan || !on) return
    let live = true
    for (const r of radii)
      fitsFor(plan, res, r).then(
        (f) => live && setFits((m) => (m.has(fitsKey(plan, r)) ? m : new Map(m).set(fitsKey(plan, r), f))),
        () => {}, // a seed whose floor the API cannot give stays where it is
      )
    return () => {
      live = false
    }
  }, [plan, res, key]) // eslint-disable-line react-hooks/exhaustive-deps -- `key` stands for `radii` and `on`
  return fits
}

/** The view `vb` zoomed by f about the SVG point (px, py), within the zoom limits for the plan's box
 *  `plan` (a view already past a limit may still move back toward it). */
const zoomed = ([x, y, w, h]: ViewBox, f: number, px: number, py: number, plan: ViewBox): ViewBox => {
  if (f > 1) f = Math.min(f, Math.max(1, FURTHEST / Math.min(w / plan[2], h / plan[3])))
  else f = Math.max(f, Math.min(1, NEAREST / Math.min(w, h)))
  return [px - (px - x) * f, py - (py - y) * f, w * f, h * f]
}

interface Props {
  grid: Grid
  image: string | null
  level: Level
  entrances: Entrance[]
  doorStatus: LayerData['doorStatus']
  /** The plan's walkable floor (Display > walkable). */
  walkable?: Geometry
  /** Layers' lines drawn over the plan (ADR 0052), each group styled by its layer. */
  lines: { layer: string; lines: Polyline[] }[]
  population: Population | null
  /** Body radius (m) to draw each placed person at. */
  radii: number[]
  /** Per person: their participant type (drawn as its mannequin from above, ADR 0053), or null. */
  types: (UserTypeId | null)[]
  /** Per person: their mannequin's standing height (m, ADR 0070), or null for a plain seed. */
  heights: (number | null)[]
  /** Per person: their mannequin's posture (ADR 0055), or null for the default one. */
  poses: (Posture | null)[]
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
  /** The plan shown (for where the Move tool may put a body). */
  planId: string | null
  /** A drag with the Move tool let go: the seeds moved (placement index -> the placement moved, ADR 0064). */
  onMove: (moved: Map<number, Placement>) => void
  overlay: OverlayOptions
  /** Display > FOV: the plan whose walls stop the figures' fields of view, or null when off (ADR 0060). */
  fovPlan: string | null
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
  // Move tool: the seeds being dragged, where each was at the press, the SVG point pressed, and where they
  // are now (`to`, committed on release); `moving` draws them there meanwhile (placement index -> placement)
  const drag = useRef<{
    ids: number[]
    from: Map<number, Placement>
    at: { x: number; y: number }
    to: Map<number, Placement> | null
  } | null>(null)
  const [moving, setMoving] = useState<Map<number, Placement> | null>(null)
  // Measure (ADR 0075): the dimension between two points (`live` while its second point follows the
  // pointer), and the point the pointer snaps to now; plan coordinates (m, y up)
  const [ruler, setRuler] = useState<{ a: Snap; b: Snap; live: boolean } | null>(null)
  const [aim, setAim] = useState<Snap | null>(null)
  const rulerFrom = useRef(false) // this press started the dimension: letting go after a drag ends it
  const snapper = useMemo(() => wallSnapper(p.level.walls.map((w) => w.geometry)), [p.level])
  // a new tool or plan clears the dimension (reset while rendering, as React suggests for state that
  // follows a prop)
  const [rulerFor, setRulerFor] = useState({ tool: p.tool, level: p.level })
  if (rulerFor.tool !== p.tool || rulerFor.level !== p.level) {
    setRulerFor({ tool: p.tool, level: p.level })
    setRuler(null)
    setAim(null)
  }
  const fits = useFits(p.planId, p.grid.res, p.radii, p.tool === 'move' && (p.population?.placements.length ?? 0) > 0)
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
  // the plan's box, for the zoom limits (read by the wheel handler, set up once)
  const planBox = useRef(fitBox(g))
  useEffect(() => {
    planBox.current = fitBox(g)
  }, [g])
  const fit = useCallback(() => setVb(fitInto(g, size[0], size[1], p.inset)), [g, size, p.inset])
  // keys (not while typing in a field), as in Figma: Space held pans, V / M / H / Z pick the select / move /
  // pan / zoom tool, Esc clears the selection (then returns to select), Delete / Backspace deletes it, Shift + 1
  // fits the plan
  const clearRuler = ruler ? () => setRuler(null) : null
  const keys = useRef({
    fit,
    selected: p.selected,
    onPick: p.onPick,
    onDelete: p.onDelete,
    tool: p.tool,
    onTool: p.onTool,
    clearRuler,
  })
  useEffect(() => {
    keys.current = {
      fit,
      selected: p.selected,
      onPick: p.onPick,
      onDelete: p.onDelete,
      tool: p.tool,
      onTool: p.onTool,
      clearRuler,
    }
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
        if (k.clearRuler) k.clearRuler()
        else if (k.selected.size) k.onPick([], false)
        else k.onTool('select')
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && k.selected.size) {
        e.preventDefault()
        k.onDelete([...k.selected])
      } else if (e.code === 'Digit1' && e.shiftKey) k.fit()
      else if (e.code === 'KeyV' && !e.shiftKey) k.onTool('select')
      else if (e.code === 'KeyM' && !e.shiftKey) k.onTool('move')
      else if (e.code === 'KeyH' && !e.shiftKey) k.onTool('pan')
      else if (e.code === 'KeyZ' && !e.shiftKey) k.onTool('zoom')
      else if (e.code === 'KeyR' && !e.shiftKey) k.onTool('measure')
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

  // wheel, as in Figma / Miro (wheel.ts): pinch and mouse wheel zoom at the cursor, a trackpad's
  // two-finger scroll pans
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const read = wheelReader()
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const m = read(e)
      if ('zoom' in m) {
        const pt = toSvg(e.clientX, e.clientY)
        setVb((v) => zoomed(v, m.zoom, pt.x, pt.y, planBox.current))
        return
      }
      const a = toSvg(0, 0),
        b = toSvg(m.pan[0], m.pan[1])
      setVb(([x, y, w, h]) => [x + (b.x - a.x), y + (b.y - a.y), w, h])
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [toSvg])

  // pointer, by the bottom toolbar's tool (ADR 0048), before and after Populate alike. Select (default): a
  // click on a person selects them (Shift / Ctrl / Cmd adds or removes one), a click on empty floor clears
  // the selection, a drag draws a box that selects the people in it (Shift / Ctrl / Cmd adds). Pan: a
  // drag moves the plan, as does a drag with Space held or the middle button whatever the tool. Zoom: a
  // drag up / right zooms in at the press, down / left out; a click zooms in, Alt-click out. Move (ADR
  // 0064): a drag on a seed moves it, or the selected seeds together when it is one of them (a press on an
  // unselected seed selects it); each goes where its body fits (move.ts). Elsewhere it acts as Select.
  const personAt = (e: ReactPointerEvent) => (e.target as Element).closest('[data-person]')
  const mode = (e: ReactPointerEvent): PressMode => {
    if (e.button === 1 || space) return 'pan'
    if (e.button !== 0) return 'none'
    if (p.tool === 'pan') return 'pan'
    if (p.tool === 'zoom') return 'zoom'
    if (p.tool === 'measure') return 'measure'
    if (p.tool === 'move') return selecting && personAt(e) ? 'move' : 'box'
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
    if (m === 'measure') {
      // the first point, or the second of a dimension under way (ADR 0075)
      const s = snapAt(e.clientX, e.clientY)
      rulerFrom.current = !ruler?.live
      setRuler(ruler?.live ? { ...ruler, b: s, live: false } : { a: s, b: s, live: true })
    }
    if (m === 'move') {
      const i = Number(personAt(e)!.getAttribute('data-person'))
      const ids = p.selected.has(i) ? [...p.selected].filter((k) => !p.hidden.has(k)) : [i]
      if (!p.selected.has(i)) p.onPick([i], e.shiftKey || e.ctrlKey || e.metaKey)
      const placements = p.population!.placements
      const from = new Map(ids.map((k) => [k, placements[k]]))
      drag.current = { ids, from, at: toSvg(e.clientX, e.clientY), to: null }
    }
  }
  const onPointerUp = (e: ReactPointerEvent) => {
    const pr = press.current
    press.current = null
    setPanning(false)
    if (!pr) return
    if (pr.mode === 'move') {
      if (pr.moved && drag.current?.to) p.onMove(drag.current.to)
      drag.current = null
      setMoving(null)
      return
    }
    if (pr.mode === 'measure') {
      // a press dragged from the first point ends the dimension where it is let go
      if (pr.moved && rulerFrom.current) {
        const s = snapAt(e.clientX, e.clientY)
        setRuler((r) => (r?.live ? { ...r, b: s, live: false } : r))
      }
      rulerFrom.current = false
      return
    }
    if (pr.mode === 'zoom' && !pr.moved) {
      // a click with the zoom tool
      const pt = toSvg(e.clientX, e.clientY, pr.m)
      setVb(zoomed(pr.vb, e.altKey ? ZOOM_CLICK : 1 / ZOOM_CLICK, pt.x, pt.y, planBox.current))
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

  // the plan point (m, y up) the Measure tool takes for the pointer at (cx, cy): snapped to the walls' outline
  const snapAt = (cx: number, cy: number) => {
    const pt = toSvg(cx, cy)
    return snapper.snap(pt.x, -pt.y, pxPerM)
  }
  const onPointerMove = (e: ReactPointerEvent) => {
    const pr = press.current
    if (p.tool === 'measure' && !space && (!pr || pr.mode === 'measure')) {
      const s = snapAt(e.clientX, e.clientY)
      setAim(s)
      setRuler((r) => (r?.live ? { ...r, b: s } : r))
    }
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
        setVb(
          zoomed(pr.vb, Math.exp(-(e.clientX - pr.x - (e.clientY - pr.y)) * ZOOM_DRAG_RATE), a.x, a.y, planBox.current),
        )
      } else if (pr.mode === 'move' && drag.current && p.planId) {
        // each seed walks from where it is toward its place by the pointer's move (SVG y is the plan's -y),
        // over the floor where its body fits (move.ts); a seed whose floor has not arrived stays put
        const { ids, from, at, to: was } = drag.current
        const b = toSvg(e.clientX, e.clientY)
        const next = new Map<number, Placement>()
        for (const i of ids) {
          const q = from.get(i)!
          const now = was?.get(i) ?? q
          const f = fits.get(fitsKey(p.planId, p.radii[i]))
          const to = f && walk(f, [now.x, now.y], [q.x + (b.x - at.x), q.y - (b.y - at.y)])
          next.set(i, to ? movedTo(q, to[0], to[1]) : now)
        }
        drag.current.to = next
        setMoving(next)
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

  // the seeds where a Move drag has them
  const shownPopulation = useMemo(
    () =>
      p.population && moving
        ? { ...p.population, placements: p.population.placements.map((q, i) => moving.get(i) ?? q) }
        : p.population,
    [p.population, moving],
  )

  const w = g.nx * g.res,
    h = g.ny * g.res
  const pxPerM = Math.min(size[0] / vb[2], size[1] / vb[3]) // viewBox is fitted with 'meet'
  return (
    <div className="viewport">
      <svg
        ref={svgRef}
        viewBox={vb.join(' ')}
        className={`tool-${space ? 'pan' : p.tool}${panning ? ' panning' : ''}${box?.moved ? ' boxing' : ''}${moving ? ' moving' : ''}${alt ? ' alt' : ''}`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerMove={onPointerMove}
        onContextMenu={(e) => e.preventDefault()} // a right / two-finger click opens no menu over the plan
        onMouseDown={(e) => {
          if (e.detail > 1) e.preventDefault()
        }} // a double-click selects no page text
        onPointerCancel={() => {
          press.current = null
          drag.current = null
          setPanning(false)
          setBox(null)
          setMoving(null)
        }}
        onPointerLeave={() => {
          setAim(null)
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
        <PlanOverlay
          layer="floor"
          level={p.level}
          entrances={p.entrances}
          doorStatus={p.doorStatus}
          walkable={p.walkable}
          options={p.overlay}
        />
        {p.lines.map((group) => (
          <g key={group.layer} className={`layer-lines ${group.layer}`}>
            {group.lines.map((line, i) => (
              <polyline
                key={i}
                points={line.map(([x, y]) => `${x},${-y}`).join(' ')}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        ))}
        {p.overlay.labels && <SpaceLabels level={p.level} scale={pxPerM} />}
        {shownPopulation && (
          <PeopleLayer
            population={shownPopulation}
            radii={p.radii}
            types={p.types}
            heights={p.heights}
            poses={p.poses}
            aids={p.aids}
            selected={p.selected}
            overlaps={p.overlaps}
            hidden={p.hidden}
            debug={p.overlay.debug}
            fov={p.fovPlan}
            circles={p.overlay.circles}
            fovHue={p.overlay.hues?.fov ?? 0}
            pxPerM={pxPerM}
          />
        )}
        {/* walls over the people: a figure reaching past a wall stays on the floor, under it */}
        <PlanOverlay
          layer="walls"
          level={p.level}
          entrances={p.entrances}
          doorStatus={p.doorStatus}
          walkable={p.walkable}
          options={p.overlay}
        />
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
        {p.tool === 'measure' && <Dimension ruler={ruler} aim={aim} px={1 / pxPerM} />}
      </svg>
    </div>
  )
}

/** Measure (ADR 0075): the dimension line between the two points, with architectural ticks at its ends and
 *  its length in feet and inches along it, kept upright; and a mark where the pointer snaps (a square on a
 *  wall corner, a diamond on a wall edge). `px` is one screen pixel in plan units. */
function Dimension({
  ruler,
  aim,
  px,
}: {
  ruler: { a: Snap; b: Snap; live: boolean } | null
  aim: Snap | null
  px: number
}) {
  const mark = (s: Snap, key: string) =>
    s.kind === 'corner' ? (
      <rect key={key} className="measure-snap" x={s.x - 4 * px} y={-s.y - 4 * px} width={8 * px} height={8 * px} />
    ) : s.kind === 'edge' ? (
      <rect
        key={key}
        className="measure-snap"
        x={s.x - 3.5 * px}
        y={-s.y - 3.5 * px}
        width={7 * px}
        height={7 * px}
        transform={`rotate(45 ${s.x} ${-s.y})`}
      />
    ) : null
  let line = null
  if (ruler) {
    const { a, b } = ruler
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (len > 1e-4) {
      // on screen (SVG, y down): the line's angle, turned to read left to right
      let deg = (Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI
      if (deg > 90) deg -= 180
      if (deg <= -90) deg += 180
      const t = (deg * Math.PI) / 180
      const mx = (a.x + b.x) / 2,
        my = -(a.y + b.y) / 2
      const lx = mx + LABEL_OFF * px * Math.sin(t),
        ly = my - LABEL_OFF * px * Math.cos(t)
      // ticks: short strokes at 45 degrees to the line, through each end
      const ux = (b.x - a.x) / len,
        uy = -(b.y - a.y) / len
      const k = (TICK * px) / Math.SQRT2
      const tick = (x: number, y: number) =>
        `M${x - k * (ux - uy)},${y - k * (uy + ux)}L${x + k * (ux - uy)},${y + k * (uy + ux)}`
      line = (
        <>
          {/* a white halo under the ink, so the line reads over walls and floor alike */}
          {['measure-halo', 'measure-line'].map((c) => (
            <path
              key={c}
              className={c}
              d={`M${a.x},${-a.y}L${b.x},${-b.y}${tick(a.x, -a.y)}${tick(b.x, -b.y)}`}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {/* set in screen pixels in a group scaled to the plan: text under one plan unit renders wrongly */}
          <g transform={`translate(${lx} ${ly}) rotate(${deg}) scale(${px})`}>
            <text className="measure-label">{feetInches(len)}</text>
          </g>
        </>
      )
    }
  }
  return (
    <g className="measure">
      {line}
      {ruler && mark(ruler.a, 'a')}
      {ruler && !ruler.live && mark(ruler.b, 'b')}
      {aim && mark(aim, 'aim')}
    </g>
  )
}

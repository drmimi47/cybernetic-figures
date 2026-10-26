import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type {
  Entrance,
  Fits,
  Furniture,
  Geometry,
  Grid,
  LayerData,
  Level,
  Placement,
  Polyline,
  Population,
} from '../api'
import { area, fitBox, fitInto, labelPoint, pathD, type Inset, type ViewBox } from '../geometry'
import { wallSnapper, type Snap } from '../measure'
import { along, facingOf, fitsFor, fitsKey, movedTo, walk } from '../move'
import { RINGS } from '../rings'
import { feetInches } from '../units'
import { PeopleLayer } from './PeopleLayer'
import { FurnitureOutlines, PlanOverlay, PlanTexts, SpaceLabels, type OverlayOptions } from './PlanOverlay'
import type { Tool } from '../tools'
import { MultiSelectIcon, TrashIcon } from './icons'
import type { Posture } from '../mannequin/posture'
import type { UserTypeId } from '../userTypes'
import { wheelReader } from '../wheel'

export interface Cell {
  ix: number
  iy: number
  x: number
  y: number
}

/** What one press on the plan drives: `box` draws a selection box when dragged (with seeds on the plan) and
 *  picks when clicked. */
type PressMode = 'pan' | 'box' | 'move' | 'measure' | 'none'
/** What a move drags (ADR 0083): the selected seeds anywhere (a seed or the gumball's centre), along the
 *  plan's x or y (its arrows), or turned to face another way (its ring). */
type Grip = 'free' | 'x' | 'y' | 'turn'

// pointer tuning (see the handlers; wheel tuning is in wheel.ts)
const CLICK_SLOP = 4 // px a press may move and still count as a click
// the seed toolbar's gap below the selection's lowest body, px on screen (ADR 0078)
const TOOLBAR_GAP = 10
// zoom limits (ADR 0073): in until the view's shorter side is NEAREST m (a figure and its circle fill it),
// out until the plan's box spans 1 / FURTHEST of the view's width or height, whichever it fills more of
const NEAREST = 1.2 // m
const FURTHEST = 2.5 // ADR 0080: was 4
// ADR 0080: a pan or zoom keeps the view's centre over the plan's box, grown by PAN_SLACK of its longer side
const PAN_SLACK = 0.1
// Measure (ADR 0075): the dimension line's end ticks and its label's offset from the line, px on screen (the
// label's size is in index.css)
const TICK = 5,
  LABEL_OFF = 10
// the gumball (ADR 0083), px on screen: its arrows' span from its centre and their heads' length, its ring's
// radius, its centre square's half side; and the step a Shift-held turn takes
const ARROW_FROM = 10,
  ARROW_TO = 62,
  HEAD = 11,
  RING = 42,
  SQUARE = 5
const TURN_STEP = Math.PI / 12 // 15°

/** The middle (m, plan y up) of the box round these seeds' centres: where their gumball and toolbar sit. */
const middle = (ps: Placement[]): [number, number] => {
  const xs = ps.map((q) => q.x),
    ys = ps.map((q) => q.y)
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}

/** Where a seed moved may put bodies of these radii on `plan` (move.ts), fetched while `on`. */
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

/** The view `vb` moved, if need be, so its centre stays over the plan's box `plan` (ADR 0080). */
const bounded = ([x, y, w, h]: ViewBox, plan: ViewBox): ViewBox => {
  const pad = PAN_SLACK * Math.max(plan[2], plan[3])
  const clamp = (c: number, lo: number, len: number) => Math.min(Math.max(c, lo - pad), lo + len + pad)
  const cx = clamp(x + w / 2, plan[0], plan[2]),
    cy = clamp(y + h / 2, plan[1], plan[3])
  return [cx - w / 2, cy - h / 2, w, h]
}

/** The SVG point under screen point (sx, sy) of a `W`×`H` px canvas showing `vb` (fitted with 'meet'). */
const viewPoint = ([x, y, w, h]: ViewBox, W: number, H: number, sx: number, sy: number) => {
  const s = Math.min(W / w, H / h)
  return { x: x + w / 2 + (sx - W / 2) / s, y: y + h / 2 + (sy - H / 2) / s }
}

interface Props {
  grid: Grid
  image: string | null
  level: Level
  entrances: Entrance[]
  doorStatus: LayerData['doorStatus']
  /** The plan's walkable floor (Display > walkable). */
  walkable?: Geometry
  /** The drawing's furniture, outlined (Parse only, ADR 0077; the layers read the plan without it). */
  furniture?: Furniture[]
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
  /** The plan shown (for where a seed moved may go). */
  planId: string | null
  /** A drag moving or turning seeds let go: the seeds moved (placement index -> the placement moved, ADR
   *  0064, 0083). */
  onMove: (moved: Map<number, Placement>) => void
  overlay: OverlayOptions
  /** Display > FOV: the plan whose walls stop the figures' fields of view, or null when off (ADR 0060). */
  fovPlan: string | null
  opacity: number
  hover: Cell | null
  onHover: (c: Cell | null) => void
  /** Screen margins covered by the canvas's floating controls; the fitted plan stays clear of them. */
  inset: Inset
  /** What a press on the plan does (the seed toolbar and the canvas bar's ruler, ADR 0078). */
  tool: Tool
  onTool: (t: Tool) => void
  /** Changes when Fit is pressed (the canvas bar's %, or Shift + 1): the plan is fitted to the screen. */
  fitKey: number
  /** The canvas bar's − / + (ADR 0076): each new `n` zooms by `f` about the view's centre (f < 1 in). */
  zoomStep?: { n: number; f: number }
  /** The zoom, 1 = the plan fitted to the canvas, reported as it changes. */
  onZoom?: (z: number) => void
  /** Parse results highlighted on the plan (ADR 0076), drawn over everything. */
  marks?: Mark[]
  /** A click on no seed, at plan point (x, y) (m); `px` = one screen pixel in metres. */
  onPickPoint?: (x: number, y: number, px: number) => void
}

/** A Parse result highlighted on the plan (ADR 0076): its shapes tinted, or a padded box round thin ones
 *  (doors, windows), in its tag's colour; `label` (the selected one) is set on a tab above it. */
export interface Mark {
  key: string
  geometry: Geometry[]
  box: boolean
  colour: string
  label?: string
}

export function Viewport(p: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [vb, setVb] = useState<ViewBox>(() => fitBox(p.grid))
  // the view shown, for the handlers set up once; every pan and zoom moves it at once (ADR 0082)
  const shown = useRef(vb)
  const show = useCallback((v: ViewBox) => {
    shown.current = v
    setVb(v)
  }, [])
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
  // a move (ADR 0064, 0083): the seeds being dragged, where each was at the press, the SVG point pressed,
  // what is held, and where they are now (`to`, committed on release); the seed pressed (null: the gumball),
  // and whether the press selected it. `moving` draws them there meanwhile (placement index -> placement)
  const drag = useRef<{
    ids: number[]
    from: Map<number, Placement>
    at: { x: number; y: number }
    grip: Grip
    to: Map<number, Placement> | null
    seed: number | null
    picked: boolean
  } | null>(null)
  const [moving, setMoving] = useState<Map<number, Placement> | null>(null)
  const [held, setHeld] = useState<Grip | null>(null) // the gumball's handle held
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
  // Space held: a drag pans with any tool
  const [space, setSpace] = useState(false)
  const selecting = p.population !== null && p.population.placements.length > 0
  const fits = useFits(p.planId, p.grid.res, p.radii, selecting && p.selected.size > 0)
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
  // px per metre of the plan fitted to the canvas: the zoom readout's 100%
  const fitScale = useRef(0)
  // the plan fitted to the canvas
  const fit = useCallback(() => {
    const v = fitInto(g, size[0], size[1], p.inset)
    fitScale.current = size[0] / v[2]
    show(v)
  }, [g, size, p.inset, show])
  // keys (not while typing in a field), as in Figma: Space held pans, V picks Select, R Measure; Esc clears the dimension, then the selection, then returns to Select; Delete /
  // Backspace deletes the selection; Shift + 1 fits the plan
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
      else if (e.code === 'KeyR' && !e.shiftKey) k.onTool('measure')
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpace(false)
    }
    const blur = () => setSpace(false)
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
  // Fit (the tool rail's, or the canvas bar's %)
  const fitKey = useRef(p.fitKey)
  useEffect(() => {
    if (p.fitKey === fitKey.current) return
    fitKey.current = p.fitKey
    fit()
  }, [p.fitKey, fit])
  // the canvas bar's − / +
  const zoomN = useRef(p.zoomStep?.n ?? 0)
  useEffect(() => {
    if (!p.zoomStep || p.zoomStep.n === zoomN.current) return
    zoomN.current = p.zoomStep.n
    const f = p.zoomStep.f
    const v = shown.current
    show(bounded(zoomed(v, f, v[0] + v[2] / 2, v[1] + v[3] / 2, planBox.current), planBox.current))
  }, [p.zoomStep, show])

  const toSvg = useCallback((cx: number, cy: number, m?: DOMMatrix) => {
    const svg = svgRef.current!
    const inv = (m ?? svg.getScreenCTM()!).inverse()
    const pt = new DOMPoint(cx, cy).matrixTransform(inv)
    return { x: pt.x, y: pt.y }
  }, [])

  // wheel, as in Figma / Miro (wheel.ts): pinch and mouse wheel zoom at the cursor, a trackpad's two-finger
  // scroll pans; both at once (ADR 0082) and over the plan (ADR 0080)
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const read = wheelReader()
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const m = read(e)
      const r = svg.getBoundingClientRect()
      const plan = planBox.current
      const [x, y, w, h] = shown.current
      if ('zoom' in m) {
        const pt = viewPoint(shown.current, r.width, r.height, e.clientX - r.left, e.clientY - r.top)
        show(bounded(zoomed(shown.current, m.zoom, pt.x, pt.y, plan), plan))
        return
      }
      const s = Math.min(r.width / w, r.height / h) // px per metre
      show(bounded([x + m.pan[0] / s, y + m.pan[1] / s, w, h], plan))
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [show])

  // pointer, by the tool (ADR 0078, 0082), before and after Populate alike. A drag with Space held or the
  // middle button pans, whatever the tool. Select (default): a click on a person selects them (Shift / Ctrl /
  // Cmd adds or removes one), a click on empty floor clears the selection, and a drag draws a box that selects
  // the people in it (Shift / Ctrl / Cmd adds them). Multi-select: the same, a click or box always adding.
  // With either, a drag on a seed moves it, or the selected seeds together when it is one of them (a press
  // on an unselected seed selects it, ADR 0064); each goes where its body fits (move.ts). The selection's
  // gumball (ADR 0083) moves them the same from its centre square, along x or y only from its arrows
  // (stopping at walls), and turns them to face another way from its ring (Shift: in 15° steps).
  const personAt = (e: ReactPointerEvent) => (e.target as Element).closest('[data-person]')
  const gripAt = (e: ReactPointerEvent) =>
    (e.target as Element).closest('[data-grip]')?.getAttribute('data-grip') as Grip | undefined
  const mode = (e: ReactPointerEvent): PressMode => {
    if (e.button === 1 || space) return 'pan'
    if (e.button !== 0) return 'none'
    if (p.tool === 'measure') return 'measure'
    if (selecting && (gripAt(e) || personAt(e))) return 'move'
    return 'box'
  }
  // a click adds to the selection with Shift / Ctrl / Cmd held, or in Multi-select
  const adding = (e: ReactPointerEvent) => e.shiftKey || e.ctrlKey || e.metaKey || p.tool === 'multi'
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button === 1) e.preventDefault() // no middle-click autoscroll
    // the plan takes the keyboard (Space / Esc / Delete / tool keys), so a focused field lets go of it
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    const m = mode(e)
    press.current = { x: e.clientX, y: e.clientY, moved: false, mode: m, vb, m: svgRef.current!.getScreenCTM()! }
    if (m === 'box' && selecting) {
      const pt = toSvg(e.clientX, e.clientY)
      setBox({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y, add: adding(e), moved: false })
    }
    if (m === 'measure') {
      // the first point, or the second of a dimension under way (ADR 0075)
      const s = snapAt(e.clientX, e.clientY)
      rulerFrom.current = !ruler?.live
      setRuler(ruler?.live ? { ...ruler, b: s, live: false } : { a: s, b: s, live: true })
    }
    if (m === 'move') {
      const grip = gripAt(e)
      const seed = grip ? null : Number(personAt(e)!.getAttribute('data-person'))
      const chosen = [...p.selected].filter((k) => !p.hidden.has(k))
      const picked = seed !== null && !p.selected.has(seed)
      const ids = !picked ? chosen : adding(e) ? [...chosen, seed] : [seed]
      if (picked) p.onPick([seed], adding(e))
      const placements = p.population!.placements
      const from = new Map(ids.map((k) => [k, placements[k]]))
      drag.current = { ids, from, at: toSvg(e.clientX, e.clientY), grip: grip ?? 'free', to: null, seed, picked }
      if (grip) setHeld(grip)
    }
  }
  const onPointerUp = (e: ReactPointerEvent) => {
    const pr = press.current
    press.current = null
    setPanning(false)
    if (!pr) return
    if (pr.mode === 'move') {
      const d = drag.current
      drag.current = null
      setMoving(null)
      setHeld(null)
      if (pr.moved && d?.to) p.onMove(d.to)
      // a click on the gumball does nothing; on a seed the press did not select, it picks as Select's does
      if (pr.moved || !d || d.seed === null || d.picked) return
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
    if (box) {
      setBox(null)
      if (pr.moved && selecting) {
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
    if (pr.moved || (pr.mode !== 'box' && pr.mode !== 'move')) return
    // a click: on a person selects them, on empty floor clears (and picks the plan element there)
    const hit = selecting
      ? pr.mode === 'move'
        ? (e.target as Element).closest('[data-person]')
        : document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-person]')
      : null
    const add = adding(e)
    if (hit) {
      p.onPick([Number(hit.getAttribute('data-person'))], add)
      return
    }
    if (selecting && !add && p.selected.size) p.onPick([], false)
    if (p.onPickPoint) {
      const pt = toSvg(e.clientX, e.clientY, pr.m)
      p.onPickPoint(pt.x, -pt.y, 1 / pxPerM)
    }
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
        show(bounded([pr.vb[0] - (b.x - a.x), pr.vb[1] - (b.y - a.y), pr.vb[2], pr.vb[3]], planBox.current))
      } else if (pr.mode === 'move' && drag.current && p.planId) {
        const { ids, from, at, grip, to: was } = drag.current
        const b = toSvg(e.clientX, e.clientY)
        const next = new Map<number, Placement>()
        if (grip === 'turn') {
          // each turns in place by the angle the pointer has swept about the gumball's centre
          const [cx, cy] = middle([...from.values()])
          let t = Math.atan2(-b.y - cy, b.x - cx) - Math.atan2(-at.y - cy, at.x - cx)
          if (e.shiftKey) t = Math.round(t / TURN_STEP) * TURN_STEP
          for (const i of ids) {
            const q = from.get(i)!
            const a = facingOf(q) + t
            next.set(i, { ...q, heading: Math.atan2(Math.sin(a), Math.cos(a)) })
          }
        } else {
          // each goes toward its place by the pointer's move (SVG y is the plan's -y), held to x or y by an
          // arrow: anywhere, it walks there over the floor where its body fits; along an arrow, straight
          // until a wall (move.ts). A seed whose floor has not arrived stays put
          const dx = grip === 'y' ? 0 : b.x - at.x,
            dy = grip === 'x' ? 0 : -(b.y - at.y)
          for (const i of ids) {
            const q = from.get(i)!
            const now = was?.get(i) ?? q
            const f = fits.get(fitsKey(p.planId, p.radii[i]))
            const goal: [number, number] = [q.x + dx, q.y + dy]
            const to = f && (grip === 'free' ? walk(f, [now.x, now.y], goal) : along(f, [q.x, q.y], goal))
            next.set(i, to ? movedTo(q, to[0], to[1]) : now)
          }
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
  // the selected seeds shown, their gumball (ADR 0083) at the middle of their centres (plan m, y up), and
  // whether it has a ring: only a seed drawn as its mannequin shows which way it faces
  const shownSelected = shownPopulation ? [...p.selected].filter((i) => !p.hidden.has(i)) : []
  const gumballAt =
    shownPopulation && shownSelected.length && p.tool !== 'measure' && !panning && !box?.moved
      ? middle(shownSelected.map((i) => shownPopulation.placements[i]))
      : null
  const turnable = shownSelected.some((i) => p.types[i] && p.heights[i])
  // the seed toolbar's place (ADR 0078): centred under the selected seeds shown, below the lowest body and
  // the gumball; the viewBox is centred in the svg ('meet'), so its origin is offset by half the space left
  // over
  let toolbarAt: [number, number] | null = null
  if (shownPopulation && shownSelected.length && Number.isFinite(pxPerM)) {
    const ox = (size[0] - vb[2] * pxPerM) / 2,
      oy = (size[1] - vb[3] * pxPerM) / 2
    const [mx, my] = middle(shownSelected.map((i) => shownPopulation.placements[i]))
    const bodies = shownSelected.map((i) => {
      const q = shownPopulation.placements[i]
      return (-q.y - vb[1] + p.radii[i]) * pxPerM + oy
    })
    const gumball = (-my - vb[1]) * pxPerM + oy + (turnable ? RING + 3 : SQUARE)
    toolbarAt = [(mx - vb[0]) * pxPerM + ox, Math.max(gumball, ...bodies) + TOOLBAR_GAP]
  }
  const { onZoom } = p
  useEffect(() => {
    if (onZoom && fitScale.current && Number.isFinite(pxPerM)) onZoom(pxPerM / fitScale.current)
  }, [pxPerM, onZoom])
  return (
    <div className="viewport">
      <svg
        ref={svgRef}
        viewBox={vb.join(' ')}
        className={`tool-${space ? 'pan' : p.tool}${panning ? ' panning' : ''}${p.image ? '' : ' bare'}`}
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
          setHeld(null)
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
        {p.furniture && <FurnitureOutlines furniture={p.furniture} />}
        <PlanTexts level={p.level} />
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
        {gumballAt && (
          <Gumball
            x={gumballAt[0]}
            y={-gumballAt[1]}
            px={1 / pxPerM}
            ring={turnable}
            held={held}
            many={shownSelected.length > 1}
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
        {p.marks && p.marks.length > 0 && <Marks marks={p.marks} px={1 / pxPerM} />}
        {p.tool === 'measure' && <Dimension ruler={ruler} aim={aim} px={1 / pxPerM} />}
      </svg>
      {toolbarAt && !panning && !moving && !box?.moved && (
        <SeedToolbar
          x={toolbarAt[0]}
          y={toolbarAt[1]}
          tool={p.tool}
          count={shownSelected.length}
          onTool={p.onTool}
          onDelete={() => p.onDelete(shownSelected)}
        />
      )}
    </div>
  )
}

/** The selected seeds' gumball (ADR 0083), at SVG point (x, y), drawn as the seeds are (in colour, with a
 *  white halo and dark edges) in the mannequin viewer's gumball colours: a centre square to drag them
 *  anywhere, a red arrow along the plan's x and a green one along its y, and (`ring`, for mannequins) a blue
 *  ring about the vertical to turn them. Sized in screen pixels (`px`: plan units per pixel); the handle
 *  `held` stays thick while dragged. */
function Gumball(p: { x: number; y: number; px: number; ring: boolean; held: Grip | null; many: boolean }) {
  const them = p.many ? 'the selected seeds' : 'the selected seed'
  const grip = (g: Grip) => ({ className: `grip${p.held === g ? ' held' : ''}`, 'data-grip': g })
  const head = `${ARROW_TO},0 ${ARROW_TO - HEAD},${-HEAD / 2.4} ${ARROW_TO - HEAD},${HEAD / 2.4}`
  const arrow = (a: 'x' | 'y', way: string) => (
    <g
      {...grip(a)}
      style={{ '--axis': RINGS[a] } as CSSProperties}
      transform={a === 'y' ? 'rotate(-90)' : undefined} // the plan's y is up the screen
    >
      <line className="grip-hit" x1={ARROW_FROM} x2={ARROW_TO} y1={0} y2={0} />
      <line className="grip-halo" x1={ARROW_FROM} x2={ARROW_TO - HEAD} y1={0} y2={0} />
      <polygon className="grip-halo" points={head} />
      <line className="grip-ink" x1={ARROW_FROM} x2={ARROW_TO - HEAD} y1={0} y2={0} />
      <polygon className="grip-head" points={head} />
      <title>{`Drag to move ${them} ${way} only, up to a wall`}</title>
    </g>
  )
  return (
    <g className="gumball" transform={`translate(${p.x} ${p.y}) scale(${p.px})`}>
      {p.ring && (
        <g {...grip('turn')} style={{ '--axis': RINGS.z } as CSSProperties}>
          <circle className="grip-hit" r={RING} />
          <circle className="grip-halo" r={RING} />
          <circle className="grip-ink" r={RING} />
          <title>{`Drag to turn ${them} to face another way (Shift: in steps of 15°)`}</title>
        </g>
      )}
      {arrow('x', 'left or right (x)')}
      {arrow('y', 'up or down the plan (y)')}
      <g {...grip('free')}>
        <rect className="grip-halo" x={-SQUARE} y={-SQUARE} width={2 * SQUARE} height={2 * SQUARE} />
        <rect className="grip-centre" x={-SQUARE} y={-SQUARE} width={2 * SQUARE} height={2 * SQUARE} />
        <title>{`Drag to move ${them} anywhere their bodies fit (or drag a seed itself)`}</title>
      </g>
    </g>
  )
}

/** The selected seeds' toolbar (ADR 0078), centred under them: icon buttons, named by their tooltips, for
 *  Delete and Multi-select (which switches the tool on, again back to Select; with several selected, their
 *  count beside its icon). Moving them is the gumball's (ADR 0083). */
function SeedToolbar(p: {
  x: number
  y: number
  tool: Tool
  count: number
  onTool: (t: Tool) => void
  onDelete: () => void
}) {
  const toggle = (t: Tool) => p.onTool(p.tool === t ? 'select' : t)
  return (
    <div
      className="seed-toolbar"
      role="toolbar"
      aria-label="Selected seeds"
      style={{ left: p.x, top: p.y }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        onClick={p.onDelete}
        title={`Delete the ${p.count > 1 ? `${p.count} selected seeds` : 'selected seed'} (Delete)`}
        aria-label="Delete"
      >
        <TrashIcon />
      </button>
      <button
        className={p.tool === 'multi' ? 'on' : ''}
        aria-pressed={p.tool === 'multi'}
        onClick={() => toggle('multi')}
        title="Multi-select: click seeds to add or remove them, or drag a box round several (or hold Shift)"
        aria-label="Multi-select"
      >
        <MultiSelectIcon />
        {p.count > 1 && <span className="seed-count mono">{p.count}</span>}
      </button>
    </div>
  )
}

// Parse highlights (ADR 0076): a box's margin round its element and its corner radius, and the label tab's
// height and side inset, px on screen (the label's size is in index.css)
const MARK_PAD = 6,
  MARK_ROUND = 4,
  TAB_H = 16,
  TAB_X = 6

/** A box round polygon `g` aligned with its longest side (a door or window in a plan drawn at an angle stays
 *  boxed along its wall), `pad` larger each way: its angle (degrees, SVG frame) and extent in that turned
 *  frame. */
function orientedBox(g: Geometry, pad: number) {
  const pts = (g.type === 'Polygon' ? g.coordinates[0] : g.coordinates.flatMap((q) => q[0])).map(([x, y]) => [x, -y])
  let best = 0,
    t = 0
  for (let i = 0; i + 1 < pts.length; i++) {
    const dx = pts[i + 1][0] - pts[i][0],
      dy = pts[i + 1][1] - pts[i][1]
    if (Math.hypot(dx, dy) > best) {
      best = Math.hypot(dx, dy)
      t = Math.atan2(dy, dx)
    }
  }
  const c = Math.cos(t),
    s = Math.sin(t)
  const us = pts.map(([x, y]) => x * c + y * s),
    vs = pts.map(([x, y]) => -x * s + y * c)
  const [u0, u1] = [Math.min(...us) - pad, Math.max(...us) + pad]
  const [v0, v1] = [Math.min(...vs) - pad, Math.max(...vs) + pad]
  return {
    deg: (t * 180) / Math.PI,
    u0,
    v0,
    w: u1 - u0,
    h: v1 - v0,
  }
}

/** The kind's tab, upright at screen size, centred on plan point (x, y), sized to its text. */
function MarkTab({ x, y, label, px }: { x: number; y: number; label: string; px: number }) {
  const text = useRef<SVGTextElement>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    if (text.current) setW(text.current.getComputedTextLength())
  }, [label])
  const width = w + 2 * TAB_X
  return (
    <g transform={`translate(${x} ${y}) scale(${px})`}>
      <rect className="mark-tab" x={-width / 2} y={-TAB_H / 2} width={width} height={TAB_H} rx={3} />
      <text ref={text} className="mark-label" x={0} y={0}>
        {label.toUpperCase()}
      </text>
    </g>
  )
}

/** Parse results on the plan (ADR 0076): each element's shapes tinted in its colour, or a rounded box along
 *  each thin one (doors, windows); the labelled one has its kind on a tab centred on the element, as a
 *  parsed document's elements are tagged. `px` is one screen pixel in plan units. */
function Marks({ marks, px }: { marks: Mark[]; px: number }) {
  return (
    <g className="marks">
      {marks.map((m) => {
        if (!m.geometry.length) return null
        const boxes = m.box ? m.geometry.map((g) => orientedBox(g, MARK_PAD * px)) : []
        // the tab sits at the element's centre: its parts' centroids weighted by their area
        let sa = 0,
          sx = 0,
          sy = 0
        for (const g of m.geometry) {
          const a = area(g),
            [x, y] = labelPoint(g)
          sa += a
          sx += a * x
          sy += a * y
        }
        const centre = sa > 0 ? [sx / sa, -sy / sa] : [labelPoint(m.geometry[0])[0], -labelPoint(m.geometry[0])[1]]
        return (
          <g key={m.key} className={`mark${m.label ? ' strong' : ''}`} style={{ '--mark': m.colour } as CSSProperties}>
            {m.box
              ? boxes.map((b, i) => (
                  <rect
                    key={i}
                    transform={`rotate(${b.deg})`}
                    x={b.u0}
                    y={b.v0}
                    width={b.w}
                    height={b.h}
                    rx={MARK_ROUND * px}
                    vectorEffect="non-scaling-stroke"
                  />
                ))
              : m.geometry.map((g, i) => <path key={i} d={pathD(g)} vectorEffect="non-scaling-stroke" />)}
            {m.label && <MarkTab x={centre[0]} y={centre[1]} label={m.label} px={px} />}
          </g>
        )
      })}
    </g>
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

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type {
  Entrance,
  Furniture,
  Geometry,
  Grid,
  LayerData,
  Level,
  Placement,
  PlanChanges,
  Polyline,
  Population,
} from '../api'
import {
  bounded,
  fitBox,
  fitInto,
  fitRegion,
  viewPoint,
  wrapAngle,
  zoomed,
  type Inset,
  type ViewBox,
} from '../geometry'
import { eyeFrame } from '../sense/gaze'
import { WalkLayer } from './WalkLayer'
import { RevisionLayer } from './RevisionLayer'
import type { RevisionPhase } from '../revision'
import { wallSnapper, type Snap } from '../measure'
import { along, facingOf, fitsKey, movedTo, useFits, walk } from '../move'
import { Dimension } from './Dimension'
import { Marks, PlanTab, type Mark } from './Marks'
import { PeopleLayer } from './PeopleLayer'
import { FurnitureOutlines, PlanOverlay, PlanTexts, SpaceLabels, type OverlayOptions } from './PlanOverlay'
import { Gumball, type Grip } from './SeedControls'
import { ToolDock } from './ToolDock'
import type { Tool } from '../tools'
import type { FigureEyes } from '../mannequin/planFigure'
import type { Posture } from '../mannequin/posture'
import type { UserTypeId } from '../userTypes'
import { wheelReader } from '../wheel'
import { viewBetween, viewDistance } from '../ease'

// the demo's glide back to the fit (ADR 0115): ms for a slight and a large stray (a view off by its own size
// or more), and how close (share of the plan's size) counts as there already
const GLIDE = { min: 300, max: 700, still: 0.002 }
// ms the demo's glide to a close-up of the plan takes (ADR 0151)
const FRAME_GLIDE = 1100

export interface Cell {
  ix: number
  iy: number
  x: number
  y: number
}

/** What one press on the plan drives: `box` draws a selection box when dragged (with seeds on the plan) and
 *  picks when clicked. */
type PressMode = 'pan' | 'box' | 'move' | 'measure' | 'paint' | 'none'

// pointer tuning (see the handlers; wheel tuning is in wheel.ts)
const CLICK_SLOP = 4 // px a press may move and still count as a click
// a participant's name tab (Sense, ADR 0098): its centre this far above the body circle, px on screen
const NAME_GAP = 13
// the step a Shift-held turn on the gumball's ring takes (ADR 0083)
const TURN_STEP = Math.PI / 12 // 15°

/** The middle (m, plan y up) of the box round these seeds' centres: where their gumball and toolbar sit. */
const middle = (ps: Placement[]): [number, number] => {
  const xs = ps.map((q) => q.x),
    ys = ps.map((q) => q.y)
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}

interface Props {
  grid: Grid
  image: string | null
  level: Level
  entrances: Entrance[]
  doorStatus: LayerData['doorStatus']
  /** The plan's walkable floor (Display > walkable). */
  walkable?: Geometry
  /** The drawing's furniture, outlined on every step (ADR 0077, 0120; the layers read the plan without it). */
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
  /** Per person: their render, drawn in place of their mannequin (Render, ADR 0140); absent: none shown. */
  renders?: ({ url: string; half: number } | null)[]
  /** The plan figures' image side (px; undefined: the usual), smaller on a large plan (ADR 0143). */
  figurePx?: number
  /** Placement indices selected (outlined) and overlapping a neighbour (marked). */
  selected: ReadonlySet<number>
  overlaps: ReadonlySet<number>
  /** Placement indices not drawn (hidden in the Seed list); they cannot be picked on the plan. */
  hidden: ReadonlySet<number>
  /** People picked by a click or a drag box (placement indices); `add` = Shift / Ctrl / Cmd held. */
  onPick: (ids: number[], add: boolean) => void
  /** Delete / Backspace with people selected. */
  onDelete: (ids: number[]) => void
  /** One mannequin is selected, whose pose Copy pose gives others (ADR 0097). */
  paintable: boolean
  /** Copy pose: the mannequin clicked (a placement index) takes the selected one's pose. */
  onPaint: (id: number) => void
  /** The plan shown (for where a seed moved may go). */
  planId: string | null
  /** A drag moving or turning seeds let go: the seeds moved (placement index -> the placement moved, ADR
   *  0064, 0083). */
  onMove: (moved: Map<number, Placement>) => void
  overlay: OverlayOptions
  /** In the Sense step: the plan the figures' fields of view are cast in, or null for none (ADR 0060, 0086,
   *  0087, 0105). */
  fovPlan: string | null
  /** The seeds whose fields of view are drawn (in Sense, the participant hovered and those selected, ADR 0101,
   *  0103). */
  fovFields: ReadonlySet<number>
  /** Per seed: its posed figure's eyes (null: none), for its field of view. */
  eyes: (FigureEyes | null)[]
  /** Each viewer's field of view colour, by seed (App's, so the plan and the reports match). */
  viewColours: ReadonlyMap<number, string>
  opacity: number
  hover: Cell | null
  onHover: (c: Cell | null) => void
  /** Screen margins covered by the canvas's floating controls; the fitted plan stays clear of them. */
  inset: Inset
  /** What a press on the plan does (the tool dock, ADR 0099). */
  tool: Tool
  onTool: (t: Tool) => void
  /** Changes when Fit is pressed (the canvas bar's %): the plan is fitted to the screen (as Shift + 1 does). */
  fitKey: number
  /** Changes when the demo opens a step (ADR 0115): the plan glides back to its fit, smoothly, from wherever
   *  it was zoomed or panned; `onGlided` once it is there (or the glide was taken over by a pan or zoom). */
  glideKey?: number
  onGlided?: () => void
  /** The canvas bar's − / + (ADR 0076): each new `n` zooms by `f` about the view's centre (f < 1 in). */
  zoomStep?: { n: number; f: number }
  /** The zoom, 1 = the plan fitted to the canvas, reported as it changes. */
  onZoom?: (z: number) => void
  /** Parse results highlighted on the plan (ADR 0076), drawn over everything. */
  marks?: Mark[]
  /** A click on no seed, at plan point (x, y) (m); `px` = one screen pixel in metres. */
  onPickPoint?: (x: number, y: number, px: number) => void
  /** Sense (ADR 0098): each participant's name, by placement index, on a tab above them in their field of
   *  view's colour. */
  names?: ReadonlyMap<number, string>
  /** The seed under the pointer, not pressed (a placement index); null off every seed or the plan. */
  onHoverSeed?: (id: number | null) => void
  /** The pointer at plan point (x, y) (m), not pressed; null once it leaves the plan. */
  onHoverPoint?: (pt: { x: number; y: number; px: number } | null) => void
  /** The seeds in focus (a sight check, ADR 0151): the others faded. */
  focus?: ReadonlySet<number>
  /** A sight check (ADR 0151, 0152), drawn over the plan: WalkLayer's props but the watcher's eyes (taken here
   *  from where the watcher stands, a drag included); `watcher` its seed. */
  walk?: Omit<ComponentProps<typeof WalkLayer>, 'watcher'> & { watcher: number | null }
  /** A revised drawing's change, shown as it happens (ADR 0152): marked, or made (the drawing is then the
   *  revision's, its new furniture left out of `furniture`: drawn here instead). */
  revision?: { changes: PlanChanges; phase: RevisionPhase }
  /** Each new `key` glides the view to the plan region `box` (x0, y0, x1, y1, m; the demo's close-ups, ADR 0151),
   *  `onGlided` once there. */
  frameTo?: { key: number; box: [number, number, number, number] }
}

export function Viewport(p: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [vb, setVb] = useState<ViewBox>(() => fitBox(p.grid))
  // the view shown, for the handlers set up once; every pan and zoom moves it at once (ADR 0082), and stops a
  // glide back to the fit (`glideKey`, ADR 0115) where it is, its `done` called as if it had landed
  const shown = useRef(vb)
  const glide = useRef<{ frame: number; done?: () => void }>({ frame: 0 })
  // the zoom readout (App's) told in the same batch as the view it reads: one render a frame while the view
  // glides or zooms, not the view's and then App's from an effect (which, on a long glide, React reported as an
  // update loop)
  const zoomTo = useRef<{ onZoom?: (z: number) => void; size: [number, number]; fitted: ViewBox | null }>({
    size: [0, 0],
    fitted: null,
  })
  const tellZoom = useCallback((v: ViewBox) => {
    const { onZoom, size, fitted } = zoomTo.current
    const pxPerM = Math.min(size[0] / v[2], size[1] / v[3])
    if (onZoom && fitted && Number.isFinite(pxPerM)) onZoom(pxPerM / (size[0] / fitted[2]))
  }, [])
  const place = useCallback(
    (v: ViewBox) => {
      shown.current = v
      setVb(v)
      tellZoom(v)
    },
    [tellZoom],
  )
  const stopGlide = useCallback(() => {
    const { frame, done } = glide.current
    cancelAnimationFrame(frame)
    glide.current = { frame: 0 }
    done?.()
  }, [])
  const show = useCallback(
    (v: ViewBox) => {
      stopGlide()
      place(v)
    },
    [stopGlide, place],
  )
  useEffect(() => () => cancelAnimationFrame(glide.current.frame), [])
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
  // the plan fitted to the canvas (its px per metre is the zoom readout's 100%: `tellZoom`)
  const fit = useCallback(() => {
    const v = fitInto(g, size[0], size[1], p.inset)
    show(v)
  }, [g, size, p.inset, show])
  // keys (not while typing in a field), as in Figma: Space held pans, V picks Select, R Measure; Esc clears
  // the dimension, then the selection, then returns to Select; Delete / Backspace deletes the selection;
  // Shift + 1 fits the plan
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
        else if (k.tool === 'paint') k.onTool('select')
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
  // Fit (the canvas bar's %; Shift + 1 fits at once, above)
  const fitKey = useRef(p.fitKey)
  useEffect(() => {
    if (p.fitKey === fitKey.current) return
    fitKey.current = p.fitKey
    fit()
  }, [p.fitKey, fit])
  // the demo's glide back to the fit (ADR 0115): eased, longer the further the view has strayed, at once if it
  // is already there; any pan or zoom meanwhile takes over (`show`)
  const glideKey = useRef(p.glideKey)
  const onGlided = useRef(p.onGlided)
  useEffect(() => {
    onGlided.current = p.onGlided
  })
  useEffect(() => {
    if (p.glideKey === glideKey.current) return
    glideKey.current = p.glideKey
    if (!size[0] || !size[1]) return onGlided.current?.()
    stopGlide()
    const to = fitInto(g, size[0], size[1], p.inset)
    const from = shown.current
    const off = viewDistance(from, to)
    if (off < GLIDE.still) {
      place(to)
      return onGlided.current?.()
    }
    const ms = GLIDE.min + (GLIDE.max - GLIDE.min) * Math.min(1, off)
    const start = performance.now()
    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / ms)
      place(t < 1 ? viewBetween(from, to, t) : to)
      if (t < 1) glide.current.frame = requestAnimationFrame(frame)
      else stopGlide() // landed: calls done
    }
    glide.current = { frame: requestAnimationFrame(frame), done: () => onGlided.current?.() }
  }, [p.glideKey, g, size, p.inset, place, stopGlide])
  // the demo's glide to a close-up (ADR 0151), as the glide back to the fit
  const frameKey = useRef(p.frameTo?.key ?? 0)
  useEffect(() => {
    if (!p.frameTo || p.frameTo.key === frameKey.current) return
    frameKey.current = p.frameTo.key
    if (!size[0] || !size[1]) return onGlided.current?.()
    stopGlide()
    const to = fitRegion(p.frameTo.box, size[0], size[1], p.inset)
    const from = shown.current
    const start = performance.now()
    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / FRAME_GLIDE)
      place(t < 1 ? viewBetween(from, to, t) : to)
      if (t < 1) glide.current.frame = requestAnimationFrame(frame)
      else stopGlide()
    }
    glide.current = { frame: requestAnimationFrame(frame), done: () => onGlided.current?.() }
  }, [p.frameTo, size, p.inset, place, stopGlide])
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
  // the people in it (Shift / Ctrl / Cmd adds them). A drag on a seed moves it, or the selected seeds together when it is one of them (a press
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
    if (p.tool === 'paint') return 'paint'
    if (selecting && (gripAt(e) || personAt(e))) return 'move'
    return 'box'
  }
  // a click adds to the selection with Shift / Ctrl / Cmd held
  const adding = (e: ReactPointerEvent) => e.shiftKey || e.ctrlKey || e.metaKey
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
    if (pr.mode === 'paint') {
      // Copy pose (ADR 0097): a click on a seed gives it the pose, on empty floor stops; a drag does nothing
      if (pr.moved) return
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-person]')
      if (hit) p.onPaint(Number(hit.getAttribute('data-person')))
      else p.onTool('select')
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
    // a press and its release in one task (the demo's clicks, ADR 0151): the box the press set is not drawn yet,
    // so this closure has none; let it go all the same, or it stays and takes every later drag
    if (!box && pr.mode === 'box') setBox(null)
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
            next.set(i, { ...q, heading: wrapAngle(a) })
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
    p.onHoverPoint?.({ x, y, px: 1 / pxPerM })
    if (p.onHoverSeed) {
      const seed = personAt(e)
      p.onHoverSeed(seed ? Number(seed.getAttribute('data-person')) : null)
    }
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
    shownPopulation && shownSelected.length && p.tool !== 'measure' && p.tool !== 'paint' && !panning && !box?.moved
      ? middle(shownSelected.map((i) => shownPopulation.placements[i]))
      : null
  const turnable = shownSelected.some((i) => p.types[i] && p.heights[i])
  // a sight check's watcher's eyes where it stands now, a drag included (ADR 0151, 0152)
  const watcher = p.walk?.watcher ?? null
  const watcherAt = watcher !== null ? shownPopulation?.placements[watcher] : undefined
  const watcherSees = watcher !== null ? p.eyes[watcher] : null
  const watcherEyes = useMemo(
    () => (watcher !== null && watcherAt && watcherSees ? eyeFrame(watcher, watcherAt, watcherSees) : null),
    [watcher, watcherAt, watcherSees],
  )
  // the readout's inputs for `place`, and the readout told when the canvas is resized (the view kept)
  const { onZoom } = p
  useEffect(() => {
    zoomTo.current = { onZoom, size, fitted: size[0] && size[1] ? fitInto(g, size[0], size[1], p.inset) : null }
    tellZoom(shown.current)
  }, [onZoom, size, g, p.inset, tellZoom])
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
          p.onHoverPoint?.(null)
          p.onHoverSeed?.(null)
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
        {p.revision && <RevisionLayer {...p.revision} part="furniture" px={1 / pxPerM} />}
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
            renders={p.renders}
            figurePx={p.figurePx}
            eyes={p.eyes}
            selected={p.selected}
            overlaps={p.overlaps}
            hidden={p.hidden}
            fovPlan={p.fovPlan}
            fields={p.fovFields}
            zbuffer={p.overlay.zbuffer}
            circles={p.overlay.circles}
            colours={p.viewColours}
            pxPerM={pxPerM}
            focus={p.focus}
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
        {p.revision && <RevisionLayer {...p.revision} part="walls" px={1 / pxPerM} />}
        {p.walk && shownPopulation && <WalkLayer {...p.walk} watcher={watcherEyes} />}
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
        {/* the participants' names over everything, walls included (ADR 0098) */}
        {p.names && shownPopulation && (
          <g className="person-names">
            {[...p.names].map(([i, name]) => {
              const q = shownPopulation.placements[i]
              if (!q || p.hidden.has(i)) return null
              return (
                <g key={i} style={{ '--mark': p.viewColours.get(i) ?? 'var(--ink)' } as CSSProperties}>
                  <PlanTab x={q.x} y={-q.y - p.radii[i] - NAME_GAP / pxPerM} label={name} px={1 / pxPerM} />
                </g>
              )
            })}
          </g>
        )}
        {p.tool === 'measure' && <Dimension ruler={ruler} aim={aim} px={1 / pxPerM} />}
      </svg>
      {/* the tools, in a dock at the bottom centre (ADR 0099) */}
      <ToolDock
        tool={p.tool}
        onTool={p.onTool}
        count={shownSelected.length}
        paintable={p.paintable}
        onDelete={() => p.onDelete(shownSelected)}
      />
    </div>
  )
}

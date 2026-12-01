import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  api,
  type LayerParams,
  type Meta,
  type Placement,
  type PlanEntry,
  type PlanResponse,
  type Population,
} from './api'
import { combineLayers, combineValues, rasterToDataURL, stackOpacity } from './colormap'
import { contains, type Inset } from './geometry'
import { dealHue, hueColour } from './materialIds'
import { elementAt, isSilent, KIND_COLOUR, markOrder, parsePlan, type PlanElement } from './parsed'
import { Hud } from './components/Hud'
import type { OverlayOptions } from './components/PlanOverlay'
import { PopulateBar, TOLERANCE } from './components/PopulateBar'
import { ParseOptions, type ParseProfile } from './components/ParseOptions'
import { ResultsPanel } from './components/ResultsPanel'
import { Sidebar } from './components/Sidebar'
import { SeedList, type RowPick } from './components/SeedList'
import { MobilityAid, PopulationStats, UserType } from './components/SeedSettings'
import { BodyHeight } from './components/BodyHeight'
import { ShoulderWidth } from './components/ShoulderWidth'
import type { Tool } from './tools'
import { TopBar } from './components/TopBar'
import { PIPELINE, STAGE_LABEL, type Stage } from './stages'
import { Viewport, type Cell } from './components/Viewport'
import type { Mark } from './components/Marks'
import { PanelTabs, type PanelTab } from './components/PanelTabs'
import { WeightsPanel } from './components/WeightsPanel'
import { PLANNED } from './plannedLayers'
import { PopulateInstructions } from './components/PopulateInstructions'
import type { Posture } from './mannequin/posture'
import { readBrief, summarise } from './brief'
import { clearSpot, fitsFor, movedTo } from './move'
import { ReportsPanel } from './components/ReportsPanel'
import { useEyes, viewersOf } from './sense/gaze'
import { participantName, useReports } from './sense/reports'
import { fieldColours } from './fov'
import { copyText } from './clipboard'
import { DisplayCard } from './components/DisplayCard'
import { SyntaxPanel } from './components/SyntaxPanel'
import { ZoomControls } from './components/ZoomControls'
import { useLayerData, useLayerLines } from './useLayerData'
import { AID_RADIUS, heightOf, overlapping, radiusOf, typeLabel, type UserTypeId } from './userTypes'
import { Demo } from './demo/Demo'
import type { DemoApp } from './demo/engine'
import { preloadDemo } from './demo/preload'
import { gridRes, isLargePlan, LARGE_FIGURE_PX } from './gridRes'
import { RenderPanel, type FigureView } from './components/RenderPanel'
import { useRenders } from './render/useRenders'
import { atLeast, useWalk, walkRequest, type SightCheck, type SightStatus } from './sense/walk'
import { useRevision, type RevisionPhase } from './revision'

// the Participant type card's mannequin viewer (ADR 0053), three.js loaded with it
const MannequinView = lazy(() => import('./components/MannequinView'))

/** A person customised in the Participant type card (ADR 0036, 0037); `aidFrom` (set = uses a mobility aid,
 *  ADR 0043) is the radius they return to when the aid is unchecked. */
interface Person {
  type: UserTypeId | null
  radius: number
  aidFrom?: number
  /** Standing height (m) of a participant's mannequin; absent: their type's (ADR 0070). */
  height?: number
}

/** Edits to one drawn arrangement (ADR 0036, 0037, 0040): people customised one by one, their
 *  mannequins' postures (ADR 0055; null or absent = the default one), the people
 *  selected (on the plan or in the Seed list; `anchor` = the last row clicked, for Shift ranges) and the
 *  people hidden from the plan. A new arrangement starts with none. */
interface Edits {
  of: Population | null
  people: Record<number, Person>
  poses: Record<number, Posture | null>
  selected: ReadonlySet<number>
  anchor: number | null
  hidden: ReadonlySet<number>
}
const NO_IDS: ReadonlySet<number> = new Set()
const NO_EDITS: Edits = { of: null, people: {}, poses: {}, selected: NO_IDS, anchor: null, hidden: NO_IDS }

// the arrangement's undo history (ADR 0107, after the viewer's posing history, ADR 0061): each step the
// arrangement and its edits as they were before an action (a move, a delete, Copy pose, a pose, a seed shown
// or hidden, a participant changed), one per pointer gesture; kept for the arrangement Generate drew
// (`root`), so a new Generate starts it afresh. Silent for now: Ctrl / Cmd + Z, Ctrl / Cmd + Shift + Z,
// Ctrl + Y and the mannequin viewer's undo and redo step through it
interface Snapshot {
  population: Population
  edits: Edits
}
interface History {
  root: Population | null
  undo: Snapshot[]
  redo: Snapshot[]
}
const HISTORY = 50 // steps kept to undo

// the grid layer tuning and Populate are computed on: 1" (ADR 0017), coarser only for a plan too large for it
// (gridRes.ts, ADR 0130)
// dice: arrangements played in a row, and the pause before each: a steady quick flip that eases out over
// the last few (about 2 s in all)
const ROLLS = 15
const rollDelay = (i: number) => 60 + 280 * (i / (ROLLS - 1)) ** 3 // ms
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
// screen px kept clear round the fitted plan
// the fitted plan's margins, px; the bottom one clears the tool dock (ADR 0099)
const CANVAS_INSET: Inset = { l: 32, r: 32, t: 32, b: 76 }
// ms the demo waits at most for the plan's glide back to its fit (Viewport GLIDE.max, and some)
const GLIDE_WAIT = 1200

/** `s` with `i` added, or removed if it was in. */
function toggled(s: ReadonlySet<number>, i: number): Set<number> {
  const next = new Set(s)
  if (next.has(i)) next.delete(i)
  else next.add(i)
  return next
}

// drawn once per page load, so each selection's pick of a mannequin is random but stays put while the
// selection does (a render must not draw a new one)
const PICK_SALT = Math.random().toString(36)

/** A random-looking index below `n` for `key`, fixed for the page load (FNV-1a of the salted key). */
function pickIndex(key: string, n: number): number {
  let h = 0x811c9dc5
  for (const c of PICK_SALT + key) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193)
  return (h >>> 0) % n
}

/** A Swiss plan to open with, every one equally likely on every load (no Swiss plans: the first plan). */
function startPlan(plans: PlanEntry[]): string | null {
  const swiss = plans.filter((p) => p.group === 'swiss')
  return swiss.length ? swiss[Math.floor(Math.random() * swiss.length)].id : (plans[0]?.id ?? null)
}

/** Changed layer parameters as layers.yaml entries. */
function overridesYaml(overrides: LayerParams): string {
  const lines = ['# layers.yaml (changed values only)']
  for (const [layer, ps] of Object.entries(overrides)) {
    lines.push(`${layer}:`, ...Object.entries(ps).map(([k, v]) => `  ${k}: ${v}`))
  }
  return lines.join('\n')
}

export default function App() {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [plans, setPlans] = useState<PlanEntry[]>([])
  const [planId, setPlanId] = useState<string | null>(null) // a random Swiss plan once the list arrives
  const [plan, setPlan] = useState<PlanResponse | null>(null)
  const [bodyRadius, setBodyRadius] = useState<number | null>(null)
  const [overrides, setOverrides] = useState<LayerParams>({})
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  // layers visible in the viewport (their eye toggles; clicking a name shows it alone); empty = the bare
  // floor plan. Visibility is the view only: Populate always samples every layer (ADR 0045)
  const [shown, setShown] = useState<string[]>([]) // every layer once meta arrives
  // each layer's influence 0-1 (missing = the layer's default): its weight in Generate's mean and its
  // opacity (ADR 0045, 0051)
  const [influence, setInfluence] = useState<Record<string, number>>({})
  const influenceOf = useCallback(
    (l: string) => influence[l] ?? meta?.layers.find((x) => x.name === l)?.influence ?? 1,
    [influence, meta],
  )
  // layers whose lines are drawn (each layer's expanded panel, ADR 0052), and how many when the number is the
  // viewer's (Path Activity's trips)
  const [linesOn, setLinesOn] = useState<Record<string, boolean>>({})
  const [lineCount, setLineCount] = useState<Record<string, number>>({})
  const countOf = useCallback(
    (l: string) => lineCount[l] ?? meta?.layers.find((x) => x.name === l)?.lines?.count ?? 0,
    [lineCount, meta],
  )
  const [hover, setHover] = useState<Cell | null>(null)
  // the cell the Cell inspector reads: the last one hovered, kept (greyed) while the cursor is off the plan
  const [inspected, setInspected] = useState<Cell | null>(null)
  const hoverCell = (c: Cell | null) => {
    setHover(c)
    if (c) setInspected(c)
  }
  // what a press on the plan does (the tool dock, ADR 0099); Fit bumps fitKey
  const [tool, setTool] = useState<Tool>('select')
  const [fitKey, setFitKey] = useState(0)
  // every step opens on the plain plan: in Parse only the result hovered or selected is coloured, so it is
  // clear what was parsed (ADR 0076)
  const [overlay, setOverlay] = useState<OverlayOptions>(() => ({
    labels: false,
    doors: false,
    windows: false,
    entrance: false,
    walkable: false,
    zbuffer: false,
    circles: true,
  }))
  // the app shell (ADR 0076): the sidebar collapsed or not; the pipeline's steps, the one shown, and the
  // Parse step's panel tab; the plan's zoom (1 = fitted) and the canvas bar's last − / +
  const [sideCollapsed, setSideCollapsed] = useState(true) // collapsed until opened: more room for the plan
  const [steps, setSteps] = useState<Stage[]>(['parse'])
  const [stage, setStage] = useState<Stage>('parse')
  const [panelTab, setPanelTab] = useState<PanelTab>('results')
  // Populate's tabs (ADR 0096): its options first, until a seed is picked on the plan; and its instructions,
  // kept but not read yet
  const [populateTab, setPopulateTab] = useState<PanelTab>('config')
  // Weights (ADR 0111): each seed's weights on the spider chart, set by dragging, for the arrangement
  // Generate drew; a placeholder, read by nothing
  const [weightsOf, setWeightsOf] = useState<{ root: Population | null; by: Record<number, number[]> }>({
    root: null,
    by: {},
  })
  const [instructions, setInstructions] = useState('')
  // Render (ADR 0140): the style line every figure's render takes, and whether the plan shows the renders or
  // the mannequins in the Render and Umwelt steps
  const [renderStyle, setRenderStyle] = useState('')
  // each perceptant's own appearance note for its render (ADR 0143), for the arrangement it was written on
  const [renderNotes, setRenderNotes] = useState<{ of: Population | null; notes: Record<number, string> }>({
    of: null,
    notes: {},
  })
  const [figureView, setFigureView] = useState<FigureView>('render')
  // Parse's profile (Configuration): kept for when Parse reads drawings of other sizes and kinds differently
  const [parseProfile, setParseProfile] = useState<ParseProfile>('balanced')
  const [zoom, setZoom] = useState(1)
  const [zoomStep, setZoomStep] = useState({ n: 0, f: 1 })
  // the Parse result selected (on the plan or in Results) and the one hovered in Results, by key; rooms
  // renamed in Results (space id -> name, display only)
  const [elementSel, setElementSel] = useState<string | null>(null)
  const [elementHover, setElementHover] = useState<string | null>(null)
  const [roomNames, setRoomNames] = useState<Record<string, string>>({})
  // placements with the layer params they were drawn with (as JSON), and the participant type and mobility
  // aid they were generated with (ADR 0066: the seeds keep them; the Participant type card with none
  // selected sets the next Generate's)
  const [drawn, setDrawn] = useState<{
    population: Population
    /** The arrangement as Generate drew it, before any edit: the undo history's (ADR 0107). */
    root: Population
    settings: string
    /** The layers' influences it was drawn with (`mixKey`). */
    mix: string
    type: UserTypeId | null
    aidFrom: number | null
    height: number | null
  } | null>(null)
  const [populating, setPopulating] = useState(false)
  const [seed, setSeed] = useState(0)
  // dice progress (arrangement i of n) while rolling
  const [roll, setRoll] = useState<{ step: number; of: number } | null>(null)
  // user type of the people the next Generate places, null = a plain seed at the default body (ADR 0037,
  // 0066, 0069)
  const [defaultType, setDefaultType] = useState<UserTypeId | null>(null)
  // everyone the next Generate places uses a mobility aid: the body radius to return to when it is
  // unchecked (null = no aid)
  const [defaultAidFrom, setDefaultAidFrom] = useState<number | null>(null)
  // the standing height (m) of the participants the next Generate places (null = their type's, ADR 0070)
  const [defaultHeight, setDefaultHeight] = useState<number | null>(null)
  const [editsOf, setEdits] = useState<Edits>(NO_EDITS)
  const [historyOf, setHistory] = useState<History>({ root: null, undo: [], redo: [] })
  // shoulder width being dragged for the selected people only (the others keep theirs)
  const [selPreview, setSelPreview] = useState<number | null>(null)
  // a sight check along a walk (ADR 0151), set up by the live demo, for the arrangement it was set on (`root`);
  // the ghost's walks asked for and hurried, and what the demo waits on (WalkLayer reports it)
  const [sightOf, setSightOf] = useState<(SightCheck & { root: Population }) | null>(null)
  const [walkPlay, setWalkPlay] = useState(0)
  const walkPlays = useRef(0)
  // the arrangement the demo staged last (DemoApp.stagePeople): a sight check set right after is on it, before
  // the workbench has drawn it
  const staged = useRef<Population | null>(null)
  const [walkHurry, setWalkHurry] = useState(0)
  const sightStatus = useRef<SightStatus>({ ready: false, walked: false, watched: false, play: 0 })
  const reportSight = useCallback((s: SightStatus) => {
    sightStatus.current = s
  }, [])
  // the demo's close-ups of the plan (ADR 0151): each new key glides the view to its box
  const [frameTo, setFrameTo] = useState<{ key: number; box: [number, number, number, number] }>()
  // a revised drawing of the plan open (ADR 0152), set by the live demo: its change marked on the plan as it is,
  // or made (the revision drawn, and sight cast in it; the layers, Populate and the arrangement stay the plan's)
  const [revisionOf, setRevision] = useState<{ of: string; id: string; phase: RevisionPhase } | null>(null)

  // --- bootstrap -------------------------------------------------------------
  useEffect(() => {
    // one draw per load: a run that is undone (StrictMode mounts twice in development) sets nothing
    let live = true
    Promise.all([api.meta(), api.plans()])
      .then(([m, p]) => {
        if (!live) return
        setMeta(m)
        setPlans(p)
        setShown(m.layers.map((l) => l.name)) // every layer visible on load
        const start = startPlan(p)
        if (start) setPlanId(start)
        else setError('No plans found (fixtures/)')
      })
      .catch((e) => {
        if (live) setError(`Cannot reach the API (is \`uv run ke serve\` running?): ${e.message}`)
      })
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (!planId) return
    let live = true
    api
      .plan(planId)
      .then((p) => {
        if (live) setPlan(p)
      })
      .catch((e) => {
        if (live) setError(e.message)
      })
    return () => {
      live = false
    }
  }, [planId])

  const choosePlan = (id: string) => {
    setPlan(null)
    setData(null)
    setHover(null)
    setInspected(null)
    setDrawn(null)
    setLines({})
    setElementSel(null)
    setElementHover(null)
    setRoomNames({})
    setPlanId(id)
  }
  // a plain seed's body (no participant type): the server's default; a type, the width slider or the aid set
  // another (ADR 0069)
  const seedRadius = meta?.body_radius ?? 0.25
  const radius = bodyRadius ?? seedRadius

  // --- server layers (plan / grid / body radius / layer params) -------------
  // the layer params sent: the panels', and with a mobility aid no door passed sideways (a wheelchair does
  // not turn sideways through a door narrower than it, ADR 0062)
  const sentParams = useMemo<LayerParams>(
    () =>
      defaultAidFrom === null
        ? overrides
        : { ...overrides, path_activity: { ...overrides.path_activity, sideways: 0 } },
    [overrides, defaultAidFrom],
  )
  const res = gridRes(plans.find((p) => p.id === planId)?.area)
  const request = useMemo(
    () => (planId ? { plan_id: planId, res, body_radius: radius, layer_params: sentParams } : null),
    [planId, res, radius, sentParams],
  )
  const { data, setData, busy } = useLayerData(meta, request, setError)
  // the revision of the plan open, if any (ADR 0152): once its drawing is in and its change made, the plan drawn
  // and the plan sight is cast in (the Sense step's fields, reports and routes)
  const revision = revisionOf && revisionOf.of === planId ? revisionOf : null
  const revised = useRevision(revision ? planId : null, revision?.id ?? null)
  const revisedPlan = revision?.phase === 'apply' ? revised.plan : null
  const drawing = revisedPlan ?? plan
  const sightPlan = revisedPlan && revision ? revision.id : planId

  // each drawn layer's lines, refetched when the plan, body, parameters or number change
  const { lines, setLines } = useLayerLines(request, linesOn, countOf, setError)
  const drawnLines = Object.keys(linesOn)
    .filter((l) => linesOn[l] && lines[l])
    .map((l) => ({ layer: l, lines: lines[l] }))

  // the heatmap drawn only while it is shown (the Syntax step): a plan opened, or an influence changed, on another
  // step encodes no image (~30 ms a time on a flat's grid)
  const image = useMemo(() => {
    if (!data || stage !== 'syntax') return null
    const { nx, ny } = data.grid
    const vis = shown.filter((l) => data.layers[l])
    if (!vis.length) return null
    const combined = combineLayers(
      vis.map((l) => data.layers[l]),
      vis.map(influenceOf),
      data.domain,
      data.wallFill,
    )
    return rasterToDataURL(combined.values, combined.region, nx, ny)
  }, [data, shown, influenceOf, stage])
  // the visible layers drawn as sheets of their influence's opacity (ADR 0045)
  const heatOpacity = stackOpacity(shown.map(influenceOf))

  // --- the drawn arrangement and its edits ------------------------------------
  // placements belong to the layer parameters they were drawn with: hide them once those change. The
  // Participant type card with none selected (type, width, aid) is for the next Generate and leaves them as
  // they are (ADR 0066)
  const settings = JSON.stringify(overrides)
  const population = drawn && drawn.settings === settings ? drawn.population : null
  // edits belong to the arrangement shown: a new one starts with none
  const ownEdits = (e: Edits): Edits => (population && e.of === population ? e : { ...NO_EDITS, of: population })
  const edits = ownEdits(editsOf)
  const { people, poses: ownPoses, selected, hidden } = edits
  // Copy pose needs seeds: with none on the plan, back to Select (adjusted while rendering, as React suggests
  // for state that follows other state)
  if (tool === 'paint' && !population?.placements.length) setTool('select')
  const edit = (change: Partial<Edits>) => setEdits({ ...edits, ...change })
  // the undo history belongs to the arrangement Generate drew (ADR 0107): a new one starts it afresh
  const root = population ? (drawn?.root ?? null) : null
  // the sight check on the arrangement shown (ADR 0151, 0152): its seeds in focus (the others faded)
  const sight = sightOf && population && sightOf.root === root ? sightOf : null
  const focus = useMemo(() => (sight ? new Set(sight.focus) : undefined), [sight])
  const history = historyOf.root === root ? historyOf : { root, undo: [], redo: [] }
  // one step per pointer gesture: a drag that moves, poses or shows seeds as it goes records the state before
  // it once (a key, or an action once the pointer is up, each time)
  const gesture = useRef({ on: false, recorded: false })
  useEffect(() => {
    const down = () => (gesture.current = { on: true, recorded: false })
    const up = () => (gesture.current.on = false)
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
    }
  }, [])
  // the arrangement as it is, kept before an action changes it (the last HISTORY), and nothing left to redo
  const record = () => {
    if (!population) return
    const g = gesture.current
    if (g.on && g.recorded) return
    if (g.on) g.recorded = true
    setHistory({ root, undo: [...history.undo, { population, edits }].slice(-HISTORY), redo: [] })
  }
  // back to the last step kept (undo) or forward to the last undone (redo); the state left goes on the other
  const step = (from: 'undo' | 'redo') => {
    const to = history[from][history[from].length - 1]
    if (!to || !population || !drawn) return
    const now = { population, edits }
    setHistory(
      from === 'undo'
        ? { root, undo: history.undo.slice(0, -1), redo: [...history.redo, now] }
        : { root, undo: [...history.undo, now].slice(-HISTORY), redo: history.redo.slice(0, -1) },
    )
    setDrawn({ ...drawn, population: to.population })
    setEdits(to.edits)
  }
  const undoRedo = {
    undo: history.undo.length ? () => step('undo') : null,
    redo: history.redo.length ? () => step('redo') : null,
  }
  // the keys, anywhere but in a field (the latest steps, for the listener added once)
  const keys = useRef(undoRedo)
  useEffect(() => {
    keys.current = undoRedo
  })
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const t = e.target
      if (t instanceof Element && t.closest('input, select, textarea, [contenteditable="true"]')) return
      const k = e.key.toLowerCase()
      const go =
        k === 'z' ? (e.shiftKey ? keys.current.redo : keys.current.undo) : k === 'y' ? keys.current.redo : undefined
      if (go === undefined) return
      e.preventDefault()
      go?.()
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])
  // per person: their own radius if customised, else the arrangement's (or, selected, a shoulder width
  // being dragged); their type and aid: their own, else the ones the arrangement was generated with
  const drawnType = drawn?.type ?? null
  const drawnAidFrom = drawn?.aidFrom ?? null
  const drawnHeight = drawn?.height ?? null
  const radii = useMemo(
    () =>
      population
        ? population.placements.map((_, i) =>
            selPreview !== null && selected.has(i) ? selPreview : (people[i]?.radius ?? population.body_radius),
          )
        : [],
    [population, people, selected, selPreview],
  )
  const types = useMemo(
    () => (population ? population.placements.map((_, i) => (people[i] ? people[i].type : drawnType)) : []),
    [population, people, drawnType],
  )
  // per participant: their mannequin's standing height, their own or the arrangement's, else their type's
  // (ADR 0070); null for a plain seed
  const heights = useMemo(
    () =>
      types.map((t, i) => (t ? ((people[i] ? people[i].height : (drawnHeight ?? undefined)) ?? heightOf(t)) : null)),
    [types, people, drawnHeight],
  )
  const poses = useMemo(
    () => (population ? population.placements.map((_, i) => ownPoses[i] ?? null) : []),
    [population, ownPoses],
  )
  const aids = useMemo(
    () =>
      population
        ? population.placements.map((_, i) => (people[i] ? people[i].aidFrom !== undefined : drawnAidFrom !== null))
        : [],
    [population, people, drawnAidFrom],
  )
  // per participant shown: their posed figure's eyes, for their field of view (ADR 0086); with a sight check
  // on, only its watcher sees (ADR 0152)
  const eyesAll = useEyes(types, heights, poses, hidden)
  const watcherSeed = sight?.watcher ?? null
  const eyes = useMemo(
    () => (watcherSeed !== null ? eyesAll.map((e, i) => (i === watcherSeed ? e : null)) : eyesAll),
    [eyesAll, watcherSeed],
  )
  // Render (ADR 0140): each perceptant's render, looked up in the cache while renders can show
  const rendersShown = stage === 'render' || stage === 'sense'
  const notes = useMemo(
    () => types.map((_, i) => (renderNotes.of === population ? (renderNotes.notes[i] ?? '') : '')),
    [types, renderNotes, population],
  )
  const setNote = (i: number, text: string) =>
    setRenderNotes((r) => ({ of: population, notes: { ...(r.of === population ? r.notes : {}), [i]: text } }))
  const renders = useRenders({
    types,
    heights,
    poses,
    aids,
    hidden,
    style: renderStyle,
    notes,
    active: rendersShown,
  })
  // Sense needs a mannequin: a shown seed with a participant type (ADR 0066)
  const anyMannequin = types.some((t, i) => t !== null && !hidden.has(i))
  // the Sense step (ADR 0087): each participant's report, cast from its eyes where it stands; each in its
  // field of view's colour, as the plan draws them
  const viewers = useMemo(() => (population ? viewersOf(population, eyes) : []), [population, eyes])
  const reports = useReports(sightPlan, viewers, stage === 'sense')
  // Sense (ADR 0098): each participant named on the plan as their report card is, and the seed under the
  // pointer, whose card the Reports list marks and scrolls to; the one hovered, on the plan or its card, has
  // its field of view drawn (ADR 0101), as have those selected, so a report clicked keeps its field (ADR 0103)
  const senseNames = useMemo(
    () => (stage === 'sense' ? new Map(viewers.map((v) => [v.id, participantName(types, v.id)])) : undefined),
    [stage, viewers, types],
  )
  const [seedHover, setSeedHover] = useState<number | null>(null)
  // a sight check's watcher always shows its field (ADR 0152)
  const sightFields = useMemo(() => (watcherSeed !== null ? [watcherSeed] : []), [watcherSeed])
  const senseFields = useMemo(
    () =>
      stage === 'sense'
        ? new Set([...(seedHover === null ? selected : [...selected, seedHover]), ...sightFields])
        : new Set<number>(),
    [stage, selected, seedHover, sightFields],
  )
  const viewColours = useMemo(() => {
    const c = fieldColours(viewers.length, overlay.hues?.fov ?? 0)
    return new Map(viewers.map((v, k) => [v.id, c[k]]))
  }, [viewers, overlay.hues?.fov])
  // the sight check's routes and walk (ADR 0151, 0152): asked for once it shows the routes, in Umwelt
  const walkReq = useMemo(
    () =>
      stage === 'sense' && sight && sightPlan && population && atLeast(sight.stage, 'routes')
        ? walkRequest(sightPlan, res, sight, population.placements, radii)
        : null,
    [stage, sight, sightPlan, population, res, radii],
  )
  const walk = useWalk(walkReq)
  // the viewer's mannequins built ahead, in idle moments, for the participants on the plan, so selecting one
  // shows it at once (ADR 0074)
  const participantsKey = [...new Set(types.flatMap((t, i) => (t ? [`${t}|${heights[i]}`] : [])))].join(';')
  useEffect(() => {
    if (!participantsKey) return
    const wanted = participantsKey.split(';').map((k): [UserTypeId, number] => {
      const [t, h] = k.split('|')
      return [t as UserTypeId, +h]
    })
    void import('./mannequin/viewer').then((m) => m.prepareMannequins(wanted.slice(0, 6)))
  }, [participantsKey])
  // Populate spaces everyone for the arrangement's body; customised or moved people can overlap. Hidden
  // people are left out
  const overlaps = useMemo(
    () => (population ? overlapping(population.placements, radii, hidden) : NO_IDS),
    [population, radii, hidden],
  )
  // what the Participant type card edits: the selected people, or (none selected) the next Generate
  const sel = [...selected]
  const selTypes = sel.map((i) => types[i])
  const typeValue = !sel.length ? defaultType : selTypes.every((t) => t === selTypes[0]) ? selTypes[0] : 'mixed'
  const widthValue = sel.length ? radii[sel[0]] : radius
  const heightValue = sel.length ? heights[sel[0]] : defaultType ? (defaultHeight ?? heightOf(defaultType)) : null
  // a mobility aid and a body width are a participant's: offered only while every seed they would apply to
  // has a type (ADR 0063, 0069)
  const forParticipants = !sel.length ? defaultType !== null : selTypes.every((t) => t !== null)
  const selAids = sel.map((i) => aids[i])
  const aidValue = !sel.length ? defaultAidFrom !== null : selAids.every((a) => a === selAids[0]) ? selAids[0] : 'mixed'
  // the Participant type card's mannequin (ADR 0053, 0054): one of the selected seeds that has a participant type,
  // picked at random when there are several (a new pick for each selection); none while no seed is
  // selected, or the selected are all plain seeds
  const typedSel = sel.filter((i) => types[i])
  const shownSeed = typedSel.length ? typedSel[pickIndex(typedSel.join(','), typedSel.length)] : null
  const mannequin = shownSeed !== null ? types[shownSeed] : null
  const mannequinPose = shownSeed !== null ? poses[shownSeed] : null
  const mannequinHeight = shownSeed !== null ? heights[shownSeed] : null
  // Copy pose (ADR 0097): the one mannequin selected, whose pose a click gives others; without one, the tool
  // returns to Select (adjusted while rendering, as above)
  const paintFrom = sel.length === 1 && typedSel.length === 1 ? typedSel[0] : null
  if (tool === 'paint' && paintFrom === null) setTool('select')

  // the furniture drawn: a revision's new pieces are drawn by its change instead, in the change's colour (ADR 0152)
  const drawnFurniture = useMemo(() => {
    const added = new Set(revisedPlan ? (revised.changes?.furniture_added.map((f) => f.id) ?? []) : [])
    return drawing?.furniture?.filter((f) => !added.has(f.id))
  }, [drawing, revisedPlan, revised.changes])
  // the plan's first level as drawn (a revision's, ADR 0152), its rooms renamed in Results
  const planLevel = drawing?.plan.levels[0]
  const level = useMemo(
    () =>
      planLevel && Object.keys(roomNames).length
        ? { ...planLevel, spaces: planLevel.spaces.map((s) => ({ ...s, name: roomNames[s.id] ?? s.name })) }
        : planLevel,
    [planLevel, roomNames],
  )
  const roomName =
    inspected && level ? (level.spaces.find((s) => contains(s.geometry, inspected.x, inspected.y))?.name ?? null) : null

  // people's colour: the one Populate dealt (index.css --person)
  const personHue = overlay.hues?.person
  const personColour = personHue !== undefined ? hueColour(personHue) : undefined
  const dealPersonHue = () => setOverlay((o) => ({ ...o, hues: { ...o.hues, person: dealHue('person', o.hues) } }))

  // Weights (ADR 0111): a vertex per Syntax layer, the heatmaps' and those to come; the seed selected (the
  // viewer's mannequin if any), its weights as set, else the heatmaps' values where it stands and half for
  // the layers to come. A plain seed has no polygon
  const weightAxes = [...(meta?.layers.map((l) => l.label) ?? []), ...PLANNED.map((l) => l.name)]
  const weightSeed = shownSeed ?? sel[0] ?? null
  const weightsBy = weightsOf.root === root ? weightsOf.by : {}
  const layerValuesAt = (i: number) => {
    const q = population?.placements[i]
    if (!q || !data || !meta) return meta?.layers.map(() => 0.5) ?? []
    const g = data.grid
    const ix = Math.floor((q.x - g.x0) / g.res),
      iy = Math.floor((q.y - g.y0) / g.res)
    return meta.layers.map((l) => Math.round((data.layers[l.name]?.[iy * g.nx + ix] ?? 0.5) * 100) / 100)
  }
  const weights =
    weightSeed !== null && types[weightSeed]
      ? (weightsBy[weightSeed] ?? [...layerValuesAt(weightSeed), ...PLANNED.map(() => 0.5)])
      : null
  const setWeights = (w: number[]) => {
    if (weightSeed !== null) setWeightsOf({ root, by: { ...weightsBy, [weightSeed]: w } })
  }

  // --- Parse results (ADR 0076) ----------------------------------------------
  const elements = useMemo(
    () => (plan && data ? parsePlan(plan, data.entrances, data.doorStatus, data.warnings, roomNames) : []),
    [plan, data, roomNames],
  )
  // every result tinted in its kind's colour (ADR 0080, 0093), the small ones over the large; the one hovered
  // (its card or on the plan) stronger and named on a tab. A selected result is shown alone, named
  const marks: Mark[] = useMemo(() => {
    if (stage !== 'parse') return []
    const shown = elementSel ? elements.filter((e) => e.key === elementSel) : elements
    const named = (e: PlanElement) => e.key === elementSel || e.key === elementHover
    return shown
      .filter((e) => !isSilent(e))
      .sort((a, b) => Number(named(a)) - Number(named(b)) || markOrder(a) - markOrder(b))
      .map((e) => ({
        key: e.key,
        geometry: e.geometry,
        box: e.box,
        colour: KIND_COLOUR[e.kind],
        label: named(e) ? e.title : undefined,
      }))
  }, [stage, elements, elementSel, elementHover])
  const pickElement = (x: number, y: number, px: number) => {
    const e = elementAt(elements, x, y, 6 * px)
    setElementSel(e?.key ?? null)
    if (e) setPanelTab('results')
  }
  // the element under the pointer on the plan, named as its card is when hovered
  const hoverElement = (pt: { x: number; y: number; px: number } | null) =>
    setElementHover(pt ? (elementAt(elements, pt.x, pt.y, 6 * pt.px)?.key ?? null) : null)
  const renameRoom = (id: string, name: string) => setRoomNames((m) => ({ ...m, [id]: name }))
  // the next step of the pipeline, shown once added; a step shown keeps the view as it is (each step draws the
  // plain plan, ADR 0076)
  const nextStep = PIPELINE[steps.length]
  const addStep = () => {
    setSteps(PIPELINE.slice(0, steps.length + 1))
    setStage(nextStep)
  }

  // --- actions ---------------------------------------------------------------
  // plan: a click or a drag box (add = Shift / Ctrl / Cmd held; a single person then toggles)
  const pick = (ids: number[], add: boolean) => {
    if (!population) return
    if (ids.length && populateTab === 'config') setPopulateTab('results')
    edit({
      selected: add && ids.length === 1 ? toggled(selected, ids[0]) : new Set(add ? [...selected, ...ids] : ids),
      anchor: ids.length === 1 ? ids[0] : edits.anchor,
    })
  }
  // Seed list rows: one, toggle (Ctrl / Cmd) or a range from the last row clicked (Shift)
  const pickRow = (i: number, how: RowPick) => {
    if (!population) return
    const { anchor } = edits
    if (how === 'range' && anchor !== null) {
      const lo = Math.min(anchor, i)
      edit({ selected: new Set(Array.from({ length: Math.abs(anchor - i) + 1 }, (_, k) => lo + k)) })
    } else edit({ selected: how === 'toggle' ? toggled(selected, i) : new Set([i]), anchor: i })
  }
  // Seed list: show or hide seeds on the plan (a row, the selection, or rows dragged over, ADR 0073); from
  // the latest edits, as a drag may change several before a render
  const setVisible = (ids: number[], show: boolean) => {
    if (!population) return
    record()
    setEdits((cur) => {
      const e = ownEdits(cur)
      const next = new Set(e.hidden)
      for (const i of ids) {
        if (show) next.delete(i)
        else next.add(i)
      }
      return { ...e, hidden: next }
    })
  }
  // delete people from the arrangement (a row's bin, or Delete with people selected); the others keep
  // their type, size, selection and visibility (renumbered).
  const deletePeople = (ids: number[]) => {
    if (!population || !drawn || !ids.length) return
    record()
    const gone = new Set(ids)
    const keep = population.placements.flatMap((_, k) => (gone.has(k) ? [] : [k]))
    const at = new Map(keep.map((k, j) => [k, j])) // old index -> new
    const next: Population = {
      ...population,
      requested: keep.length,
      placements: keep.map((k) => population.placements[k]),
    }
    const moved = (s: ReadonlySet<number>) => new Set([...s].flatMap((k) => (at.has(k) ? [at.get(k)!] : [])))
    const kept: Record<number, Person> = {}
    for (const [k, v] of Object.entries(people)) if (at.has(+k)) kept[at.get(+k)!] = v
    const keptPoses: Record<number, Posture | null> = {}
    for (const [k, v] of Object.entries(ownPoses)) if (at.has(+k)) keptPoses[at.get(+k)!] = v
    setEdits({
      of: next,
      people: kept,
      poses: keptPoses,
      selected: moved(selected),
      anchor: edits.anchor === null ? null : (at.get(edits.anchor) ?? null),
      hidden: moved(hidden),
    })
    setDrawn({ ...drawn, population: next })
  }
  // seeds dragged on the plan or by their gumball (ADR 0064, 0083): their new places and facings, each valued
  // anew as Populate values it (every layer's mean weighted by influence, there); the arrangement's other
  // edits stay. Moved by hand (`moveByHand`), it is a step of the undo history; refitted after a resize, part
  // of that step
  const moveSeeds = (moved: Map<number, Placement>) => {
    if (!population) return
    const of = population
    const valueAt = (x: number, y: number) => {
      if (!data) return 0
      const g = data.grid
      const ix = Math.floor((x - g.x0) / g.res),
        iy = Math.floor((y - g.y0) / g.res)
      const ls = layerNames.filter((l) => data.layers[l])
      return combineValues(
        ls.map((l) => data.layers[l][iy * g.nx + ix]),
        ls.map(influenceOf),
      )
    }
    const next: Population = {
      ...of,
      placements: of.placements.map((q, i) => {
        const m = moved.get(i)
        return m ? { ...m, value: valueAt(m.x, m.y) } : q
      }),
    }
    // as updates of the arrangement it was asked for (it may come after other edits, see fitSeeds)
    setEdits((e) => (e.of === of ? { ...e, of: next } : e))
    setDrawn((d) => (d && d.population === of ? { ...d, population: next } : d))
  }
  const moveByHand = (moved: Map<number, Placement>) => {
    record()
    moveSeeds(moved)
  }
  // seeds given a new size (ADR 0066): each whose body no longer fits where it stands, clear of walls and of
  // the other shown seeds, moves the least distance to where it does (move.ts `clearSpot`, by Populate's
  // rule); every other seed stays. One that has no such spot within reach stays, marked if it overlaps
  const fitSeeds = async (ids: number[], newRadius: (i: number) => number) => {
    if (!population || !planId) return
    const of = population
    const r = of.placements.map((_, i) => (ids.includes(i) ? newRadius(i) : radii[i]))
    const at = of.placements.map((q) => [q.x, q.y])
    const sizes = [...new Set(ids.map((i) => r[i]))]
    let masks
    try {
      masks = new Map(await Promise.all(sizes.map(async (s) => [s, await fitsFor(planId, res, s)] as const)))
    } catch {
      return // no floor to check against: the seeds stay, marked where they overlap
    }
    const moved = new Map<number, Placement>()
    for (const i of ids) {
      if (hidden.has(i)) continue
      const others = at.flatMap(([x, y], j) => (j !== i && !hidden.has(j) ? [{ x, y, r: r[j] }] : []))
      const to = clearSpot(masks.get(r[i])!, at[i][0], at[i][1], r[i], others)
      if (!to || (to[0] === at[i][0] && to[1] === at[i][1])) continue
      at[i] = to
      moved.set(i, movedTo(of.placements[i], to[0], to[1]))
    }
    if (moved.size) moveSeeds(moved)
  }
  // a participant keeps their height through other changes (ADR 0070); a new type takes its own
  const keptHeight = (i: number) => {
    const h = people[i] ? people[i].height : (drawnHeight ?? undefined)
    return h === undefined ? {} : { height: h }
  }
  const customise = (f: (i: number) => Person, keepHeight = true) => {
    if (!population || !selected.size) return
    record()
    const next = { ...people }
    for (const i of selected) next[i] = keepHeight ? { ...keptHeight(i), ...f(i) } : f(i)
    edit({ people: next })
    void fitSeeds([...selected], (i) => next[i].radius)
  }
  // the radius a person returns to when their mobility aid is unchecked
  const aidFromOf = (i: number) => people[i]?.aidFrom ?? defaultAidFrom ?? radii[i]
  // a person as customised, or as they are now (their type, size and aid)
  const personOf = (i: number): Person =>
    people[i] ?? { type: types[i], radius: radii[i], ...(aids[i] ? { aidFrom: aidFromOf(i) } : {}) }
  // user type: for the selected people, or for the next Generate (ADR 0066). A type sets its shoulder
  // width; with a mobility aid the aid's width stays, and the type's width is what unchecking returns to. A
  // plain seed has no width or aid of its own (ADR 0063, 0069): Seed (no type) takes the default body.
  const chooseType = (id: UserTypeId | null) => {
    if (selected.size) {
      customise(
        (i) =>
          aids[i]
            ? id
              ? { type: id, radius: AID_RADIUS, aidFrom: radiusOf(id) }
              : { type: null, radius: seedRadius }
            : { type: id, radius: id ? radiusOf(id) : seedRadius },
        false, // a type's own height (ADR 0070)
      )
      return
    }
    setDefaultType(id)
    setDefaultHeight(null)
    if (!id) {
      // a plain seed has no width or aid of its own (ADR 0063, 0069)
      setDefaultAidFrom(null)
      setBodyRadius(null)
    } else if (defaultAidFrom !== null) setDefaultAidFrom(radiusOf(id))
    else setBodyRadius(radiusOf(id))
  }
  // the mannequin's posture, set in the Participant type card's viewer (ADR 0055): for every selected
  // participant (the viewer shows one of them); null: the default posture. Each drag (or reset) is one step
  // of the undo history (ADR 0061, 0107)
  const choosePose = (pose: Posture | null) => {
    record()
    const next = { ...ownPoses }
    for (const i of typedSel) next[i] = pose
    edit({ poses: next })
  }
  // Copy pose (ADR 0097, 0098): seed `i` takes the selected mannequin's pose, as one undo step (ADR 0107). A plain seed has no body to pose: it takes the mannequin's too (type, height, width, aid) and
  // moves, if need be, to where that body fits
  const paintPose = (i: number) => {
    if (paintFrom === null || i === paintFrom || hidden.has(i)) return
    record()
    const pose = ownPoses[paintFrom] ?? null
    const poses = { ...ownPoses, [i]: pose }
    if (types[i]) edit({ poses })
    else {
      const h = heights[paintFrom]
      const next = { ...people, [i]: { ...(h !== null ? { height: h } : {}), ...personOf(paintFrom) } }
      edit({ people: next, poses })
      void fitSeeds([i], (k) => next[k].radius)
    }
  }
  // mobility aid (ADR 0043): for the selected people (redrawn at the aid's width where they stand), or
  // for the next Generate's (ADR 0066)
  const chooseAid = (on: boolean) => {
    if (selected.size) {
      customise((i) =>
        on === aids[i]
          ? personOf(i)
          : on
            ? { type: types[i], radius: AID_RADIUS, aidFrom: radii[i] }
            : { type: types[i], radius: aidFromOf(i) },
      )
      return
    }
    if (on) {
      setDefaultAidFrom(radius)
      setBodyRadius(AID_RADIUS)
      return
    }
    setBodyRadius(defaultAidFrom ?? radius)
    setDefaultAidFrom(null)
  }
  // body width let go (offered for participants only, ADR 0069): for the selected participants (their type
  // kept, no aid), or for the next Generate's
  const chooseWidth = (r: number) => {
    if (selected.size) {
      customise((i) => ({ type: types[i], radius: r }))
      setSelPreview(null)
      return
    }
    setDefaultAidFrom(null)
    setBodyRadius(r)
  }
  // body height let go (participants only, ADR 0070): the selected participants' mannequins (they stay
  // where they are: the body circle is the width), or the next Generate's
  const chooseHeight = (h: number) => {
    if (!selected.size) {
      setDefaultHeight(h)
      return
    }
    record()
    const next = { ...people }
    for (const i of selected) next[i] = { ...personOf(i), height: h }
    edit({ people: next })
  }
  const setParam = (layer: string, param: string, value: number | null) => {
    setOverrides((o) => {
      const next = { ...o, [layer]: { ...(o[layer] ?? {}) } }
      if (value === null) delete next[layer][param]
      else next[layer][param] = value
      if (!Object.keys(next[layer]).length) delete next[layer]
      return next
    })
  }
  // body placements sampled by every layer's mean, weighted by influence, ^ tolerance (backend seeds/,
  // ADR 0010, 0016, 0026, 0045), whichever layers are visible; each click draws a new arrangement
  const layerNames = meta?.layers.map((l) => l.name) ?? []
  // the Syntax step's live mix, as Generate samples it (shown in Populate, ADR 0076); an arrangement drawn
  // with another mix is out of date
  const mix = (meta?.layers ?? []).map((l) => ({ label: l.label, pct: Math.round(influenceOf(l.name) * 100) }))
  const mixKey = mix.map((m) => m.pct).join(',')
  const draw = (count: number, tolerance: number, s: number, body = radius, params = sentParams) => {
    if (!planId) return Promise.reject(new Error('No plan loaded'))
    return api.populate({
      plan_id: planId,
      layer: layerNames[0],
      blend: layerNames.slice(1),
      influence: Object.fromEntries(layerNames.map((l) => [l, influenceOf(l)])),
      res,
      body_radius: body,
      count,
      seed: s,
      tolerance,
      layer_params: params,
    })
  }
  // an arrangement as kept: with the layer params, mix, participant type, aid and height it was drawn with
  const drawnAs = (r: Population) => ({
    population: r,
    root: r,
    settings,
    mix: mixKey,
    type: defaultType,
    aidFrom: defaultAidFrom,
    height: defaultHeight,
  })
  const populate = (count: number, tolerance: number) => {
    if (!layerNames.length) return
    setPopulating(true)
    draw(count, tolerance, seed)
      .then((r) => {
        setDrawn(drawnAs(r))
        setError(null)
        setSeed((s) => s + 1)
        dealPersonHue()
      })
      .catch((e) => setError(e.message))
      .finally(() => setPopulating(false))
  }
  // dice: ROLLS arrangements (consecutive seeds) shown one after another in a new colour each, ending on
  // the last. All are requested at once (the server answers them in turn, faster than they are shown), and
  // each is shown on a fixed schedule from the start, so a slow answer doesn't pause the flip
  const rollDice = async (count: number, tolerance: number) => {
    if (!layerNames.length) return
    setPopulating(true)
    try {
      const arrangements = Array.from({ length: ROLLS }, (_, i) => draw(count, tolerance, seed + i))
      arrangements.forEach((a) => a.catch(() => {})) // a failure is reported once, by the step that awaits it
      const start = performance.now()
      let at = 0
      for (let i = 0; i < ROLLS; i++) {
        at += rollDelay(i)
        const [r] = await Promise.all([arrangements[i], sleep(start + at - performance.now())])
        setRoll({ step: i + 1, of: ROLLS })
        setDrawn(drawnAs(r))
        dealPersonHue()
      }
      setSeed((s) => s + ROLLS)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPopulating(false)
      setRoll(null)
    }
  }
  // Automatic Populate (ADR 0117): the people the brief names (brief.ts), placed as Generate places seeds (the
  // default tolerance, at the default body or a wheelchair's if anyone uses one), each typed and posed from
  // the brief's words
  const autoPopulate = async (brief: string | null) => {
    if (!brief) return flash('Describe the building and the people in it first')
    const { people: read, notes } = readBrief(brief)
    if (!read.length) return flash('The brief names no one: say who comes, e.g. “two parents and a child”')
    if (!layerNames.length) return
    const aid = read.some((p) => p.aid)
    setPopulating(true)
    try {
      const [got, { posture }] = await Promise.all([
        draw(
          read.length,
          TOLERANCE,
          seed,
          aid ? Math.max(radius, AID_RADIUS) : radius,
          aid ? { ...sentParams, path_activity: { ...sentParams.path_activity, sideways: 0 } } : sentParams,
        ),
        import('./mannequin/poses'),
      ])
      // the live demo's household where its author placed it (DemoApp.placeNext), one spot per person read
      const at = placeNext.current
      const r =
        at && at.length === read.length
          ? { ...got, placements: at.map((p, i) => ({ value: got.placements[i]?.value ?? 0, ...p })) }
          : got
      const typed: Record<number, Person> = {}
      const posed: Record<number, Posture | null> = {}
      r.placements.forEach((_, i) => {
        const p = read[i]
        typed[i] = p.aid
          ? { type: p.type, radius: AID_RADIUS, aidFrom: radiusOf(p.type) }
          : { type: p.type, radius: radiusOf(p.type) }
        // a wheelchair user keeps the default posture (no seated pose yet)
        posed[i] = p.aid ? null : posture(p.type, heightOf(p.type), p.pose)
      })
      setDrawn({ ...drawnAs(r), type: null, aidFrom: null, height: null })
      setEdits({ ...NO_EDITS, of: r, people: typed, poses: posed })
      setSeed((s) => s + 1)
      dealPersonHue()
      setError(null)
      const short = r.placements.length < read.length ? ` (room for ${r.placements.length})` : ''
      flash([`Read ${summarise(read)}${short}`, ...notes].join(' · '))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPopulating(false)
    }
  }
  // where Automatic Populate's next Generate puts the people it reads instead of drawing them (the live demo's
  // household, ADR 0119); null: drawn
  const placeNext = useRef<{ x: number; y: number; heading: number }[] | null>(null)
  const flash = (m: string) => {
    setToast(m)
    setTimeout(() => setToast(null), 2200)
  }
  const copyYaml = () => copyText(overridesYaml(overrides), 'Changed parameters copied as YAML', flash)

  // --- the live demo (ADR 0115) ----------------------------------------------
  // its script reads the workbench and sets what its cursor does not click through `demoApp`, the latest
  // render's, by a getter that stays the same across renders
  const [demoOn, setDemoOn] = useState(false)
  // the plan's glide back to its fit as each step opens: bumped by restoreView, which resolves when the
  // viewport reports it landed (or after GLIDE_WAIT, if no plan is drawn to glide)
  const [glideKey, setGlideKey] = useState(0)
  const glided = useRef<(() => void) | null>(null)
  const onGlided = useCallback(() => {
    glided.current?.()
    glided.current = null
  }, [])
  const demoApp: DemoApp = {
    state: {
      planId,
      area: plans.find((p) => p.id === planId)?.area ?? null,
      ready: data !== null && level !== undefined && !busy,
      stage,
      steps,
      placed: population ? population.placements.length : null,
      draws: seed,
      populating,
      types,
      reportsReady: reports !== null && !reports.stale && reports.reports.length === viewers.length,
      renders: {
        looked: renders.looked,
        done: renders.entries.filter((e) => e?.phase === 'done').length,
        figures: renders.entries.filter((e) => e !== null).length,
        busy: renders.busy,
        keySet: renders.status ? renders.status.key_set : null,
      },
      layers: meta?.layers.map((l) => ({ name: l.name, label: l.label })) ?? [],
      element: elementSel,
      // read when asked: WalkLayer reports it as it draws
      get sight() {
        return { on: sight !== null, ...sightStatus.current }
      },
      revision: !revision ? null : revision.phase === 'mark' || !revisedPlan ? 'marked' : 'made',
      revisionReady: revised.plan !== null && revised.changes !== null,
    },
    parsedAt: (x, y, tol) => {
      const e = elementAt(elements, x, y, tol)
      return e && { key: e.key, kind: e.kind, title: e.title }
    },
    reset: () => {
      setSteps(['parse'])
      setStage('parse')
      setPanelTab('results')
      setPopulateTab('config')
      setDrawn(null)
      setEdits(NO_EDITS)
      setInstructions('')
      setRenderStyle('')
      setFigureView('render')
      setDefaultType(null)
      setDefaultAidFrom(null)
      setDefaultHeight(null)
      setBodyRadius(null)
      setShown(meta?.layers.map((l) => l.name) ?? [])
      setInfluence({})
      setLinesOn({})
      setElementSel(null)
      setElementHover(null)
      setSeedHover(null)
      setTool('select')
      setSideCollapsed(true)
      setSightOf(null)
      setRevision(null)
    },
    restoreView: () =>
      new Promise<void>((done) => {
        glided.current?.()
        glided.current = done
        setTool('select')
        setGlideKey((k) => k + 1)
        setTimeout(done, GLIDE_WAIT)
      }),
    setLines: (l, on) => setLinesOn((m) => ({ ...m, [l]: on })),
    openPlan: (id) => {
      if (id !== planId) choosePlan(id)
    },
    showLayers: setShown,
    setInfluence: (l, w) =>
      setInfluence((m) => {
        const next = { ...m }
        if (w === null) delete next[l]
        else next[l] = w
        return next
      }),
    placeNext: (at) => {
      placeNext.current = at
    },
    setBrief: setInstructions,
    demoRenders: renders.setDemo,
    hurry: () => {
      renders.hurryDemo()
      setWalkHurry((n) => n + 1)
    },
    setRenderNote: setNote,
    stagePeople: async (clear, add) => {
      if (!population || !drawn) return []
      const { posture } = await import('./mannequin/poses')
      const inside = (q: Placement) =>
        clear !== null && q.x >= clear[0] && q.x <= clear[2] && q.y >= clear[1] && q.y <= clear[3]
      const keep = population.placements.flatMap((q, k) => (inside(q) ? [] : [k]))
      const at = new Map(keep.map((k, j) => [k, j])) // old index -> new
      const next: Population = {
        ...population,
        requested: keep.length + add.length,
        placements: [
          ...keep.map((k) => population.placements[k]),
          ...add.map((a) => ({ x: a.x, y: a.y, heading: a.heading, value: 0 })),
        ],
      }
      const kept: Record<number, Person> = {}
      const keptPoses: Record<number, Posture | null> = {}
      for (const [k, v] of Object.entries(people)) if (at.has(+k)) kept[at.get(+k)!] = v
      for (const [k, v] of Object.entries(ownPoses)) if (at.has(+k)) keptPoses[at.get(+k)!] = v
      add.forEach((a, j) => {
        kept[keep.length + j] = { type: a.type, radius: radiusOf(a.type), height: heightOf(a.type) }
        keptPoses[keep.length + j] = a.pose ? posture(a.type, heightOf(a.type), a.pose) : null
      })
      // as Generate drew it: a new root, so the undo history (and any sight check) starts afresh
      setDrawn({ ...drawn, population: next, root: next })
      setEdits({ ...NO_EDITS, of: next, people: kept, poses: keptPoses })
      staged.current = next
      return add.map((_, j) => keep.length + j)
    },
    setSight: (check) => {
      const on = staged.current ?? root
      sightStatus.current = { ...sightStatus.current, ready: false, walked: false, watched: false }
      setSightOf(check && on ? { ...check, root: on } : null)
    },
    updateSight: (change) => {
      sightStatus.current = { ...sightStatus.current, ready: false, walked: false, watched: false }
      setSightOf((s) => (s ? { ...s, ...change } : s))
    },
    playWalk: () => {
      const n = ++walkPlays.current
      setWalkPlay(n)
      return n
    },
    revise: (id, phase = 'apply') => {
      sightStatus.current = { ...sightStatus.current, ready: false, watched: false }
      setRevision(id && planId ? { of: planId, id, phase } : null)
    },
    frame: (box) =>
      new Promise<void>((done) => {
        glided.current?.()
        glided.current = done
        setTool('select')
        setFrameTo((f) => ({ key: (f?.key ?? 0) + 1, box }))
        setTimeout(done, GLIDE_WAIT + 600)
      }),
    briefPose: async (i) => {
      const p = readBrief(instructions).people[i]
      const type = types[i]
      if (!p || !type || !population) return
      const { posture } = await import('./mannequin/poses')
      const pose = p.aid ? null : posture(type, heights[i] ?? heightOf(type), p.pose)
      setEdits((e) => (e.of === population ? { ...e, poses: { ...e.poses, [i]: pose } } : e))
    },
  }
  const demoRef = useRef(demoApp)
  useEffect(() => {
    demoRef.current = demoApp
  })
  const getDemoApp = useCallback(() => demoRef.current, [])
  // the demo's plan made ready ahead (demo/preload.ts): once the plan opened with has its layers (so the two
  // don't queue at the server together), and again as the demo starts (nothing kept is fetched twice), then
  // the hospital ward's (only once the demo is opened: ~28 s of the server's time cold, ADR 0130)
  const firstLoaded = data !== null
  useEffect(() => {
    if (meta && firstLoaded) preloadDemo(meta, plans, meta.body_radius)
  }, [meta, plans, firstLoaded])
  const toggleDemo = () => {
    if (!demoOn && meta) preloadDemo(meta, plans, meta.body_radius, true)
    setDemoOn(!demoOn)
  }

  // the Syntax analysis (heatmap and its lines) shows in the Syntax step only; Parse and Populate show the
  // bare plan (Generate still samples every layer, ADR 0045, 0076)
  const showSyntax = stage === 'syntax'
  const planEntry = plans.find((p) => p.id === planId)
  const fileType = planEntry?.file.split('.').pop()?.toUpperCase()

  return (
    <div
      className={`app${sideCollapsed ? ' side-collapsed' : ''}`}
      style={personColour ? ({ '--person': personColour } as CSSProperties) : undefined}
    >
      <Sidebar collapsed={sideCollapsed} onCollapse={setSideCollapsed} />
      <div className="workspace">
        <TopBar
          steps={steps}
          stage={stage}
          onStage={setStage}
          onAddStep={nextStep ? addStep : null}
          nextStep={nextStep ?? null}
          done={{
            parse: level !== undefined,
            syntax: data !== null,
            populate: population !== null,
            render: renders.entries.some((e) => e?.phase === 'done'),
            sense: reports !== null && !reports.stale,
          }}
          onGetCode={Object.keys(overrides).length ? copyYaml : null}
          onDemo={toggleDemo}
          demoOn={demoOn}
        />
        <div className="split">
          <section className="canvas-pane">
            {/* the plan's file (a menu of the plans), its type, and the zoom */}
            <div className="canvas-bar">
              <div className="file">
                <select
                  className="file-select"
                  value={planId ?? ''}
                  onChange={(e) => choosePlan(e.target.value)}
                  aria-label="Plan"
                  title="Open another plan (smallest floor area first)"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {Math.round(p.area)} m²
                    </option>
                  ))}
                </select>
                {fileType && <span className="file-type mono">{fileType}</span>}
              </div>
              <div className="canvas-status">
                {busy && (
                  <span className="busy mono">
                    <i />
                    computing
                  </span>
                )}
              </div>
              <ZoomControls
                zoom={zoom}
                onZoom={(f) => setZoomStep((z) => ({ n: z.n + 1, f }))}
                onFit={() => setFitKey((k) => k + 1)}
              />
            </div>
            <main className="canvas">
              {data && level && (
                <Viewport
                  key={`${data.grid.x0},${data.grid.y0},${data.grid.nx},${data.grid.ny},${data.grid.res}`}
                  grid={data.grid}
                  image={showSyntax ? image : null}
                  level={level}
                  entrances={data.entrances}
                  doorStatus={data.doorStatus}
                  walkable={drawing?.walkable}
                  furniture={drawnFurniture}
                  lines={showSyntax ? drawnLines : []}
                  population={population}
                  radii={radii}
                  types={types}
                  heights={heights}
                  poses={poses}
                  aids={aids}
                  renders={rendersShown && figureView === 'render' ? renders.images : undefined}
                  figurePx={isLargePlan(plans.find((p) => p.id === planId)?.area) ? LARGE_FIGURE_PX : undefined}
                  eyes={eyes}
                  viewColours={viewColours}
                  selected={selected}
                  overlaps={overlaps}
                  hidden={hidden}
                  onPick={pick}
                  onDelete={deletePeople}
                  paintable={paintFrom !== null}
                  onPaint={paintPose}
                  planId={planId}
                  onMove={moveByHand}
                  overlay={overlay}
                  fovPlan={stage === 'sense' && anyMannequin ? sightPlan : null}
                  fovFields={senseFields}
                  opacity={heatOpacity}
                  hover={hover}
                  onHover={hoverCell}
                  inset={CANVAS_INSET}
                  tool={tool}
                  onTool={setTool}
                  fitKey={fitKey}
                  glideKey={glideKey}
                  onGlided={onGlided}
                  zoomStep={zoomStep}
                  onZoom={setZoom}
                  marks={marks}
                  onPickPoint={stage === 'parse' ? pickElement : undefined}
                  onHoverPoint={stage === 'parse' ? hoverElement : undefined}
                  names={senseNames}
                  onHoverSeed={stage === 'sense' ? setSeedHover : undefined}
                  focus={focus}
                  walk={
                    stage === 'sense' && sight && sightPlan
                      ? {
                          plan: sightPlan,
                          result: walk.result,
                          stage: sight.stage,
                          radius: radii[sight.walker] ?? seedRadius,
                          watcher: sight.watcher,
                          play: walkPlay,
                          hurry: walkHurry,
                          current: walk.current,
                          onStatus: reportSight,
                        }
                      : undefined
                  }
                  revision={
                    revision && revised.changes ? { changes: revised.changes, phase: revision.phase } : undefined
                  }
                  frameTo={frameTo}
                />
              )}
              {!data && !error && <div className="loading mono">loading plan…</div>}

              {error && <div className="error hud">{error}</div>}
              {demoOn && <Demo app={getDemoApp} onClose={() => setDemoOn(false)} />}
            </main>
          </section>

          <aside className="side-panel" aria-label={STAGE_LABEL[stage]}>
            {stage === 'parse' ? (
              <>
                <PanelTabs tab={panelTab} onTab={setPanelTab} />
                <div className="panel-body">
                  {panelTab === 'results' ? (
                    data && plan ? (
                      <ResultsPanel
                        planName={plan.plan.name}
                        elements={elements}
                        selected={elementSel}
                        hovered={elementSel ? null : elementHover}
                        onSelect={setElementSel}
                        onHover={setElementHover}
                        onRename={renameRoom}
                        onCopied={flash}
                      />
                    ) : (
                      <p className="muted hint mono">parsing plan…</p>
                    )
                  ) : (
                    <ParseOptions profile={parseProfile} onProfile={setParseProfile} />
                  )}
                </div>
              </>
            ) : stage === 'syntax' ? (
              <SyntaxPanel
                meta={meta}
                data={data}
                busy={busy}
                hovering={hover !== null}
                inspected={inspected}
                roomName={roomName}
                overrides={overrides}
                shown={shown}
                influence={influenceOf}
                onSelect={(l) => setShown([l])}
                onToggle={(l) => setShown((s) => (s.includes(l) ? s.filter((x) => x !== l) : [...s, l]))}
                onInfluence={(l, w) => setInfluence((m) => ({ ...m, [l]: w }))}
                linesOn={linesOn}
                lineCount={countOf}
                onLines={(l, on) => setLinesOn((m) => ({ ...m, [l]: on }))}
                onLineCount={(l, n) => setLineCount((m) => ({ ...m, [l]: n }))}
                onParam={setParam}
              />
            ) : stage === 'render' ? (
              <>
                <div className="panel-tabs">
                  <span className="panel-tab on">Render</span>
                </div>
                <div className="panel-body">
                  <RenderPanel
                    renders={renders}
                    types={types}
                    nameOf={(i) => participantName(types, i)}
                    style={renderStyle}
                    onStyle={setRenderStyle}
                    notes={notes}
                    onNote={setNote}
                    view={figureView}
                    onView={setFigureView}
                  />
                </div>
              </>
            ) : stage === 'sense' ? (
              <>
                <div className="panel-tabs">
                  <span className="panel-tab on">Reports</span>
                </div>
                <div className="panel-body">
                  {!anyMannequin ? (
                    <p className="muted hint">
                      Generate seeds with a perceptant type in Populate: each reports what it sees from where it stands.
                    </p>
                  ) : reports && plan ? (
                    <ReportsPanel
                      planName={plan.plan.name}
                      reports={reports}
                      colours={viewColours}
                      nameOf={(id) => participantName(types, id)}
                      typeOf={(id) => typeLabel(types[id])}
                      selected={selected}
                      hovered={seedHover}
                      onHover={setSeedHover}
                      onSelect={(id) => pick(id === null ? [] : [id], false)}
                      onCopied={flash}
                    />
                  ) : (
                    <p className="muted hint mono">sensing…</p>
                  )}
                </div>
                {/* how the participants are drawn, anchored under the reports as Syntax's Cell inspector is
                    (ADR 0102, 0105) */}
                <div className="panel-foot">
                  <DisplayCard overlay={overlay} onOverlay={setOverlay} />
                </div>
              </>
            ) : (
              <>
                <PanelTabs
                  tab={populateTab}
                  onTab={setPopulateTab}
                  tabs={['config', 'results', 'weights']}
                  aside={roll && <span className="panel-aside mono">{`roll ${roll.step}/${roll.of}`}</span>}
                />
                <div className="panel-body">
                  {/* Configuration: what Populate is told (the instructions, not read yet) and how seeds are placed by
                      hand; Results: the participants over the Seed list in the panel's foot (ADR 0094, 0096, 0112); how they are drawn
                      is Sense's (ADR 0105); Weights: the selected mannequin's weights on a spider chart (ADR 0111) */}
                  {populateTab === 'weights' ? (
                    <WeightsPanel
                      axes={weightAxes}
                      name={
                        weightSeed === null
                          ? null
                          : types[weightSeed]
                            ? participantName(types, weightSeed)
                            : typeLabel(null)
                      }
                      colour={weightSeed !== null ? (viewColours.get(weightSeed) ?? null) : null}
                      weights={weights}
                      onWeights={setWeights}
                    />
                  ) : populateTab === 'config' ? (
                    <>
                      <PopulateInstructions
                        value={instructions}
                        onChange={setInstructions}
                        busy={populating}
                        onGenerate={autoPopulate}
                      />
                      {/* either way of populating: the brief, or the manual options (ADR 0116) */}
                      <div className="populate-or" role="separator">
                        - OR -
                      </div>
                      {data && (
                        <PopulateBar
                          busy={populating}
                          rolling={roll !== null}
                          rolls={ROLLS}
                          placed={population ? population.placements.length : null}
                          mix={mix}
                          stale={population !== null && drawn?.mix !== mixKey}
                          onEditLayers={() => setStage('syntax')}
                          onPopulate={populate}
                          onRoll={rollDice}
                        />
                      )}
                    </>
                  ) : (
                    <>
                      {data && (
                        <Hud title="Perceptant type" className="population-card">
                          <UserType value={typeValue} selected={sel.length} onChange={chooseType} />
                          {mannequin && (
                            <Suspense fallback={<div className="mannequin-canvas" />}>
                              <MannequinView
                                type={mannequin}
                                height={mannequinHeight ?? heightOf(mannequin)}
                                pose={mannequinPose}
                                onPose={choosePose}
                                history={undoRedo}
                                vision={meta?.vision ?? null}
                                viewColour={shownSeed !== null ? (viewColours.get(shownSeed) ?? null) : null}
                              />
                            </Suspense>
                          )}
                          {/* the viewer's place, large in this panel (ADR 0076), until a participant is selected */}
                          {!mannequin && (
                            <div className="mannequin">
                              <div className="mannequin-canvas mannequin-empty">
                                <p className="muted hint">
                                  {types.some((t) => t !== null)
                                    ? 'Select a perceptant on the plan or in the Seed list to pose them here'
                                    : 'Generate seeds with a perceptant type to pose them here'}
                                </p>
                              </div>
                            </div>
                          )}
                          {forParticipants && (
                            <MobilityAid value={aidValue} selected={sel.length} onChange={chooseAid} />
                          )}
                          {forParticipants && heightValue !== null && (
                            <BodyHeight height={heightValue} onHeight={chooseHeight} />
                          )}
                          {forParticipants && (
                            <ShoulderWidth
                              radius={widthValue}
                              onRadius={chooseWidth}
                              onPreview={sel.length ? setSelPreview : undefined}
                              locked={aidValue === true ? 'mobility aid' : undefined}
                            />
                          )}
                          {population && (
                            <PopulationStats population={population} aids={aids} overlaps={overlaps.size} />
                          )}
                        </Hud>
                      )}
                    </>
                  )}
                </div>
                {/* Results: the Seed list anchored at the panel's foot, as Syntax's Cell inspector is (ADR 0102,
                    0112), its rows scrolling on their own, under Participant type; drawn collapsed, opened by
                    its head (ADR 0112) */}
                {populateTab === 'results' && (
                  <div className="panel-foot">
                    <Hud title="Seed list" className="seed-list-card" defaultOpen={false}>
                      {population ? (
                        <SeedList
                          population={population}
                          types={types}
                          aids={aids}
                          selected={selected}
                          hidden={hidden}
                          onRow={pickRow}
                          onVisible={setVisible}
                          onDelete={deletePeople}
                        />
                      ) : (
                        <p className="muted hint mono">Generate in Configuration to place seeds</p>
                      )}
                    </Hud>
                  </div>
                )}
              </>
            )}
          </aside>
        </div>
      </div>
      {toast && <div className="toast mono">{toast}</div>}
    </div>
  )
}

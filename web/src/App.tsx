import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  api,
  type LayerData,
  type Meta,
  type Placement,
  type PlanEntry,
  type PlanResponse,
  type Polyline,
  type Population,
} from './api'
import { combineLayers, gradientCss, rasterToDataURL, stackOpacity } from './colormap'
import { contains, type Inset } from './geometry'
import { dealHue, hueColour, materialIdPalette } from './materialIds'
import { elementAt, KIND_COLOUR, KIND_LABEL, parsePlan } from './parsed'
import { Hud } from './components/Hud'
import { Inspector } from './components/Inspector'
import { LayerPanel } from './components/LayerPanel'
import type { OverlayOptions } from './components/PlanOverlay'
import { PopulateBar } from './components/PopulateBar'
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
import { Viewport, type Cell, type Mark } from './components/Viewport'
import { HistoryIcon, MeasureIcon } from './components/icons'
import type { Posture } from './mannequin/posture'
import { clearSpot, fitsFor, movedTo } from './move'
import { AID_RADIUS, heightOf, overlapping, radiusOf, type UserTypeId } from './userTypes'

// the Participant type card's mannequin viewer (ADR 0053), three.js loaded with it
const MannequinView = lazy(() => import('./components/MannequinView'))

type Overrides = Record<string, Record<string, number>>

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

// the mannequin viewer's undo history (ADR 0061): each step a drag on the mannequin (or a reset pose), for
// the seeds it posed, with their postures before and the one it gave them; kept for one arrangement
interface PoseStep {
  ids: number[]
  before: (Posture | null)[]
  after: Posture | null
}
interface PoseLog {
  of: Population | null
  undo: PoseStep[]
  redo: PoseStep[]
}
const POSE_HISTORY = 50 // steps kept to undo

const RES = 0.0254 // m (1"), fixed grid for all layer tuning and Populate (ADR 0017)
// dice: arrangements played in a row, and the pause before each: a steady quick flip that eases out over
// the last few (about 2 s in all)
const ROLLS = 15
const rollDelay = (i: number) => 60 + 280 * (i / (ROLLS - 1)) ** 3 // ms
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
// screen px kept clear round the fitted plan
const CANVAS_INSET: Inset = { l: 32, r: 32, t: 32, b: 32 }
// the canvas bar's − / + zoom by this much (ADR 0076)
const ZOOM_STEP = 1.25
// Display chips and their tooltips; all but labels are dealt a new colour each time they are switched on
const CHIPS = ['labels', 'windows', 'doors', 'entrance', 'walkable'] as const
const CHIP_FEATURE = { windows: 'window', doors: 'door', entrance: 'entrance', walkable: 'walkable' } as const
const CHIP_TITLE: Record<(typeof CHIPS)[number], string | undefined> = {
  labels: undefined,
  windows: 'Show windows',
  doors: 'Show doors',
  entrance: 'Show the entrance arrow',
  walkable:
    'Fill the walkable floor the layers are computed on: rooms and the gaps of the doors that touch them, minus walls. Gaps, islands or missing rooms show where a plan is incomplete',
}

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
function overridesYaml(overrides: Overrides): string {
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
  const [overrides, setOverrides] = useState<Overrides>({})
  const [data, setData] = useState<LayerData | null>(null)
  const [busy, setBusy] = useState(false)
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
  // layers whose lines are drawn (each layer's expanded panel, ADR 0052), how many when the number is the
  // viewer's (Path Activity's trips), and the lines last fetched for each
  const [linesOn, setLinesOn] = useState<Record<string, boolean>>({})
  const [lineCount, setLineCount] = useState<Record<string, number>>({})
  const [lines, setLines] = useState<Record<string, Polyline[]>>({})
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
  // what a press on the plan does (the seed toolbar and the canvas bar's ruler, ADR 0078); Fit bumps fitKey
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
    debug: false,
    palette: materialIdPalette(),
    fov: false,
    circles: true,
  }))
  // the app shell (ADR 0076): the sidebar collapsed or not; the pipeline's steps, the one shown, and the
  // Parse step's panel tab; the plan's zoom (1 = fitted) and the canvas bar's last − / +
  const [sideCollapsed, setSideCollapsed] = useState(false)
  const [steps, setSteps] = useState<Stage[]>(['parse'])
  const [stage, setStage] = useState<Stage>('parse')
  const [panelTab, setPanelTab] = useState<'config' | 'results'>('results')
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
    settings: string
    /** The layers' influences it was drawn with (`mixKey`). */
    mix: string
    seed: number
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
  const [poseLog, setPoseLog] = useState<PoseLog>({ of: null, undo: [], redo: [] })
  // shoulder width being dragged for the selected people only (the others keep theirs)
  const [selPreview, setSelPreview] = useState<number | null>(null)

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
  const sentParams = useMemo<Overrides>(
    () =>
      defaultAidFrom === null
        ? overrides
        : { ...overrides, path_activity: { ...overrides.path_activity, sideways: 0 } },
    [overrides, defaultAidFrom],
  )
  const request = useMemo(
    () => (planId ? { plan_id: planId, res: RES, body_radius: radius, layer_params: sentParams } : null),
    [planId, radius, sentParams],
  )
  useEffect(() => {
    if (!meta || !request) return
    const ctrl = new AbortController()
    const t = setTimeout(() => {
      setBusy(true)
      api
        .layers(request, ctrl.signal)
        .then((d) => {
          setData(d)
          setError(null)
        })
        .catch((e) => {
          if (e.name !== 'AbortError') setError(e.message)
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setBusy(false)
        })
    }, 250)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [request, meta])

  // each drawn layer's lines, refetched when the plan, body, parameters or number change
  useEffect(() => {
    if (!request) return
    const on = Object.keys(linesOn).filter((l) => linesOn[l])
    const ctrl = new AbortController()
    const t = setTimeout(() => {
      for (const layer of on) {
        api
          .lines({ ...request, layer, count: countOf(layer), seed: 0 }, ctrl.signal)
          .then((ls) => setLines((m) => ({ ...m, [layer]: ls })))
          .catch((e) => {
            if (e.name !== 'AbortError') setError(e.message)
          })
      }
    }, 250)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [request, linesOn, countOf])
  const drawnLines = Object.keys(linesOn)
    .filter((l) => linesOn[l] && lines[l])
    .map((l) => ({ layer: l, lines: lines[l] }))

  const image = useMemo(() => {
    if (!data) return null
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
  }, [data, shown, influenceOf])
  // the visible layers drawn as sheets of their influence's opacity (ADR 0045)
  const heatOpacity = stackOpacity(shown.map(influenceOf))

  // --- the drawn arrangement and its edits ------------------------------------
  // placements belong to the layer parameters they were drawn with: hide them once those change. The
  // Participant type card with none selected (type, width, aid) is for the next Generate and leaves them as
  // they are (ADR 0066)
  const settings = JSON.stringify(overrides)
  const population = drawn && drawn.settings === settings ? drawn.population : null
  const edits = population && editsOf.of === population ? editsOf : { ...NO_EDITS, of: population }
  const { people, poses: ownPoses, selected, hidden } = edits
  // Multi-select belongs to the seed toolbar, which goes with the selection: none left, back to Select
  // (adjusted while rendering, as React suggests for state that follows other state)
  if (tool === 'multi' && !selected.size) setTool('select')
  const edit = (change: Partial<Edits>) => setEdits({ ...edits, ...change })
  // posing's undo history belongs to the arrangement, as its edits do (a new one, or a delete, clears it)
  const log = poseLog.of === population ? poseLog : { of: population, undo: [], redo: [] }
  const posing = useRef(false) // a drag on the mannequin goes on: its postures update its undo step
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
  // Display > FOV needs a mannequin: a shown seed with a participant type (ADR 0066)
  const anyMannequin = types.some((t, i) => t !== null && !hidden.has(i))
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

  // the plan's first level, its rooms renamed in Results
  const planLevel = plan?.plan.levels[0]
  const level = useMemo(
    () =>
      planLevel && Object.keys(roomNames).length
        ? { ...planLevel, spaces: planLevel.spaces.map((s) => ({ ...s, name: roomNames[s.id] ?? s.name })) }
        : planLevel,
    [planLevel, roomNames],
  )
  const roomName =
    inspected && level ? (level.spaces.find((s) => contains(s.geometry, inspected.x, inspected.y))?.name ?? null) : null

  // people's colour: the debug palette's, else the one Populate dealt (index.css --person)
  const personHue = overlay.hues?.person
  const personColour = overlay.debug
    ? overlay.palette?.person
    : personHue !== undefined
      ? hueColour(personHue)
      : undefined
  const dealPersonHue = () => setOverlay((o) => ({ ...o, hues: { ...o.hues, person: dealHue('person', o.hues) } }))
  const toggleChip = (k: (typeof CHIPS)[number], on: boolean) =>
    setOverlay((o) => ({
      ...o,
      [k]: on,
      hues: k !== 'labels' && on ? { ...o.hues, [CHIP_FEATURE[k]]: dealHue(CHIP_FEATURE[k], o.hues) } : o.hues,
    }))

  // --- Parse results (ADR 0076) ----------------------------------------------
  const elements = useMemo(
    () => (plan && data ? parsePlan(plan, data.entrances, data.doorStatus, roomNames) : []),
    [plan, data, roomNames],
  )
  // the selected result labelled, the hovered one tinted, each in its kind's colour (ADR 0080)
  const marks: Mark[] =
    stage !== 'parse'
      ? []
      : [elementHover, elementSel].flatMap((k, i) => {
          const e = k && k !== (i === 0 ? elementSel : null) ? elements.find((x) => x.key === k) : null
          if (!e || !e.geometry.length) return []
          return [
            {
              key: e.key,
              geometry: e.geometry,
              box: e.box,
              colour: KIND_COLOUR[e.kind],
              label: k === elementSel ? KIND_LABEL[e.kind] : undefined,
            },
          ]
        })
  const pickElement = (x: number, y: number, px: number) => {
    const e = elementAt(elements, x, y, 6 * px)
    setElementSel(e?.key ?? null)
    if (e) setPanelTab('results')
  }
  const renameRoom = (id: string, name: string) => setRoomNames((m) => ({ ...m, [id]: name }))
  // a step shown; the view stays as it is (each step draws the plain plan, ADR 0076)
  const goTo = (s: Stage) => setStage(s)
  // the next step of the pipeline, shown once added
  const nextStep = PIPELINE[steps.length]
  const addStep = () => {
    setSteps(PIPELINE.slice(0, steps.length + 1))
    goTo(nextStep)
  }

  // --- actions ---------------------------------------------------------------
  // plan: a click or a drag box (add = Shift / Ctrl / Cmd held; a single person then toggles)
  const pick = (ids: number[], add: boolean) => {
    if (!population) return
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
    setEdits((cur) => {
      const e = cur.of === population ? cur : { ...NO_EDITS, of: population }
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
  // edits and pose history stay
  const moveSeeds = (moved: Map<number, Placement>) => {
    if (!population) return
    const of = population
    const valueAt = (x: number, y: number) => {
      if (!data) return 0
      const g = data.grid
      const ix = Math.floor((x - g.x0) / g.res),
        iy = Math.floor((y - g.y0) / g.res)
      let sum = 0,
        weight = 0
      for (const l of layerNames) {
        const a = data.layers[l]
        if (!a) continue
        sum += influenceOf(l) * a[iy * g.nx + ix]
        weight += influenceOf(l)
      }
      return weight ? sum / weight : 1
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
    setPoseLog((l) => (l.of === of ? { ...l, of: next } : l))
    setDrawn((d) => (d && d.population === of ? { ...d, population: next } : d))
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
      masks = new Map(await Promise.all(sizes.map(async (s) => [s, await fitsFor(planId, RES, s)] as const)))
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
    const next = { ...people }
    for (const i of selected) next[i] = keepHeight ? { ...keptHeight(i), ...f(i) } : f(i)
    edit({ people: next })
    void fitSeeds([...selected], (i) => next[i].radius)
  }
  // the radius a person returns to when their mobility aid is unchecked
  const aidFromOf = (i: number) => people[i]?.aidFrom ?? defaultAidFrom ?? radii[i]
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
  // participant (the viewer shows one of them); null: the default posture (`done`: the drag or reset that set
  // it has ended). Each drag is one undo step: its first posture opens the step, the later ones update it
  const choosePose = (pose: Posture | null, done: boolean) => {
    const next = { ...ownPoses }
    for (const i of typedSel) next[i] = pose
    edit({ poses: next })
    const open = posing.current && log.undo.length > 0
    const undo = open
      ? [...log.undo.slice(0, -1), { ...log.undo[log.undo.length - 1], after: pose }]
      : [...log.undo, { ids: typedSel, before: typedSel.map((i) => ownPoses[i] ?? null), after: pose }]
    setPoseLog({ of: population, undo: undo.slice(-POSE_HISTORY), redo: open ? log.redo : [] })
    posing.current = !done
  }
  // a step's seeds put back in their postures before it (undo) or after it (redo)
  const stepPose = (from: 'undo' | 'redo') => {
    const step = log[from][log[from].length - 1]
    if (!step) return
    const next = { ...ownPoses }
    step.ids.forEach((i, k) => (next[i] = from === 'undo' ? step.before[k] : step.after))
    edit({ poses: next })
    setPoseLog(
      from === 'undo'
        ? { of: population, undo: log.undo.slice(0, -1), redo: [...log.redo, step] }
        : { of: population, undo: [...log.undo, step], redo: log.redo.slice(0, -1) },
    )
    posing.current = false
  }
  const poseHistory = {
    undo: log.undo.length ? () => stepPose('undo') : null,
    redo: log.redo.length ? () => stepPose('redo') : null,
  }
  // mobility aid (ADR 0043): for the selected people (redrawn at the aid's width where they stand), or
  // for the next Generate's (ADR 0066)
  const chooseAid = (on: boolean) => {
    if (selected.size) {
      customise((i) =>
        on === aids[i]
          ? (people[i] ?? { type: types[i], radius: radii[i], ...(aids[i] ? { aidFrom: aidFromOf(i) } : {}) })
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
    const next = { ...people }
    for (const i of selected)
      next[i] = {
        ...(people[i] ?? { type: types[i], radius: radii[i], ...(aids[i] ? { aidFrom: aidFromOf(i) } : {}) }),
        height: h,
      }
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
  const draw = (count: number, tolerance: number, s: number) => {
    if (!planId) return Promise.reject(new Error('No plan loaded'))
    return api.populate({
      plan_id: planId,
      layer: layerNames[0],
      blend: layerNames.slice(1),
      influence: Object.fromEntries(layerNames.map((l) => [l, influenceOf(l)])),
      res: RES,
      body_radius: radius,
      count,
      seed: s,
      tolerance,
      layer_params: sentParams,
    })
  }
  const populate = (count: number, tolerance: number) => {
    if (!layerNames.length) return
    setPopulating(true)
    draw(count, tolerance, seed)
      .then((r) => {
        setDrawn({
          population: r,
          settings,
          mix: mixKey,
          seed,
          type: defaultType,
          aidFrom: defaultAidFrom,
          height: defaultHeight,
        })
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
        setDrawn({
          population: r,
          settings,
          mix: mixKey,
          seed: seed + i,
          type: defaultType,
          aidFrom: defaultAidFrom,
          height: defaultHeight,
        })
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
  const flash = (m: string) => {
    setToast(m)
    setTimeout(() => setToast(null), 2200)
  }
  const copyYaml = async () => {
    try {
      await navigator.clipboard.writeText(overridesYaml(overrides))
      flash('Changed parameters copied as YAML')
    } catch {
      flash('Clipboard unavailable')
    }
  }

  // the Syntax analysis (heatmap and its lines) shows in the Syntax step only; Parse and Populate show the
  // bare plan (Generate still samples every layer, ADR 0045, 0076)
  const showSyntax = stage === 'syntax'
  const planEntry = plans.find((p) => p.id === planId)
  const fileType = planEntry?.file.split('.').pop()?.toUpperCase()
  // Display chips, in the Populate panel (Parse shows its findings in Results instead; debug view has no
  // control, ADR 0076)
  const displayChips = (
    <div className="chips">
      {CHIPS.map((k) => (
        <label
          key={k}
          className={`chip${overlay[k] ? ' on' : ''}`}
          title={CHIP_TITLE[k] && `${CHIP_TITLE[k]} (a new colour each time)`}
        >
          <input type="checkbox" checked={overlay[k]} onChange={(e) => toggleChip(k, e.target.checked)} />
          {k}
        </label>
      ))}
      <label
        className={`chip${overlay.circles ? ' on' : ''}`}
        title="Each seed's body circle at true size, dashed: the clearance Generate and Move keep from walls and other seeds. Off, it shows only on hover, selection and overlaps"
      >
        <input
          type="checkbox"
          checked={overlay.circles}
          onChange={(e) => {
            const on = e.target.checked
            setOverlay((o) => ({ ...o, circles: on }))
          }}
        />
        circles
      </label>
    </div>
  )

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
          onStage={goTo}
          onAddStep={nextStep ? addStep : null}
          nextStep={nextStep ?? null}
          done={{ parse: level !== undefined, syntax: data !== null, populate: population !== null }}
          onGetCode={Object.keys(overrides).length ? copyYaml : null}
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
                  title="Open another plan"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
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
              <div className="zoom-ctl">
                <button
                  className={`flat-icon ruler${tool === 'measure' ? ' on' : ''}`}
                  aria-pressed={tool === 'measure'}
                  aria-label="Measure"
                  title="Measure: click two points for the dimension between them, or drag from one to the other; it snaps to the walls' outline, corners first. Esc clears it (R)"
                  onClick={() => setTool(tool === 'measure' ? 'select' : 'measure')}
                >
                  <MeasureIcon />
                </button>
                <span className="zoom-sep" aria-hidden />
                <button
                  className="flat-icon"
                  aria-label="Zoom out"
                  title="Zoom out"
                  onClick={() => setZoomStep((z) => ({ n: z.n + 1, f: ZOOM_STEP }))}
                >
                  −
                </button>
                <button
                  className="zoom-pct mono"
                  onClick={() => setFitKey((k) => k + 1)}
                  title="Zoom, 100% = the plan fitted to the canvas (click to fit, Shift + 1)"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  className="flat-icon"
                  aria-label="Zoom in"
                  title="Zoom in"
                  onClick={() => setZoomStep((z) => ({ n: z.n + 1, f: 1 / ZOOM_STEP }))}
                >
                  +
                </button>
              </div>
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
                  walkable={plan?.walkable}
                  furniture={stage === 'parse' ? plan?.furniture : undefined}
                  lines={showSyntax ? drawnLines : []}
                  population={population}
                  radii={radii}
                  types={types}
                  heights={heights}
                  poses={poses}
                  aids={aids}
                  selected={selected}
                  overlaps={overlaps}
                  hidden={hidden}
                  onPick={pick}
                  onDelete={deletePeople}
                  planId={planId}
                  onMove={moveSeeds}
                  overlay={overlay}
                  fovPlan={overlay.fov && anyMannequin ? planId : null}
                  opacity={heatOpacity}
                  hover={hover}
                  onHover={hoverCell}
                  inset={CANVAS_INSET}
                  tool={tool}
                  onTool={setTool}
                  fitKey={fitKey}
                  zoomStep={zoomStep}
                  onZoom={setZoom}
                  marks={marks}
                  onPickPoint={stage === 'parse' ? pickElement : undefined}
                />
              )}
              {!data && !error && <div className="loading mono">loading plan…</div>}

              {error && <div className="error hud">{error}</div>}
            </main>
          </section>

          <aside className="side-panel" aria-label={STAGE_LABEL[stage]}>
            {stage === 'parse' ? (
              <>
                <div className="panel-tabs" role="tablist">
                  {(
                    [
                      ['config', 'Configuration'],
                      ['results', 'Results'],
                    ] as const
                  ).map(([t, label]) => (
                    <button
                      key={t}
                      role="tab"
                      aria-selected={panelTab === t}
                      className={`panel-tab${panelTab === t ? ' on' : ''}`}
                      onClick={() => setPanelTab(t)}
                    >
                      {label}
                    </button>
                  ))}
                  <button className="panel-history" disabled title="History of runs (coming later)">
                    <HistoryIcon />
                    History
                  </button>
                </div>
                <div className="panel-body">
                  {panelTab === 'results' ? (
                    data && plan ? (
                      <ResultsPanel
                        planName={plan.plan.name}
                        elements={elements}
                        selected={elementSel}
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
              <>
                <div className="panel-tabs">
                  <span className="panel-tab on">Configuration</span>
                </div>
                <div className="panel-body">
                  <Hud
                    title="Heatmap layers"
                    aside={
                      busy ? (
                        <span className="busy">
                          <i />
                          computing
                        </span>
                      ) : null
                    }
                    className="heatmap"
                  >
                    {meta && data ? (
                      <LayerPanel
                        layers={meta.layers}
                        params={data.layerParams}
                        overrides={overrides}
                        stats={data.stats}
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
                    ) : (
                      <p className="muted hint mono">waiting for field…</p>
                    )}
                  </Hud>
                  {/* the heatmap's scale under the layers it reads, and what it means */}
                  <div className="scale">
                    <div
                      className="legend"
                      title="Generate: chance of a spot = max(value, 0.05) ^ tolerance, so black is rare but never impossible"
                    >
                      <span className="mono">0.0</span>
                      <div className="ramp" style={{ backgroundImage: gradientCss }} />
                      <span className="mono">1.0</span>
                    </div>
                    <p className="scale-note">
                      How likely a figure is to stand in each spot: 0.0 (black) least likely, 1.0 (white) most. Generate
                      places seeds by every layer's value, weighted by its influence.
                    </p>
                  </div>
                  {/* the cell under the cursor, live; the last one read stays while the cursor is off the plan */}
                  <Hud title="Cell inspector" className={`inspect${hover ? '' : ' idle'}`}>
                    {inspected && data ? (
                      <Inspector
                        cell={inspected}
                        layers={meta?.layers ?? []}
                        data={data}
                        shown={shown}
                        influence={influenceOf}
                        roomName={roomName}
                      />
                    ) : (
                      <p className="muted hint mono">hover the plan to read a cell</p>
                    )}
                  </Hud>
                </div>
              </>
            ) : (
              <>
                <div className="panel-tabs">
                  <span className="panel-tab on">Participants</span>
                  {roll && <span className="panel-aside mono">{`roll ${roll.step}/${roll.of}`}</span>}
                </div>
                <div className="panel-body">
                  {data && (
                    <PopulateBar
                      busy={populating}
                      rolling={roll !== null}
                      rolls={ROLLS}
                      placed={population ? population.placements.length : null}
                      mix={mix}
                      stale={population !== null && drawn?.mix !== mixKey}
                      onEditLayers={() => goTo('syntax')}
                      onPopulate={populate}
                      onRoll={rollDice}
                    />
                  )}
                  {data && (
                    <Hud title="Participant type" className="population-card">
                      <UserType value={typeValue} selected={sel.length} onChange={chooseType} />
                      {mannequin && (
                        <Suspense fallback={<div className="mannequin-canvas" />}>
                          <MannequinView
                            type={mannequin}
                            height={mannequinHeight ?? heightOf(mannequin)}
                            pose={mannequinPose}
                            onPose={choosePose}
                            history={poseHistory}
                          />
                        </Suspense>
                      )}
                      {/* the viewer's place, large in this panel (ADR 0076), until a participant is selected */}
                      {!mannequin && (
                        <div className="mannequin">
                          <div className="mannequin-canvas mannequin-empty">
                            <p className="muted hint">
                              {types.some((t) => t !== null)
                                ? 'Select a participant on the plan or in the Seed list to pose them here'
                                : 'Generate seeds with a participant type to pose them here'}
                            </p>
                          </div>
                        </div>
                      )}
                      {forParticipants && <MobilityAid value={aidValue} selected={sel.length} onChange={chooseAid} />}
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
                      {population && <PopulationStats population={population} aids={aids} overlaps={overlaps.size} />}
                    </Hud>
                  )}
                  <Hud title="Seed list" className="seed-list-card">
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
                      <p className="muted hint mono">Generate to place seeds</p>
                    )}
                  </Hud>
                  <Hud title="Display" className="display">
                    {/* each mannequin's field of view (ADR 0076: a Populate option, not a Parse chip) */}
                    <label
                      className={`option-card${overlay.fov && anyMannequin ? ' on' : ''}${anyMannequin ? '' : ' disabled'}`}
                      title="Each mannequin's field of view, from its eyes along its gaze, stopped by walls and the plan's outline, each in its own colour (new colours each time): faint where one eye sees (100° each side), stronger where both do (60°), and the line of sight"
                    >
                      <input
                        type="checkbox"
                        checked={overlay.fov && anyMannequin}
                        disabled={!anyMannequin}
                        onChange={(e) => {
                          const on = e.target.checked
                          setOverlay((o) => ({
                            ...o,
                            fov: on,
                            hues: on ? { ...o.hues, fov: dealHue('fov', o.hues) } : o.hues,
                          }))
                        }}
                      />
                      <span className="option-body">
                        <span className="option-name">Field of view</span>
                        <span className="option-text">
                          {anyMannequin
                            ? 'What each mannequin sees from its eyes, stopped by walls.'
                            : 'Needs a mannequin on the plan: generate seeds with a participant type.'}
                        </span>
                      </span>
                    </label>
                    {displayChips}
                  </Hud>
                </div>
              </>
            )}
          </aside>
        </div>
      </div>
      {toast && <div className="toast mono">{toast}</div>}
    </div>
  )
}

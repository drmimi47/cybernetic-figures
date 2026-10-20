import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { api, type LayerData, type Meta, type PlanEntry, type PlanResponse, type Population } from './api'
import { combineLayers, gradientCss, rasterToDataURL, stackOpacity } from './colormap'
import { contains, type Inset } from './geometry'
import { dealHue, hueColour, materialIdPalette } from './materialIds'
import { Hud } from './components/Hud'
import { Inspector } from './components/Inspector'
import { LayerPanel } from './components/LayerPanel'
import type { OverlayOptions } from './components/PlanOverlay'
import { PopulateBar } from './components/PopulateBar'
import { SeedList, type RowPick } from './components/SeedList'
import { MobilityAid, PopulationStats, UserType } from './components/SeedSettings'
import { ShoulderWidth } from './components/ShoulderWidth'
import { Tools, type Tool } from './components/Tools'
import { Viewport, type Cell } from './components/Viewport'
import { AID_RADIUS, overlapping, radiusOf, type UserTypeId } from './userTypes'

type Overrides = Record<string, Record<string, number>>

/** A person customised in the Seeds card (ADR 0036, 0037); `aidFrom` (set = uses a mobility aid,
 *  ADR 0043) is the radius they return to when the aid is unchecked. */
interface Person {
  type: UserTypeId | null
  radius: number
  aidFrom?: number
}

/** Edits to one drawn arrangement (ADR 0036, 0037, 0040): people customised one by one, the people
 *  selected (on the plan or in the Seed list; `anchor` = the last row clicked, for Shift ranges) and the
 *  people hidden from the plan. A new arrangement starts with none. */
interface Edits {
  of: Population | null
  people: Record<number, Person>
  selected: ReadonlySet<number>
  anchor: number | null
  hidden: ReadonlySet<number>
}
const NO_IDS: ReadonlySet<number> = new Set()
const NO_EDITS: Edits = { of: null, people: {}, selected: NO_IDS, anchor: null, hidden: NO_IDS }

const RES = 0.0254 // m (1"), fixed grid for all layer tuning and Populate (ADR 0017)
// dice: arrangements played in a row, and the pause before each: a steady quick flip that eases out over
// the last few (about 2 s in all)
const ROLLS = 15
const rollDelay = (i: number) => 60 + 280 * (i / (ROLLS - 1)) ** 3 // ms
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
// localStorage key: the plan shown last, so the next visit opens a different one
const LAST_PLAN = 'ke.lastPlan'
// screen px under the floating HUD (left / right card stacks; top and bottom: the two toolbars, ADR 0048):
// the fitted plan stays clear of them
const HUD_INSET: Inset = { l: 368, r: 328, t: 104, b: 104 }
// Display chips; doors, windows and the entrance are dealt a new colour each time they are switched on
const CHIPS = ['labels', 'windows', 'doors', 'entrance'] as const
const CHIP_FEATURE = { windows: 'window', doors: 'door', entrance: 'entrance' } as const

/** `s` with `i` added, or removed if it was in. */
function toggled(s: ReadonlySet<number>, i: number): Set<number> {
  const next = new Set(s)
  if (next.has(i)) next.delete(i)
  else next.add(i)
  return next
}

/** A random Swiss plan to open with, other than the one shown last when there is another (no Swiss
 *  plans: the first plan). */
function startPlan(plans: PlanEntry[]): string | null {
  let last: string | null = null
  try {
    last = localStorage.getItem(LAST_PLAN)
  } catch {
    // storage unavailable (private window, blocked site data): any Swiss plan will do
  }
  const swiss = plans.filter((p) => p.group === 'swiss')
  const fresh = swiss.length > 1 ? swiss.filter((p) => p.id !== last) : swiss
  return fresh.length ? fresh[Math.floor(Math.random() * fresh.length)].id : (plans[0]?.id ?? null)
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
  // each layer's influence 0-1 (missing = 1): its weight in Generate's mean and its opacity (ADR 0045)
  const [influence, setInfluence] = useState<Record<string, number>>({})
  const influenceOf = (l: string) => influence[l] ?? 1
  const [hover, setHover] = useState<Cell | null>(null)
  // what a drag on the plan does (bottom toolbar); Fit bumps fitKey
  const [tool, setTool] = useState<Tool>('select')
  const [fitKey, setFitKey] = useState(0)
  const [overlay, setOverlay] = useState<OverlayOptions>({
    labels: false,
    doors: false,
    windows: false,
    entrance: false,
    debug: false,
  })
  // placements with the settings they were drawn with (layer params + body radius as JSON)
  const [drawn, setDrawn] = useState<{ population: Population; settings: string; seed: number } | null>(null)
  // body radius shown while the shoulder width changes: the people resize live, and keep that size
  // until they are redrawn for the new body
  const [previewRadius, setPreviewRadius] = useState<number | null>(null)
  // the shown people are being redrawn for a new shoulder width: keep them on screen meanwhile
  const [carrying, setCarrying] = useState(false)
  const [populating, setPopulating] = useState(false)
  const [seed, setSeed] = useState(0)
  // dice progress (arrangement i of n) while rolling
  const [roll, setRoll] = useState<{ step: number; of: number } | null>(null)
  // user type of the people placed, null = Unspecified: the shoulder width alone (ADR 0037)
  const [defaultType, setDefaultType] = useState<UserTypeId | null>(null)
  // everyone placed uses a mobility aid: the body radius to return to when it is unchecked (null = no aid)
  const [defaultAidFrom, setDefaultAidFrom] = useState<number | null>(null)
  const [editsOf, setEdits] = useState<Edits>(NO_EDITS)
  // shoulder width being dragged for the selected people only (the others keep theirs)
  const [selPreview, setSelPreview] = useState<number | null>(null)

  // --- bootstrap -------------------------------------------------------------
  useEffect(() => {
    Promise.all([api.meta(), api.plans()])
      .then(([m, p]) => {
        setMeta(m)
        setPlans(p)
        setShown(m.layers.map((l) => l.name)) // every layer visible on load
        const start = startPlan(p)
        if (start) setPlanId(start)
        else setError('No plans found (fixtures/)')
      })
      .catch((e) => setError(`Cannot reach the API (is \`uv run ke serve\` running?): ${e.message}`))
  }, [])

  useEffect(() => {
    if (!planId) return
    try {
      localStorage.setItem(LAST_PLAN, planId)
    } catch {
      // storage unavailable: the next visit may open this plan again
    }
    let live = true
    api
      .plan(planId)
      .then((p) => {
        if (live) setPlan(p)
      })
      .catch((e) => setError(e.message))
    return () => {
      live = false
    }
  }, [planId])

  const choosePlan = (id: string) => {
    setPlan(null)
    setData(null)
    setHover(null)
    setDrawn(null)
    setPlanId(id)
  }
  const radius = bodyRadius ?? meta?.body_radius ?? 0.25

  // --- server layers (plan / grid / body radius / layer params) -------------
  const request = useMemo(
    () => (planId ? { plan_id: planId, res: RES, body_radius: radius, layer_params: overrides } : null),
    [planId, radius, overrides],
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

  const image = useMemo(() => {
    if (!data) return null
    const { nx, ny } = data.grid
    const vis = shown.filter((l) => data.layers[l])
    if (!vis.length) return null
    const combined = combineLayers(
      vis.map((l) => data.layers[l]),
      vis.map((l) => influence[l] ?? 1),
      data.domain,
      data.wallFill,
    )
    return rasterToDataURL(combined.values, combined.region, nx, ny)
  }, [data, shown, influence])
  // the visible layers drawn as sheets of their influence's opacity (ADR 0045)
  const heatOpacity = stackOpacity(shown.map(influenceOf))

  // --- the drawn arrangement and its edits ------------------------------------
  // placements belong to the parameters and body size they were drawn with: hide them once those change
  // (a new shoulder width redraws them instead, see changeRadius)
  const settingsFor = (r: number) => JSON.stringify([overrides, r])
  const settings = settingsFor(radius)
  const population = drawn && (drawn.settings === settings || carrying) ? drawn.population : null
  const edits = population && editsOf.of === population ? editsOf : { ...NO_EDITS, of: population }
  const { people, selected, hidden } = edits
  const edit = (change: Partial<Edits>) => setEdits({ ...edits, ...change })
  // per person: their own radius if customised, else the arrangement's (or a shoulder width being dragged)
  const radii = useMemo(
    () =>
      population
        ? population.placements.map((_, i) =>
            selPreview !== null && selected.has(i)
              ? selPreview
              : (people[i]?.radius ?? previewRadius ?? population.body_radius),
          )
        : [],
    [population, people, selected, selPreview, previewRadius],
  )
  const types = useMemo(
    () => (population ? population.placements.map((_, i) => (people[i] ? people[i].type : defaultType)) : []),
    [population, people, defaultType],
  )
  const aids = useMemo(
    () =>
      population
        ? population.placements.map((_, i) => (people[i] ? people[i].aidFrom !== undefined : defaultAidFrom !== null))
        : [],
    [population, people, defaultAidFrom],
  )
  // only customised people can overlap (Populate spaces everyone for the arrangement's body); hidden
  // people are left out
  const overlaps = useMemo(
    () => (population && Object.keys(people).length ? overlapping(population.placements, radii, hidden) : NO_IDS),
    [population, people, radii, hidden],
  )
  // what the Seeds card edits: the selected people, or (none selected) the arrangement / next Populate
  const sel = [...selected]
  const selTypes = sel.map((i) => types[i])
  const typeValue = !sel.length ? defaultType : selTypes.every((t) => t === selTypes[0]) ? selTypes[0] : 'mixed'
  const widthValue = sel.length ? radii[sel[0]] : radius
  const selAids = sel.map((i) => aids[i])
  const aidValue = !sel.length ? defaultAidFrom !== null : selAids.every((a) => a === selAids[0]) ? selAids[0] : 'mixed'

  const level = plan?.plan.levels[0]
  const roomName =
    hover && level ? (level.spaces.find((s) => contains(s.geometry, hover.x, hover.y))?.name ?? null) : null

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
  // each switch-on deals a new set of material-ID colours
  const toggleDebug = (on: boolean) =>
    setOverlay((o) => ({ ...o, debug: on, palette: on ? materialIdPalette() : o.palette }))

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
  // Seed list: show / hide one seed on the plan
  const toggleVisible = (i: number) => {
    if (population) edit({ hidden: toggled(hidden, i) })
  }
  // delete people from the arrangement (a row's bin, or Delete with people selected); the others keep
  // their type, size, selection and visibility (renumbered). A shoulder-width redraw then places the
  // remaining count.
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
    setEdits({
      of: next,
      people: kept,
      selected: moved(selected),
      anchor: edits.anchor === null ? null : (at.get(edits.anchor) ?? null),
      hidden: moved(hidden),
    })
    setDrawn({ ...drawn, population: next })
  }
  const customise = (f: (i: number) => Person) => {
    if (!population || !selected.size) return
    const next = { ...people }
    for (const i of selected) next[i] = f(i)
    edit({ people: next })
  }
  // the radius a person returns to when their mobility aid is unchecked
  const aidFromOf = (i: number) => people[i]?.aidFrom ?? defaultAidFrom ?? radii[i]
  // user type: for the selected people (a type sets its width; Unspecified keeps theirs), or for the
  // arrangement and next Populate (a type sets the shoulder width; Unspecified keeps it). With a
  // mobility aid the aid's width stays; the type's width is what unchecking returns to.
  const chooseType = (id: UserTypeId | null) => {
    if (selected.size) {
      customise((i) =>
        aids[i]
          ? { type: id, radius: AID_RADIUS, aidFrom: id ? radiusOf(id) : aidFromOf(i) }
          : { type: id, radius: id ? radiusOf(id) : radii[i] },
      )
      return
    }
    setDefaultType(id)
    if (defaultAidFrom !== null) {
      if (id) setDefaultAidFrom(radiusOf(id))
    } else if (id) changeRadius(radiusOf(id))
  }
  // mobility aid (ADR 0043): for the selected people (redrawn at the aid's width where they stand), or
  // for the arrangement and next Populate (placed again for the aid's width)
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
      changeRadius(AID_RADIUS)
      return
    }
    const back = defaultAidFrom ?? radius
    setDefaultAidFrom(null)
    changeRadius(back)
  }
  // shoulder width let go: for the selected people (Unspecified at that width, no aid), or for everyone
  const chooseWidth = (r: number) => {
    if (selected.size) {
      customise(() => ({ type: null, radius: r }))
      setSelPreview(null)
      return
    }
    setDefaultType(null)
    setDefaultAidFrom(null)
    changeRadius(r)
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
  const draw = (count: number, tolerance: number, s: number, r = radius) => {
    if (!planId) return Promise.reject(new Error('No plan loaded'))
    return api.populate({
      plan_id: planId,
      layer: layerNames[0],
      blend: layerNames.slice(1),
      influence: Object.fromEntries(layerNames.map((l) => [l, influenceOf(l)])),
      res: RES,
      body_radius: r,
      count,
      seed: s,
      tolerance,
      layer_params: overrides,
    })
  }
  const populate = (count: number, tolerance: number) => {
    if (!layerNames.length) return
    setPopulating(true)
    draw(count, tolerance, seed)
      .then((r) => {
        setDrawn({ population: r, settings, seed })
        setError(null)
        setSeed((s) => s + 1)
        dealPersonHue()
      })
      .catch((e) => setError(e.message))
      .finally(() => setPopulating(false))
  }
  // shoulder width let go: the people on the plan are redrawn for the new body (same count, tolerance
  // and seed), shown at the new size until the new arrangement arrives
  const changeRadius = (r: number) => {
    setBodyRadius(r)
    if (!population || r === radius) {
      setPreviewRadius(null)
      return
    }
    const { requested, tolerance } = population
    const s = drawn!.seed
    setPopulating(true)
    setCarrying(true)
    draw(requested, tolerance, s, r)
      .then((res) => {
        setDrawn({ population: res, settings: settingsFor(r), seed: s })
        setError(null)
      })
      .catch((e) => setError(e.message))
      .finally(() => {
        setPopulating(false)
        setCarrying(false)
        setPreviewRadius(null)
      })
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
        setDrawn({ population: r, settings, seed: seed + i })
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

  const groups = useMemo(() => {
    const m: Record<string, PlanEntry[]> = {}
    for (const p of plans) (m[p.group] ??= []).push(p)
    return m
  }, [plans])

  return (
    <div className="app" style={personColour ? ({ '--person': personColour } as CSSProperties) : undefined}>
      {/* full-bleed canvas; every control below floats over it */}
      <main className="canvas">
        {data && level && (
          <Viewport
            key={`${data.grid.x0},${data.grid.y0},${data.grid.nx},${data.grid.ny},${data.grid.res}`}
            grid={data.grid}
            image={image}
            level={level}
            entrances={data.entrances}
            doorStatus={data.doorStatus}
            population={population}
            radii={radii}
            aids={aids}
            selected={selected}
            overlaps={overlaps}
            hidden={hidden}
            onPick={pick}
            onDelete={deletePeople}
            overlay={overlay}
            opacity={heatOpacity}
            hover={hover}
            onHover={setHover}
            inset={HUD_INSET}
            tool={tool}
            onTool={setTool}
            fitKey={fitKey}
          />
        )}
        {!data && !error && <div className="loading mono">loading plan…</div>}
      </main>

      <div className="hud-stack left">
        <Hud title="Kinematic Entourage" className="brand">
          <label className="field-block">
            <span className="eyebrow">plan</span>
            <select value={planId ?? ''} onChange={(e) => choosePlan(e.target.value)}>
              {Object.entries(groups).map(([g, ps]) => (
                <optgroup key={g} label={g}>
                  {ps.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {plan?.issues
            .filter((i) => i.severity !== 'info')
            .map((i) => (
              <div key={i.message} className={`issue ${i.severity}`}>
                {i.message}
              </div>
            ))}
        </Hud>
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
              influence={influence}
              onSelect={(l) => setShown([l])}
              onToggle={(l) => setShown((s) => (s.includes(l) ? s.filter((x) => x !== l) : [...s, l]))}
              onInfluence={(l, w) => setInfluence((m) => ({ ...m, [l]: w }))}
              onParam={setParam}
            />
          ) : (
            <p className="muted hint mono">waiting for field…</p>
          )}
        </Hud>
        <Hud title="Seed list" className="seed-list-card">
          {population ? (
            <SeedList
              population={population}
              types={types}
              aids={aids}
              selected={selected}
              hidden={hidden}
              onRow={pickRow}
              onVisible={toggleVisible}
              onDelete={(i) => deletePeople([i])}
            />
          ) : (
            <p className="muted hint mono">Generate to place seeds</p>
          )}
        </Hud>
      </div>

      <div className="hud-stack right">
        <Hud title="Display" className="display">
          <div className="chips">
            {CHIPS.map((k) => (
              <label
                key={k}
                className={`chip${overlay[k] ? ' on' : ''}`}
                title={
                  k === 'labels'
                    ? undefined
                    : `Show ${k === 'entrance' ? 'the entrance arrow' : k} (a new colour each time)`
                }
              >
                <input type="checkbox" checked={overlay[k]} onChange={(e) => toggleChip(k, e.target.checked)} />
                {k}
              </label>
            ))}
            <label
              className={`chip debug${overlay.debug ? ' on' : ''}`}
              title="Every plan feature in its own material-ID colour (new colours each time)"
            >
              <input type="checkbox" checked={overlay.debug} onChange={(e) => toggleDebug(e.target.checked)} />
              debug
            </label>
          </div>
        </Hud>
        {data && (
          <Hud title="Seeds" aside={roll ? `roll ${roll.step}/${roll.of}` : null} className="population-card">
            <UserType value={typeValue} selected={sel.length} onChange={chooseType} />
            <MobilityAid value={aidValue} selected={sel.length} onChange={chooseAid} />
            <ShoulderWidth
              radius={widthValue}
              onRadius={chooseWidth}
              onPreview={sel.length ? setSelPreview : setPreviewRadius}
              locked={aidValue === true ? 'mobility aid' : undefined}
            />
            {population ? (
              <PopulationStats population={population} aids={aids} overlaps={overlaps.size} hidden={hidden.size} />
            ) : (
              <p className="muted hint mono">Generate to place seeds</p>
            )}
          </Hud>
        )}
        <Hud title="Cell inspector" className="inspect">
          <Inspector
            cell={hover}
            layers={meta?.layers ?? []}
            data={data}
            shown={shown}
            influence={influenceOf}
            roomName={roomName}
          />
        </Hud>
      </div>

      {/* heatmap scale; the meaning is in the tooltip */}
      <div
        className="legend hud"
        title="Heatmap scale 0 to 1: black = less likely spot, white = more likely spot (Generate: chance = max(value, 0.05) ^ tolerance)"
      >
        <span className="mono">0.0</span>
        <div className="ramp" style={{ background: gradientCss }} />
        <span className="mono">1.0</span>
      </div>

      <nav className="dock" aria-label="Pipeline">
        {data && <PopulateBar busy={populating} rolling={roll !== null} onPopulate={populate} onRoll={rollDice} />}
        <div className="dock-group">
          <button
            onClick={copyYaml}
            disabled={!Object.keys(overrides).length}
            title="Copy the changed layer parameters as layers.yaml entries"
          >
            Copy YAML
          </button>
        </div>
      </nav>

      <Tools tool={tool} onTool={setTool} onFit={() => setFitKey((k) => k + 1)} />

      {error && <div className="error hud">{error}</div>}
      {toast && <div className="toast mono">{toast}</div>}
    </div>
  )
}

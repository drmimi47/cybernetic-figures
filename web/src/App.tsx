import { useEffect, useMemo, useState } from 'react'
import { api, type LayerData, type Meta, type PlanEntry, type PlanResponse, type Population } from './api'
import { combineLayers, gradientCss, rasterToDataURL } from './colormap'
import { contains } from './geometry'
import { materialIdPalette } from './materialIds'
import type { Inset } from './geometry'
import { Hud } from './components/Hud'
import { Inspector } from './components/Inspector'
import { LayerGrid } from './components/LayerGrid'
import { LayerPanel, type Display } from './components/LayerPanel'
import { EntourageList, PopulateBar, PopulationStats, UserType } from './components/People'
import { ShoulderWidth } from './components/ShoulderWidth'
import type { OverlayOptions } from './components/PlanOverlay'
import { Viewport, type Cell } from './components/Viewport'
import { overlapping, radiusOf, type UserTypeId } from './userTypes'
import './index.css'

type Overrides = Record<string, Record<string, number>>

/** A person customised in the Population panel (ADR 0036, 0037). */
interface Person { type: UserTypeId | null; radius: number }
const NO_PEOPLE: Record<number, Person> = {}
const NO_IDS: ReadonlySet<number> = new Set()
const RES = 0.0254 // m (1"), fixed grid for all layer tuning and Populate (ADR 0017)
// dice: arrangements played in a row, and the pause before each (fast at first, slowing to the last)
const ROLLS = 15
const rollDelay = (i: number) => 70 + 650 * (i / (ROLLS - 1)) ** 2.5 // ms
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const DEFAULT_PLAN = 'swiss/swiss_1261c90e22'
// screen px under the floating HUD (left/right card stacks, dock): the fitted plan stays clear
const HUD_INSET: Inset = { l: 368, r: 328, t: 32, b: 104 }

export default function App() {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [plans, setPlans] = useState<PlanEntry[]>([])
  const [planId, setPlanId] = useState(DEFAULT_PLAN)
  const [plan, setPlan] = useState<PlanResponse | null>(null)
  const [bodyRadius, setBodyRadius] = useState<number | null>(null)
  const [overrides, setOverrides] = useState<Overrides>({})
  const [data, setData] = useState<LayerData | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // selected layers, averaged in the view and for Populate (ADR 0018, 0026: every layer alike);
  // empty = the bare floor plan. The first is the reference layer (facing); clicking a name selects
  // it alone, its filter toggle adds or removes it
  const [shown, setShown] = useState<Display[]>([]) // starts on the bare plan
  const display: Display | undefined = shown[0]
  const [view, setView] = useState<'single' | 'grid'>('single')
  const [hover, setHover] = useState<Cell | null>(null)
  const [overlay, setOverlay] = useState<OverlayOptions>({ labels: false, doors: false, windows: false, debug: false })
  const [opacity, setOpacity] = useState(1)
  const [toast, setToast] = useState<string | null>(null)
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
  // people customised one by one (index -> type and body radius) and the people selected (on the plan
  // or in Layers > Entourage), both belonging to one drawn arrangement: a new one starts uncustomised
  // and unselected (ADR 0036, 0037)
  const [custom, setCustom] = useState<{ of: Population | null; people: Record<number, Person> }>({ of: null, people: {} })
  const [picked, setPicked] = useState<{ of: Population | null; ids: Set<number>; anchor: number | null }>({ of: null, ids: new Set(), anchor: null })
  // people hidden from the plan in Layers > Entourage, for one drawn arrangement (ADR 0040)
  const [hiddenOf, setHiddenOf] = useState<{ of: Population | null; ids: Set<number> }>({ of: null, ids: new Set() })
  // shoulder width being dragged for the selected people only (the others keep theirs)
  const [selPreview, setSelPreview] = useState<number | null>(null)

  // --- bootstrap -------------------------------------------------------------
  useEffect(() => {
    Promise.all([api.meta(), api.plans()])
      .then(([m, p]) => { setMeta(m); setPlans(p) })
      .catch((e) => setError(`Cannot reach the API (is \`uv run ke serve\` running?): ${e.message}`))
  }, [])

  useEffect(() => {
    let live = true
    api.plan(planId).then((p) => { if (live) setPlan(p) }).catch((e) => setError(e.message))
    return () => { live = false }
  }, [planId])

  const choosePlan = (id: string) => { setPlan(null); setData(null); setHover(null); setDrawn(null); setPlanId(id) }
  const radius = bodyRadius ?? meta?.body_radius ?? 0.25

  // --- server layers (plan / grid / body radius / layer params) -------------
  const request = useMemo(
    () => ({ plan_id: planId, res: RES, body_radius: radius, layer_params: overrides }),
    [planId, radius, overrides],
  )
  useEffect(() => {
    if (!meta) return
    const ctrl = new AbortController()
    const t = setTimeout(() => {
      setBusy(true)
      api.layers(request, ctrl.signal)
        .then((d) => { setData(d); setError(null) })
        .catch((e) => { if (e.name !== 'AbortError') setError(e.message) })
        .finally(() => { if (!ctrl.signal.aborted) setBusy(false) })
    }, 250)
    return () => { clearTimeout(t); ctrl.abort() }
  }, [request, meta])

  const image = useMemo(() => {
    if (!data) return null
    const { nx, ny } = data.grid
    const arrs = shown.filter((l) => data.layers[l]).map((l) => data.layers[l])
    if (!arrs.length) return null
    const combined = combineLayers(arrs, data.domain, data.wallFill)
    return rasterToDataURL(combined.values, combined.region, nx, ny)
  }, [data, shown])
  // placements belong to the parameters and body size they were drawn with: hide them once those change
  // (a new shoulder width redraws them instead, see changeRadius)
  const settingsFor = (r: number) => JSON.stringify([overrides, r])
  const settings = settingsFor(radius)
  const population = drawn && (drawn.settings === settings || carrying) && shown.length ? drawn.population : null
  const people = population && custom.of === population ? custom.people : NO_PEOPLE
  const selected = population && picked.of === population ? picked.ids : NO_IDS
  const hidden = population && hiddenOf.of === population ? hiddenOf.ids : NO_IDS
  // per person: their own radius if customised, else the arrangement's (or a shoulder width being dragged)
  const radii = useMemo(() => (population
    ? population.placements.map((_, i) => (selPreview !== null && selected.has(i) ? selPreview
      : people[i]?.radius ?? previewRadius ?? population.body_radius))
    : []), [population, people, selected, selPreview, previewRadius])
  const types = useMemo(() => (population ? population.placements.map((_, i) => (people[i] ? people[i].type : defaultType)) : []),
    [population, people, defaultType])
  // only customised people can overlap (Populate spaces everyone for the arrangement's body); hidden
  // people are left out
  const overlaps = useMemo(() => (population && Object.keys(people).length ? overlapping(population.placements, radii, hidden) : NO_IDS),
    [population, people, radii, hidden])
  // what the Population panel edits: the selected people, or (none selected) the arrangement / next Populate
  const sel = [...selected]
  const selTypes = sel.map((i) => types[i])
  const typeValue = !sel.length ? defaultType : selTypes.every((t) => t === selTypes[0]) ? selTypes[0] : 'mixed'
  const widthValue = sel.length ? radii[sel[0]] : radius

  const level = plan?.plan.levels[0]
  const roomName = hover && level ? level.spaces.find((s) => contains(s.geometry, hover.x, hover.y))?.name ?? null : null

  // --- actions ---------------------------------------------------------------
  // plan: a click or a drag box (add = Shift / Ctrl / Cmd held; a single person then toggles)
  const pick = (ids: number[], add: boolean) => {
    if (!population) return
    const next = new Set(add ? selected : [])
    for (const i of ids) {
      if (add && ids.length === 1 && next.has(i)) next.delete(i)
      else next.add(i)
    }
    setPicked({ of: population, ids: next, anchor: ids.length === 1 ? ids[0] : picked.anchor })
  }
  // Layers > Entourage rows: one, toggle (Ctrl / Cmd) or a range from the last row clicked (Shift)
  const pickRow = (i: number, how: 'one' | 'toggle' | 'range') => {
    if (!population) return
    const anchor = picked.of === population ? picked.anchor : null
    let next: Set<number>
    if (how === 'range' && anchor !== null) {
      next = new Set()
      for (let k = Math.min(anchor, i); k <= Math.max(anchor, i); k++) next.add(k)
    } else if (how === 'toggle') {
      next = new Set(selected)
      if (next.has(i)) next.delete(i)
      else next.add(i)
    } else next = new Set([i])
    setPicked({ of: population, ids: next, anchor: how === 'range' ? anchor : i })
  }
  // Layers > Entourage: show / hide one person on the plan
  const toggleVisible = (i: number) => {
    if (!population) return
    const next = new Set(hidden)
    if (next.has(i)) next.delete(i)
    else next.add(i)
    setHiddenOf({ of: population, ids: next })
  }
  // delete people from the arrangement (a row's bin, or Delete with people selected); the others keep
  // their type, size, selection and visibility (renumbered). A shoulder-width redraw then places the
  // remaining count.
  const deletePeople = (ids: number[]) => {
    if (!population || !drawn || !ids.length) return
    const gone = new Set(ids)
    const keep = population.placements.flatMap((_, k) => (gone.has(k) ? [] : [k]))
    const at = new Map(keep.map((k, j) => [k, j])) // old index -> new
    const next: Population = { ...population, requested: keep.length, placements: keep.map((k) => population.placements[k]) }
    const moved = (s: ReadonlySet<number>) => new Set([...s].flatMap((k) => (at.has(k) ? [at.get(k)!] : [])))
    const kept: Record<number, Person> = {}
    for (const [k, v] of Object.entries(people)) if (at.has(+k)) kept[at.get(+k)!] = v
    setCustom({ of: next, people: kept })
    setPicked({ of: next, ids: moved(selected), anchor: picked.anchor !== null && at.has(picked.anchor) ? at.get(picked.anchor)! : null })
    setHiddenOf({ of: next, ids: moved(hidden) })
    setDrawn({ ...drawn, population: next })
  }
  const customise = (f: (i: number) => Person) => {
    if (!population || !selected.size) return
    const next = { ...people }
    for (const i of selected) next[i] = f(i)
    setCustom({ of: population, people: next })
  }
  // user type: for the selected people (a type sets its width; Unspecified keeps theirs), or for the
  // arrangement and next Populate (a type sets the shoulder width; Unspecified keeps it)
  const chooseType = (id: UserTypeId | null) => {
    if (selected.size) { customise((i) => ({ type: id, radius: id ? radiusOf(id) : radii[i] })); return }
    setDefaultType(id)
    if (id) changeRadius(radiusOf(id))
  }
  // shoulder width let go: for the selected people (Unspecified at that width), or for everyone
  const chooseWidth = (r: number) => {
    if (selected.size) { customise(() => ({ type: null, radius: r })); setSelPreview(null); return }
    setDefaultType(null)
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
  // body placements sampled by the shown layers' product ^ tolerance (backend seeds/, ADR 0010, 0016, 0018);
  // each click draws a new arrangement
  const draw = (count: number, tolerance: number, s: number, r = radius) =>
    api.populate({ plan_id: planId, layer: display!, blend: shown.slice(1), res: RES, body_radius: r, count, seed: s, tolerance, layer_params: overrides })
  const populate = (count: number, tolerance: number) => {
    if (!display) return
    setPopulating(true)
    draw(count, tolerance, seed)
      .then((r) => { setDrawn({ population: r, settings, seed }); setError(null); setSeed((s) => s + 1) })
      .catch((e) => setError(e.message))
      .finally(() => setPopulating(false))
  }
  // shoulder width let go: the people on the plan are redrawn for the new body (same count, tolerance
  // and seed), shown at the new size until the new arrangement arrives
  const changeRadius = (r: number) => {
    setBodyRadius(r)
    if (!population || !display || r === radius) { setPreviewRadius(null); return }
    const { requested, tolerance } = population
    const s = drawn!.seed
    setPopulating(true)
    setCarrying(true)
    draw(requested, tolerance, s, r)
      .then((res) => { setDrawn({ population: res, settings: settingsFor(r), seed: s }); setError(null) })
      .catch((e) => setError(e.message))
      .finally(() => { setPopulating(false); setCarrying(false); setPreviewRadius(null) })
  }
  // dice: ROLLS arrangements (consecutive seeds) shown one after another, each held a little longer,
  // ending on the last; each request runs alongside its pause, so a slow server only stretches the pace
  const rollDice = async (count: number, tolerance: number) => {
    if (!display) return
    setPopulating(true)
    try {
      for (let i = 0; i < ROLLS; i++) {
        setRoll({ step: i + 1, of: ROLLS })
        const [r] = await Promise.all([draw(count, tolerance, seed + i), sleep(rollDelay(i))])
        setDrawn({ population: r, settings, seed: seed + i })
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
  const copyYaml = async () => {
    const lines = ['# layers.yaml (changed values only)']
    for (const [l, ps] of Object.entries(overrides)) {
      lines.push(`${l}:`)
      for (const [k, v] of Object.entries(ps)) lines.push(`  ${k}: ${v}`)
    }
    try { await navigator.clipboard.writeText(lines.join('\n')); flash('Changed parameters copied as YAML') }
    catch { flash('Clipboard unavailable') }
  }
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(null), 2200) }

  const groups = useMemo(() => {
    const m: Record<string, PlanEntry[]> = {}
    for (const p of plans) (m[p.group] ??= []).push(p)
    return m
  }, [plans])

  const label = (id: string) => meta?.layers.find((l) => l.name === id)?.label ?? id
  const select = (id: string) => { setShown([id]); setView('single') }
  const toggleFilter = (id: string) => {
    setShown((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
    setView('single')
  }

  return (
    <div className={`app view-${view}`}>
      {/* full-bleed canvas; every control below floats over it */}
      <main className="canvas">
        {data && level && view === 'single' && (
          <Viewport
            key={`${data.grid.x0},${data.grid.y0},${data.grid.nx},${data.grid.ny},${data.grid.res}`}
            grid={data.grid}
            image={image}
            level={level}
            entrances={data.entrances}
            doorStatus={data.doorStatus}
            population={population}
            radii={radii}
            selected={selected}
            overlaps={overlaps}
            hidden={hidden}
            onPick={pick}
            onDelete={deletePeople}
            overlay={overlay}
            opacity={opacity}
            hover={hover}
            onHover={setHover}
            inset={HUD_INSET}
          />
        )}
        {data && level && meta && view === 'grid' && (
          <LayerGrid data={data} level={level} layers={meta.layers} shown={shown} doors={overlay.doors} windows={overlay.windows} onSelect={select} />
        )}
        {!data && !error && <div className="loading mono">loading plan…</div>}
      </main>

      <div className="hud-stack left">
        <Hud title="Kinematic Entourage" className="brand">
          <label className="field-block">
            <span className="eyebrow">plan</span>
            <select value={planId} onChange={(e) => choosePlan(e.target.value)}>
              {Object.entries(groups).map(([g, ps]) => (
                <optgroup key={g} label={g}>{ps.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
              ))}
            </select>
          </label>
          {plan?.issues.filter((i) => i.severity !== 'info').map((i) => <div key={i.message} className={`issue ${i.severity}`}>{i.message}</div>)}
        </Hud>
        <Hud title="Layers" aside={busy ? <span className="busy"><i />computing</span> : null} className="layers">
          <div className="panel-section">
            <div className="section-head"><span className="eyebrow">heatmap</span>{shown.length > 1 && <span className="mono readout">{shown.length} averaged</span>}</div>
            {meta && data ? (
              <LayerPanel
                layers={meta.layers}
                params={data.layerParams}
                overrides={overrides}
                stats={data.stats}
                shown={shown}
                onSelect={select}
                onFilter={toggleFilter}
                onParam={setParam}
              />
            ) : <p className="muted hint mono">waiting for field…</p>}
          </div>
          <div className="panel-section">
            <div className="section-head">
              <span className="eyebrow">entourage</span>
              {population && <span className="mono readout">{selected.size ? `${selected.size} of ` : ''}{population.placements.length}</span>}
            </div>
            {population
              ? <EntourageList population={population} types={types} selected={selected} hidden={hidden} onRow={pickRow} onVisible={toggleVisible} onDelete={(i) => deletePeople([i])} />
              : <p className="muted hint mono">Populate to place people</p>}
          </div>
        </Hud>
      </div>

      <div className="hud-stack right">
        <Hud title="Display" className="display">
          <div className="chips">
            {(['labels', 'windows', 'doors'] as const).map((k) => (
              <label key={k} className={`chip${overlay[k] ? ' on' : ''}`}>
                <input type="checkbox" checked={overlay[k]} onChange={(e) => setOverlay({ ...overlay, [k]: e.target.checked })} />{k}
              </label>
            ))}
            {/* each switch-on deals a new set of material-ID colours */}
            <label className={`chip debug${overlay.debug ? ' on' : ''}`} title="Every plan feature in its own material-ID colour (new colours each time)">
              <input type="checkbox" checked={overlay.debug} onChange={(e) => setOverlay({ ...overlay, debug: e.target.checked, palette: e.target.checked ? materialIdPalette() : overlay.palette })} />debug
            </label>
          </div>
          <label className="field-block" title="Heatmap opacity">
            <span className="eyebrow">opacity <span className="mono readout">{opacity.toFixed(2)}</span></span>
            <input type="range" min={0.2} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(+e.target.value)} />
          </label>
        </Hud>
        <Hud title="Cell inspector" aside={hover ? `${hover.ix}, ${hover.iy}` : '—'} className="inspect">
          <Inspector cell={hover} layers={meta?.layers ?? []} data={data} shown={shown} roomName={roomName} />
        </Hud>
        {data && (
          <Hud title="Population" aside={roll ? `roll ${roll.step}/${roll.of}` : null} className="population-card">
            <UserType value={typeValue} selected={sel.length} onChange={chooseType} />
            <ShoulderWidth radius={widthValue} onRadius={chooseWidth} onPreview={sel.length ? setSelPreview : setPreviewRadius} />
            {population
              ? <PopulationStats population={population} layerLabel={label} types={types} overlaps={overlaps.size} hidden={hidden.size} />
              : <p className="muted hint mono">Populate to place people</p>}
          </Hud>
        )}
      </div>

      {/* heatmap scale; the meaning is in the tooltip */}
      <div className="legend hud" title="Heatmap scale 0 to 1: black = less likely spot, white = more likely spot (Populate: chance = max(value, 0.05) ^ tolerance)">
        <span className="mono">0.0</span>
        <div className="ramp" style={{ background: gradientCss }} />
        <span className="mono">1.0</span>
      </div>

      <nav className="dock" aria-label="Pipeline">
        <div className="dock-group seg">
          <button className={view === 'single' ? 'on' : ''} onClick={() => setView('single')}>Single</button>
          <button className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')}>All layers</button>
        </div>
        {data && view === 'single' && (
          <PopulateBar
            busy={populating} rolling={roll !== null} onPopulate={populate} onRoll={rollDice}
            disabled={!data || !shown.length ? 'Select a heatmap layer to populate' : null}
          />
        )}
        <div className="dock-group">
          <button onClick={copyYaml} disabled={!Object.keys(overrides).length} title="Copy the changed layer parameters as layers.yaml entries">Copy YAML</button>
        </div>
      </nav>

      {error && <div className="error hud">{error}</div>}
      {toast && <div className="toast mono">{toast}</div>}
    </div>
  )
}

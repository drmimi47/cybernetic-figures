import { useEffect, useMemo, useState } from 'react'
import { api, type LayerData, type Meta, type PlanEntry, type PlanResponse, type Population } from './api'
import { gradientCss, rasterToDataURL, withWallFill } from './colormap'
import { contains } from './geometry'
import { materialIdPalette } from './materialIds'
import { feetInches, fromIn, toIn } from './units'
import { Inspector } from './components/Inspector'
import { LayerGrid } from './components/LayerGrid'
import { LayerPanel, type Display } from './components/LayerPanel'
import { PopulateBar } from './components/People'
import type { OverlayOptions } from './components/PlanOverlay'
import { Viewport, type Cell } from './components/Viewport'
import './index.css'

type Overrides = Record<string, Record<string, number>>

const RES = 0.0254 // m (1"), fixed grid for all layer tuning and Populate (ADR 0017)
const DEFAULT_PLAN = 'swiss/swiss_1261c90e22'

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
  const [display, setDisplay] = useState<Display>('clearance')
  const [view, setView] = useState<'single' | 'grid'>('single')
  const [hover, setHover] = useState<Cell | null>(null)
  const [overlay, setOverlay] = useState<OverlayOptions>({ labels: false, doors: false, windows: true, debug: false })
  const [opacity, setOpacity] = useState(0.9)
  const [toast, setToast] = useState<string | null>(null)
  // placements with the settings they were drawn with (layer params + body radius as JSON)
  const [drawn, setDrawn] = useState<{ population: Population; settings: string } | null>(null)
  const [populating, setPopulating] = useState(false)
  const [seed, setSeed] = useState(0)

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
    const arr = data.layers[display]
    if (!arr) return null
    const shown = withWallFill(arr, data.domain, data.wallFill)
    return rasterToDataURL(shown.values, shown.region, nx, ny)
  }, [data, display])
  // placements belong to the parameters and body size they were drawn with: hide them once those change
  const settings = JSON.stringify([overrides, radius])
  const population = drawn && drawn.settings === settings ? drawn.population : null

  const level = plan?.plan.levels[0]
  const roomName = hover && level ? level.spaces.find((s) => contains(s.geometry, hover.x, hover.y))?.name ?? null : null

  // --- actions ---------------------------------------------------------------
  const setParam = (layer: string, param: string, value: number | null) => {
    setOverrides((o) => {
      const next = { ...o, [layer]: { ...(o[layer] ?? {}) } }
      if (value === null) delete next[layer][param]
      else next[layer][param] = value
      if (!Object.keys(next[layer]).length) delete next[layer]
      return next
    })
  }
  // body placements sampled by the displayed layer's value ^ focus (backend seeds/, ADR 0010, 0016);
  // each click draws a new arrangement
  const populate = (count: number, focus: number) => {
    setPopulating(true)
    api.populate({ plan_id: planId, layer: display, res: RES, body_radius: radius, count, seed, focus, layer_params: overrides })
      .then((r) => { setDrawn({ population: r, settings }); setError(null); setSeed((s) => s + 1) })
      .catch((e) => setError(e.message))
      .finally(() => setPopulating(false))
  }
  const resetAll = () => { setOverrides({}); setBodyRadius(null) }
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

  const title = meta?.layers.find((l) => l.name === display)?.label ?? display
  const edited = Object.keys(overrides).length > 0 || bodyRadius !== null

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">Kinematic Entourage</div>
        <div className="seg">
          <button className={view === 'single' ? 'on' : ''} onClick={() => setView('single')}>Single layer</button>
          <button className={view === 'grid' ? 'on' : ''} onClick={() => setView('grid')}>All layers</button>
        </div>
        <div className="toggles">
          {(['labels', 'windows', 'doors'] as const).map((k) => (
            <label key={k}><input type="checkbox" checked={overlay[k]} onChange={(e) => setOverlay({ ...overlay, [k]: e.target.checked })} />{k}</label>
          ))}
          <label title="Heatmap opacity">opacity <input type="range" min={0.2} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(+e.target.value)} /></label>
          {/* each switch-on deals a new set of material-ID colours */}
          <label title="Every plan feature in its own material-ID colour (new colours each time)">
            <input type="checkbox" checked={overlay.debug} onChange={(e) => setOverlay({ ...overlay, debug: e.target.checked, palette: e.target.checked ? materialIdPalette() : overlay.palette })} />debug
          </label>
        </div>
        <div className="spacer" />
        {edited && <button className="ghost" onClick={resetAll}>Reset parameters</button>}
        <button onClick={copyYaml} disabled={!Object.keys(overrides).length} title="Copy the changed layer parameters as layers.yaml entries">Copy YAML</button>
      </header>

      <aside className="left">
        <section>
          <h3>Plan</h3>
          <select value={planId} onChange={(e) => choosePlan(e.target.value)}>
            {Object.entries(groups).map(([g, ps]) => (
              <optgroup key={g} label={g}>{ps.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
            ))}
          </select>
          <div className="row">
            <label className="radius" title="Radius of the body placed on the plan; used by clearance, circulation and turning space (server recompute)">
              body radius
              <input type="range" min={4} max={24} step={0.5} value={toIn(radius)} onChange={(e) => setBodyRadius(fromIn(+e.target.value))} />
              <span className="mono">{feetInches(radius)}</span>
            </label>
          </div>
          {plan?.issues.filter((i) => i.severity !== 'info').map((i) => <div key={i.message} className={`issue ${i.severity}`}>{i.message}</div>)}
        </section>
        <section className="grow">
          <h3>Heatmap Layers</h3>
          {meta && data && (
            <LayerPanel
              layers={meta.layers}
              params={data.layerParams}
              overrides={overrides}
              stats={data.stats}
              display={display}
              onDisplay={(d) => { setDisplay(d); setView('single') }}
              onParam={setParam}
            />
          )}
        </section>
      </aside>

      <main className="center">
        {error && <div className="error">{error}</div>}
        {data && level && view === 'single' && (
          <Viewport
            key={`${data.grid.x0},${data.grid.y0},${data.grid.nx},${data.grid.ny},${data.grid.res}`}
            grid={data.grid}
            image={image}
            level={level}
            entrances={data.entrances}
            doorStatus={data.doorStatus}
            population={population}
            overlay={overlay}
            opacity={opacity}
            hover={hover}
            onHover={setHover}
            busy={busy}
            title={title}
          />
        )}
        {data && level && meta && view === 'grid' && (
          <LayerGrid data={data} level={level} layers={meta.layers} doors={overlay.doors} onSelect={(id) => { setDisplay(id); setView('single') }} />
        )}
        {!data && !error && <div className="loading">Loading…</div>}
        {data && view === 'single' && <PopulateBar population={population} layerLabel={(id) => meta?.layers.find((l) => l.name === id)?.label ?? id} busy={populating} disabled={!data} onPopulate={populate} />}
        <footer className="legend">
          <span>0</span>
          <div className="ramp" style={{ background: gradientCss }} />
          <span>1</span>
          <span className="muted small">same absolute scale on every layer · Populate favours the bright floor: chance = max(value, 0.05) ^ focus, so black is rare, never impossible</span>
        </footer>
      </main>

      <aside className="right">
        <Inspector cell={hover} layers={meta?.layers ?? []} data={data} display={display} roomName={roomName} />
      </aside>
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

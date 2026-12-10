import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import Mark from '../../components/Mark'
import { useReducedMotion } from '../../components/useReducedMotion'
import { LENS_DEFAULT, LENSES, reportOf, type LensId } from '../../perceive/reports'
import { nameOf } from '../../perceive/perceptants'
import { DEMO_COPY } from '../../sections/demoCopy'
import { LOOKS } from '../../sections/renderStyles'
import { BODIES, fmtFtIn } from '../../three/body'
import type { PoseSpec } from '../../three/poses'
import { loopWhileVisible, watchView } from '../../three/studio'
import type { Handle } from '../../walk/motion'
import { watchSize, withCommand } from '../../zoom'
import { readBrief, summarise } from '../brief'
import { loadDemo, numberOf, pct, POSES, reportedOf, typeCounts, weightsOf, type DemoData, type DemoPerson, type DemoRun, type DemoSense, type V1Pose } from '../data'
import { loadField, reachTo, type Field } from '../field'
import { demoGL } from '../gl'
import { BODY_RADIUS_OF, DEFAULT_INFLUENCE, drawingOf, liveOf, liveRun, populatedRun, type LiveFigure } from '../live'
import { PlanCanvas, ZOOM_STEP, type PlanLook } from '../planCanvas'
import { PlanFigures, type FigureState } from '../planFigures'
import { populate, type LayerName } from '../populate'
import { baseSpec, eyeDelta } from '../poseEdit'
import { PoseView } from '../poseView'
import { SenseQueue } from '../senseQueue'
import ReportTree from '../../sections/ReportTree'
import '../../sections/perceive.css'
import './classic.css'

/** The classic demo window: the window as it stood on 2026-12-09 before its new face (git refs/saved/demo-classic-
 *  20261209), kept so the author can compare and go back. Shown only on the dev server, at ?demo=classic
 *  (sections/Demo.tsx; a build leaves it out). It shares the engine with the new window (../live.ts, ../sight.ts,
 *  ../populate.ts, ../planCanvas.ts and the rest) and keeps its own chrome and CSS (classic.css, scoped under
 *  .demo-classic). What it was:
 *  The demo window's app (sections/Demo.tsx says what it is and where it stands): loaded once the section is near.
 *  It opens on public/data/demo.json (scripts/export_demo.py: v1's live-demo flat, its household where the live demo's
 *  author placed it and what each sees, by v1's Sense step) with v1's layer images and renders, and works the rest out
 *  in the browser from v1's own numbers (public/data/demo_field.json): a brief read by v1's reader (brief.ts) and placed
 *  by v1's Populate rule (populate.ts), a figure moved, turned or posed reading its view again (sight.ts, off the page's
 *  thread: senseQueue.ts). No call leaves the browser but for those files. */

type Tab = 'sees' | 'pose'

/** the styles the title bar's switch offers, in its order: the mannequins, then v1's renders and the drawings made
 *  from them (sections/renderStyles.ts) */
const PLAN_LOOKS: { id: PlanLook; name: string }[] = [
  { id: 'mannequin', name: 'Mannequin' },
  ...(['render', 'sketch', 'poche'] as const).map((id) => ({ id, name: LOOKS.find((l) => l.id === id)!.name })),
]

/** v1's layer images as values (0..1 a cell) and the floor (alpha), read once from their pixels */
async function readLayers(srcs: string[], nx: number, ny: number): Promise<{ values: Float32Array[]; floor: Uint8Array }> {
  const imgs = await Promise.all(
    srcs.map(
      (src) =>
        new Promise<HTMLImageElement>((done, fail) => {
          const img = new Image()
          img.onload = () => done(img)
          img.onerror = fail
          img.src = src
        }),
    ),
  )
  const c = document.createElement('canvas')
  c.width = nx
  c.height = ny
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  const floor = new Uint8Array(nx * ny)
  const values = imgs.map((img, k) => {
    ctx.clearRect(0, 0, nx, ny)
    ctx.drawImage(img, 0, 0, nx, ny)
    const d = ctx.getImageData(0, 0, nx, ny).data
    const v = new Float32Array(nx * ny)
    for (let i = 0; i < v.length; i++) {
      v[i] = d[i * 4 + 3] ? d[i * 4] / 255 : 0
      if (k === 0) floor[i] = d[i * 4 + 3] > 127 ? 1 : 0
    }
    return v
  })
  return { values, floor }
}

/** The figure a run opens on: the one whose sightlines run to the most, people first, a drawn one before another */
function openingFigure(run: DemoRun): number {
  let best = 0
  let score = -Infinity
  run.people.forEach((p, i) => {
    const s = p.sense.sights.length + p.sense.in_view + (p.render ? 0.5 : 0)
    if (s > score) {
      score = s
      best = i
    }
  })
  return best
}

const poseName = (id: V1Pose) => POSES.find((p) => p.id === id)!.name

export default function ClassicApp() {
  const [data, setData] = useState<DemoData | null>(null)
  const [field, setField] = useState<Field | null>(null)
  /** the run as placed: the household as exported, or the last one Populate placed */
  const [base, setBase] = useState<DemoRun | null>(null)
  /** each figure as it stands now, the joints bent away from its pose (null: none), and what it sees (null: as placed) */
  const [live, setLive] = useState<LiveFigure[]>([])
  const [specs, setSpecs] = useState<(PoseSpec | null)[]>([])
  const [senses, setSenses] = useState<(DemoSense | null)[]>([])
  const [layers, setLayers] = useState<{ influence: number; shown: boolean }[]>([])
  const [selected, setSelected] = useState(-1)
  const [tab, setTab] = useState<Tab>('sees')
  /** the style every figure is drawn in (the title bar's switch) */
  const [look, setLook] = useState<PlanLook>('mannequin')
  /** the Perceive tab's lens, for every figure (perceive/reports.ts LENSES) */
  const [lens, setLens] = useState<LensId>(LENS_DEFAULT)
  /** the brief in the box, the seed Populate takes next (v1's workbench: from 0, one more each time), and what the
   *  last Populate has to say (no one read, or fewer placed than read) */
  const [prompt, setPrompt] = useState('')
  const [seed, setSeed] = useState(0)
  const [said, setSaid] = useState<string | null>(null)
  const reduced = useReducedMotion()
  const queue = useRef<SenseQueue | null>(null)
  const now = useRef({ base, live, specs })
  now.current = { base, live, specs }

  useEffect(() => {
    let alive = true
    void loadDemo().then((d) => {
      if (!alive) return
      const run = d.runs[0]
      setData(d)
      setBase(run)
      setLive(run.people.map(liveOf))
      setSpecs(run.people.map(() => null))
      setSenses(run.people.map(() => null))
      setLayers(d.layers.map((l) => ({ influence: DEFAULT_INFLUENCE[l.name] ?? l.influence, shown: true })))
      setPrompt(run.brief)
      setSelected(openingFigure(run))
    })
    void loadField().then((f) => alive && setField(f))
    return () => {
      alive = false
    }
  }, [])

  // what the figures see, worked out again as they change
  useEffect(() => {
    if (!data || !field) return
    const q = new SenseQueue(data, field, (i, s) =>
      setSenses((was) => {
        const next = [...was]
        next[i] = s
        return next
      }),
    )
    queue.current = q
    return () => {
      q.dispose()
      queue.current = null
    }
  }, [data, field])

  const run = useMemo(() => (base ? liveRun(base, live, senses) : null), [base, live, senses])
  /** m: each door's opening width, by the plan's index (the Accessibility lens and the CODE line) */
  const openings = useMemo(() => data?.plan.doors.map((d) => d.width ?? null) ?? [], [data])
  const person = run && selected >= 0 ? run.people[selected] : null
  const poseOf = useCallback((_r: DemoRun, i: number): V1Pose => live[i]?.pose ?? 'stand', [live])
  const pose = person ? (live[selected]?.pose ?? null) : null
  /** each figure's body and pose, as the plan's mannequins take them */
  const states = useMemo<FigureState[]>(
    () => (run ? run.people.map((p, i) => ({ type: p.type, x: p.x, y: p.y, h: p.h, spec: specs[i] ?? baseSpec(p.type, live[i]?.pose ?? p.v1.pose) })) : []),
    [run, specs, live],
  )
  const drawings = useMemo(() => (run && data ? run.people.map((p, i) => drawingOf(data.drawings, p, live[i]?.pose ?? p.v1.pose)) : []), [run, data, live])

  /** the figures changed: what they see worked out again, `i`'s first (and only `i`'s while it is being dragged) */
  const changed = (next: LiveFigure[], i: number, all = true) => {
    const b = now.current.base
    if (b) queue.current?.update(b.people, next, i, all)
  }

  /** figure `i` moved (as far as its body fits on the way) or turned; `done` once let go */
  const onMove = (i: number, to: { x?: number; y?: number; h?: number }, done: boolean) => {
    const was = now.current.live
    const f = was[i]
    const b = now.current.base
    if (!f || !b) return
    let { x, y } = f
    if (to.x !== undefined && to.y !== undefined && field) [x, y] = reachTo(field.fits, BODY_RADIUS_OF[b.people[i].type], f.x, f.y, to.x, to.y)
    const next = was.map((g, j) => (j === i ? { ...g, x, y, h: to.h ?? g.h } : g))
    if (!done) setLive(next)
    changed(next, i, done)
  }

  /** figure `i` set in a pose from the list: its joints as the pose has them */
  const onPose = (i: number, p: V1Pose) => {
    const next = now.current.live.map((g, j) => (j === i ? { ...g, pose: p, delta: null } : g))
    setLive(next)
    setSpecs((was) => was.map((s, j) => (j === i ? null : s)))
    changed(next, i)
  }

  /** figure `i`'s joints bent (the Pose tab's gumball); `done` once let go */
  const onSpec = (i: number, spec: PoseSpec, done: boolean) => {
    const b = now.current.base
    const f = now.current.live[i]
    if (!b || !f) return
    const type = b.people[i].type
    const next = now.current.live.map((g, j) => (j === i ? { ...g, delta: eyeDelta(type, baseSpec(type, f.pose), spec) } : g))
    setLive(next)
    setSpecs((was) => was.map((s, j) => (j === i ? spec : s)))
    changed(next, i, done)
  }

  /** the brief read by v1's reader and its people placed by v1's Populate rule, from the next seed */
  const onPopulate = () => {
    if (!data || !field) return
    const read = readBrief(prompt)
    if (!read.people.length) {
      setSaid(DEMO_COPY.noOne)
      return
    }
    // a wheelchair's clearance for everyone if anyone uses one (v1's Automatic Populate)
    const body = field.populate.bodies[read.people.some((p) => p.aid) ? 1 : 0]
    const influence = Object.fromEntries(data.layers.map((l, k) => [l.name, layers[k]?.influence ?? 0])) as Record<LayerName, number>
    const got = populate(body, field.populate.grid, read.people.length, influence, seed)
    const people = read.people.slice(0, got.placed.length)
    const next = populatedRun(data, prompt, summarise(read.people), read.notes, people, got.placed, seed, body.radius)
    const placed = next.people.map(liveOf)
    setSeed(seed + 1)
    setBase(next)
    setLive(placed)
    setSpecs(placed.map(() => null))
    setSenses(placed.map(() => null))
    setSelected(placed.length ? 0 : -1)
    setSaid(got.short ? DEMO_COPY.short.replace('{k}', String(got.placed.length)).replace('{n}', String(read.people.length)) : null)
    queue.current?.clear()
    queue.current?.update(next.people, placed, 0)
  }

  if (!data || !run) return <Shell />
  const drawing = person && pose ? drawnAs(look, drawingOf(data.drawings, person, pose)) : ''
  return (
    <div className="demo-win demo-classic" role="region" aria-label={DEMO_COPY.label}>
      <div className="demo-win__bar">
        <span className="demo-win__app">
          <Mark size={16} />
          {DEMO_COPY.app}
        </span>
        <span className="demo-win__file">{DEMO_COPY.file}</span>
        <div className="demo-seg demo-look" role="radiogroup" aria-label={DEMO_COPY.style}>
          {PLAN_LOOKS.map((l, k) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={l.id === look}
              tabIndex={l.id === look ? 0 : -1}
              className={`demo-seg__btn${l.id === look ? ' is-on' : ''}`}
              onClick={() => setLook(l.id)}
              onKeyDown={(e) => {
                if (withCommand(e)) return
                const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
                if (!step) return
                e.preventDefault()
                const next = (k + step + PLAN_LOOKS.length) % PLAN_LOOKS.length
                setLook(PLAN_LOOKS[next].id)
                ;(e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus()
              }}
            >
              {l.name}
            </button>
          ))}
        </div>
      </div>
      <div className="demo-win__body">
        <aside className="demo-rail" aria-label="Brief, layers and figures">
          <BriefPanel run={run} prompt={prompt} said={said} ready={!!field} onPrompt={setPrompt} onPopulate={onPopulate} />
          <LayersPanel data={data} layers={layers} onChange={setLayers} />
          <FigureList run={run} selected={selected} poseOf={poseOf} onPick={setSelected} />
        </aside>
        <PlanArea
          data={data}
          run={run}
          states={states}
          look={look}
          drawings={drawings}
          layers={layers}
          selected={selected}
          onPick={setSelected}
          onMove={onMove}
          reduced={reduced}
        />
        <aside className="demo-insp" aria-label="Inspector">
          {person && pose ? (
            <Inspector
              run={run}
              i={selected}
              person={person}
              pose={pose}
              spec={specs[selected] ?? null}
              drawing={drawing}
              tab={tab}
              lens={lens}
              openings={openings}
              reduced={reduced}
              onTab={setTab}
              onLens={setLens}
              onPose={(p) => onPose(selected, p)}
              onSpec={(s, done) => onSpec(selected, s, done)}
            />
          ) : (
            <p className="demo-insp__empty">{DEMO_COPY.pick}</p>
          )}
        </aside>
      </div>
      <Status run={run} data={data} layers={layers} />
    </div>
  )
}

/** what a figure is drawn as in a style, in a line: the mannequin, its own render or one of its type's */
function drawnAs(look: PlanLook, d: ReturnType<typeof drawingOf>): string {
  if (look === 'mannequin') return DEMO_COPY.drawn.mannequin
  const name = PLAN_LOOKS.find((l) => l.id === look)!.name
  if (!d) return DEMO_COPY.drawn.none
  return `${name}, ${d.own ? DEMO_COPY.drawn.own : DEMO_COPY.drawn.type}`
}

/** the chrome while the data loads (sections/Demo.tsx's shell, without its import) */
function Shell() {
  return (
    <div className="demo-win demo-classic is-shell" aria-hidden="true">
      <div className="demo-win__bar">
        <span className="demo-win__app">
          <Mark size={16} />
          {DEMO_COPY.app}
        </span>
        <span className="demo-win__file">{DEMO_COPY.file}</span>
      </div>
      <div className="demo-win__body">
        <div className="demo-rail" />
        <div className="demo-stage" />
        <div className="demo-insp" />
      </div>
      <div className="demo-win__status" />
    </div>
  )
}

/** The brief: a box to write it in (v1's live demo's brief to start), Populate, and what v1's reader read of it. */
function BriefPanel({
  run,
  prompt,
  said,
  ready,
  onPrompt,
  onPopulate,
}: {
  run: DemoRun
  prompt: string
  said: string | null
  ready: boolean
  onPrompt: (s: string) => void
  onPopulate: () => void
}) {
  return (
    <section className="demo-panel" aria-labelledby="demo-brief">
      <h3 className="demo-panel__head" id="demo-brief">
        {DEMO_COPY.brief}
      </h3>
      <textarea
        className="demo-prompt"
        aria-labelledby="demo-brief"
        rows={5}
        value={prompt}
        spellCheck={false}
        onChange={(e) => onPrompt(e.currentTarget.value)}
        onKeyDown={(e) => {
          // Ctrl/Cmd + Enter places them, as a chat box sends
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            onPopulate()
          }
        }}
      />
      <div className="demo-prompt__row">
        <button type="button" className="demo-populate" disabled={!ready} onClick={onPopulate}>
          {DEMO_COPY.populate}
        </button>
      </div>
      <p className="demo-read" aria-live="polite">
        {said ? (
          <span className="demo-said">{said}</span>
        ) : (
          <>
            <span className="demo-k">{DEMO_COPY.read}</span> {run.summary}
            {run.notes.length ? <span className="demo-said"> {run.notes.join(' ')}</span> : null}
          </>
        )}
      </p>
    </section>
  )
}

function LayersPanel({
  data,
  layers,
  onChange,
}: {
  data: DemoData
  layers: { influence: number; shown: boolean }[]
  onChange: (l: { influence: number; shown: boolean }[]) => void
}) {
  const set = (k: number, patch: Partial<{ influence: number; shown: boolean }>) => onChange(layers.map((l, j) => (j === k ? { ...l, ...patch } : l)))
  return (
    <section className="demo-panel" aria-labelledby="demo-layers">
      <h3 className="demo-panel__head" id="demo-layers" title={DEMO_COPY.layersNote}>
        {DEMO_COPY.layers}
      </h3>
      <ul className="demo-layers">
        {data.layers.map((l, k) => {
          const s = layers[k]
          if (!s) return null
          return (
            <li key={l.name} className={`demo-layer${s.shown ? '' : ' is-off'}`} title={l.summary}>
              <button
                type="button"
                className="demo-eye"
                aria-pressed={s.shown}
                aria-label={`Show ${l.label}`}
                onClick={() => set(k, { shown: !s.shown })}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M1.5 8C3.2 5 5.4 3.6 8 3.6S12.8 5 14.5 8C12.8 11 10.6 12.4 8 12.4S3.2 11 1.5 8Z" />
                  {s.shown ? <circle cx="8" cy="8" r="2.1" /> : <path d="M2.5 13.5 13.5 2.5" />}
                </svg>
              </button>
              <label className="demo-layer__name" htmlFor={`demo-layer-${l.name}`}>
                {l.label}
              </label>
              <span className="demo-layer__pct" aria-hidden="true">
                {pct(s.influence)}
              </span>
              <input
                id={`demo-layer-${l.name}`}
                className="demo-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(s.influence * 100)}
                aria-valuetext={`${pct(s.influence)} influence`}
                style={{ '--at': `${s.influence * 100}%` } as CSSProperties}
                onChange={(e) => set(k, { influence: Number(e.currentTarget.value) / 100 })}
              />
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function FigureList({
  run,
  selected,
  poseOf,
  onPick,
}: {
  run: DemoRun
  selected: number
  poseOf: (r: DemoRun, i: number) => V1Pose
  onPick: (i: number) => void
}) {
  const list = useRef<HTMLUListElement>(null)
  // the selected figure kept in the list's view (its own scroll only, never the page's)
  useEffect(() => {
    const ul = list.current
    const li = ul?.children[selected] as HTMLElement | undefined
    if (!ul || !li) return
    const top = li.offsetTop - ul.offsetTop
    if (top < ul.scrollTop || top + li.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = top - ul.clientHeight / 2
  }, [selected, run])
  return (
    <section className="demo-panel demo-panel--grow" aria-labelledby="demo-figures">
      <h3 className="demo-panel__head" id="demo-figures">
        {DEMO_COPY.figures} <span className="demo-panel__n">{run.people.length}</span>
      </h3>
      <ul className="demo-figs" ref={list}>
        {run.people.map((p, i) => (
          <li key={`${run.id}-${i}`}>
            <button type="button" className={`demo-fig${i === selected ? ' is-on' : ''}`} aria-pressed={i === selected} onClick={() => onPick(i)}>
              <span className="demo-fig__n">{numberOf(i)}</span>
              <span className="demo-fig__who">{BODIES[p.type].label}</span>
              <span className="demo-fig__pose">{p.v1.aid ? 'Seated' : poseName(poseOf(run, i))}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function PlanArea({
  data,
  run,
  states,
  look,
  drawings,
  layers,
  selected,
  onPick,
  onMove,
  reduced,
}: {
  data: DemoData
  run: DemoRun
  states: FigureState[]
  look: PlanLook
  drawings: ReturnType<typeof drawingOf>[]
  layers: { influence: number; shown: boolean }[]
  selected: number
  onPick: (i: number) => void
  onMove: (i: number, to: { x?: number; y?: number; h?: number }, done: boolean) => void
  reduced: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const plan = useRef<PlanCanvas | null>(null)
  const field = useRef<{ values: Float32Array[]; floor: Uint8Array } | null>(null)
  const [ready, setReady] = useState(false)
  const pick = useRef(onPick)
  pick.current = onPick
  const move = useRef(onMove)
  move.current = onMove
  const at = useRef({ run, selected })
  at.current = { run, selected }

  // the canvas, made once
  useEffect(() => {
    const box = host.current
    if (!box) return
    let alive = true
    const canvas = document.createElement('canvas')
    canvas.className = 'demo-plan'
    canvas.setAttribute('aria-hidden', 'true')
    box.prepend(canvas)
    const pc = new PlanCanvas(canvas, data.plan, data.field)
    plan.current = pc
    // in development only, the plan can be asked where a figure is drawn (window.__demoPlan.toScreen), for a check
    if (import.meta.env.DEV) (window as { __demoPlan?: PlanCanvas }).__demoPlan = pc
    let first = true
    const unfit = watchSize(box, () => {
      pc.resize(box.clientWidth, box.clientHeight)
      if (first && box.clientWidth) {
        first = false
        pc.setView(pc.fitView())
      }
    })
    // the mannequins, once the window's renderer is made
    let figures: PlanFigures | null = null
    void demoGL(box).then(async (gl) => {
      if (!alive) return
      const pf = new PlanFigures(gl)
      await gl.renderer.compileAsync(pf.scene, pf.camera)
      if (!alive) return pf.dispose()
      figures = pf
      pc.attach(pf)
    })
    // a press: on the selected figure's gumball or the figure itself, a move or a turn of it; else a click picks the
    // figure under it (or none) and a drag moves the plan
    type Drag = { handle: Handle; i: number; x0: number; y0: number; h0: number; sx: number; sy: number; a0: number }
    let press: { id: number; x: number; y: number; moved: boolean; drag: Drag | null } | null = null
    const angleAt = (x: number, y: number, c: { x: number; y: number }) => Math.atan2(-(y - c.y), x - c.x)
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const { run: r, selected: sel } = at.current
      let drag: Drag | null = null
      const p = r.people[sel]
      if (p && figures) {
        let handle = pc.handleAt(e.offsetX, e.offsetY)
        if (!handle && pc.pick(e.offsetX, e.offsetY) === sel) handle = 'xy'
        if (handle) {
          const c = pc.toScreen(p.x, p.y)
          drag = { handle, i: sel, x0: p.x, y0: p.y, h0: p.h, sx: e.offsetX, sy: e.offsetY, a0: angleAt(e.offsetX, e.offsetY, c) }
          pc.setGumball(handle, 1, 0)
          canvas.classList.add('is-moving')
        }
      }
      press = { id: e.pointerId, x: e.offsetX, y: e.offsetY, moved: false, drag }
      try {
        canvas.setPointerCapture(e.pointerId)
      } catch {
        // a pointer the page no longer knows
      }
    }
    const moved = (e: PointerEvent) => {
      if (press && press.id === e.pointerId) {
        const d = press.drag
        if (d) {
          press.moved = true
          if (d.handle === 'z') {
            const c = pc.toScreen(d.x0, d.y0)
            let turn = angleAt(e.offsetX, e.offsetY, c) - d.a0
            turn = Math.atan2(Math.sin(turn), Math.cos(turn))
            pc.setGumball('z', 1, turn)
            move.current(d.i, { h: d.h0 + turn }, false)
          } else {
            const dx = d.handle === 'y' ? 0 : e.offsetX - d.sx
            const dy = d.handle === 'x' ? 0 : e.offsetY - d.sy
            const step = pc.screenToPlanDelta(dx, dy)
            move.current(d.i, { x: d.x0 + step.x, y: d.y0 + step.y }, false)
          }
          return
        }
        const dx = e.offsetX - press.x
        const dy = e.offsetY - press.y
        if (press.moved || Math.hypot(dx, dy) > 4) {
          press.moved = true
          pc.pan(dx, dy)
          press.x = e.offsetX
          press.y = e.offsetY
          canvas.classList.add('is-panning')
        }
        return
      }
      // the gumball's handle under the cursor lights, as Rhino lights it
      const handle = pc.handleAt(e.offsetX, e.offsetY)
      pc.setGumball(handle, handle ? 1 : 0)
      const i = handle ? -1 : pc.pick(e.offsetX, e.offsetY)
      pc.setHover(i)
      canvas.classList.toggle('is-over', i >= 0)
      canvas.classList.toggle('is-handle', !!handle || (i >= 0 && i === at.current.selected && !!figures))
    }
    const up = (e: PointerEvent) => {
      if (!press || press.id !== e.pointerId) return
      const was = press
      press = null
      canvas.classList.remove('is-panning', 'is-moving')
      if (was.drag) {
        pc.setGumball(null, 0, 0)
        move.current(was.drag.i, {}, true)
        return
      }
      if (!was.moved && e.type === 'pointerup') {
        const i = pc.pick(e.offsetX, e.offsetY)
        if (i >= 0) pick.current(i)
      }
    }
    const leave = () => {
      pc.setHover(-1)
      if (!press) pc.setGumball(null, 0)
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', moved)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('pointerleave', leave)
    void readLayers(
      data.layers.map((l) => l.src),
      data.field.nx,
      data.field.ny,
    ).then((f) => {
      field.current = f
      setReady(true)
    })
    return () => {
      alive = false
      unfit()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', moved)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('pointerleave', leave)
      pc.dispose()
      figures?.dispose()
      canvas.remove()
      plan.current = null
    }
  }, [data])

  useEffect(() => {
    if (plan.current) plan.current.still = reduced
  }, [reduced])

  // the run's figures: a new run drops in (at once the first time, and with less motion), the same one moved stays
  const shown = useRef<string | null>(null)
  useEffect(() => {
    const pc = plan.current
    if (!pc) return
    pc.setPeople(run.people, shown.current !== null && shown.current !== run.id)
    shown.current = run.id
  }, [run])

  useEffect(() => {
    plan.current?.setPoses(states)
  }, [states])

  useEffect(() => {
    plan.current?.setLook(look, look === 'mannequin' ? [] : drawings)
  }, [look, drawings])

  useEffect(() => {
    const pc = plan.current
    if (!pc) return
    pc.select(selected)
    // a figure picked in the list is brought into view
    const p = at.current.run.people[selected]
    if (p && !pc.inView(selected)) pc.setView({ ...pc.view, cx: p.x, cy: p.y })
  }, [selected, run.id])

  useEffect(() => {
    const pc = plan.current
    const f = field.current
    if (!pc || !f || !ready) return
    pc.setField(f.values, f.floor, weightsOf(layers))
  }, [layers, ready])

  const zoom = (k: number) => plan.current?.zoom(k)
  return (
    <div className="demo-stage" ref={host}>
      <div className="demo-zoom" role="group" aria-label="Zoom">
        <button type="button" className="demo-zoom__btn" aria-label={DEMO_COPY.zoomIn} onClick={() => zoom(ZOOM_STEP)}>
          +
        </button>
        <button type="button" className="demo-zoom__btn" aria-label={DEMO_COPY.zoomOut} onClick={() => zoom(1 / ZOOM_STEP)}>
          âˆ’
        </button>
        <button
          type="button"
          className="demo-zoom__btn demo-zoom__fit"
          aria-label={DEMO_COPY.fit}
          onClick={() => plan.current && plan.current.setView(plan.current.fitView())}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
          </svg>
        </button>
      </div>
    </div>
  )
}

function Inspector({
  run,
  i,
  person,
  pose,
  spec,
  drawing,
  tab,
  lens,
  openings,
  reduced,
  onTab,
  onLens,
  onPose,
  onSpec,
}: {
  run: DemoRun
  i: number
  person: DemoPerson
  pose: V1Pose
  /** its joints bent away from the pose (null: none) */
  spec: PoseSpec | null
  /** what it is drawn as in the style chosen, in a line */
  drawing: string
  tab: Tab
  lens: LensId
  openings: readonly (number | null)[]
  reduced: boolean
  onTab: (t: Tab) => void
  onLens: (l: LensId) => void
  onPose: (p: V1Pose) => void
  onSpec: (s: PoseSpec, done: boolean) => void
}) {
  const body = BODIES[person.type]
  const rep = useMemo(() => reportOf({ ...reportedOf(run, i), openings }, lens), [run, i, openings, lens])
  const tabs: Tab[] = ['sees', 'pose']
  const aid = person.v1.aid
  return (
    <div className="demo-insp__in">
      <header className="demo-insp__head">
        <span className="pmsg__n demo-insp__badge" aria-hidden="true">
          {numberOf(i)}
        </span>
        <h3 className="demo-insp__title">
          <span className="visually-hidden">{nameOf({ n: numberOf(i) })}: </span>
          {body.label}
        </h3>
      </header>
      <dl className="demo-facts">
        <div>
          <dt>Height</dt>
          <dd>
            {person.height.toFixed(2)} m <span className="demo-facts__soft">{fmtFtIn(person.height)}</span>
          </dd>
        </div>
        <div>
          <dt>Aid</dt>
          <dd>{aid ? 'Wheelchair, 30 in clear' : 'None'}</dd>
        </div>
        <div>
          <dt>Eyes</dt>
          <dd>{person.sense.eye_height.toFixed(2)} m</dd>
        </div>
        <div className="demo-facts__wide">
          <dt>From the brief</dt>
          <dd>â€œ{person.phrase}â€</dd>
        </div>
        <div className="demo-facts__wide">
          <dt>{DEMO_COPY.drawnK}</dt>
          <dd>{drawing}</dd>
        </div>
      </dl>
      <div className="demo-tabs" role="tablist" aria-label="Inspector">
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`demo-tab-${t}`}
            aria-selected={tab === t}
            aria-controls={`demo-panel-${t}`}
            tabIndex={tab === t ? 0 : -1}
            className={`demo-tab${tab === t ? ' is-on' : ''}`}
            onClick={() => onTab(t)}
            onKeyDown={(e) => {
              if (withCommand(e)) return
              const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
              if (!step) return
              e.preventDefault()
              const next = tabs[(tabs.indexOf(t) + step + tabs.length) % tabs.length]
              onTab(next)
              document.getElementById(`demo-tab-${next}`)?.focus()
            }}
          >
            {DEMO_COPY.tabs[t]}
          </button>
        ))}
      </div>
      <div className="demo-tabpanel" role="tabpanel" id={`demo-panel-${tab}`} aria-labelledby={`demo-tab-${tab}`}>
        {tab === 'sees' ? (
          <div className="demo-sees">
            {/* no "Seen as placed" note since 2026-12-09: the readings follow the figure's pose and place live (demo/live.ts) */}
            {/* the lens: what the log entry looks for, the same for every figure; the sightlines drawn stay as they are */}
            <div className="demo-lens">
              <span className="demo-lens__k" id="demo-lens">
                Lens
              </span>
              <div className="demo-chips" role="radiogroup" aria-labelledby="demo-lens">
                {LENSES.map((l, k) => (
                  <button
                    key={l.id}
                    type="button"
                    role="radio"
                    aria-checked={l.id === lens}
                    tabIndex={l.id === lens ? 0 : -1}
                    className={`demo-chip demo-chip--sm${l.id === lens ? ' is-on' : ''}`}
                    onClick={() => onLens(l.id)}
                    onKeyDown={(e) => {
                      if (withCommand(e)) return
                      const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
                      if (!step) return
                      e.preventDefault()
                      const next = (k + step + LENSES.length) % LENSES.length
                      onLens(LENSES[next].id)
                      ;(e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus()
                    }}
                  >
                    {l.name}
                  </button>
                ))}
              </div>
            </div>
            {/* the Perceive window's log entry, as its feed shows the one chosen (sections/PerceiveWindow.tsx) */}
            <div className="pmsg is-on demo-pmsg" key={`${run.id}-${i}`}>
              <div className="pmsg__in">
                <span className="pmsg__from">
                  <span className="pmsg__n" aria-hidden="true">
                    {rep.n}
                  </span>
                  <b className="pmsg__who">{rep.who}</b>
                  <span className="pmsg__eyes">
                    <span className="visually-hidden">, eyes </span>
                    {rep.eyes}
                  </span>
                </span>
                <span className="pmsg__body">
                  <ReportTree r={rep} />
                </span>
              </div>
            </div>
            <ul className="visually-hidden">
              {person.sense.sights.map((s, k) => (
                <li key={k}>
                  {s.label}, {s.d.toFixed(1)} m
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <PosePanel person={person} pose={pose} spec={spec} reduced={reduced} onPose={onPose} onSpec={onSpec} />
        )}
      </div>
    </div>
  )
}

/** The Pose tab: the figure alone, its joints to bend with the gumball (a joint clicked, a ring dragged), and v1's
 *  poses under it as starting points (one picked sets every joint as the pose has it). The plan's mannequin and what
 *  it sees follow each bend. */
function PosePanel({
  person,
  pose,
  spec,
  reduced,
  onPose,
  onSpec,
}: {
  person: DemoPerson
  pose: V1Pose
  spec: PoseSpec | null
  reduced: boolean
  onPose: (p: V1Pose) => void
  onSpec: (s: PoseSpec, done: boolean) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<PoseView | null>(null)
  const shown = spec ?? baseSpec(person.type, pose)
  const want = useRef({ type: person.type, spec: shown, reduced })
  want.current = { type: person.type, spec: shown, reduced }
  const sent = useRef(onSpec)
  sent.current = onSpec
  const [on, setOn] = useState(false)
  const [taken, setTaken] = useState(false)
  const seated = person.v1.aid

  useEffect(() => {
    const box = host.current
    if (!box) return
    let alive = true
    const canvas = document.createElement('canvas')
    canvas.className = 'demo-pose__canvas'
    canvas.setAttribute('aria-hidden', 'true')
    box.appendChild(canvas)
    let stop: (() => void) | null = null
    let unfit: (() => void) | null = null
    let built: PoseView | null = null
    // a press: a ring of the joint taken turns it, a dot takes its joint, a drag elsewhere turns the figure
    let press: { id: number; x: number; kind: 'ring' | 'joint' | 'none'; last: PoseSpec | null } | null = null
    const down = (e: PointerEvent) => {
      const v = view.current
      if (!v || (e.pointerType === 'mouse' && e.button !== 0)) return
      const kind = v.press(e.offsetX, e.offsetY)
      setTaken(!!v.joint)
      press = { id: e.pointerId, x: e.offsetX, kind, last: null }
      canvas.classList.toggle('is-turning', kind === 'ring')
      try {
        canvas.setPointerCapture(e.pointerId)
      } catch {
        // a pointer the page no longer knows
      }
    }
    const moved = (e: PointerEvent) => {
      const v = view.current
      if (!v) return
      if (press && press.id === e.pointerId) {
        if (press.kind === 'ring') {
          const s = v.move(e.offsetX, e.offsetY)
          if (s) {
            press.last = s
            sent.current(s, false)
          }
        } else if (press.kind === 'none') {
          v.spin(e.offsetX - press.x)
          press.x = e.offsetX
        }
        return
      }
      v.move(e.offsetX, e.offsetY)
      canvas.classList.toggle('is-over', !!v.ringAt(e.offsetX, e.offsetY) || !!v.jointAt(e.offsetX, e.offsetY))
    }
    const up = (e: PointerEvent) => {
      if (!press || press.id !== e.pointerId) return
      const was = press
      press = null
      canvas.classList.remove('is-turning')
      if (was.kind === 'ring') {
        view.current?.release()
        if (was.last) sent.current(was.last, true)
      }
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', moved)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    void demoGL(box).then((gl) => {
      if (!alive) return
      const v = new PoseView(gl, canvas)
      built = v
      view.current = v
      // in development only, the view can be asked where a joint or a ring is (window.__demoPose), for a check
      if (import.meta.env.DEV) (window as { __demoPose?: PoseView }).__demoPose = v
      v.show(want.current.type, want.current.spec, false, want.current.reduced)
      unfit = watchSize(box, () => v.resize(box.clientWidth, box.clientHeight))
      const seen = watchView(box)
      const loop = loopWhileVisible(box, (dt) => {
        if (!seen.on) return
        v.frame(dt, want.current.reduced)
      })
      stop = () => {
        loop()
        seen.stop()
      }
      setOn(true)
    })
    return () => {
      alive = false
      stop?.()
      unfit?.()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', moved)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      view.current = null
      built?.dispose()
      canvas.remove()
    }
  }, [])

  // a pose picked eases in; a bend (the gumball's own, or another figure's joints) is shown as it is
  const was = useRef({ type: person.type, pose })
  const key = JSON.stringify(shown)
  useEffect(() => {
    const ease = was.current.type === person.type && was.current.pose !== pose
    was.current = { type: person.type, pose }
    view.current?.show(person.type, want.current.spec, ease, reduced)
  }, [person.type, pose, key, reduced, on])

  return (
    <div className="demo-pose">
      <div className={`demo-pose__view${on ? ' is-on' : ''}`} ref={host} role="img" aria-label={`${BODIES[person.type].label}, ${poseName(pose)}`} />
      <p className="demo-note demo-pose__hint">{taken ? DEMO_COPY.poseRing : DEMO_COPY.poseJoint}</p>
      {seated ? (
        <p className="demo-note">Seated in a wheelchair.</p>
      ) : (
        <div className="demo-poses" role="radiogroup" aria-label="Pose">
          {POSES.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={p.id === pose && !spec}
              className={`demo-chip demo-chip--sm${p.id === pose ? ' is-on' : ''}`}
              onClick={() => onPose(p.id)}
            >
              {p.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Status({ run, data, layers }: { run: DemoRun; data: DemoData; layers: { influence: number; shown: boolean }[] }) {
  const counts = typeCounts(run)
  return (
    <div className="demo-win__status" role="status">
      <span className="demo-status__main">
        <b>{run.people.length}</b> figures placed
      </span>
      {counts.map((c) => (
        <span key={c.type} className="demo-status__item">
          {c.label} <b>{c.n}</b>
        </span>
      ))}
      <span className="demo-status__right">
        {data.layers
          .map((l, k) => (layers[k]?.shown ? `${l.label} ${pct(layers[k].influence)}` : null))
          .filter(Boolean)
          .join(' Â· ') || 'No field shown'}
        {run.seed !== undefined ? <span className="demo-status__seed">Seed {run.seed}</span> : null}
      </span>
    </div>
  )
}

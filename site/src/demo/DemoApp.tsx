import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { useReducedMotion } from '../components/useReducedMotion'
import { LENS_DEFAULT, LENSES, lensOf, reportOf, type LensId } from '../perceive/reports'
import { nameOf } from '../perceive/perceptants'
import { DEMO_COPY } from '../sections/demoCopy'
import { PLUGINS } from '../sections/pluginsCopy'
import { LOOKS, lookSrc } from '../sections/renderStyles'
import type { PluginId } from '../story/loops'
import { BODIES } from '../three/body'
import { walkPose, type PoseSpec } from '../three/poses'
import { loopWhileVisible, watchView } from '../three/studio'
import { TYPE_IN_VIEW, typedCount } from './typing'
import { along, walkTime, type Handle } from '../walk/motion'
import { watchSize, withCommand } from '../zoom'
import { readBrief, summarise } from './brief'
import { behaviourOf, behavioursFor, counterOf, defaultBehaviour, figureAt, FRAMES, framesPerSecond, stepFrame, type BehaviourId } from './behaviours'
import { loadDemo, numberOf, pct, reportedOf, weightsOf, type DemoData, type DemoPerson, type DemoRun, type DemoSense, type V1Pose } from './data'
import { loadField, reachTo, type Field } from './field'
import { boxHeight, panelHeight, panelRoom } from './layout'
import { demoGL } from './gl'
import { chordOf, emptyHistory, record, redo, undo, type History } from './history'
import { toggleFull, watchFull } from './fullscreen'
import {
  AgainIcon,
  ChevronIcon,
  EyeIcon,
  FullIcon,
  LeaveFullIcon,
  MannequinSwatch,
  MinusIcon,
  MoreIcon,
  NextFrameIcon,
  OrbitIcon,
  PauseIcon,
  PlayIcon,
  PLUGIN_ICONS,
  PlusIcon,
  PrevFrameIcon,
  RedoIcon,
  TickIcon,
  UndoIcon,
} from './icons'
import { BODY_RADIUS_OF, DEFAULT_INFLUENCE, drawingOf, liveOf, liveRun, populatedRun, type LiveFigure } from './live'
import { PlanCanvas, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, type PlanLook, type View } from './planCanvas'
import { PlanFigures, type FigureState } from './planFigures'
import { loadPlans, planLine, SCALE_DEFAULT, SCALES, sheetBox, type SamplePlan, type Scale } from './plans'
import { populate, type LayerName } from './populate'
import { baseSpec, eyeDelta } from './poseEdit'
import { PoseView } from './poseView'
import { fitNear, headingAlong, pointAlong, wayAhead, wayTo, type Way } from './route'
import { SenseQueue } from './senseQueue'
import { DemoStage, RAIL } from './DemoStage'
import { WHEEL_EASE, wheelZoomOf } from './wheelZoom'
import PerceiveLog from './PerceiveLog'

/** The demo window's app, its new face (2026-12-09, the author's design; the window before it is demo/classic/, on the
 *  dev server at ?demo=classic): loaded once the section is near (sections/Demo.tsx). After Google's image editor (a
 *  calm full-bleed stage, a rounded prompt bar at its foot, a slim rail of tools) and Rhino's Layout, AutoCAD's paper
 *  space: a dark stage with a soft light on a white sheet in its middle, the plan drawn on it at a true scale (plans.ts
 *  `sheetOf`); the six plugins on a rail at the left (the site's order, How it works' steps), each opening a frosted
 *  panel of its controls beside it; the brief in a pill at the foot with Populate; undo and redo at the top right.
 *  It works the way the classic window does, on the same engine: a plan's data (public/data/demo.json or a sample
 *  plan's, demo/plans.json), a brief read by v1's reader (brief.ts) and placed by v1's Populate rule (populate.ts), a
 *  figure moved, turned, posed or walked reading its view again (sight.ts, off the page's thread: senseQueue.ts).
 *  No call leaves the browser but for those files. */

export { RAIL }
const NAME = Object.fromEntries(PLUGINS.map((p) => [p.id, p.name])) as Record<PluginId, string>
/** the panels that work on the selected figure */
const NEEDS_FIGURE: readonly PluginId[] = ['pose', 'animate', 'perceive']

/** the styles the Render panel offers, in its order: the mannequins, then v1's renders and the drawings made from them
 *  (sections/renderStyles.ts) */
export const PLAN_LOOKS: { id: PlanLook; name: string }[] = [
  { id: 'mannequin', name: 'Mannequin' },
  ...(['render', 'sketch', 'poche'] as const).map((id) => ({ id, name: LOOKS.find((l) => l.id === id)!.name })),
]

type LayerState = { influence: number; shown: boolean }
/** what a figure is set doing in the Pose panel's player, and the frame of it held (behaviours.ts) */
type Act = { id: BehaviourId; frame: number }

/** The window as one edit leaves it: what undo and redo step through (history.ts). */
export interface Doc {
  /** the sample plan shown (plans.ts `key`) */
  plan: string
  /** the run as placed: the plan's opening run, or the last one Populate placed */
  base: DemoRun
  /** each figure as it stands now, the joints bent away from its pose (null: none), and what it sees (null: as placed) */
  live: LiveFigure[]
  specs: (PoseSpec | null)[]
  senses: (DemoSense | null)[]
  /** each figure's behaviour and the frame of it held (null: the one its pose starts, at its first frame) */
  acts: (Act | null)[]
  layers: LayerState[]
  look: PlanLook
  lens: LensId
  /** the seed Populate takes next (v1's workbench: from 0, one more each time) */
  seed: number
  selected: number
}

/** a plan's data, once fetched */
interface Loaded {
  meta: SamplePlan
  data: DemoData
  field: Field
}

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

/** The figure a plan picked opens on: the one whose sightlines run to the most, people first, a drawn one before
 *  another (the window itself opens on its older person: OPENING_TYPE) */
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

/** The window's first figure: its older person selected, the gumball on and the sightlines drawn, no panel open
 *  (since 2026-12-09, the author's ask: figure 5, Elderly, on the Zurich flat; none selected for an hour before) */
const OPENING_TYPE = 'elderly'

/** A plan's opening window: its run as exported, the layers, style, lens and seed kept from `keep` where there is one;
 *  the window's first plan with its OPENING_TYPE figure selected, a plan picked after it with its opening figure. */
function docFor(key: string, data: DemoData, keep: Doc | null): Doc {
  const run = data.runs[0]
  return {
    plan: key,
    base: run,
    live: run.people.map(liveOf),
    specs: run.people.map(() => null),
    senses: run.people.map(() => null),
    acts: run.people.map(() => null),
    layers: keep?.layers ?? data.layers.map((l) => ({ influence: DEFAULT_INFLUENCE[l.name] ?? l.influence, shown: true })),
    look: keep?.look ?? 'mannequin',
    lens: keep?.lens ?? LENS_DEFAULT,
    // the next seed after the one the run was placed from (a sample plan opens on v1's Populate from seed 0)
    seed: Math.max(keep?.seed ?? 0, (run.seed ?? -1) + 1),
    selected: keep ? openingFigure(run) : run.people.findIndex((p) => p.type === OPENING_TYPE),
  }
}

/** figure `i`'s behaviour and frame: as set in the player, else the one its pose starts (behaviours.ts) at frame 0 */
function actOf(d: Doc, i: number): Act {
  const who = d.base.people[i]
  return d.acts[i] ?? { id: defaultBehaviour(who.type, d.live[i]?.pose ?? who.v1.pose), frame: 0 }
}

/** `d` with figure `i` set `u` (0..1) through behaviour `id`, frame `frame` held: its joints, the v1 pose its eyes are
 *  read from and how its eyes move from it (behaviours.ts `figureAt`), so its eye height and what it sees follow */
function withFrame(d: Doc, i: number, id: BehaviourId, frame: number, u = frame / FRAMES): Doc {
  const who = d.base.people[i]
  const f = d.live[i]
  if (!who || !f) return d
  const at = figureAt(who.type, who.v1.aid, f.pose, id, u)
  return {
    ...d,
    live: d.live.map((g, j) => (j === i ? { ...g, pose: at.pose, delta: at.delta } : g)),
    specs: d.specs.map((s, j) => (j === i ? at.spec : s)),
    acts: d.acts.map((a, j) => (j === i ? { id, frame } : a)),
  }
}
/** m a walk's cycle covers (two steps), for the gait shown while walking */
const STRIDE = 1.3
/** ms: the view easing to a fit, the sheet's change of shape */
const FIT_MS = 240
const MORPH_MS = 280

/** a walk under way: who, along which way, since when, and how the figure stood before it set off */
interface Walk {
  i: number
  way: Way
  t0: number
  was: { pose: V1Pose; delta: LiveFigure['delta']; spec: PoseSpec | null }
}

export default function DemoApp() {
  const [plans, setPlans] = useState<SamplePlan[] | null>(null)
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({})
  const [doc, setDocState] = useState<Doc | null>(null)
  const [hist, setHist] = useState<History<Doc>>(emptyHistory)
  // the window opens on the drawing alone: no panel open, so the sheet sits in the stage's middle
  const [panel, setPanel] = useState<PluginId | null>(null)
  const [scale, setScale] = useState<Scale>(SCALE_DEFAULT)
  /** the brief in the pill, and what the last Populate has to say (no one read, or fewer placed than read) */
  const [prompt, setPrompt] = useState('')
  /** the first plan's brief, typed into the pill the first time the window comes into view (typing.ts), as the
   *  opening types its own; a click in the pill or Populate ends it with the whole brief */
  const [typing, setTyping] = useState(false)
  const briefRef = useRef('')
  const typingRef = useRef(false)
  typingRef.current = typing
  const [said, setSaid] = useState<string | null>(null)
  /** the plan being fetched, the walk under way (for its readout) and a spot no way reaches */
  const [opening, setOpening] = useState<string | null>(null)
  const [walking, setWalking] = useState<{ i: number; s: number; length: number; done: boolean } | null>(null)
  const [noWay, setNoWay] = useState(false)
  const reduced = useReducedMotion()
  const reducedRef = useRef(reduced)
  reducedRef.current = reduced
  const queue = useRef<SenseQueue | null>(null)
  const docRef = useRef(doc)
  docRef.current = doc
  const histRef = useRef(hist)
  histRef.current = hist
  const loadedRef = useRef(loaded)
  loadedRef.current = loaded
  const walk = useRef<{ w: Walk; raf: number } | null>(null)
  const root = useRef<HTMLDivElement>(null)
  /** the window in the browser's full screen (its frame, sections/Demo.tsx), and the plan fitted to the sheet again */
  const [full, setFull] = useState(false)
  const fitter = useRef<() => void>(() => {})
  const frameOf = useCallback(() => root.current?.closest('.demo__frame') ?? root.current, [])
  useEffect(() => watchFull(frameOf, setFull), [frameOf])

  const setDoc = useCallback((fn: (d: Doc) => Doc) => {
    const d = docRef.current
    if (!d) return
    const next = fn(d)
    docRef.current = next
    setDocState(next)
  }, [])

  /** an edit: the window before it kept for undo, then the change */
  const edit = useCallback(
    (fn: (d: Doc) => Doc) => {
      const was = docRef.current
      if (!was) return
      const h = record(histRef.current, was)
      histRef.current = h
      setHist(h)
      setDoc(fn)
    },
    [setDoc],
  )

  /** a gesture (a drag, a slider pulled) is one step however long: kept once, at its first change */
  const gesture = useRef(false)
  const begin = useCallback(() => {
    if (gesture.current) return
    gesture.current = true
    const was = docRef.current
    if (!was) return
    const h = record(histRef.current, was)
    histRef.current = h
    setHist(h)
  }, [])
  const end = useCallback(() => {
    gesture.current = false
  }, [])

  /** a plan's data and field, fetched once */
  const fetchPlan = useCallback(async (meta: SamplePlan): Promise<Loaded> => {
    const had = loadedRef.current[meta.key]
    if (had) return had
    const [data, field] = await Promise.all([loadDemo(meta.src), loadField(meta.field)])
    const got = { meta, data, field }
    loadedRef.current = { ...loadedRef.current, [meta.key]: got }
    setLoaded(loadedRef.current)
    return got
  }, [])

  // the plans, then the first (the Zurich flat)
  useEffect(() => {
    let alive = true
    void loadPlans().then(async (list) => {
      if (!alive) return
      setPlans(list)
      const first = await fetchPlan(list[0])
      if (!alive) return
      const d = docFor(list[0].key, first.data, null)
      docRef.current = d
      setDocState(d)
      // the brief is typed in once the window is seen (the effect below); with less motion it stands written
      briefRef.current = first.data.runs[0].brief
      if (reducedRef.current) setPrompt(briefRef.current)
      else setTyping(true)
      // the other plans' data comes in behind it, so a plan picked opens at once
      for (const p of list.slice(1)) void fetchPlan(p)
    })
    return () => {
      alive = false
    }
  }, [fetchPlan])

  // the brief typed in, the first time the window is well in view: from an empty pill to the whole brief (typing.ts)
  useEffect(() => {
    const el = root.current
    if (!typing || !el) return
    let raf = 0
    let t0 = 0
    const tick = (now: number) => {
      if (!t0) t0 = now
      const full = briefRef.current
      const n = typedCount(full.length, (now - t0) / 1000)
      setPrompt(full.slice(0, n))
      if (n >= full.length) setTyping(false)
      else raf = requestAnimationFrame(tick)
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting || e.intersectionRatio < TYPE_IN_VIEW || raf) return
        io.disconnect()
        raf = requestAnimationFrame(tick)
      },
      { threshold: [0, TYPE_IN_VIEW, 1] },
    )
    io.observe(el)
    return () => {
      io.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [typing])
  /** the typing ended at once, the whole brief in the pill (a click in it, Populate, less motion) */
  const endTyping = useCallback(() => {
    if (!typingRef.current) return
    setTyping(false)
    setPrompt(briefRef.current)
  }, [])
  useEffect(() => {
    if (reduced) endTyping()
  }, [reduced, endTyping])

  const here = doc ? loaded[doc.plan] : undefined
  const data = here?.data ?? null
  const field = here?.field ?? null

  // what the figures see, worked out again as they change: one queue a plan
  useEffect(() => {
    if (!here) return
    const q = new SenseQueue(
      here.data,
      here.field,
      (i, s) =>
        setDoc((d) => {
          if (d.plan !== here.meta.key) return d
          const senses = [...d.senses]
          senses[i] = s
          return { ...d, senses }
        }),
      { demo: here.meta.src, field: here.meta.field },
    )
    queue.current = q
    return () => {
      q.dispose()
      queue.current = null
    }
  }, [here, setDoc])

  const run = useMemo(() => (doc ? liveRun(doc.base, doc.live, doc.senses) : null), [doc])
  /** m: each door's opening width, by the plan's index (the Accessibility lens and the CODE line) */
  const openings = useMemo(() => data?.plan.doors.map((d) => d.width ?? null) ?? [], [data])
  const selected = doc?.selected ?? -1
  const person = run && selected >= 0 ? (run.people[selected] ?? null) : null
  const states = useMemo<FigureState[]>(
    () => (run && doc ? run.people.map((p, i) => ({ type: p.type, x: p.x, y: p.y, h: p.h, spec: doc.specs[i] ?? baseSpec(p.type, doc.live[i]?.pose ?? p.v1.pose) })) : []),
    [run, doc],
  )
  const drawings = useMemo(() => (run && data && doc ? run.people.map((p, i) => drawingOf(data.drawings, p, doc.live[i]?.pose ?? p.v1.pose)) : []), [run, data, doc])

  /** the figures changed: what they see worked out again, `i`'s first (and only `i`'s while it is being dragged) */
  const changed = (d: Doc, i: number, all = true) => queue.current?.update(d.base.people, d.live, i, all)

  /** the walk under way stopped where it stands (`finish`: set down at its end, as it stood before it set off) */
  const stopWalk = useCallback((finish: boolean) => {
    const w = walk.current
    if (!w) return
    cancelAnimationFrame(w.raf)
    walk.current = null
    const { i, way, was } = w.w
    setDoc((d) => {
      const f = d.live[i]
      if (!f) return d
      const endAt = finish ? pointAlong(way, way.length) : { x: f.x, y: f.y }
      const h = finish ? headingAlong(way, way.length) : f.h
      const live = d.live.map((g, j) => (j === i ? { ...g, x: endAt.x, y: endAt.y, h, pose: was.pose, delta: was.delta } : g))
      const specs = d.specs.map((s, j) => (j === i ? was.spec : s))
      const next = { ...d, live, specs }
      queue.current?.update(next.base.people, next.live, i, true)
      return next
    })
    setWalking((v) => (v ? { ...v, done: true, s: finish ? v.length : v.s } : v))
  }, [setDoc])

  useEffect(() => () => {
    if (walk.current) cancelAnimationFrame(walk.current.raf)
  }, [])

  /** figure `i` moved (as far as its body fits on the way) or turned; `done` once let go */
  const onMove = (i: number, to: { x?: number; y?: number; h?: number }, done: boolean) => {
    const d = docRef.current
    const f = d?.live[i]
    if (!d || !f || !field) return
    if (to.x === undefined && to.h === undefined) {
      if (done) {
        if (gesture.current) changed(d, i, true)
        end()
      }
      return
    }
    if (walk.current?.w.i === i) stopWalk(false)
    begin()
    let { x, y } = f
    if (to.x !== undefined && to.y !== undefined) [x, y] = reachTo(field.fits, BODY_RADIUS_OF[d.base.people[i].type], f.x, f.y, to.x, to.y)
    setDoc((dd) => {
      const next = { ...dd, live: dd.live.map((g, j) => (j === i ? { ...g, x, y, h: to.h ?? g.h } : g)) }
      changed(next, i, done)
      return next
    })
    if (done) end()
  }

  /** a behaviour playing on figure `i` (the Pose panel's ▶): from frame `f0`, since `t0`, the frame it is on (`f`,
   *  fractional: the loop plays smoothly between its frames) */
  const play = useRef<{ i: number; id: BehaviourId; f0: number; t0: number; f: number; raf: number } | null>(null)
  const [playing, setPlaying] = useState<number | null>(null)

  /** the behaviour stopped where it is: the frame it was on held (its pose, its eye height and what it sees) */
  const stopPlay = useCallback(() => {
    const pl = play.current
    if (!pl) return
    cancelAnimationFrame(pl.raf)
    play.current = null
    setPlaying(null)
    const frame = Math.floor(pl.f) % FRAMES
    setDoc((d) => {
      if (!d.live[pl.i]) return d
      const next = withFrame(d, pl.i, pl.id, frame)
      queue.current?.update(next.base.people, next.live, pl.i, true)
      return next
    })
  }, [setDoc])

  /** figure `i`'s behaviour played from the frame it holds, on the panel's mannequin and on the plan, a loop until
   *  paused; the window before it kept for undo (`record`), never each frame */
  const startPlay = (i: number, record = true) => {
    const d = docRef.current
    if (!d || !d.live[i]) return
    if (walk.current) stopWalk(false)
    stopPlay()
    const act = actOf(docRef.current!, i)
    if (record) edit((dd) => dd)
    const fps = framesPerSecond(d.base.people[i].type, act.id)
    const pl = { i, id: act.id, f0: act.frame, t0: performance.now(), f: act.frame, raf: 0 }
    const tick = (now: number) => {
      if (play.current !== pl) return
      pl.f = (pl.f0 + ((now - pl.t0) / 1000) * fps) % FRAMES
      const frame = Math.floor(pl.f)
      setDoc((dd) => {
        const next = withFrame(dd, i, pl.id, frame, pl.f / FRAMES)
        queue.current?.update(next.base.people, next.live, i, false)
        return next
      })
      pl.raf = requestAnimationFrame(tick)
    }
    play.current = pl
    setPlaying(i)
    pl.raf = requestAnimationFrame(tick)
  }

  // the panel closed or another figure picked: the behaviour stops on the frame it was on
  useEffect(() => {
    if (play.current && (panel !== 'pose' || play.current.i !== selected)) stopPlay()
  }, [panel, selected, stopPlay])
  useEffect(() => () => {
    if (play.current) cancelAnimationFrame(play.current.raf)
  }, [])

  /** figure `i` set doing `id` (the player's dropdown), at its first frame; still playing if it was */
  const onBehaviour = (i: number, id: BehaviourId) => {
    const d = docRef.current
    if (!d || !behaviourOf(d.base.people[i].type, id)) return
    const was = play.current?.i === i
    stopPlay()
    if (walk.current?.w.i === i) stopWalk(false)
    edit((dd) => {
      const next = withFrame(dd, i, id, 0)
      changed(next, i)
      return next
    })
    if (was) startPlay(i, false)
  }

  /** figure `i` held at frame `frame` of its behaviour: a step (⏮ ⏭) one edit, a scrub (`gesture`) one however long */
  const onFrame = (i: number, frame: number, gesture: boolean) => {
    const d = docRef.current
    if (!d) return
    stopPlay()
    if (walk.current?.w.i === i) stopWalk(false)
    const id = actOf(docRef.current!, i).id
    const set = (dd: Doc) => {
      const next = withFrame(dd, i, id, frame)
      changed(next, i, !gesture)
      return next
    }
    if (gesture) {
      begin()
      setDoc(set)
    } else edit(set)
  }
  const onFrameDone = (i: number) => {
    const d = docRef.current
    if (d && gesture.current) changed(d, i, true)
    end()
  }

  /** figure `i` as the brief placed it: its pose, nothing bent, its behaviour the one its pose starts */
  const onResetPose = (i: number) => {
    stopPlay()
    if (walk.current?.w.i === i) stopWalk(false)
    edit((d) => {
      const pose = d.base.people[i]?.v1.pose
      if (!pose) return d
      const next = {
        ...d,
        live: d.live.map((g, j) => (j === i ? { ...g, pose, delta: null } : g)),
        specs: d.specs.map((s, j) => (j === i ? null : s)),
        acts: d.acts.map((a, j) => (j === i ? null : a)),
      }
      changed(next, i)
      return next
    })
  }

  /** figure `i`'s joints bent (the Pose panel's gumball); `done` once let go */
  const onSpec = (i: number, spec: PoseSpec, done: boolean) => {
    const d = docRef.current
    const f = d?.live[i]
    if (!d || !f) return
    begin()
    const type = d.base.people[i].type
    setDoc((dd) => {
      const next = {
        ...dd,
        live: dd.live.map((g, j) => (j === i ? { ...g, delta: eyeDelta(type, baseSpec(type, f.pose), spec) } : g)),
        specs: dd.specs.map((s, j) => (j === i ? spec : s)),
      }
      changed(next, i, done)
      return next
    })
    if (done) end()
  }

  /** the brief read by v1's reader and its people placed by v1's Populate rule, from the next seed */
  const onPopulate = (brief = prompt) => {
    const d = docRef.current
    if (!d || !data || !field) return
    const read = readBrief(brief)
    if (!read.people.length) {
      setSaid(DEMO_COPY.noOne)
      return
    }
    stopWalk(false)
    stopPlay()
    // a wheelchair's clearance for everyone if anyone uses one (v1's Automatic Populate)
    const body = field.populate.bodies[read.people.some((p) => p.aid) ? 1 : 0]
    const influence = Object.fromEntries(data.layers.map((l, k) => [l.name, d.layers[k]?.influence ?? 0])) as Record<LayerName, number>
    const got = populate(body, field.populate.grid, read.people.length, influence, d.seed)
    const people = read.people.slice(0, got.placed.length)
    const next = populatedRun(data, brief, summarise(read.people), read.notes, people, got.placed, d.seed, body.radius)
    const placed = next.people.map(liveOf)
    edit((dd) => ({ ...dd, seed: dd.seed + 1, base: next, live: placed, specs: placed.map(() => null), senses: placed.map(() => null), acts: placed.map(() => null), selected: placed.length ? 0 : -1 }))
    setSaid(got.short ? DEMO_COPY.short.replace('{k}', String(got.placed.length)).replace('{n}', String(read.people.length)) : null)
    setWalking(null)
    queue.current?.clear()
    queue.current?.update(next.people, placed, 0)
  }

  /** a sample plan picked: its run as exported, the layers, style and lens kept */
  const onPlan = async (key: string) => {
    const d = docRef.current
    const meta = plans?.find((p) => p.key === key)
    if (!d || !meta || key === d.plan) return
    setOpening(key)
    const got = await fetchPlan(meta)
    setOpening(null)
    stopWalk(false)
    stopPlay()
    edit((dd) => docFor(key, got.data, dd))
    setSaid(null)
    setWalking(null)
  }

  /** the selected figure sent walking to (x, y) by the shortest way its body fits */
  const onSend = (x: number, y: number) => {
    const d = docRef.current
    if (!d || !field || d.selected < 0) return
    const i = d.selected
    const f = d.live[i]
    if (!f) return
    if (walk.current) stopWalk(false)
    stopPlay()
    const at = docRef.current!.live[i]
    const who = d.base.people[i]
    const way = wayTo(field.fits, BODY_RADIUS_OF[who.type], at.x, at.y, x, y)
    if (!way || way.length < 0.05) {
      setNoWay(true)
      return
    }
    setNoWay(false)
    edit((dd) => dd)
    const was = { pose: at.pose, delta: at.delta, spec: docRef.current!.specs[i] }
    const w: Walk = { i, way, t0: performance.now(), was }
    const T = walkTime(way.length)
    const elderly = who.type === 'elderly'
    const seated = who.type === 'wheelchair'
    setWalking({ i, s: 0, length: way.length, done: false })
    const step = (now: number) => {
      const t = reduced ? T : (now - w.t0) / 1000
      if (t >= T) {
        walk.current = { w, raf: 0 }
        stopWalk(true)
        return
      }
      const s = along(t, way.length)
      const p = pointAlong(way, s)
      const h = headingAlong(way, s)
      setDoc((dd) => {
        const live = dd.live.map((g, j) => (j === i ? { ...g, x: p.x, y: p.y, h, pose: seated ? g.pose : ('walk' as V1Pose), delta: seated ? g.delta : null } : g))
        const specs = seated ? dd.specs : dd.specs.map((sp, j) => (j === i ? walkPose(s / STRIDE + 0.3, 1, elderly) : sp))
        const next = { ...dd, live, specs }
        queue.current?.update(next.base.people, next.live, i, false)
        return next
      })
      setWalking({ i, s, length: way.length, done: false })
      walk.current = { w, raf: requestAnimationFrame(step) }
    }
    walk.current = { w, raf: requestAnimationFrame(step) }
  }

  /** back or forward one step */
  const step = (which: 'undo' | 'redo') => {
    const d = docRef.current
    if (!d) return
    stopWalk(false)
    stopPlay()
    const now = docRef.current!
    const r = which === 'undo' ? undo(histRef.current, now) : redo(histRef.current, now)
    if (!r) return
    histRef.current = r.h
    setHist(r.h)
    docRef.current = r.to
    setDocState(r.to)
    setWalking(null)
    setSaid(null)
    // what each figure sees, worked out again where they stand now (the plan's own queue once it is shown)
    if (r.to.plan === now.plan) {
      queue.current?.clear()
      queue.current?.update(r.to.base.people, r.to.live, r.to.selected, true)
    }
  }

  const select = (i: number) => setDoc((d) => ({ ...d, selected: i }))
  const toggle = (id: PluginId) => setPanel((p) => (p === id ? null : id))

  /** keys anywhere in the window: undo and redo (the brief's box keeps its own), Esc closes the panel */
  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const chord = chordOf(e)
    if (chord) {
      const t = e.target as HTMLElement
      if (t.closest('textarea, input[type="text"]')) return
      e.preventDefault()
      step(chord)
      return
    }
    if (withCommand(e)) return
    // 0 fits the plan to the sheet again (a plain 0: Ctrl/Cmd+0 stays the browser's zoom), but in a box that takes words
    if (e.key === '0' && !e.altKey && !e.shiftKey && !(e.target as HTMLElement).closest('textarea, input')) {
      e.preventDefault()
      fitter.current()
      return
    }
    if (e.key === 'Escape' && panel) {
      e.preventDefault()
      const at = panel
      setPanel(null)
      root.current?.querySelector<HTMLElement>(`[data-plugin="${at}"]`)?.focus()
    }
  }

  if (!doc || !data || !run || !plans || !here) return <DemoStage loading />
  return (
    // tabIndex -1: a click on the stage gives the window the focus, so its keys (undo, redo, 0 to fit) answer
    <div className={`ws${full ? ' is-full' : ''}`} ref={root} role="region" aria-label={DEMO_COPY.label} tabIndex={-1} onKeyDown={onKey}>
      <PlanArea
        data={data}
        planKey={doc.plan}
        run={run}
        states={states}
        look={doc.look}
        drawings={drawings}
        layers={doc.layers}
        selected={selected}
        scale={scale}
        panelOpen={!!panel}
        animate={panel === 'animate' && selected >= 0}
        route={walking && !walking.done && walk.current ? walk.current.w.way : null}
        walkedS={walking?.s ?? 0}
        reach={(x, y) => !!(field && person && fitNear(field.fits, BODY_RADIUS_OF[person.type], x, y))}
        onPick={select}
        onMove={onMove}
        onSend={onSend}
        reduced={reduced}
        full={full}
        onFull={() => toggleFull(frameOf())}
        fitter={fitter}
      />

      <nav className="ws-rail" aria-label={DEMO_COPY.rail}>
        {RAIL.map((id, k) => {
          const Icon = PLUGIN_ICONS[id]
          const on = panel === id
          return (
            <button
              key={id}
              type="button"
              data-plugin={id}
              className={`ws-rail__btn${on ? ' is-on' : ''}`}
              aria-label={NAME[id]}
              aria-expanded={on}
              aria-controls={on ? 'ws-panel' : undefined}
              onClick={() => toggle(id)}
              onKeyDown={(e) => {
                if (withCommand(e)) return
                const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
                if (!by) return
                e.preventDefault()
                const next = RAIL[(k + by + RAIL.length) % RAIL.length]
                root.current?.querySelector<HTMLElement>(`[data-plugin="${next}"]`)?.focus()
              }}
            >
              <Icon />
              <span className="ws-tip" aria-hidden="true">
                {NAME[id]}
              </span>
            </button>
          )
        })}
      </nav>

      {panel ? (
        <Panel
          id={panel}
          onClose={() => setPanel(null)}
          tools={panel === 'perceive' && person ? <LensPick lens={doc.lens} onLens={(l) => edit((d) => ({ ...d, lens: l }))} /> : null}
        >
          {NEEDS_FIGURE.includes(panel) && !person ? (
            <p className="ws-hint">{DEMO_COPY.pickOne}</p>
          ) : panel === 'compose' ? (
            <ComposePanel plans={plans} at={doc.plan} opening={opening} scale={scale} onPlan={(k) => void onPlan(k)} onScale={setScale} />
          ) : panel === 'populate' ? (
            <PopulatePanel
              data={data}
              run={run}
              doc={doc}
              ready={!!field}
              onAgain={() => onPopulate(doc.base.brief)}
              onLayers={(layers, gesture) => (gesture ? (begin(), setDoc((d) => ({ ...d, layers }))) : edit((d) => ({ ...d, layers })))}
              onLayersDone={end}
            />
          ) : panel === 'pose' && person ? (
            <PosePanel
              i={selected}
              person={person}
              pose={doc.live[selected]?.pose ?? person.v1.pose}
              spec={doc.specs[selected] ?? null}
              act={actOf(doc, selected)}
              playing={playing === selected}
              reduced={reduced}
              onBehaviour={(id) => onBehaviour(selected, id)}
              onPlay={() => (playing === selected ? stopPlay() : startPlay(selected))}
              onFrame={(f, gesture) => onFrame(selected, f, gesture)}
              onFrameDone={() => onFrameDone(selected)}
              onResetPose={() => onResetPose(selected)}
              onSpec={(s, done) => onSpec(selected, s, done)}
            />
          ) : panel === 'animate' && person ? (
            <AnimatePanel run={run} i={selected} person={person} walking={walking} noWay={noWay} openings={openings} doors={data.entrances.length} lens={doc.lens} />
          ) : panel === 'perceive' && person ? (
            <PerceivePanel run={run} i={selected} person={person} lens={doc.lens} openings={openings} doors={data.entrances.length} />
          ) : panel === 'render' ? (
            <RenderPanel data={data} person={person} look={doc.look} onLook={(l) => edit((d) => ({ ...d, look: l }))} />
          ) : null}
        </Panel>
      ) : null}

      <div className="ws-history">
        <button type="button" className="ws-round" aria-label={DEMO_COPY.undo} title={`${DEMO_COPY.undo} (Ctrl+Z)`} disabled={!hist.past.length} onClick={() => step('undo')}>
          <UndoIcon />
        </button>
        <button type="button" className="ws-round" aria-label={DEMO_COPY.redo} title={`${DEMO_COPY.redo} (Ctrl+Shift+Z)`} disabled={!hist.future.length} onClick={() => step('redo')}>
          <RedoIcon />
        </button>
      </div>

      {/* the foot, in the middle of the stage: what the last Populate has to say, just over the pill */}
      <div className="ws-foot">
        {said ? (
          <p className="ws-said" role="status">
            {said}
          </p>
        ) : null}
        <Pill
          prompt={prompt}
          ready={!!field}
          typing={typing}
          onFocus={endTyping}
          onPrompt={(s) => {
            setPrompt(s)
            if (said) setSaid(null)
          }}
          onPopulate={() => {
            // pressed while the brief is still being typed: the whole brief, as it would stand
            if (typingRef.current) {
              endTyping()
              onPopulate(briefRef.current)
            } else onPopulate()
          }}
        />
      </div>
    </div>
  )
}

/** The open plugin's panel, beside the rail and with its middle on the rail's (both on the stage's middle, demo.css
 *  .ws-panel): as tall as its content, never taller than the stage less the same room at its top and foot (the inset,
 *  or clear of the pill where the pill reaches under it, layout.ts `panelRoom`), past that its body scrolls. It stays
 *  as the plugin changes, its height easing to the new content's (the rail never moves), the content fading in. `tools`:
 *  a control of the plugin's in its head, between the title and the close button (Perceive's lens). */
function Panel({ id, onClose, tools, children }: { id: PluginId; onClose: () => void; tools?: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState<{ h: number; m: number } | null>(null)
  // measured before it is drawn, and again as its content, its plugin, the stage or the pill changes
  useLayoutEffect(() => {
    const p = box.current
    const b = body.current
    const stage = p?.parentElement
    if (!p || !b || !stage) return
    const foot = stage.querySelector<HTMLElement>('.ws-foot')
    const pill = foot?.querySelector<HTMLElement>('.ws-pill')
    const measure = () => {
      const H = stage.clientHeight
      const inset = parseFloat(getComputedStyle(stage).getPropertyValue('--ws-gap')) || 16
      // the pill's left edge and top in the stage's frame (its foot sits at the stage's middle, moved back half its width)
      const at = foot && pill ? { left: foot.offsetLeft - foot.offsetWidth / 2, top: foot.offsetTop + pill.offsetTop } : null
      const m = panelRoom(H, p.offsetLeft + p.offsetWidth, at, inset)
      const h = panelHeight(b.offsetTop + b.scrollHeight + p.offsetHeight - p.clientHeight, H - 2 * m)
      setFit((was) => (was && was.h === h && was.m === m ? was : { h, m }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(stage)
    if (pill) ro.observe(pill)
    for (const el of p.querySelectorAll('.ws-panel__head, .ws-panel__fill')) ro.observe(el)
    return () => ro.disconnect()
  }, [id])
  // more below, past the room: the body's foot fades (again as it scrolls, and once the height has eased)
  const more = () => {
    const b = body.current
    if (b) b.classList.toggle('is-more', b.scrollTop + b.clientHeight < b.scrollHeight - 2)
  }
  useLayoutEffect(more, [fit])
  return (
    <section
      className={`ws-panel ws-panel--${id}`}
      id="ws-panel"
      aria-labelledby="ws-panel-title"
      ref={box}
      style={fit ? ({ height: fit.h, '--ws-panel-m': `${fit.m}px` } as CSSProperties) : undefined}
      onTransitionEnd={(e) => e.target === e.currentTarget && more()}
    >
      <header className="ws-panel__head">
        <h3 className="ws-panel__title" id="ws-panel-title">
          {NAME[id]}
        </h3>
        {tools}
        <button type="button" className="ws-x" aria-label={DEMO_COPY.close} onClick={onClose}>
          <svg className="ws-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6L18 18M18 6L6 18" />
          </svg>
        </button>
      </header>
      <div className="ws-panel__body" ref={body} onScroll={more}>
        <div className="ws-panel__fill" key={id}>
          {children}
        </div>
      </div>
    </section>
  )
}

/** The prompt pill: the brief (v1's live demo's to start, typed in as the window first comes into view, with a caret
 *  at its end while it types; as tall as its words to three lines, then it scrolls with no bar), and Populate, in the
 *  pill's middle however many lines the brief takes. Enter places them, Shift+Enter breaks the line. */
function Pill({
  prompt,
  ready,
  typing,
  onFocus,
  onPrompt,
  onPopulate,
}: {
  prompt: string
  ready: boolean
  typing: boolean
  onFocus: () => void
  onPrompt: (s: string) => void
  onPopulate: () => void
}) {
  const box = useRef<HTMLTextAreaElement>(null)
  // the box as tall as its words, before the pill is drawn; again when the pill's width changes (full screen, a resize)
  useLayoutEffect(() => {
    const t = box.current
    if (!t) return
    const size = () => {
      const css = getComputedStyle(t)
      t.style.height = '0px'
      const { h, scrolls } = boxHeight(t.scrollHeight, parseFloat(css.lineHeight), parseFloat(css.paddingTop) + parseFloat(css.paddingBottom))
      t.style.height = `${h}px`
      t.classList.toggle('is-scrolling', scrolls)
    }
    size()
    let w = t.clientWidth
    const ro = new ResizeObserver(() => {
      if (t.clientWidth === w) return
      w = t.clientWidth
      size()
    })
    ro.observe(t)
    return () => ro.disconnect()
  }, [prompt])
  return (
    <form
      className="ws-pill"
      onSubmit={(e) => {
        e.preventDefault()
        onPopulate()
      }}
    >
      <div className={`ws-pill__field${typing ? ' is-typing' : ''}`}>
      <textarea
        ref={box}
        className="ws-pill__box"
        aria-label={DEMO_COPY.promptLabel}
        placeholder={typing ? '' : DEMO_COPY.placeholder}
        rows={1}
        value={prompt}
        spellCheck={false}
        onFocus={onFocus}
        onPointerDown={onFocus}
        onChange={(e) => onPrompt(e.currentTarget.value)}
        onKeyDown={(e) => {
          // Enter places them, as a chat box sends (Ctrl/Cmd+Enter too); Shift+Enter breaks the line
          if (e.key !== 'Enter' || e.shiftKey || (withCommand(e) && !(e.ctrlKey || e.metaKey))) return
          e.preventDefault()
          onPopulate()
        }}
      />
      {/* while it types: the brief drawn over the box with a caret at its end (the box's own text clear under it) */}
      {typing && (
        <div className="ws-pill__show" aria-hidden="true">
          {prompt}
          <span className="ws-pill__caret" />
        </div>
      )}
      </div>
      <button type="submit" className="ws-pill__go" disabled={!ready}>
        {DEMO_COPY.populate}
      </button>
    </form>
  )
}

/** a figure's line at a panel's head: its number and its type, and `aside` at its right (Perceive's: its eyes) */
function Who({ i, person, aside }: { i: number; person: DemoPerson; aside?: ReactNode }) {
  return (
    <div className="ws-who">
      <span className="ws-badge" aria-hidden="true">
        {numberOf(i)}
      </span>
      <span className="ws-who__name">
        <span className="visually-hidden">{nameOf({ n: numberOf(i) })}: </span>
        {BODIES[person.type].label}
      </span>
      {aside ? <span className="ws-who__aside">{aside}</span> : null}
    </div>
  )
}

/** a small mono label over a group of controls */
const Label = ({ id, children }: { id?: string; children: ReactNode }) => (
  <h4 className="ws-label" id={id}>
    {children}
  </h4>
)

/** Compose: the sample plans, each a thumbnail with its name and area; and the drawing scale on the sheet. No labels
 *  over them: the thumbnails are plans and 1:100 is a scale. */
function ComposePanel({ plans, at, opening, scale, onPlan, onScale }: { plans: SamplePlan[]; at: string; opening: string | null; scale: Scale; onPlan: (k: string) => void; onScale: (s: Scale) => void }) {
  return (
    <>
      <div className="ws-plans" role="radiogroup" aria-label={DEMO_COPY.plans}>
        {plans.map((p, k) => (
          <button
            key={p.key}
            type="button"
            role="radio"
            aria-checked={p.key === at}
            tabIndex={p.key === at ? 0 : -1}
            className={`ws-plan-card${p.key === at ? ' is-on' : ''}${opening === p.key ? ' is-opening' : ''}`}
            onClick={() => onPlan(p.key)}
            onKeyDown={(e) => {
              if (withCommand(e)) return
              const by = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
              if (!by) return
              e.preventDefault()
              const next = (k + by + plans.length) % plans.length
              ;(e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus()
            }}
          >
            <span className="ws-plan-card__pic">
              <svg viewBox={`-6 -6 112 112`} aria-hidden="true" preserveAspectRatio="xMidYMid meet">
                <path d={p.outline} />
              </svg>
            </span>
            <span className="ws-plan-card__name">
              {p.name}
              {p.place ? <span className="ws-plan-card__place"> · {p.place}</span> : null}
            </span>
            <span className="ws-plan-card__line">{planLine(p)}</span>
          </button>
        ))}
      </div>
      <Seg label={DEMO_COPY.scale} items={SCALES.map((s) => ({ id: s, name: `1:${s}` }))} at={scale} onPick={onScale} />
    </>
  )
}

/** a switch of a few words, arrow keys among them; `label` its name to a screen reader */
function Seg<T extends string | number>({ label, items, at, onPick }: { label: string; items: { id: T; name: ReactNode }[]; at: T; onPick: (id: T) => void }) {
  return (
    <div className="ws-seg" role="radiogroup" aria-label={label}>
      {items.map((it, k) => (
        <button
          key={String(it.id)}
          type="button"
          role="radio"
          aria-checked={it.id === at}
          tabIndex={it.id === at ? 0 : -1}
          className={`ws-seg__btn${it.id === at ? ' is-on' : ''}`}
          onClick={() => onPick(it.id)}
          onKeyDown={(e) => {
            if (withCommand(e)) return
            const by = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
            if (!by) return
            e.preventDefault()
            const next = (k + by + items.length) % items.length
            onPick(items[next].id)
            ;(e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus()
          }}
        >
          {it.name}
        </button>
      ))}
    </div>
  )
}

/** Populate: the layers it places by (an eye and an influence each), and Again (the same brief from the next seed) at
 *  its foot. No list of the figures (the author's ask, 2026-12-09): a figure is picked on the plan. */
function PopulatePanel({
  data,
  run,
  doc,
  ready,
  onAgain,
  onLayers,
  onLayersDone,
}: {
  data: DemoData
  run: DemoRun
  doc: Doc
  ready: boolean
  onAgain: () => void
  onLayers: (l: LayerState[], gesture: boolean) => void
  onLayersDone: () => void
}) {
  const set = (k: number, patch: Partial<LayerState>, gesture: boolean) => onLayers(doc.layers.map((l, j) => (j === k ? { ...l, ...patch } : l)), gesture)
  return (
    <>
      <Label>
        <span title={DEMO_COPY.layersNote}>{DEMO_COPY.layers}</span>
      </Label>
      <ul className="ws-layers">
        {data.layers.map((l, k) => {
          const s = doc.layers[k]
          if (!s) return null
          return (
            <li key={l.name} className={`ws-layer${s.shown ? '' : ' is-off'}`} title={l.summary}>
              <button type="button" className="ws-eye" aria-pressed={s.shown} aria-label={`Show ${l.label}`} onClick={() => set(k, { shown: !s.shown }, false)}>
                <EyeIcon open={s.shown} />
              </button>
              <label className="ws-layer__name" htmlFor={`ws-layer-${l.name}`}>
                {l.label}
              </label>
              <span className="ws-layer__pct" aria-hidden="true">
                {pct(s.influence)}
              </span>
              <input
                id={`ws-layer-${l.name}`}
                className="ws-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(s.influence * 100)}
                aria-valuetext={`${pct(s.influence)} influence`}
                style={{ '--at': `${s.influence * 100}%` } as CSSProperties}
                onChange={(e) => set(k, { influence: Number(e.currentTarget.value) / 100 }, true)}
                onPointerUp={onLayersDone}
                onKeyUp={onLayersDone}
                onBlur={onLayersDone}
              />
            </li>
          )
        })}
      </ul>

      {/* Again: the same brief placed from the next seed, under the layers it places by */}
      <button type="button" className="ws-btn ws-btn--again" disabled={!ready} onClick={onAgain} aria-label={DEMO_COPY.againLabel} title={DEMO_COPY.againLabel}>
        <AgainIcon />
        {DEMO_COPY.again}
      </button>
      {run.notes.length ? <p className="ws-note">{run.notes.join(' ')}</p> : null}
    </>
  )
}

/** The lens, one for every figure: a small menu in the Perceive panel's head ("Lens General ▾", in the Pose player's
 *  dropdown style), each lens named with what it looks for under its name. It replaces the row of five chips and the
 *  report's LENS branch (2026-12-09, the author's ask): the head shows the lens, the report what it found. */
function LensPick({ lens, onLens }: { lens: LensId; onLens: (l: LensId) => void }) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const now = lensOf(lens)
  const close = (back: boolean) => {
    setOpen(false)
    if (back) btn.current?.focus()
  }
  return (
    <div className="ws-lens">
      <button
        ref={btn}
        type="button"
        className="ws-pick ws-pick--lens"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${DEMO_COPY.lens}: ${now.name}`}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="ws-pick__k" aria-hidden="true">
          {DEMO_COPY.lens}
        </span>
        <span className="ws-pick__name">{now.name}</span>
        <ChevronIcon />
      </button>
      {open ? (
        <Menu
          className="ws-menu--lens"
          label={DEMO_COPY.lens}
          items={LENSES.map((l) => ({ id: l.id, name: l.name, note: l.says, on: l.id === lens }))}
          onPick={(id) => {
            close(true)
            onLens(id as LensId)
          }}
          onClose={close}
        />
      ) : null}
    </div>
  )
}

/** Perceive: the selected figure's report (perceive/reports.ts `reportOf`, under the lens picked in the panel's head)
 *  as the agent's log, drawn for the dark panel (PerceiveLog.tsx): the figure's badge, type and eyes, then the tree. */
function PerceivePanel({ run, i, person, lens, openings, doors }: { run: DemoRun; i: number; person: DemoPerson; lens: LensId; openings: readonly (number | null)[]; doors: number }) {
  const rep = useMemo(() => reportOf({ ...reportedOf(run, i, doors), openings }, lens), [run, i, openings, lens, doors])
  return (
    <>
      <Who
        i={i}
        person={person}
        aside={
          <>
            <span className="ws-who__k">{DEMO_COPY.eyes}</span> {rep.eyes}
          </>
        }
      />
      <PerceiveLog r={rep} />
      <ul className="visually-hidden">
        {person.sense.sights.map((s, k) => (
          <li key={k}>
            {s.label}, {s.d.toFixed(1)} m
          </li>
        ))}
      </ul>
    </>
  )
}

/** Animate: the selected figure, how far along its walk, and what it sees as it goes (the report's readings and check,
 *  worked out again with each step). */
function AnimatePanel({
  run,
  i,
  person,
  walking,
  noWay,
  openings,
  doors,
  lens,
}: {
  run: DemoRun
  i: number
  person: DemoPerson
  walking: { i: number; s: number; length: number; done: boolean } | null
  noWay: boolean
  openings: readonly (number | null)[]
  doors: number
  lens: LensId
}) {
  const rep = useMemo(() => reportOf({ ...reportedOf(run, i, doors), openings }, lens), [run, i, openings, lens, doors])
  const mine = walking && walking.i === i ? walking : null
  return (
    <>
      <Who i={i} person={person} />
      {/* before a walk, the one line that says how to start one; then how far along it is */}
      <div className={`ws-walk${mine ? '' : ' is-idle'}`} aria-live="polite">
        {mine ? (
          <>
            <span className="ws-walk__k">{mine.done ? DEMO_COPY.walked : DEMO_COPY.walking}</span>
            <span className="ws-walk__n">{mine.done ? `${mine.length.toFixed(1)} m` : `${mine.s.toFixed(1)} of ${mine.length.toFixed(1)} m`}</span>
            <span className="ws-walk__bar" aria-hidden="true">
              <span style={{ transform: `scaleX(${mine.s / Math.max(1e-6, mine.length)})` }} />
            </span>
          </>
        ) : (
          <span className="ws-walk__hint">{DEMO_COPY.walkHint}</span>
        )}
      </div>
      {noWay ? <p className="ws-note">{DEMO_COPY.noWay}</p> : null}
      <dl className="ws-stats">
        {rep.stats.map((s) => (
          <div key={s.key}>
            <dt>{s.label}</dt>
            <dd>{s.value}</dd>
          </div>
        ))}
      </dl>
      <p className={`ws-flag ws-flag--${rep.flag.tone}`}>{rep.flag.text}</p>
    </>
  )
}

/** Render: every figure drawn in one style, crossfading; each style shown by a figure drawn in it. */
function RenderPanel({ data, person, look, onLook }: { data: DemoData; person: DemoPerson | null; look: PlanLook; onLook: (l: PlanLook) => void }) {
  // the drawing each style is shown by: the selected figure's, or the household's first
  const d = person ? drawingOf(data.drawings, person, person.v1.pose) : null
  const key = d?.key ?? data.drawings[0]?.key
  return (
    <>
      <div className="ws-looks" role="radiogroup" aria-label={DEMO_COPY.style}>
        {PLAN_LOOKS.map((l, k) => (
          <button
            key={l.id}
            type="button"
            role="radio"
            aria-checked={l.id === look}
            tabIndex={l.id === look ? 0 : -1}
            className={`ws-look${l.id === look ? ' is-on' : ''}`}
            onClick={() => onLook(l.id)}
            onKeyDown={(e) => {
              if (withCommand(e)) return
              const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
              if (!step) return
              e.preventDefault()
              const next = (k + step + PLAN_LOOKS.length) % PLAN_LOOKS.length
              onLook(PLAN_LOOKS[next].id)
              ;(e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus()
            }}
          >
            <span className="ws-look__pic">{l.id === 'mannequin' || !key ? <MannequinSwatch /> : <img src={lookSrc(key, l.id)} alt="" loading="lazy" decoding="async" />}</span>
            <span className="ws-look__name">{l.name}</span>
          </button>
        ))}
      </div>
    </>
  )
}

/** Pose: a small player (the author's ask, 2026-12-09, after a mannequin preview with a floating toolbar): the figure
 *  alone in a 3D view, with a frosted bar over its top (the behaviour, the orbit, ⋮) and one over its foot (a frame
 *  back, play or pause, a frame on, the scrub and the frame counter). ▶ plays the behaviour as a loop of FRAMES frames
 *  on this mannequin and on the figure on the plan (behaviours.ts); ⏸ holds the frame it is on as the figure's pose
 *  (its eye height and what it sees follow, as with any pose). While paused a joint clicked takes the gumball and a
 *  ring dragged bends it, as before; with the orbit on, a drag orbits the view instead. ⋮: reset the pose (as the
 *  brief placed it) or the view. */
function PosePanel({
  i,
  person,
  pose,
  spec,
  act,
  playing,
  reduced,
  onBehaviour,
  onPlay,
  onFrame,
  onFrameDone,
  onResetPose,
  onSpec,
}: {
  i: number
  person: DemoPerson
  pose: V1Pose
  spec: PoseSpec | null
  act: Act
  playing: boolean
  reduced: boolean
  onBehaviour: (id: BehaviourId) => void
  onPlay: () => void
  onFrame: (frame: number, gesture: boolean) => void
  onFrameDone: () => void
  onResetPose: () => void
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
  const [orbit, setOrbit] = useState(false)
  const [menu, setMenu] = useState<'pick' | 'more' | null>(null)
  const pickBtn = useRef<HTMLButtonElement>(null)
  const moreBtn = useRef<HTMLButtonElement>(null)
  /** what a press on the view does: orbit, or (paused) take a joint */
  const mode = useRef({ orbit, playing })
  mode.current = { orbit, playing }
  const list = behavioursFor(person.type)
  const now = behaviourOf(person.type, act.id) ?? list[0]

  useEffect(() => {
    const box = host.current
    if (!box) return
    let alive = true
    const canvas = document.createElement('canvas')
    canvas.className = 'ws-pose__canvas'
    canvas.setAttribute('aria-hidden', 'true')
    box.appendChild(canvas)
    let stop: (() => void) | null = null
    let unfit: (() => void) | null = null
    let built: PoseView | null = null
    // a press: with the orbit on, a drag orbits the view; else (paused) a ring of the joint taken turns it, a dot takes
    // its joint, a press elsewhere lets the joint go
    let press: { id: number; x: number; y: number; kind: 'ring' | 'joint' | 'none' | 'orbit'; last: PoseSpec | null } | null = null
    const down = (e: PointerEvent) => {
      const v = view.current
      if (!v || (e.pointerType === 'mouse' && e.button !== 0)) return
      let kind: 'ring' | 'joint' | 'none' | 'orbit' = 'orbit'
      if (!mode.current.orbit) {
        if (mode.current.playing) return
        kind = v.press(e.offsetX, e.offsetY)
        setTaken(!!v.joint)
      }
      press = { id: e.pointerId, x: e.offsetX, y: e.offsetY, kind, last: null }
      canvas.classList.toggle('is-turning', kind === 'ring' || kind === 'orbit')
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
        } else if (press.kind === 'orbit') {
          v.orbit(e.offsetX - press.x, e.offsetY - press.y)
          press.x = e.offsetX
          press.y = e.offsetY
        }
        return
      }
      if (mode.current.orbit || mode.current.playing) {
        canvas.classList.remove('is-over')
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
      // held still at three-quarters on (orbited by hand), framed taller than square for the bars over it
      const v = new PoseView(gl, canvas, { turning: false, halfH: POSE_HALF_H, lookY: POSE_LOOK_Y })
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

  // a behaviour playing: the joint taken let go (its rings gone until it is paused)
  useEffect(() => {
    if (!playing) return
    view.current?.letGo()
    setTaken(false)
  }, [playing])

  // a behaviour picked eases in; a frame, a bend (the gumball's own, or another figure's joints) is shown as it is
  const was = useRef({ type: person.type, pose })
  const key = JSON.stringify(shown)
  useEffect(() => {
    const ease = was.current.type === person.type && was.current.pose !== pose && !playing
    was.current = { type: person.type, pose }
    view.current?.show(person.type, want.current.spec, ease, reduced)
  }, [person.type, pose, key, reduced, on, playing])

  const closeMenu = (back: boolean) => {
    const at = menu
    setMenu(null)
    if (back) (at === 'more' ? moreBtn : pickBtn).current?.focus()
  }
  const frame = act.frame

  return (
    <>
      <Who i={i} person={person} />
      <div className={`ws-player${orbit ? ' is-orbit' : ''}${playing ? ' is-playing' : ''}`}>
        <div className={`ws-pose__view${on ? ' is-on' : ''}`} ref={host} role="img" aria-label={`${BODIES[person.type].label}, ${now.name}, frame ${counterOf(frame)}`}>
          {/* the hint under the top bar, while a joint can be taken */}
          {playing || orbit ? null : (
            <span className="ws-pose__hint" aria-hidden="true">
              {taken ? DEMO_COPY.poseRing : DEMO_COPY.poseJoint}
            </span>
          )}
        </div>

        {/* the bar over the view's top: what it is doing; the orbit and the menu */}
        <div className="ws-player__bar ws-player__bar--top">
          <button
            ref={pickBtn}
            type="button"
            className="ws-pick"
            aria-haspopup="menu"
            aria-expanded={menu === 'pick'}
            aria-label={`${DEMO_COPY.behaviour}: ${now.name}`}
            onClick={() => setMenu((m) => (m === 'pick' ? null : 'pick'))}
          >
            <span className="ws-pick__name">{now.name}</span>
            <ChevronIcon />
          </button>
          <button
            type="button"
            className={`ws-tool${orbit ? ' is-on' : ''}`}
            aria-pressed={orbit}
            aria-label={DEMO_COPY.orbit}
            title={DEMO_COPY.orbit}
            onClick={() => {
              setOrbit((o) => !o)
              view.current?.letGo()
              setTaken(false)
            }}
          >
            <OrbitIcon />
          </button>
          <button
            ref={moreBtn}
            type="button"
            className="ws-tool"
            aria-haspopup="menu"
            aria-expanded={menu === 'more'}
            aria-label={DEMO_COPY.more}
            title={DEMO_COPY.more}
            onClick={() => setMenu((m) => (m === 'more' ? null : 'more'))}
          >
            <MoreIcon />
          </button>
        </div>
        {menu === 'pick' ? (
          <Menu
            className="ws-menu--pick"
            label={DEMO_COPY.behaviour}
            items={list.map((b) => ({ id: b.id, name: b.name, on: b.id === now.id }))}
            onPick={(id) => {
              closeMenu(true)
              onBehaviour(id as BehaviourId)
            }}
            onClose={closeMenu}
          />
        ) : menu === 'more' ? (
          <Menu
            className="ws-menu--more"
            label={DEMO_COPY.more}
            items={[
              { id: 'pose', name: DEMO_COPY.resetPose },
              { id: 'view', name: DEMO_COPY.resetView },
            ]}
            onPick={(id) => {
              closeMenu(true)
              if (id === 'pose') onResetPose()
              else view.current?.resetView()
            }}
            onClose={closeMenu}
          />
        ) : null}

        {/* the bar over the view's foot: a frame back, play or pause, a frame on, the scrub and the counter */}
        <div className="ws-player__bar ws-player__bar--foot">
          <button type="button" className="ws-tool" aria-label={DEMO_COPY.prevFrame} title={DEMO_COPY.prevFrame} onClick={() => onFrame(stepFrame(frame, -1), false)}>
            <PrevFrameIcon />
          </button>
          <button type="button" className="ws-tool ws-tool--play" aria-label={playing ? DEMO_COPY.pause : DEMO_COPY.play} title={playing ? DEMO_COPY.pause : DEMO_COPY.play} onClick={onPlay}>
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button type="button" className="ws-tool" aria-label={DEMO_COPY.nextFrame} title={DEMO_COPY.nextFrame} onClick={() => onFrame(stepFrame(frame, 1), false)}>
            <NextFrameIcon />
          </button>
          <input
            className="ws-scrub"
            type="range"
            min={0}
            max={FRAMES - 1}
            step={1}
            value={frame}
            aria-label={DEMO_COPY.frame}
            aria-valuetext={counterOf(frame)}
            style={{ '--at': `${(frame / (FRAMES - 1)) * 100}%` } as CSSProperties}
            onChange={(e) => onFrame(Number(e.currentTarget.value), true)}
            onPointerUp={onFrameDone}
            onKeyUp={onFrameDone}
            onBlur={onFrameDone}
          />
          <span className="ws-player__count" aria-hidden="true">
            {counterOf(frame)}
          </span>
        </div>
      </div>
    </>
  )
}

/** m the Pose panel's view takes in above and below the point it looks at, and that point's height (poseView.ts HALF_H
 *  and LOOK_AT are the square view's): room for its two bars, and the hint under the top one, over a standing figure's
 *  raised hand (2.1 m) and clear of its feet */
const POSE_HALF_H = 1.55
const POSE_LOOK_Y = 1

/** A small frosted menu under its button (the player's behaviours, its ⋮, Perceive's lens; an item's `note` a quiet
 *  line under its name): the item chosen (or the first) takes the
 *  focus, the arrow keys walk it, Enter picks, Esc closes it and gives the focus back, a press outside closes it. */
function Menu({
  className,
  label,
  items,
  onPick,
  onClose,
}: {
  className: string
  label: string
  items: { id: string; name: string; on?: boolean; note?: string }[]
  onPick: (id: string) => void
  onClose: (back: boolean) => void
}) {
  const box = useRef<HTMLUListElement>(null)
  const closing = useRef(onClose)
  closing.current = onClose
  useEffect(() => {
    const ul = box.current
    if (!ul) return
    const all = ul.querySelectorAll<HTMLElement>('[role^="menuitem"]')
    all[Math.max(0, [...all].findIndex((el) => el.getAttribute('aria-checked') === 'true'))]?.focus()
    // a press outside it (but on the button that opened it, which closes it itself)
    const away = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null
      if (!t || ul.contains(t) || t.closest('[aria-expanded="true"]')) return
      closing.current(false)
    }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [])
  const radio = items.some((it) => it.on !== undefined)
  return (
    <ul
      className={`ws-menu ${className}`}
      role="menu"
      aria-label={label}
      ref={box}
      onKeyDown={(e) => {
        if (withCommand(e)) return
        const all = [...(box.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])]
        const k = all.indexOf(document.activeElement as HTMLElement)
        const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (by) {
          e.preventDefault()
          all[(k + by + all.length) % all.length]?.focus()
        } else if (e.key === 'Home' || e.key === 'End') {
          e.preventDefault()
          all[e.key === 'Home' ? 0 : all.length - 1]?.focus()
        } else if (e.key === 'Escape') {
          // the menu closes, not the panel
          e.preventDefault()
          e.stopPropagation()
          onClose(true)
        } else if (e.key === 'Tab') onClose(false)
      }}
    >
      {items.map((it) => (
        <li key={it.id} role="none">
          <button
            type="button"
            role={radio ? 'menuitemradio' : 'menuitem'}
            aria-checked={radio ? !!it.on : undefined}
            tabIndex={-1}
            className={`ws-menu__item${it.on ? ' is-on' : ''}`}
            onClick={() => onPick(it.id)}
          >
            {radio ? <span className="ws-menu__tick">{it.on ? <TickIcon /> : null}</span> : null}
            {it.note ? (
              <span className="ws-menu__text">
                {it.name}
                <span className="ws-menu__note">{it.note}</span>
              </span>
            ) : (
              it.name
            )}
          </button>
        </li>
      ))}
    </ul>
  )
}

/** The stage: the sheet with the plan drawn on it at its scale (the drawing only), the field, the figures; the plan's
 *  pan and zoom (a drag on it moves it, + / − / fit, Ctrl + wheel or a pinch over it zooms about the pointer; a plain
 *  wheel stays the page's). */
function PlanArea({
  data,
  planKey,
  run,
  states,
  look,
  drawings,
  layers,
  selected,
  scale,
  panelOpen,
  animate,
  route,
  walkedS,
  reach,
  onPick,
  onMove,
  onSend,
  reduced,
  full,
  onFull,
  fitter,
}: {
  data: DemoData
  planKey: string
  run: DemoRun
  states: FigureState[]
  look: PlanLook
  drawings: ReturnType<typeof drawingOf>[]
  layers: LayerState[]
  selected: number
  scale: Scale
  panelOpen: boolean
  /** a click on the floor sends the selected figure walking there (the Animate panel open) */
  animate: boolean
  route: Way | null
  walkedS: number
  reach: (x: number, y: number) => boolean
  onPick: (i: number) => void
  onMove: (i: number, to: { x?: number; y?: number; h?: number }, done: boolean) => void
  onSend: (x: number, y: number) => void
  reduced: boolean
  /** the window in the browser's full screen; the button that puts it there and takes it out */
  full: boolean
  onFull: () => void
  /** the plan fitted to the sheet again, for the window's keys (0) */
  fitter: { current: () => void }
}) {
  const host = useRef<HTMLDivElement>(null)
  const sheetEl = useRef<HTMLDivElement>(null)
  const plan = useRef<PlanCanvas | null>(null)
  const field = useRef<{ values: Float32Array[]; floor: Uint8Array } | null>(null)
  const [ready, setReady] = useState(0)
  const cb = useRef({ onPick, onMove, onSend, reach })
  cb.current = { onPick, onMove, onSend, reach }
  const at = useRef({ run, selected, animate, scale, panelOpen, reduced })
  at.current = { run, selected, animate, scale, panelOpen, reduced }
  /** the view is the fitted one (no pan or zoom since): a panel opening or the stage resizing fits it again */
  const fitted = useRef(true)
  const tween = useRef(0)

  /** the view that fits the sheet in the stage, clear of the rail, the open panel and the pill */
  const fitView = (pc: PlanCanvas): View => {
    const { w, h } = pc.size
    const css = host.current ? getComputedStyle(host.current) : null
    const px = (name: string, or: number) => parseFloat(css?.getPropertyValue(name) ?? '') || or
    const rail = px('--ws-fit-rail', 76)
    const left = at.current.panelOpen ? px('--ws-fit-panel', 392) : rail
    const right = at.current.panelOpen ? px('--ws-fit-side', 28) : rail
    const top = px('--ws-fit-top', 30)
    // clear of the pill as tall as the brief has made it (one to three lines)
    // (the stage fills the window, the pill sits in the foot: their offsets are in the stage's frame)
    const foot = host.current?.parentElement?.querySelector<HTMLElement>('.ws-foot')
    const pill = foot?.querySelector<HTMLElement>('.ws-pill')
    const room = foot && pill ? h - (foot.offsetTop + pill.offsetTop) + px('--ws-fit-pill', 14) : 0
    const bottom = Math.max(px('--ws-fit-foot', 98), room)
    const box = sheetBox(pc.turnedBox(), at.current.scale)
    const aw = Math.max(80, w - left - right)
    const ah = Math.max(80, h - top - bottom)
    const s = Math.min(aw / (box.u1 - box.u0), ah / (box.v1 - box.v0))
    // in the stage's middle where the sheet, so placed, still clears the rail and the panel (a wide stage, full screen)
    const half = ((box.u1 - box.u0) * s) / 2
    const cx = w / 2 - half >= left && w / 2 + half <= w - right ? w / 2 : left + aw / 2
    return pc.viewAt(box, s, cx, top + ah / 2)
  }

  /** fit the sheet, easing there unless `now` (or with less motion) */
  const fit = (now: boolean) => {
    const pc = plan.current
    if (!pc) return
    fitted.current = true
    cancelAnimationFrame(tween.current)
    const to = fitView(pc)
    if (now || at.current.reduced) return pc.setView(to)
    const from = pc.view
    const t0 = performance.now()
    const go = (t: number) => {
      const k = Math.min(1, (t - t0) / FIT_MS)
      const e = 1 - (1 - k) ** 3
      // the scale eased as a ratio, so a zoom reads even
      pc.setView({ cx: from.cx + (to.cx - from.cx) * e, cy: from.cy + (to.cy - from.cy) * e, s: from.s * (to.s / from.s) ** e })
      if (k < 1) tween.current = requestAnimationFrame(go)
    }
    tween.current = requestAnimationFrame(go)
  }
  const fitRef = useRef(fit)
  fitRef.current = fit
  fitter.current = () => fitRef.current(false)

  // the canvas, made once a plan; the sheet under it changes shape to the new plan's
  useEffect(() => {
    const box = host.current
    const sheet = sheetEl.current
    if (!box || !sheet) return
    let alive = true
    const canvas = document.createElement('canvas')
    canvas.className = 'ws-plan'
    canvas.setAttribute('aria-hidden', 'true')
    box.appendChild(canvas)
    const pc = new PlanCanvas(canvas, data.plan, data.field)
    plan.current = pc
    pc.still = at.current.reduced
    // in development only, the plan can be asked where a figure is drawn (window.__demoPlan.toScreen), for a check
    if (import.meta.env.DEV) (window as { __demoPlan?: PlanCanvas }).__demoPlan = pc
    // the sheet laid under the plan in the frame it is drawn (paper space: its size from the plan's and the scale)
    let last = ''
    pc.onDraw = () => {
      const { u0, v1, u1, v0 } = sheetBox(pc.turnedBox(), at.current.scale)
      const tl = pc.turnedToScreen(u0, v1)
      const k = pc.view.s
      const css = `${tl.x.toFixed(2)}|${tl.y.toFixed(2)}|${((u1 - u0) * k).toFixed(2)}|${((v1 - v0) * k).toFixed(2)}`
      if (css === last) return
      last = css
      sheet.style.left = `${tl.x}px`
      sheet.style.top = `${tl.y}px`
      sheet.style.width = `${(u1 - u0) * k}px`
      sheet.style.height = `${(v1 - v0) * k}px`
    }
    // a plan after the first: the sheet eases to its shape
    if (sheet.dataset.plan && sheet.dataset.plan !== planKey && !at.current.reduced) {
      sheet.classList.add('is-morph')
      window.setTimeout(() => sheet.classList.remove('is-morph'), MORPH_MS + 40)
    }
    sheet.dataset.plan = planKey
    let first = true
    const unfit = watchSize(box, () => {
      pc.resize(box.clientWidth, box.clientHeight)
      if (first && box.clientWidth) {
        first = false
        fitRef.current(true)
      } else if (fitted.current) fitRef.current(true)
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
    // figure under it (or, with Animate open, sends the selected one walking there) and a drag moves the plan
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
            cb.current.onMove(d.i, { h: d.h0 + turn }, false)
          } else {
            const dx = d.handle === 'y' ? 0 : e.offsetX - d.sx
            const dy = d.handle === 'x' ? 0 : e.offsetY - d.sy
            const step = pc.screenToPlanDelta(dx, dy)
            cb.current.onMove(d.i, { x: d.x0 + step.x, y: d.y0 + step.y }, false)
          }
          return
        }
        const dx = e.offsetX - press.x
        const dy = e.offsetY - press.y
        if (press.moved || Math.hypot(dx, dy) > 4) {
          press.moved = true
          fitted.current = false
          cancelAnimationFrame(tween.current)
          pc.pan(dx, dy)
          press.x = e.offsetX
          press.y = e.offsetY
          canvas.classList.add('is-panning')
          pc.setAim(null)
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
      // with Animate open, the spot the selected figure would walk to
      const aiming = at.current.animate && !handle && i < 0
      canvas.classList.toggle('is-aiming', aiming)
      if (aiming) {
        const q = pc.toPlan(e.offsetX, e.offsetY)
        pc.setAim({ x: q.x, y: q.y, ok: cb.current.reach(q.x, q.y) })
      } else pc.setAim(null)
    }
    const up = (e: PointerEvent) => {
      if (!press || press.id !== e.pointerId) return
      const was = press
      press = null
      canvas.classList.remove('is-panning', 'is-moving')
      if (was.drag) {
        pc.setGumball(null, 0, 0)
        cb.current.onMove(was.drag.i, {}, true)
        return
      }
      if (!was.moved && e.type === 'pointerup') {
        const i = pc.pick(e.offsetX, e.offsetY)
        if (i >= 0) cb.current.onPick(i)
        else if (at.current.animate) {
          const q = pc.toPlan(e.offsetX, e.offsetY)
          cb.current.onSend(q.x, q.y)
        }
      }
    }
    // a double-click on the empty floor fits the plan to the sheet again (with Animate open a click sends the figure)
    const twice = (e: MouseEvent) => {
      if (at.current.animate || pc.handleAt(e.offsetX, e.offsetY) || pc.pick(e.offsetX, e.offsetY) >= 0) return
      fitRef.current(false)
    }
    const leave = () => {
      pc.setHover(-1)
      pc.setAim(null)
      if (!press) pc.setGumball(null, 0)
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', moved)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('pointerleave', leave)
    canvas.addEventListener('dblclick', twice)
    // Ctrl + wheel over the stage (a trackpad's pinch arrives as one) zooms the plan about the pointer, eased; a plain
    // wheel is left to the page (it scrolls) and Ctrl + wheel anywhere else to the browser (wheelZoom.ts): the stage
    // only, and not passive, so it can keep the browser's page zoom from it here
    let goal = 1
    let toward = { x: 0, y: 0 }
    let easing = 0
    const ease = () => {
      const k = Math.abs(Math.log(goal)) < 0.002 ? goal : goal ** WHEEL_EASE
      pc.zoom(k, toward)
      goal /= k
      easing = goal === 1 ? 0 : requestAnimationFrame(ease)
    }
    const wheel = (e: WheelEvent) => {
      const k = wheelZoomOf(e)
      if (k === null) return
      e.preventDefault()
      fitted.current = false
      cancelAnimationFrame(tween.current)
      // about the pointer over the plan (the canvas fills the stage); over the zoom buttons, about the middle
      toward = e.target === canvas ? { x: e.offsetX, y: e.offsetY } : { x: pc.size.w / 2, y: pc.size.h / 2 }
      // no further than the plan's zoom goes
      goal = Math.max(ZOOM_MIN / pc.view.s, Math.min(ZOOM_MAX / pc.view.s, goal * k))
      if (at.current.reduced) {
        pc.zoom(goal, toward)
        goal = 1
      } else if (!easing) easing = requestAnimationFrame(ease)
    }
    box.addEventListener('wheel', wheel, { passive: false })
    field.current = null
    void readLayers(
      data.layers.map((l) => l.src),
      data.field.nx,
      data.field.ny,
    ).then((f) => {
      if (!alive) return
      field.current = f
      setReady((n) => n + 1)
    })
    return () => {
      alive = false
      unfit()
      cancelAnimationFrame(tween.current)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', moved)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('pointerleave', leave)
      canvas.removeEventListener('dblclick', twice)
      box.removeEventListener('wheel', wheel)
      cancelAnimationFrame(easing)
      pc.onDraw = null
      pc.dispose()
      figures?.dispose()
      canvas.remove()
      plan.current = null
    }
    // the canvas is made again for a new plan only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  useEffect(() => {
    if (plan.current) plan.current.still = reduced
  }, [reduced, data])

  // the run's figures: a new run drops in (at once the first time, and with less motion), the same one moved stays
  const shown = useRef<string | null>(null)
  useEffect(() => {
    const pc = plan.current
    if (!pc) return
    pc.setPeople(run.people, shown.current !== null && shown.current !== `${planKey}/${run.id}`)
    shown.current = `${planKey}/${run.id}`
  }, [run, planKey, data])

  useEffect(() => {
    plan.current?.setPoses(states)
  }, [states, data])

  useEffect(() => {
    plan.current?.setLook(look, look === 'mannequin' ? [] : drawings)
  }, [look, drawings, data])

  useEffect(() => {
    const pc = plan.current
    if (!pc) return
    pc.select(selected)
    // a figure picked (on the plan, or by undo) is brought into view
    const p = at.current.run.people[selected]
    if (p && !pc.inView(selected, 90)) {
      fitted.current = false
      pc.setView({ ...pc.view, cx: p.x, cy: p.y })
    }
  }, [selected, run.id, data])

  useEffect(() => {
    const pc = plan.current
    const f = field.current
    if (!pc || !f || !ready) return
    pc.setField(f.values, f.floor, weightsOf(layers))
  }, [layers, ready, data])

  // the walk's way still ahead
  useEffect(() => {
    plan.current?.setRoute(route ? wayAhead(route, walkedS) : null)
  }, [route, walkedS])

  // the panel opening or closing, or another scale: the sheet fitted again, if it was
  useEffect(() => {
    if (fitted.current) fitRef.current(false)
  }, [panelOpen, scale])

  // into full screen or out of it: the sheet fitted to the new stage, panned or zoomed before or not (at once: the
  // stage has just changed size; the resize that follows fits it again)
  const wasFull = useRef(full)
  useEffect(() => {
    if (wasFull.current === full) return
    wasFull.current = full
    fitted.current = true
    const raf = requestAnimationFrame(() => fitRef.current(true))
    return () => cancelAnimationFrame(raf)
  }, [full])

  // the Animate panel closed: no spot aimed at
  useEffect(() => {
    if (!animate) plan.current?.setAim(null)
  }, [animate])

  const zoom = (k: number) => {
    fitted.current = false
    cancelAnimationFrame(tween.current)
    plan.current?.zoom(k)
  }
  return (
    <div className="ws-stage" ref={host}>
      {/* the paper: the drawing only, nothing printed on it (the plan's name, area and scale are Compose's) */}
      <div className="ws-sheet" ref={sheetEl} />

      <div className="ws-zoom" role="group" aria-label="Zoom">
        <button type="button" className="ws-round ws-round--sm" aria-label={DEMO_COPY.zoomIn} onClick={() => zoom(ZOOM_STEP)}>
          <PlusIcon />
        </button>
        <button type="button" className="ws-round ws-round--sm" aria-label={DEMO_COPY.zoomOut} onClick={() => zoom(1 / ZOOM_STEP)}>
          <MinusIcon />
        </button>
        {/* the whole window in the browser's full screen, and out of it (Esc too); 0 or a double-click on the floor fits */}
        <button type="button" className="ws-round ws-round--sm" aria-label={full ? DEMO_COPY.leaveFull : DEMO_COPY.full} title={full ? DEMO_COPY.leaveFull : DEMO_COPY.full} aria-pressed={full} onClick={onFull}>
          {full ? <LeaveFullIcon /> : <FullIcon />}
        </button>
      </div>
    </div>
  )
}

import type { Grid, Plan } from '../data'
import type { Checks, Reading, SightTo } from '../perceive/perceptants'
import type { Reported } from '../perceive/reports'
import { BODIES, type BodyType } from '../three/body'
import type { PoseName } from '../three/poses'
import type { Look } from '../sections/renderStyles'

/** What the demo window shows (sections/Demo.tsx, demo/DemoApp.tsx), exported once by scripts/export_demo.py
 *  (public/data/demo.json): v1's live-demo flat (a Swiss Dwellings flat in Zurich) and its layers; three briefs on it,
 *  each read by v1's brief reader: the live demo's household where its author placed them, each with the render v1
 *  made of it (household.json), and two more placed by v1's Automatic Populate (ADR 0117); and what each figure sees,
 *  by v1's Sense step (ADR 0087, 0089). Plan metres, y up. Kept free of components and of three.js, so the tests can
 *  read it. */

/** the poses v1's brief reader deals (web/src/brief.ts PoseName; web/src/mannequin/poses.ts draws them) */
export type V1Pose = 'stand' | 'walk' | 'reach' | 'read' | 'crouch' | 'talk'
export type V1Type = 'child' | 'teenager' | 'adult' | 'elderly'

export interface DemoSense {
  /** the eyes (x, y, z up) and the line of sight, as v1's Sense step casts them */
  eye: [number, number, number]
  forward: [number, number, number]
  /** the head's top (v1's eye frame), to look again from */
  up: [number, number, number]
  eye_height: number
  /** the room its eyes are in, as the site names it */
  room: string | null
  readings: Reading[]
  /** its sightlines, nearest first */
  sights: SightTo[]
  /** how many people are in its sight, however far */
  in_view: number
  /** m: the nearer of the flat's entrance doors in its sight, or null (the flat has no desk or benches to check) */
  checks: Pick<Checks, 'entrance'>
}

export interface DemoPerson {
  x: number
  y: number
  /** heading, radians counter-clockwise from +x */
  h: number
  /** the layers' mean where it stands (the drop-in's order) */
  value: number
  /** the site's body */
  type: BodyType
  /** what v1's reader read: its type, its pose and whether it uses a wheelchair */
  v1: { type: V1Type; pose: V1Pose; aid: boolean }
  /** m: the type's standing height (v1's userTypes.ts `heightOf`) */
  height: number
  /** the brief's phrase it was read from */
  phrase: string
  /** the render v1's Render stage made of it (public/renders/): the household's members only */
  render?: string
  sense: DemoSense
}

export interface DemoRun {
  id: string
  /** the chip's words */
  chip: string
  brief: string
  /** what v1's reader read, as v1's workbench says it ("2 adults, 1 teenager, 1 child") */
  summary: string
  notes: string[]
  /** how many it read */
  read: number
  /** where its people stand: where the live demo's author placed the household, or by v1's Populate */
  placed: 'household' | 'populate'
  /** Populate's seed and the body it placed at (a wheelchair's for everyone if anyone uses one), m */
  seed?: number
  body_radius?: number
  /** the layers' influence Populate placed it at (the sample plans' runs: the window's opening sliders) */
  influence?: Record<string, number>
  people: DemoPerson[]
}

export interface DemoLayer {
  name: string
  label: string
  summary: string
  /** the workbench's default influence, 0..1 (ADR 0045, 0051) */
  influence: number
  /** its image for the flat: grey = value, alpha = floor (export_clinic.py `save_layer`) */
  src: string
}

export interface DemoData {
  source: string
  plan_id: string
  /** the flat, as household.json has it */
  plan: Plan
  /** the plan's doors that are the flat's entrance doors */
  entrances: number[]
  layers: DemoLayer[]
  field: Grid
  runs: DemoRun[]
  /** each v1 type's eyes in each pose, as v1's Sense step finds them (key "<type>|<pose>", and "wheelchair"), in the
   *  figure's frame: `at` from its feet (x left, y up, z forward), `gaze` and `up` directions */
  eyes: Record<string, { at: [number, number, number]; gaze: [number, number, number]; up: [number, number, number] }>
  /** m: each v1 type's standing height (v1's userTypes.ts `heightOf`) */
  heights: Record<V1Type, number>
  /** the renders v1 made of the household, each with what it shows and half its square's side (m, the body at its
   *  middle, its front up the image) */
  drawings: { key: string; type: V1Type; pose: V1Pose; half: number }[]
  /** the plan's spaces, in its order, as the site names them, and each one's floor less its walls, m2 */
  rooms: { name: string; area: number }[]
}

/** the Zurich flat's file: the classic window's only plan, and the new window's first (demo/plans.json lists the rest) */
export const DEMO_SRC = '/data/demo.json'
const loaded = new Map<string, Promise<DemoData>>()
/** A plan's demo data, fetched once a file (the Zurich flat's unless another is named; always a /data/ file). */
export function loadDemo(src: string = DEMO_SRC): Promise<DemoData> {
  if (!src.startsWith('/data/')) throw new Error(`not a /data/ file: ${src}`)
  let p = loaded.get(src)
  if (!p) {
    p = fetch(src).then((r) => r.json() as Promise<DemoData>)
    loaded.set(src, p)
  }
  return p
}

/** v1's poses, in the inspector's order, with their names */
export const POSES: readonly { id: V1Pose; name: string }[] = [
  { id: 'stand', name: 'Stand' },
  { id: 'walk', name: 'Walk' },
  { id: 'talk', name: 'Talk' },
  { id: 'reach', name: 'Reach' },
  { id: 'read', name: 'Read' },
  { id: 'crouch', name: 'Crouch' },
]

/** v1's pose as the site's mannequin takes it (three/poses.ts): reading is the chart held at the chest, a crouch the
 *  crouch at play */
export const SITE_POSE: Record<V1Pose, PoseName> = {
  stand: 'stand',
  walk: 'walk',
  talk: 'talk',
  reach: 'reach',
  read: 'chart',
  crouch: 'play',
}

/** the render of a figure in `pose`: its own (a household member's, in the pose the brief gave it), or null */
export function renderOf(p: Pick<DemoPerson, 'render' | 'v1'>, pose: V1Pose): string | null {
  return p.render && pose === p.v1.pose ? p.render : null
}

/** the poses a figure is drawn in: its own pose, if it has a render */
export const drawnPoses = (p: Pick<DemoPerson, 'render' | 'v1'>): V1Pose[] => (p.render ? [p.v1.pose] : [])

/** the styles the inspector offers, in its switch's order (renderStyles.ts) */
export const STYLES: readonly Look[] = ['render', 'sketch', 'poche']

/** the body types in the status bar's order */
const TYPE_ORDER: BodyType[] = ['adult', 'elderly', 'teen', 'child', 'wheelchair']

/** A run's figures by body type, in a fixed order, the types it has only: the status bar's counts. */
export function typeCounts(run: DemoRun): { type: BodyType; label: string; n: number }[] {
  return TYPE_ORDER.map((type) => ({ type, label: BODIES[type].label, n: run.people.filter((p) => p.type === type).length })).filter((c) => c.n > 0)
}

/** A figure's number in its run: 1 to n, in the brief's order */
export const numberOf = (i: number) => i + 1

/** How a check line names a flat's entrance doors: the Zurich flat's two ("an entrance door" in sight, "both entrance
 *  doors" out of it), or a flat's one (the sample plans', demo/plans.json). */
export function entranceNames(doors: number): { seen: string; hidden: string } {
  return doors === 1 ? { seen: 'the entrance door', hidden: 'entrance door' } : { seen: 'an entrance door', hidden: doors === 2 ? 'both entrance doors' : 'every entrance door' }
}

/** A figure as the Perceive window's reports read it (perceive/reports.ts): its sightlines, readings and checks.
 *  `doors`: how many entrance doors its flat has (DemoData `entrances`; the Zurich flat's two unless said). */
export function reportedOf(run: DemoRun, i: number, doors = 2): Reported {
  const p = run.people[i]
  return {
    id: `${run.id}-${i}`,
    n: numberOf(i),
    label: BODIES[p.type].label,
    eye_height: p.sense.eye_height,
    sights: p.sense.sights,
    readings: p.sense.readings,
    checks: p.sense.checks,
    room: p.sense.room,
    in_view: p.sense.in_view,
    names: { entrance: entranceNames(doors) },
    // a dwelling (SIA 500; no desk or benches to ask after), and who it is (the Accessibility lens asks a wheelchair
    // user after no bench)
    type: p.type,
    setting: 'dwelling',
  }
}

/** Each layer's weight in the field shown: its influence while its eye is open, none while closed (the workbench's
 *  eye only shows or hides a layer, its slider sets its weight, ADR 0045). */
export function weightsOf(layers: readonly { influence: number; shown: boolean }[]): number[] {
  return layers.map((l) => (l.shown ? Math.max(0, Math.min(1, l.influence)) : 0))
}

/** The field shown at each cell: the layers' values' mean weighted by `weights` (v1's `compose.combine`, ADR 0026),
 *  or null where every weight is 0. `values[k][i]` is layer k at cell i, 0..1. Pure. */
export function mixField(values: readonly ArrayLike<number>[], weights: readonly number[], out?: Float32Array): Float32Array | null {
  const total = weights.reduce((a, b) => a + b, 0)
  if (total <= 0 || !values.length) return null
  const n = values[0].length
  const o = out && out.length === n ? out : new Float32Array(n)
  o.fill(0)
  values.forEach((v, k) => {
    const w = weights[k] / total
    if (w > 0) for (let i = 0; i < n; i++) o[i] += v[i] * w
  })
  return o
}

/** an influence as the slider shows it: 0 to 100 % */
export const pct = (x: number) => `${Math.round(x * 100)}%`

import type { MultiPolygon, Pt } from '../data'
import type { Measure, MeasureName, Reading } from '../perceive/perceptants'
import type { BodyType } from '../three/body'
import type { PoseName } from '../three/poses'

/** What the walk-through section shows: the older person of the Perceive window (drawn here without its cane), sent by
 *  the designer to three stops in Central Waiting, the route v1 walks it to each (/api/walk, ADR 0151, 0152) and what it sees there
 *  (/api/view, /api/reports: v1's Sense step, ADR 0087, 0089), exported once by scripts/export_walk.py
 *  (public/data/walk.json). Plan metres, y up (north); headings in radians counter-clockwise from +x. */

export interface WalkStop {
  id: string
  /** its number, in the order the figure is sent */
  n: number
  /** where it is, in a few words (no activity) */
  place: string
  /** where it stops, and the way the designer turned it to face there */
  x: number
  y: number
  h: number
  /** v1's route there from where it stood (`from`): the line its body's middle follows (smoothed), its length, and v1's
   *  walk along it (samples every `step` m: x, y and the heading each faces; `s`, m along) */
  route: { from: Pt; line: Pt[]; length: number; samples: [number, number, number][]; s: number[] }
  /** v1's viewer there: the eyes (x, y, z up), the line of sight, the head's top */
  eye: [number, number, number]
  forward: [number, number, number]
  up: [number, number, number]
  room: string | null
  eye_height: number
  view: { outline: MultiPolygon; binocular: MultiPolygon; gaze: [number, number, number]; gaze_hit: string }
  readings: Reading[]
  /** v1's phrases (sense/measures/*.py `phrase`) */
  remarks: { measure: MeasureName; text: string }[]
  /** the reading the section shows for this stop */
  lead: MeasureName
  /** that reading as a short tag, a fixed template stating its number (export_walk.py `tag`) */
  tag: string
}

export interface WalkData {
  source: string
  plan: string
  /** the part of the plan shown: x0, y0, x1, y1 (the Perceive window's) */
  frame: [number, number, number, number]
  /** the body, and the pose its eyes were cast from (the Perceive window's `cane`: the section draws it standing in
   *  motion.ts WALK_POSE, without the cane, and keeps these eyes) */
  body: { type: BodyType; pose: PoseName; r: number }
  start: { x: number; y: number; h: number }
  walk_params: { ahead: number; clearance: number; smooth: number; step: number }
  measures: Measure[]
  stops: WalkStop[]
}

let loaded: Promise<WalkData> | null = null
export const loadWalk = () => (loaded ??= fetch('/data/walk.json').then((r) => r.json() as Promise<WalkData>))

/** The stop's lead remark: v1's phrase for the reading the section shows. */
export const leadRemark = (s: Pick<WalkStop, 'remarks' | 'lead'>) => s.remarks.find((r) => r.measure === s.lead)?.text ?? ''

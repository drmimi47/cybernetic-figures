import type { MultiPolygon, Pt, View } from '../data'
import type { BodyType } from '../three/body'
import type { PoseName } from '../three/poses'

/** What the Plugins section's Perceive window shows: five perceptants in and by Central Waiting, each with its field of
 *  view and its Umwelt report, as v1's Sense step gives them (ADR 0087, 0089), exported once by
 *  scripts/export_perceptants.py (public/data/perceptants.json). Plan metres, y up (north). */

/** deg: where the window's camera looks from (azimuth from the south, turning west; elevation), an axonometric's
 *  oblique (perceive/scene.ts); the log's sight marks turn the plan as it does */
export const VIEW = { az: -14, el: 58 }

export type MeasureName = 'view_depth' | 'view_out' | 'enclosure' | 'floor_seen'

export interface Measure {
  name: MeasureName
  label: string
  unit: 'm' | 'm2' | 'share'
  summary: string
}

/** The geometry behind a remark's number, drawn while the remark is pointed at (display only, from v1's own
 *  computation): lines and points on the floor, areas, and circles (x, y, radius). */
export interface Marks {
  lines?: Pt[][]
  polys?: MultiPolygon
  points?: Pt[]
  circles?: [number, number, number][]
}

/** One of v1's phrases (sense/measures/*.py `phrase`): a fixed template that states its number. */
export interface Remark {
  measure: MeasureName
  text: string
  marks: Marks
}

export interface Reading {
  measure: MeasureName
  label: string
  unit: Measure['unit']
  value: number
  /** v1's detail behind the number (sense/measures/*.py `compute`): what the line of sight ends on (`ends`), the room
   *  its eyes are in and the share of its floor seen (`room`, `room_share`), the doors and windows a view out passes */
  detail: Record<string, string | number | null>
}

export interface Perceptant {
  id: string
  /** its number in the log: Perceptant n */
  n: number
  /** 'example': the story's nurse example (export_clinic.py), so her view is the one the story draws; null: placed
   *  for this window, not one of the story's cast */
  cast: string | null
  type: BodyType
  /** the type's name, or the role the example gives (Nurse) */
  label: string
  pose: PoseName
  /** where it is and how it is posed, in a few words (no activity) */
  place: string
  /** who it is, for a screen reader: "the nurse behind the front desk" */
  who: string
  /** the measure of the remark the log leads with: the reading this one was placed for */
  lead: MeasureName
  x: number
  y: number
  /** heading, radians counter-clockwise from +x */
  h: number
  /** v1's viewer: the eyes (x, y, z up), the line of sight, the head's top */
  eye: [number, number, number]
  forward: [number, number, number]
  up: [number, number, number]
  /** the room its eyes are in, as the site names it */
  room: string | null
  eye_height: number
  view: View & { gaze_hit: string }
  readings: Reading[]
  remarks: Remark[]
}

export interface Perceptants {
  source: string
  plan: string
  /** the part of the plan the window shows: x0, y0, x1, y1 */
  frame: [number, number, number, number]
  measures: Measure[]
  perceptants: Perceptant[]
}

let loaded: Promise<Perceptants> | null = null
export const loadPerceptants = () => (loaded ??= fetch('/data/perceptants.json').then((r) => r.json() as Promise<Perceptants>))

/** A reading's value with its unit, as v1's workbench gives it (web/src/sense/reports.ts `formatReading`): metres and
 *  square metres to 0.1, shares as whole percentages, each rounded half up as v1's phrases round them. */
export function formatReading(r: Pick<Reading, 'unit' | 'value'>): string {
  if (r.unit === 'share') return r.value > 0 && r.value < 0.005 ? '<1%' : `${Math.round(r.value * 100)}%`
  return `${(Math.round(r.value * 10) / 10).toFixed(1)} ${r.unit === 'm2' ? 'm²' : 'm'}`
}

/** A perceptant's name, as v1 names a participant (Perceptant 3), and its heading in the log */
export const nameOf = (p: Pick<Perceptant, 'n'>) => `Perceptant ${p.n}`
export const titleOf = (p: Pick<Perceptant, 'n' | 'label' | 'place'>) => `${nameOf(p)} · ${p.label} · ${p.place}`

/** A perceptant's remarks as its log entry lists them: the one it leads with first, then the rest in v1's report's
 *  order. */
export function remarksOf(p: Pick<Perceptant, 'remarks' | 'lead'>): Remark[] {
  const lead = p.remarks.find((r) => r.measure === p.lead)
  return lead ? [lead, ...p.remarks.filter((r) => r !== lead)] : p.remarks
}

/** m: a depth meter is full at this (its scale is a log's, so a metre and thirty both read) */
export const DEPTH_FULL = 40

/** 0..1: how full a reading's meter is in the log, display only: a share as it is (Floor seen's, the share of its
 *  room's floor that its phrase gives), a depth on a log scale to DEPTH_FULL. */
export function meterOf(r: Pick<Reading, 'measure' | 'value' | 'detail'>): number {
  const clamp = (v: number) => Math.max(0, Math.min(1, v))
  if (r.measure === 'view_depth') return clamp(Math.log1p(r.value) / Math.log1p(DEPTH_FULL))
  if (r.measure === 'floor_seen') return clamp(Number(r.detail?.room_share ?? 0))
  return clamp(r.value)
}

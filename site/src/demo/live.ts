import type { BodyType } from '../three/body'
import type { BriefPerson } from './brief'
import type { DemoData, DemoPerson, DemoRun, DemoSense, V1Pose, V1Type } from './data'
import type { Placed } from './populate'
import { look, readingsOf, roomAt, sightsOf, type Other, type Sight, type SightPlan } from './sight'

/** The demo window's figures as they stand now: where each is and faces, its pose and the joints bent away from it, and
 *  what it sees from there (demo/sight.ts, v1's Sense step in the browser). The run on screen is always a DemoRun, the
 *  export's shape, so the inspector reads a moved figure as it reads an exported one (data.ts `reportedOf`). Pure: no
 *  DOM, no three.js. */

/** The layers' influence the window opens with: Path Activity at 90 %, Exterior Visibility at 25 % (the author,
 *  2026-12-09; v1's workbench opens them at 100 % and 75 %, which demo.json keeps as each layer's `influence`). The
 *  sample plans' runs are placed at these (scripts/export_demo.py DEMO_INFLUENCE, each run's `influence`), so what
 *  stands on them matches the sliders; the Zurich flat opens on its hand-placed household. */
export const DEFAULT_INFLUENCE: Record<string, number> = { path_activity: 0.9, exterior_visibility: 0.25 }

/** v1's types as the site's bodies */
export const SITE_TYPE: Record<V1Type, BodyType> = { child: 'child', teenager: 'teen', adult: 'adult', elderly: 'elderly' }

/** m: each body's radius, half its shoulders' width (v1's userTypes.ts `radiusOf`), a wheelchair's its clear width's
 *  half (AID_RADIUS, 30"): a figure moved stops where a body this wide no longer fits (field.ts `reachTo`) */
export const BODY_RADIUS_OF: Record<BodyType, number> = { child: 0.1524, teen: 0.2032, elderly: 0.2286, adult: 0.2413, wheelchair: 0.381 }

/** how another figure's sightline names one (export_demo.py: export_perceptants.py TYPE_LABEL, lower case) */
const OTHER_LABEL: Record<BodyType, string> = { adult: 'adult', elderly: 'elderly', teen: 'teenager', child: 'child', wheelchair: 'wheelchair user' }

/** A change to the eyes from joints bent away from the pose (poseEdit.ts `eyeDelta`), in the figure's frame (+z the
 *  way it faces, +x its left, +y up): the eyes moved by `at` (m) and the head turned by the quaternion `q` (x, y, z, w). */
export interface EyeDelta {
  at: [number, number, number]
  q: [number, number, number, number]
}

/** `v` in a figure's frame in the plan's (z up), the figure facing `a` (export_perceptants.py `to_plan`) */
export function toPlan(v: readonly number[], a: number): [number, number, number] {
  return [v[2] * Math.cos(a) - v[0] * Math.sin(a), v[2] * Math.sin(a) + v[0] * Math.cos(a), v[1]]
}

function rotate(v: readonly number[], q: readonly number[]): [number, number, number] {
  const [x, y, z] = v
  const [qx, qy, qz, qw] = q
  // t = 2 q × v; v + w t + q × t
  const tx = 2 * (qy * z - qz * y)
  const ty = 2 * (qz * x - qx * z)
  const tz = 2 * (qx * y - qy * x)
  return [x + qw * tx + (qy * tz - qz * ty), y + qw * ty + (qz * tx - qx * tz), z + qw * tz + (qx * ty - qy * tx)]
}

/** A figure's eyes, line of sight and head's top on the plan: v1's for its type and pose (a wheelchair user's the
 *  Perceive window's seated ones), turned to its heading and set on its spot, moved and turned as its bent joints
 *  move the site's mannequin's (export_demo.py's rule, with the delta). */
export function eyesOf(
  data: Pick<DemoData, 'eyes'>,
  v1: { type: V1Type; aid: boolean },
  pose: V1Pose,
  x: number,
  y: number,
  h: number,
  delta: EyeDelta | null = null,
): { eye: [number, number, number]; forward: [number, number, number]; up: [number, number, number] } {
  const k = data.eyes[v1.aid ? 'wheelchair' : `${v1.type}|${pose}`] ?? data.eyes[`${v1.type}|stand`]
  let at: readonly number[] = k.at
  let gaze: readonly number[] = k.gaze
  let up: readonly number[] = k.up
  if (delta) {
    at = [at[0] + delta.at[0], at[1] + delta.at[1], at[2] + delta.at[2]]
    gaze = rotate(gaze, delta.q)
    up = rotate(up, delta.q)
  }
  const le = toPlan(at, h)
  return { eye: [x + le[0], y + le[1], le[2]], forward: toPlan(gaze, h), up: toPlan(up, h) }
}

/** A figure on screen now. */
export interface LiveFigure {
  x: number
  y: number
  h: number
  pose: V1Pose
  delta: EyeDelta | null
}

const r3 = (v: number) => Math.round(v * 1000) / 1000
const r4 = (v: number) => Math.round(v * 10000) / 10000

/** What figure `i` of `people` (standing as `live` says) sees, as the export has it (DemoSense). */
export function senseOf(S: Sight, sp: SightPlan, data: DemoData, people: readonly DemoPerson[], live: readonly LiveFigure[], i: number): DemoSense {
  const eyes = live.map((f, j) => eyesOf(data, people[j].v1, f.pose, f.x, f.y, f.h, f.delta))
  const me = eyes[i]
  const f = live[i]
  const view = look(S, me.eye, me.forward, me.up, [f.x, f.y])
  const room = roomAt(data.plan, me.eye[0], me.eye[1])
  const others: (Other | null)[] = eyes.map((e, j) => (j === i ? null : { eye: e.eye, label: OTHER_LABEL[people[j].type] }))
  const s = sightsOf(view, sp, others)
  return {
    eye: [r3(me.eye[0]), r3(me.eye[1]), r3(me.eye[2])],
    forward: [r4(me.forward[0]), r4(me.forward[1]), r4(me.forward[2])],
    up: [r4(me.up[0]), r4(me.up[1]), r4(me.up[2])],
    eye_height: r3(view.eye[2]),
    room: room >= 0 ? data.rooms[room].name : null,
    readings: readingsOf(S, view, room, data.rooms),
    sights: s.sights,
    in_view: s.in_view,
    checks: { entrance: s.entrance },
  }
}

/** The run as it stands: each person where `live` puts it, with what it sees (`senses`, its exported one until worked
 *  out again). */
export function liveRun(run: DemoRun, live: readonly LiveFigure[], senses: readonly (DemoSense | null)[]): DemoRun {
  return {
    ...run,
    people: run.people.map((p, i) => {
      const f = live[i]
      return f ? { ...p, x: f.x, y: f.y, h: f.h, sense: senses[i] ?? p.sense } : p
    }),
  }
}

/** A figure as it stands in the run's data: where and how it stands, nothing bent. */
export const liveOf = (p: DemoPerson): LiveFigure => ({ x: p.x, y: p.y, h: p.h, pose: p.v1.pose, delta: null })

/** A run of the people a brief names, placed by Populate (populate.ts): each person i at placement i, the brief's
 *  order, as v1's Automatic Populate deals them. `sense` is filled in once worked out (a placeholder until then). */
export function populatedRun(data: DemoData, brief: string, summary: string, notes: string[], people: BriefPerson[], placed: Placed[], seed: number, radius: number): DemoRun {
  return {
    id: `populate-${seed}`,
    chip: 'Populate',
    brief,
    summary,
    notes,
    read: people.length,
    placed: 'populate',
    seed,
    body_radius: r4(radius),
    people: placed.map((at, i): DemoPerson => {
      const who = people[i]
      const type: BodyType = who.aid ? 'wheelchair' : SITE_TYPE[who.type]
      const e = eyesOf(data, who, who.pose, at.x, at.y, at.h)
      return {
        x: at.x,
        y: at.y,
        h: r4(at.h),
        value: r4(at.value),
        type,
        v1: { type: who.type, pose: who.pose, aid: who.aid },
        height: data.heights[who.type],
        phrase: who.phrase,
        sense: { eye: e.eye, forward: e.forward, up: e.up, eye_height: r3(e.eye[2]), room: null, readings: [], sights: [], in_view: 0, checks: { entrance: null } },
      }
    }),
  }
}

/** The drawing a figure is laid as under a style other than the mannequin: its own render in the pose it was drawn
 *  in, else one of its type's (in its pose if there is one), turned to its heading; null where its type has none (a
 *  wheelchair user: it stays a mannequin). */
export function drawingOf(drawings: DemoData['drawings'], p: Pick<DemoPerson, 'render' | 'v1'>, pose: V1Pose): { key: string; half: number; own: boolean } | null {
  if (p.v1.aid) return null
  if (p.render && pose === p.v1.pose) {
    const d = drawings.find((d) => d.key === p.render)
    if (d) return { key: d.key, half: d.half, own: true }
  }
  const mine = drawings.filter((d) => d.type === p.v1.type)
  const d = mine.find((d) => d.pose === pose) ?? mine[0]
  return d ? { key: d.key, half: d.half, own: false } : null
}

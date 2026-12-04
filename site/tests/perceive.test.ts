/// <reference types="node" />
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { distToPolygon, pointInMulti, type Clinic } from '../src/data'
import { advance, choose, CYCLE_S, hold, PERCEIVE_HOLD, progress, startCycle, step } from '../src/perceive/cycle'
import {
  DEPTH_FULL,
  formatReading,
  meterOf,
  remarksOf,
  titleOf,
  type MeasureName,
  type Perceptants,
} from '../src/perceive/perceptants'
import { SIGHT_RIM, sightMark, sightPoint, sightRadius } from '../src/perceive/sight'
import { BODIES } from '../src/three/body'
import { applyPose, evalPose, POSES } from '../src/three/poses'
import { Rig } from '../src/three/rig'

/** What the Perceive window draws, exported from v1 (scripts/export_perceptants.py), and the clinic it stands in. */
const data = JSON.parse(readFileSync(new URL('../public/data/perceptants.json', import.meta.url), 'utf8')) as Perceptants
const clinic = JSON.parse(readFileSync(new URL('../public/data/clinic.json', import.meta.url), 'utf8')) as Clinic
const MEASURES: MeasureName[] = ['view_depth', 'view_out', 'enclosure', 'floor_seen']
const finite = (v: unknown): boolean => (Array.isArray(v) ? v.every(finite) : Number.isFinite(v))

describe('the Perceive window: which perceptant it shows', () => {
  it('moves on by itself, one every CYCLE_S, round to the first after the last', () => {
    let c = startCycle(false)
    expect(c).toEqual({ at: 0, auto: true, t: 0 })
    c = advance(c, CYCLE_S * 0.5, 7)
    expect(c.at).toBe(0)
    expect(progress(c)).toBeCloseTo(0.5)
    c = advance(c, CYCLE_S * 0.6, 7)
    expect(c.at).toBe(1)
    // a long frame (a tab come back to) moves on by as many as it covers
    c = advance(c, CYCLE_S * 6, 7)
    expect(c.at).toBe(0)
    expect(advance(startCycle(false), CYCLE_S * 3.01, 3).at).toBe(0)
  })

  it('stops for good at the first click, tap or key, on the one picked or the one shown', () => {
    const shown = advance(startCycle(false), CYCLE_S * 2.2, 7)
    const picked = choose(shown, 5)
    expect(picked).toEqual({ at: 5, auto: false, t: 0 })
    expect(advance(picked, 100, 7)).toBe(picked)
    const held = hold(shown)
    expect(held).toEqual({ at: 2, auto: false, t: 0 })
    expect(advance(held, 100, 7)).toBe(held)
    expect(progress(held)).toBe(0)
  })

  it('steps along with the arrow keys, round the ends', () => {
    expect(step(startCycle(false), -1, 7).at).toBe(6)
    expect(step(choose(startCycle(false), 6), 1, 7)).toEqual({ at: 0, auto: false, t: 0 })
  })

  it('starts stopped on the first when the reader asks for less motion', () => {
    const c = startCycle(true)
    expect(c).toEqual({ at: 0, auto: false, t: 0 })
    expect(advance(c, 60, 7)).toBe(c)
  })

  it('shows all five perceptants before the row of plugins moves on, and not the first again', () => {
    expect(PERCEIVE_HOLD).toBeGreaterThan(CYCLE_S * 4.5)
    expect(PERCEIVE_HOLD).toBeLessThan(CYCLE_S * 5)
    expect(advance(startCycle(false), PERCEIVE_HOLD, data.perceptants.length).at).toBe(4)
  })
})

describe('perceptants.json: the perceptants and their reports, from v1', () => {
  const list = data.perceptants

  it('lists v1’s four measures in its report’s order, and five perceptants, one of each type', () => {
    expect(data.measures.map((m) => m.name)).toEqual(MEASURES)
    expect(list).toHaveLength(5)
    expect(new Set(list.map((p) => p.id)).size).toBe(list.length)
    expect(list.map((p) => p.n)).toEqual(list.map((_, i) => i + 1))
    expect(new Set(list.map((p) => p.type))).toEqual(new Set(['adult', 'elderly', 'child', 'wheelchair', 'teen']))
    expect(list[0].label).toBe('Nurse')
    expect(titleOf(list[0])).toBe('Perceptant 1 · Nurse · behind the front desk')
  })

  it('gives every perceptant a body the site can draw, inside the window’s frame', () => {
    const [x0, y0, x1, y1] = data.frame
    for (const p of list) {
      expect(BODIES[p.type], p.id).toBeDefined()
      expect(POSES[p.pose as keyof typeof POSES], p.id).toBeDefined()
      expect(p.x).toBeGreaterThan(x0)
      expect(p.x).toBeLessThan(x1)
      expect(p.y).toBeGreaterThan(y0)
      expect(p.y).toBeLessThan(y1)
      expect(p.who).toMatch(/^the /)
      // the words the site keeps off its copy, and no activity: where it is and how it is posed only
      for (const w of [/tracked/i, /detected/i, /estimated/i, /exact match/i, /centred/i, /in the project's style/i, /mediapipe/i, /yolo/i]) {
        expect(`${p.who} ${p.place}`).not.toMatch(w)
      }
      expect(`${p.who} ${p.place}`).not.toMatch(/\b(playing|reading|talking|looking|watching|leaving|arriving|queuing)\b/i)
    }
  })

  it('places each body clear of the walls and the furniture, and its eyes in the open', () => {
    const plan = clinic.plan
    for (const p of list) {
      for (const w of plan.walls) {
        expect(distToPolygon(p.x, p.y, w), `${p.id} to a wall`).toBeGreaterThan(0.3)
        expect(distToPolygon(p.eye[0], p.eye[1], w), `${p.id}'s eyes to a wall`).toBeGreaterThan(0.25)
      }
      for (const f of plan.furniture) expect(distToPolygon(p.x, p.y, f.poly), `${p.id} to ${f.name}`).toBeGreaterThan(0.3)
    }
  })

  it('has them face four different ways', () => {
    // the way each line of sight runs, to the nearest quarter: east, north, west, south
    const quarter = (p: (typeof list)[number]) => (((Math.round(Math.atan2(p.forward[1], p.forward[0]) / (Math.PI / 2)) % 4) + 4) % 4)
    expect(new Set(list.map(quarter)).size).toBe(4)
  })

  it('leads each one’s entry with one of its own remarks, and no two lead with the same phrase', () => {
    for (const p of list) {
      expect(MEASURES).toContain(p.lead)
      const [first, ...rest] = remarksOf(p)
      expect(first.measure, p.id).toBe(p.lead)
      expect(rest.map((r) => r.measure)).toEqual(p.remarks.filter((r) => r.measure !== p.lead).map((r) => r.measure))
    }
    expect(new Set(list.map((p) => remarksOf(p)[0].text)).size).toBe(list.length)
  })

  it('gives every perceptant a field of view, its eyes in it, and where its line of sight ends', () => {
    for (const p of list) {
      const v = p.view
      expect(v.outline.length, p.id).toBeGreaterThan(0)
      for (const poly of [...v.outline, ...v.binocular]) for (const ring of poly) expect(ring.length).toBeGreaterThanOrEqual(3)
      expect(finite(v.outline) && finite(v.binocular) && finite(v.gaze)).toBe(true)
      expect(v.gaze).toHaveLength(3)
      expect(['wall', 'floor', 'out', 'obstacle', 'void', 'body', 'none']).toContain(v.gaze_hit)
      // the part both eyes see lies inside the whole field (a point of it, a hair in from its first corner)
      const ring = v.binocular[0]?.[0]
      if (ring) {
        const [cx, cy] = ring.reduce((a, q) => [a[0] + q[0] / ring.length, a[1] + q[1] / ring.length], [0, 0])
        if (pointInMulti(cx, cy, v.binocular)) expect(pointInMulti(cx, cy, v.outline)).toBe(true)
      }
      expect(p.eye_height).toBeCloseTo(p.eye[2], 2)
      expect(Math.hypot(...p.forward)).toBeCloseTo(1, 2)
    }
  })

  it('gives every perceptant a reading for each measure and at least one remark, each stating its reading', () => {
    for (const p of list) {
      expect(p.readings.map((r) => r.measure)).toEqual(MEASURES)
      for (const r of p.readings) expect(Number.isFinite(r.value)).toBe(true)
      expect(p.remarks.length, p.id).toBeGreaterThan(0)
      for (const rm of p.remarks) {
        const r = p.readings.find((x) => x.measure === rm.measure)!
        // v1's phrases state their number, rounded as the log shows it
        expect(rm.text, `${p.id} ${rm.measure}`).toContain(formatReading(r))
        expect(rm.text).toMatch(/\d/)
      }
    }
  })

  it('draws what each remark counts: the line of sight, the views out, the walls close by, the room’s floor', () => {
    for (const p of list) {
      for (const rm of p.remarks) {
        const m = rm.marks
        expect(finite(m.lines ?? []) && finite(m.polys ?? []) && finite(m.points ?? []) && finite(m.circles ?? [])).toBe(true)
        const r = p.readings.find((x) => x.measure === rm.measure)!
        if (rm.measure === 'view_depth') {
          // from the eyes to where the line of sight ends
          expect(m.lines![0][0][0]).toBeCloseTo(p.eye[0], 1)
          expect(m.lines![0][1]).toEqual([p.view.gaze[0], p.view.gaze[1]])
        }
        if (rm.measure === 'view_out') expect((m.polys ?? []).length > 0).toBe(r.value > 0)
        if (rm.measure === 'enclosure') {
          expect((m.polys ?? []).length > 0).toBe(r.value > 0)
          // sense.yaml: a wall within 2.0 m encloses
          expect(m.circles![0][2]).toBe(2)
          expect(rm.text).toContain('2.0 m')
        }
        if (rm.measure === 'floor_seen') expect((m.polys ?? []).length).toBeGreaterThan(0)
      }
    }
  })

  it('casts the nurse’s view as the story’s nurse example does, so the two agree', () => {
    const nurse = list.find((p) => p.cast === 'example')!
    const [x, y, h] = clinic.example.nurse.desk
    expect([nurse.x, nurse.y]).toEqual([x, y])
    expect(nurse.h).toBeCloseTo(h, 3)
    expect(nurse.eye).toEqual([x, y, clinic.example.eye])
    expect(nurse.view.outline).toEqual(clinic.example.views.desk.outline)
    expect(nurse.view.binocular).toEqual(clinic.example.views.desk.binocular)
    expect(nurse.view.gaze).toEqual(clinic.example.views.desk.gaze)
  })

  it('takes only the nurse from the story (its nurse example); the others are placed for this window', () => {
    expect(list.filter((p) => p.cast === 'example').map((p) => p.id)).toEqual([list[0].id])
    for (const p of list.slice(1)) expect(p.cast, p.id).toBeNull()
  })

  it('sees from each one’s posed head, as v1 casts a posed mannequin’s view: the rig’s eyes, turned and set where it stands', () => {
    for (const p of list.filter((q) => q.cast !== 'example')) {
      const rig = new Rig(BODIES[p.type])
      applyPose(rig, evalPose(POSES[p.pose as keyof typeof POSES], rig))
      rig.update()
      const e = rig.eyeWorld()
      const q = rig.j.head.getWorldQuaternion(new THREE.Quaternion())
      const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q)
      const u = new THREE.Vector3(0, 1, 0).applyQuaternion(q)
      // the figure's frame (+z the way it faces, +x its left, +y up) in the plan's (z up), facing h: v1's gaze.ts toPlan
      const toPlan = (v: THREE.Vector3) => [v.z * Math.cos(p.h) - v.x * Math.sin(p.h), v.z * Math.sin(p.h) + v.x * Math.cos(p.h), v.y]
      const eye = toPlan(e)
      expect(Math.hypot(p.eye[0] - (p.x + eye[0]), p.eye[1] - (p.y + eye[1]), p.eye[2] - eye[2]), p.id).toBeLessThan(0.005)
      toPlan(f).forEach((v, k) => expect(Math.abs(v - p.forward[k]), `${p.id} forward`).toBeLessThan(0.005))
      toPlan(u).forEach((v, k) => expect(Math.abs(v - p.up[k]), `${p.id} up`).toBeLessThan(0.005))
    }
  })
})

describe('the agent log’s marks: each one’s sight mark and its remarks’ meters', () => {
  const list = data.perceptants
  const R = 20

  it('draws a sight mark on one log scale, a metre and the rim where they should be', () => {
    expect(sightRadius(0, R)).toBe(0)
    expect(sightRadius(SIGHT_RIM, R)).toBeCloseTo(R)
    expect(sightRadius(SIGHT_RIM * 3, R)).toBeCloseTo(R)
    // a log's: a metre is further out than a fortieth of the rim, ten metres short of a quarter of it
    expect(sightRadius(1, R)).toBeGreaterThan(R * 0.15)
    expect(sightRadius(10, R)).toBeGreaterThan(R * 0.6)
    expect(sightRadius(10, R)).toBeLessThan(R)
  })

  it('turns it as the drawing turns the plan: north up and a little to the left, east to the right and a little up', () => {
    const [nx, ny] = sightPoint(0, 5, R)
    expect(ny).toBeLessThan(0)
    expect(nx).toBeLessThan(0)
    expect(Math.abs(nx)).toBeLessThan(Math.abs(ny))
    const [ex, ey] = sightPoint(5, 0, R)
    expect(ex).toBeGreaterThan(0)
    expect(ey).toBeLessThan(0)
    expect(Math.abs(ey)).toBeLessThan(Math.abs(ex))
  })

  it('draws each one’s field inside the mark, its line of sight the way it faces', () => {
    for (const p of list) {
      const m = sightMark(p, R)
      expect(m.field.length, p.id).toBeGreaterThan(0)
      const nums = [...m.field.matchAll(/-?\d+(\.\d+)?/g)].map((x) => Number(x[0]))
      for (let i = 0; i < nums.length; i += 2) expect(Math.hypot(nums[i], nums[i + 1])).toBeLessThanOrEqual(R + 0.15)
      // where its line of sight ends lies the way it faces, in the drawing's turn
      const [fx, fy] = sightPoint(p.forward[0], p.forward[1], R)
      const [gx, gy] = m.end
      expect((fx * gx + fy * gy) / (Math.hypot(fx, fy) * Math.hypot(gx, gy)), p.id).toBeGreaterThan(0.95)
    }
  })

  it('fills each meter from its reading: a share as it is, the floor seen as its room’s share, a depth on a log scale', () => {
    for (const p of list) {
      for (const r of p.readings) {
        const v = meterOf(r)
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1)
        if (r.measure === 'view_out' || r.measure === 'enclosure') expect(v).toBeCloseTo(r.value, 6)
        if (r.measure === 'floor_seen') {
          // the share its phrase gives
          const rm = p.remarks.find((x) => x.measure === 'floor_seen')!
          const pct = Math.round(v * 100)
          expect(rm.text).toContain(pct > 0 || v === 0 ? `${pct}%` : '<1%')
        }
      }
    }
    expect(meterOf({ measure: 'view_depth', value: DEPTH_FULL, detail: {} })).toBeCloseTo(1)
    expect(meterOf({ measure: 'view_depth', value: 1, detail: {} })).toBeGreaterThan(0.15)
  })
})

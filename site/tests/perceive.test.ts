/// <reference types="node" />
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { distToPolygon, pointInMulti, pointInPolygon, type Clinic } from '../src/data'
import { advance, choose, CYCLE_S, hold, PERCEIVE_HOLD, progress, startCycle, step } from '../src/perceive/cycle'
import { formatReading, remarksOf, titleOf, type MeasureName, type Perceptants } from '../src/perceive/perceptants'
import { CODE_STATUSES, FEED_KEEP, LENSES, reportOf, tagOf, THRESHOLDS, type Report } from '../src/perceive/reports'
import { placeTags, type Box } from '../src/perceive/tags'
import { drawn, drawnAt, setDrawnAt, sightEnds, STAGGER } from '../src/three/sightlines'
import { BODIES } from '../src/three/body'
import { applyPose, evalPose, POSES } from '../src/three/poses'
import { Rig } from '../src/three/rig'

/** What the Perceive window draws, exported from v1 (scripts/export_perceptants.py), and the clinic it stands in. */
const data = JSON.parse(readFileSync(new URL('../public/data/perceptants.json', import.meta.url), 'utf8')) as Perceptants
const clinic = JSON.parse(readFileSync(new URL('../public/data/clinic.json', import.meta.url), 'utf8')) as Clinic
const MEASURES: MeasureName[] = ['view_depth', 'view_out', 'enclosure', 'floor_seen']
const finite = (v: unknown): boolean => (Array.isArray(v) ? v.every(finite) : Number.isFinite(v))
/** a distance as the feed states it: to 0.1 m, half up (7.55 m is 7.6 m, as the tags say it) */
const m1 = (d: number) => `${(Math.round(d * 10) / 10).toFixed(1)} m`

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
    // the feed opens on the child's sightlines, across the whole room, and ends on the nurse's blind spot
    expect(list[0].type).toBe('child')
    expect(list.at(-1)!.label).toBe('Nurse')
    expect(titleOf(list.at(-1)!)).toBe('Perceptant 5 · Nurse · behind the front desk')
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

  it('has them face at least three different ways, so their sightlines cross', () => {
    // the way each line of sight runs, to the nearest quarter: east, north, west, south
    const quarter = (p: (typeof list)[number]) => (((Math.round(Math.atan2(p.forward[1], p.forward[0]) / (Math.PI / 2)) % 4) + 4) % 4)
    expect(new Set(list.map(quarter)).size).toBeGreaterThanOrEqual(3)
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
    expect(list.filter((p) => p.cast === 'example').map((p) => p.label)).toEqual(['Nurse'])
    for (const p of list.filter((q) => q.label !== 'Nurse')) expect(p.cast, p.id).toBeNull()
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

describe('sightlines: from each one’s eyes to the real things of the plan it takes in', () => {
  const list = data.perceptants
  const plan = clinic.plan
  const ids = new Set(list.map((p) => p.id))

  it('gives each perceptant four to six, to at least three kinds of thing', () => {
    for (const p of list) {
      expect(p.sights.length, p.id).toBeGreaterThanOrEqual(4)
      expect(p.sights.length, p.id).toBeLessThanOrEqual(6)
      const kinds = new Set(p.sights.map((s) => (s.kind === 'entrance' ? 'door' : s.kind)))
      expect(kinds.size, p.id).toBeGreaterThanOrEqual(3)
    }
    // between them: doors, seats, a counter, the reception desk, walls and one another
    const all = new Set(list.flatMap((p) => p.sights.map((s) => s.kind)))
    for (const k of ['door', 'entrance', 'seat', 'counter', 'reception', 'wall', 'figure']) expect(all, k).toContain(k)
  })

  it('runs each to a real thing: a door or a piece of furniture of the plan, a wall, another perceptant’s eyes', () => {
    for (const p of list) {
      for (const s of p.sights) {
        expect(finite(s.at) && s.at.length === 3, `${p.id} ${s.label}`).toBe(true)
        // in its field of view, and as far as its eyes are from where it lands
        expect(Math.abs(s.off), `${p.id} ${s.label}`).toBeLessThanOrEqual(100)
        expect(Math.hypot(s.at[0] - p.eye[0], s.at[1] - p.eye[1])).toBeCloseTo(s.d, 1)
        if (s.kind === 'door' || s.kind === 'entrance') {
          const door = plan.doors[s.of as number]
          expect(door, `${p.id} door ${s.of}`).toBeDefined()
          expect(!!door.exterior).toBe(s.kind === 'entrance')
          expect(distToPolygon(s.at[0], s.at[1], door.poly)).toBeLessThan(0.05)
        } else if (s.kind === 'seat' || s.kind === 'counter' || s.kind === 'reception') {
          const f = plan.furniture[s.of as number]
          expect(f, `${p.id} furniture ${s.of}`).toBeDefined()
          expect(f.category).toBe(s.kind === 'seat' ? 'bench' : s.kind)
          expect(distToPolygon(s.at[0], s.at[1], f.poly)).toBeLessThan(0.05)
        } else if (s.kind === 'wall') {
          expect(Math.min(...plan.walls.map((w) => distToPolygon(s.at[0], s.at[1], w)))).toBeLessThan(0.05)
          // at about a metre, under the eyes
          expect(s.at[2]).toBeLessThan(p.eye_height)
        } else {
          expect(s.kind).toBe('figure')
          expect(ids).toContain(s.of)
          expect(s.of).not.toBe(p.id)
          const q = list.find((x) => x.id === s.of)!
          // at its eyes, as its label says
          expect(Math.hypot(s.at[0] - q.eye[0], s.at[1] - q.eye[1])).toBeLessThan(0.01)
          expect(Math.abs(s.at[2] - q.eye_height)).toBeLessThan(0.1)
          expect(s.label).toBe(q.label.toLowerCase())
        }
      }
    }
  })

  it('crosses no wall on the way: each runs through the open plan, as v1’s view from the eyes found', () => {
    const crossed: string[] = []
    for (const p of list) {
      for (const s of p.sights) {
        // the walls whose boxes meet the line's
        const [x0, x1] = [Math.min(p.eye[0], s.at[0]), Math.max(p.eye[0], s.at[0])]
        const [y0, y1] = [Math.min(p.eye[1], s.at[1]), Math.max(p.eye[1], s.at[1])]
        const near = plan.walls.filter((w) => {
          const xs = w[0].map((q) => q[0])
          const ys = w[0].map((q) => q[1])
          return Math.max(...xs) >= x0 && Math.min(...xs) <= x1 && Math.max(...ys) >= y0 && Math.min(...ys) <= y1
        })
        // up to just short of where it lands (a door in its wall, a wall itself)
        const stop = s.d - (s.kind === 'wall' ? 0.12 : s.kind === 'door' || s.kind === 'entrance' ? 0.4 : 0.05)
        for (let t = 0.3; t < stop; t += 0.05) {
          const k = t / s.d
          const x = p.eye[0] + (s.at[0] - p.eye[0]) * k
          const y = p.eye[1] + (s.at[1] - p.eye[1]) * k
          if (near.some((w) => pointInPolygon(x, y, w))) crossed.push(`${p.id} to ${s.label}, ${t.toFixed(2)} m out`)
        }
      }
    }
    expect(crossed).toEqual([])
  })

  it('links them: each sees another, and some see each other', () => {
    for (const p of list) expect(p.sights.some((s) => s.kind === 'figure'), p.id).toBe(true)
    const sees = (a: string, b: string) => list.find((p) => p.id === a)!.sights.some((s) => s.of === b)
    const both = list.flatMap((p) => list.filter((q) => q.id > p.id && sees(p.id, q.id) && sees(q.id, p.id)))
    expect(both.length).toBeGreaterThanOrEqual(2)
    // the nurse behind her wall: no one in the waiting room sees her
    const nurse = list.find((p) => p.label === 'Nurse')!
    for (const p of list.filter((q) => q.room !== nurse.room)) expect(sees(p.id, nurse.id), p.id).toBe(false)
  })

  it('draws them on from the face, one after the other, and keeps the marker in front of what it lands on', () => {
    expect(drawn(0, 0)).toBe(0)
    expect(drawn(0, drawnAt(0))).toBe(1)
    expect(drawn(1, STAGGER)).toBe(0)
    expect(drawn(1, STAGGER + 0.1)).toBeGreaterThan(0)
    expect(drawn(4, setDrawnAt(5))).toBe(1)
    expect(drawn(4, setDrawnAt(5) - 0.05)).toBeLessThan(1)
    const [a, b] = sightEnds({ from: [0, 0, 1.5], to: [4, 0, 1] })
    // the world is three's: plan (x, y, z up) to (x, z up, -y)
    expect(a.y).toBeLessThan(1.5)
    expect(a.x).toBeGreaterThan(0)
    expect(b.x).toBeLessThan(4)
    expect(b.x).toBeGreaterThan(3.8)
  })

  it('draws no cone: the window draws sightlines, not the field of view filled in', () => {
    const scene = readFileSync(new URL('../src/perceive/scene.ts', import.meta.url), 'utf8')
    expect(scene).toMatch(/from '\.\.\/three\/sightlines'/)
    expect(scene).not.toMatch(/fovGroup|outline|binocular/)
    const win = readFileSync(new URL('../src/sections/PerceiveWindow.tsx', import.meta.url), 'utf8')
    expect(win).not.toMatch(/sightMark|meterOf|plog/)
  })
})

describe('the agent feed: each perceptant’s message', () => {
  const list = data.perceptants
  const BANNED = [/tracked/i, /detected/i, /estimated/i, /exact match/i, /centred/i, /in the project's style/i, /\brain\b/i, /mediapipe/i, /yolo/i, /coming soon/i, /\b(built|tested|proposed)\b/i]
  const ACTIVITY = /\b(wait(s|ing)?|play(s|ing)?|read(s|ing)?|talk(s|ing)?|watch(es|ing)?|look(s|ing)? (at|for)|leav(es|ing)|arriv(es|ing)|queu(es|ing)|wants?|intends?|going to)\b/i

  it('sends one log entry each, from its number and who it is, with its eye height, as a tree of five branches', () => {
    for (const p of list)
      for (const l of LENSES) {
        const r = reportOf(p, l.id)
        expect(r.n).toBe(p.n)
        expect(r.who).toBe(p.label)
        expect(r.eyes).toBe(`${p.eye_height.toFixed(2)} m`)
        expect(r.lens).toEqual(l)
        // no words of where it is on its sender bar ("facing the entrance"): its number says which it is
        expect(Object.keys(r)).not.toContain('where')
        expect(`${r.who} ${r.eyes}`).not.toContain(p.place)
        expect(r.suggest.text.length, `${p.id} ${l.id}`).toBeGreaterThan(20)
        expect(r.code.text.length, `${p.id} ${l.id}`).toBeGreaterThan(20)
      }
    // the tree: LENS, READ, CHECK, CODE and SUGGEST, in that order, the last on └ and the others on ├, drawn in CSS as
    // one connected trunk (2026-12-09)
    const tree = readFileSync(new URL('../src/sections/ReportTree.tsx', import.meta.url), 'utf8')
    const keys = [...tree.matchAll(/key: '(\w+)',\s*label: '(\w+)'/g)].map((x) => `${x[1]}:${x[2]}`)
    expect(keys).toEqual(['lens:Lens', 'read:Read', 'check:Check', 'code:Code', 'suggest:Suggest'])
    expect(tree).toMatch(/ptree__g\$\{i === shown\.length - 1 \? ' is-last' : ''\}/)
    const css = readFileSync('src/sections/perceive.css', 'utf8')
    expect(css).toMatch(/\.ptree__g\.is-last::before \{[^}]*height: var\(--ptree-tick\)/)
    expect(FEED_KEEP).toBeGreaterThanOrEqual(3)
  })

  it('offers five lenses, presets only, and the window a small switch among them that changes the words, not the lines', () => {
    expect(LENSES.map((l) => l.name)).toEqual(['General', 'Wayfinding', 'Oversight', 'Privacy', 'Accessibility'])
    for (const l of LENSES) expect(l.says.length).toBeGreaterThan(20)
    const win = readFileSync(new URL('../src/sections/PerceiveWindow.tsx', import.meta.url), 'utf8')
    expect(win).toMatch(/<select value=\{lens\}/)
    expect(win).toMatch(/reportOf\(p, lens\)/)
    expect(win).not.toMatch(/<input|<textarea/)
    // the sightlines are drawn from the perceptants alone, whatever the lens
    expect(win).not.toMatch(/scene!?\.[a-z]+\([^)]*lens/)
  })

  it('numbers each message as the pin over its head is numbered, 1 to 5 in the feed’s order', () => {
    expect(list.map((p) => reportOf(p).n)).toEqual([1, 2, 3, 4, 5])
    const win = readFileSync(new URL('../src/sections/PerceiveWindow.tsx', import.meta.url), 'utf8')
    // the pin's badge and the message's sender bar both show the perceptant's number; no "!" left
    expect(win).toMatch(/className="perceive__badge"[^>]*>\s*\{p\.n\}/)
    expect(win).toMatch(/className="pmsg__n"[^>]*>\s*\{r\.n\}/)
    expect(win).not.toMatch(/>\s*!\s*</)
    expect(win).not.toMatch(/pmsg__where|r\.where/)
  })

  it('gives each message four readings, every number its own: its view depth, its room’s floor seen, the people its lines run to, the nearest bench in sight', () => {
    for (const p of list) {
      const s = reportOf(p).stats
      expect(s.map((x) => x.key), p.id).toEqual(['view', 'room', 'people', 'seat'])
      for (const x of s) {
        expect(x.label.length).toBeLessThanOrEqual(6)
        expect(x.value.length, `${p.id} ${x.key}`).toBeLessThanOrEqual(7)
        expect(x.says).toMatch(/\S/)
      }
      const depth = p.readings.find((r) => r.measure === 'view_depth')!.value
      const share = Number(p.readings.find((r) => r.measure === 'floor_seen')!.detail.room_share)
      expect(s[0].value).toBe(m1(depth))
      expect(s[1].value).toBe(formatReading({ unit: 'share', value: share }))
      expect(s[2].value).toBe(`${p.sights.filter((x) => x.kind === 'figure').length}`)
      expect(s[3].value).toBe(p.checks.seat === null ? 'none' : m1(p.checks.seat))
    }
  })

  it('checks the front entrance, the front desk and the nearest bench as its sightlines are checked, and says only what they give', () => {
    const NAMES = { entrance: 'front entrance', desk: 'front desk', seat: 'bench' } as const
    const tones = new Set<string>()
    for (const p of list) {
      // each a distance from the eyes, or null: not in sight
      for (const k of ['entrance', 'desk', 'seat'] as const) {
        const d = p.checks[k]
        if (d !== null) expect(d, `${p.id} ${k}`).toBeGreaterThan(0)
      }
      const f = reportOf(p).flag
      tones.add(f.tone)
      expect(f.text.length, `${p.id}: ${f.text}`).toBeLessThanOrEqual(56)
      const named = (Object.keys(NAMES) as (keyof typeof NAMES)[]).filter((k) => f.text.toLowerCase().includes(NAMES[k]))
      expect(named.length, `${p.id}: ${f.text}`).toBeGreaterThan(0)
      if (f.tone === 'check') {
        // out of sight: each thing it names
        expect(f.text, p.id).toMatch(/out of sight$/)
        for (const k of named) expect(p.checks[k], `${p.id} ${k}`).toBeNull()
      } else {
        expect(f.text, p.id).toMatch(/in sight/)
        for (const k of named) expect(p.checks[k], `${p.id} ${k}`).not.toBeNull()
        // every distance it states one of its checks'
        const ok = named.map((k) => m1(p.checks[k]!))
        for (const n of f.text.match(/\d+\.\d m/g) ?? []) expect(ok, `${p.id}: ${n}`).toContain(n)
      }
    }
    // the front desk: in sight at the desk, out of it across the waiting room (the nurse's wall)
    expect(list.find((p) => p.id === 'nurse')!.checks.desk).not.toBeNull()
    expect(list.find((p) => p.id === 'across')!.checks.desk).toBeNull()
    expect([...tones].sort()).toEqual(['check', 'clear'])
  })

  it('draws no fill bar under a message: the ring round the shown one’s number is the only cue that it moves on', () => {
    const css = readFileSync(new URL('../src/sections/perceive.css', import.meta.url), 'utf8')
    expect(css).not.toMatch(/\.pmsg[^{]*::after/)
    expect(css).not.toMatch(/\.pmsg[^{]*\{[^}]*var\(--p\b/)
    const win = readFileSync(new URL('../src/sections/PerceiveWindow.tsx', import.meta.url), 'utf8')
    expect(win).not.toMatch(/msgs\.current/)
  })

  /** every distance (to 0.1 m) and opening width (to 0.01 m) a log entry's words may state: its sightlines', its
   *  checks', its view's depth, and the thresholds' and clauses' own */
  const said = (p: (typeof list)[number], r: Report) => {
    const ok = new Set([
      ...p.sights.map((x) => m1(x.d)),
      ...Object.values(p.checks).flatMap((d) => (d === null ? [] : [m1(d)])),
      ...p.readings.filter((x) => x.measure === 'view_depth').map((x) => m1(x.value)),
      m1(THRESHOLDS.seatNear),
    ])
    const widths = new Set(p.sights.flatMap((x) => (x.w ? [`${x.w.toFixed(2)} m`] : [])))
    const text = `${r.suggest.text} ${r.code.text}`
    return { ok, widths, tenths: [...text.matchAll(/(?<![\d.])\d+\.\d m\b/g)].map((x) => x[0]), hundredths: [...text.matchAll(/\d+\.\d\d m\b/g)].map((x) => x[0]) }
  }

  it('states only numbers its sightlines, readings and checks give, and every good spot or none states one', () => {
    for (const p of list)
      for (const l of LENSES) {
        const r = reportOf(p, l.id)
        const { ok, widths, tenths, hundredths } = said(p, r)
        for (const n of tenths) expect(ok, `${p.id} ${l.id}: ${n}`).toContain(n)
        for (const n of hundredths) expect(widths, `${p.id} ${l.id}: ${n}`).toContain(n)
        // a good spot and nothing to change state their numbers
        if (r.suggest.tone !== 'change') expect(r.suggest.text, `${p.id} ${l.id}`).toMatch(/\d/)
      }
  })

  it('counts the people it sees as its sightlines do, and names in sight only what they or its checks reach', () => {
    for (const p of list)
      for (const l of LENSES) {
        const r = reportOf(p, l.id)
        const text = `${r.suggest.text}; ${r.code.text}`
        const people = p.sights.filter((s) => s.kind === 'figure').length
        for (const x of text.matchAll(/\b(no one|1 person|(\d+) people) in view/g)) expect(x[1] === 'no one' ? 0 : x[1] === '1 person' ? 1 : Number(x[2]), `${p.id} ${l.id}`).toBe(people)
        if (/front entrance in sight/.test(text)) expect(p.checks.entrance, `${p.id} ${l.id}`).not.toBeNull()
        if (/front desk in sight/.test(text)) expect(p.checks.desk, `${p.id} ${l.id}`).not.toBeNull()
        if (/(?<!no )bench in sight/.test(text)) expect(p.checks.seat, `${p.id} ${l.id}`).not.toBeNull()
        if (/no bench in sight/.test(text)) expect(p.checks.seat, `${p.id} ${l.id}`).toBeNull()
        for (const k of ['entrance', 'desk'] as const) if (new RegExp(`front ${k}[^:;,]* out of sight`).test(text)) expect(p.checks[k], `${p.id} ${l.id}`).toBeNull()
      }
  })

  it('suggests a change, a good spot or nothing, the last two never as a warning, and every lens some of each kind but change', () => {
    for (const l of LENSES) {
      const tones = list.map((p) => reportOf(p, l.id).suggest)
      for (const s of tones) {
        if (s.tone === 'none') expect(s.text).toMatch(/^none: .*; keep it as drawn$/)
        if (s.tone === 'keep') expect(s.text).toMatch(/^a (good|sheltered) spot: .*; keep it$/)
        if (s.tone === 'change') expect(s.text).not.toMatch(/^(none|a good spot|a sheltered spot):/)
      }
      // at least one of the five comes back with a good spot or nothing to change, under every lens
      expect(tones.filter((s) => s.tone !== 'change').length, l.id).toBeGreaterThanOrEqual(1)
    }
    // the default lens: a mix
    const general = list.map((p) => reportOf(p).suggest.tone)
    expect(general).toContain('change')
    expect(general.filter((t) => t !== 'change').length).toBeGreaterThanOrEqual(2)
    // lenses judge differently: the teenager's hidden spot is a change for Wayfinding, a good one for Privacy
    const teen = list.find((p) => p.id === 'across')!
    expect(reportOf(teen, 'wayfinding').suggest.tone).toBe('change')
    expect(reportOf(teen, 'privacy').suggest.tone).toBe('keep')
    // the marks: filled for a change (and a check), outlined for a good spot (and clear), a dash for none
    const css = readFileSync(new URL('../src/sections/perceive.css', import.meta.url), 'utf8')
    expect(css).toMatch(/\.ptree__mark\.is-check,\s*\.ptree__mark\.is-change \{\s*background: var\(--ink\)/)
    expect(css).toMatch(/\.ptree__mark\.is-keep \{[^}]*background: none/)
    expect(css).toMatch(/\.ptree__mark\.is-none \{[^}]*height: 0/)
  })

  it('reads its CODE as PASS, TO CHECK or NONE, PASS only on a measured number that meets the clause, US codes here', () => {
    const statuses = new Set<string>()
    for (const p of list)
      for (const l of LENSES) {
        const c = reportOf(p, l.id).code
        statuses.add(c.status)
        expect(CODE_STATUSES).toContain(c.status)
        expect(c.text, `${p.id} ${l.id}`).not.toMatch(/SIA/)
        if (c.status !== 'NONE') expect(c.text, `${p.id} ${l.id}`).toMatch(/^(IBC 1017\.2|IBC 1013\.1|ADA 2010 404\.2\.3)\b/)
        else expect(c.text).toMatch(/; a design choice$/)
        if (c.status === 'PASS') {
          // the front entrance in sight, at most half IBC 1017.2's 61 m in a straight line with no wall across
          expect(p.checks.entrance, p.id).not.toBeNull()
          expect(c.text).toContain(`front entrance in sight ${m1(p.checks.entrance!)}`)
          expect(p.checks.entrance!).toBeLessThanOrEqual(THRESHOLDS.exitShare * 61)
        }
        // an opening is never called a clear width
        expect(c.text).not.toMatch(/clear width \d|opens [\d.]+ m clear/)
      }
    expect([...statuses].sort()).toEqual(['NONE', 'PASS', 'TO CHECK'])
  })

  it('keeps its numbers in one table: the lenses’ rules hold no number of their own', () => {
    const src = readFileSync(new URL('../src/perceive/reports.ts', import.meta.url), 'utf8')
    const rules = src.slice(src.indexOf('const RULES'), src.indexOf('/** A figure\'s suggestion')).replace(/\/\/.*$/gm, '')
    expect(rules.length).toBeGreaterThan(500)
    // only 0 and 1 (no one in view, at least one person), never a distance or a share
    for (const n of rules.match(/(?<![\w.])\d+(\.\d+)?(?![\w])/g) ?? []) expect(['0', '1'], n).toContain(n)
  })

  it('reports what is in view, how far and what is hidden, never what anyone does or means to; and keeps to the site’s words', () => {
    for (const p of list)
      for (const l of LENSES) {
        const r = reportOf(p, l.id)
        const stats = r.stats.map((s) => `${s.label} ${s.value} ${s.says}`).join(' ')
        const found = `${stats} ${r.flag.text} ${r.code.text} ${r.suggest.text}`
        const all = `${r.who} ${r.lens.name} ${r.lens.says} ${found} ${p.sights.map(tagOf).join(' ')}`
        for (const w of [...BANNED, /\b(official|certified|compliant|compliance)\b/i]) expect(all, `${p.id} ${l.id}`).not.toMatch(w)
        // (the waiting room, Central waiting, is a room's name; the lens says what the agent does, not a figure)
        expect(found.replace(/waiting room|central waiting/gi, 'room'), `${p.id} ${l.id}`).not.toMatch(ACTIVITY)
        // and no posture: what it sees, not how it holds itself
        expect(found, `${p.id} ${l.id}`).not.toMatch(/\b(posture|crouch\w*|seated|sitting|standing|bent|lean\w*)\b/i)
      }
  })

  it('tags each marker with what it lands on and how far', () => {
    expect(tagOf({ kind: 'door', label: 'door', of: 66, at: [0, 0, 1], d: 3.77, off: -96 })).toBe('door 3.8 m')
  })

  it('sets the tags beside their markers without covering one another', () => {
    const ends = [
      { x: 100, y: 100 },
      { x: 110, y: 104 },
      { x: 104, y: 96 },
    ]
    const out: Box[] = []
    placeTags(ends, [80, 80, 80], out, [], { x: 0, y: 0, w: 400, h: 300 })
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        const [a, b] = [out[i], out[j]]
        expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, `${i} ${j}`).toBe(false)
      }
    // kept inside the picture, off what it must keep off
    placeTags([{ x: 395, y: 5 }], [80], out, [], { x: 0, y: 0, w: 400, h: 300 }, [{ x: 300, y: 0, w: 100, h: 40 }])
    expect(out[0].x + out[0].w).toBeLessThanOrEqual(400)
    expect(out[0].y).toBeGreaterThanOrEqual(0)
  })
})

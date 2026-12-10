/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readBrief, summarise } from '../src/demo/brief'
import type { DemoData } from '../src/demo/data'
import { decodeField, fitsAt, reachTo, type FieldJson } from '../src/demo/field'
import { combine, populate, samplingWeights } from '../src/demo/populate'
import { look, prepareSight, readingsOf, roomAt, sightPlan, sightsOf, type Other } from '../src/demo/sight'

/** What the demo window works out in the browser (src/demo/brief.ts, field.ts, populate.ts, sight.ts), against v1:
 *  the brief reader against v1's own, Populate's placements against v1's rule, and the readings and sightlines at the
 *  exported places against v1's own numbers there (scripts/export_demo.py), within the tolerances below. */

const SITE = resolve(__dirname, '..')
const ROOT = resolve(SITE, '..')
const read = (p: string) => readFileSync(resolve(SITE, p), 'utf8')
const demo = JSON.parse(read('public/data/demo.json')) as DemoData
const field = decodeField(JSON.parse(read('public/data/demo_field.json')) as FieldJson)

type V1Reader = { readBrief: typeof readBrief; summarise: typeof summarise }
const v1Reader = () => import(/* @vite-ignore */ pathToFileURL(resolve(ROOT, 'web/src/brief.ts')).href) as Promise<V1Reader>

const BRIEFS = [
  ...demo.runs.map((r) => r.brief),
  'eight adults and two children',
  'Two parents, one cooking and one talking on the phone; a teenage daughter heading to her room.',
  'A couple with a baby, both reading',
  'three to five patients waiting, a nurse walking, one of them in a wheelchair',
  'an elderly man in a wheelchair and his grandson playing',
  'a dozen guests chatting while the host is serving',
  'A family flat in Zurich on a Sunday afternoon',
  'six students studying, two of them sitting',
  'a little girl and an old woman',
  '',
  'the room is empty',
  'twenty visitors arriving, several staff members greeting them',
]

describe("the demo's brief reader is v1's", () => {
  it('reads every brief as v1 reads it', async () => {
    const v1 = await v1Reader()
    for (const b of BRIEFS) {
      const mine = readBrief(b)
      const theirs = v1.readBrief(b)
      expect(mine, b).toEqual(theirs)
      expect(summarise(mine.people), b).toBe(v1.summarise(theirs.people))
    }
  })
  it('reads the household from the brief it opens with', () => {
    const r = readBrief(demo.runs[0].brief)
    expect(r.people.map((p) => p.type)).toEqual(demo.runs[0].people.map((p) => p.v1.type))
    expect(r.people.map((p) => p.pose)).toEqual(demo.runs[0].people.map((p) => p.v1.pose))
  })
})

describe('Populate in the browser follows v1', () => {
  const g = field.populate.grid
  const body = field.populate.bodies[0]
  const INF = { path_activity: 1, exterior_visibility: 0 }

  it('places every centre where the body fits, two radii apart, and the same for a seed', () => {
    for (const seed of [0, 1, 7, 42]) {
      const a = populate(body, g, 10, INF, seed)
      expect(a.placed.length).toBe(10)
      expect(populate(body, g, 10, INF, seed)).toEqual(a)
      for (const p of a.placed) expect(fitsAt(field.fits, body.radius, p.x, p.y), `${seed} ${p.x},${p.y}`).toBe(true)
      for (let i = 0; i < a.placed.length; i++)
        for (let j = 0; j < i; j++) expect(Math.hypot(a.placed[i].x - a.placed[j].x, a.placed[i].y - a.placed[j].y)).toBeGreaterThanOrEqual(2 * body.radius - 1e-3)
    }
    expect(populate(body, g, 10, INF, 1).placed).not.toEqual(populate(body, g, 10, INF, 2).placed)
  })

  it('places a wheelchair where its clear width fits', () => {
    const wb = field.populate.bodies[1]
    expect(wb.radius).toBeCloseTo(0.381, 3)
    for (const p of populate(wb, g, 5, INF, 3).placed) expect(fitsAt(field.fits, wb.radius, p.x, p.y)).toBe(true)
  })

  it("draws its first centre by v1's weights, max(value, 0.05) ^ 1.5", () => {
    // one figure per draw: the share landing on the field's better half against the weights' share there
    const n = g.nx * g.ny
    const value = combine(body.values, INF, n)
    const w = samplingWeights(value, body.floor)
    let hi = 0
    let all = 0
    for (let i = 0; i < n; i++) {
      all += w[i]
      if (value[i] >= 0.5) hi += w[i]
    }
    const expected = hi / all
    const N = 600
    let got = 0
    for (let s = 0; s < N; s++) if (populate(body, g, 1, INF, 1000 + s).placed[0].value >= 0.5) got++
    // binomial: within 4 standard deviations
    const sd = Math.sqrt((expected * (1 - expected)) / N)
    expect(Math.abs(got / N - expected)).toBeLessThan(4 * sd + 1e-9)
  })

  it('faces where Exterior Visibility faces while it has influence, else where v1 fixes by the spot', () => {
    const a = populate(body, g, 6, { path_activity: 1, exterior_visibility: 0.75 }, 5)
    const b = populate(body, g, 6, INF, 5)
    expect(a.placed.some((p, i) => p.h !== b.placed[i]?.h)).toBe(true)
  })

  it('stops a dragged figure where the body no longer fits', () => {
    const p = demo.runs[0].people[0]
    const [x, y] = reachTo(field.fits, 0.2413, p.x, p.y, p.x + 30, p.y)
    expect(fitsAt(field.fits, 0.2413, x, y)).toBe(true)
    expect(x).toBeLessThan(p.x + 30)
  })
})

/** The tolerances the port holds to, against v1's own numbers at the exported places (the eyes are exported to the
 *  mm, so the port looks from up to half a mm away; measured 2026-12-09 over the 19 figures: depth 0.0016 m, View out
 *  and Enclosure 0.0025, Floor seen 0.17 % / 0.015 m2, room share 0.0044): */
const TOL = {
  /** m: View depth (the same rays on the same edges) */
  depth: 0.005,
  /** share of the bearings: View out, Enclosure (the same bearings; a ray grazing a corner may land either side) */
  share: 0.005,
  /** m2 and share: Floor seen, counted on 5 cm cells where v1 measures polygons */
  floorRel: 0.01,
  floorAbs: 0.05,
  roomShare: 0.01,
  /** m: a sightline's length (to 0.01 in the export) */
  d: 0.02,
}

const sp = sightPlan(demo.plan, demo.entrances)
const S = prepareSight(field.sight, demo.rooms.length)

describe("the readings are v1's at the exported places", () => {
  for (const run of demo.runs)
    it(`${run.id}: every figure's readings and sightlines`, () => {
      const others: Other[] = run.people.map((p) => ({ eye: p.sense.eye, label: p.type === 'wheelchair' ? 'wheelchair user' : labelOf(p.type) }))
      for (const [i, p] of run.people.entries()) {
        const v = look(S, p.sense.eye, p.sense.forward, p.sense.up, [p.x, p.y])
        const room = roomAt(demo.plan, p.sense.eye[0], p.sense.eye[1])
        expect(room >= 0 ? demo.rooms[room].name : null, `${run.id} ${i} room`).toBe(p.sense.room)
        const got = readingsOf(S, v, room, demo.rooms)
        const want = p.sense.readings
        const at = `${run.id} ${i}`
        expect(Math.abs(Number(got[0].value) - Number(want[0].value)), `${at} depth`).toBeLessThanOrEqual(TOL.depth)
        expect(got[0].detail, `${at} depth ends`).toEqual(want[0].detail)
        expect(Math.abs(Number(got[1].value) - Number(want[1].value)), `${at} out`).toBeLessThanOrEqual(TOL.share)
        expect(got[1].detail, `${at} out through`).toEqual(want[1].detail)
        expect(Math.abs(Number(got[2].value) - Number(want[2].value)), `${at} enclosure`).toBeLessThanOrEqual(TOL.share)
        const fw = Number(want[3].value)
        expect(Math.abs(Number(got[3].value) - fw), `${at} floor ${got[3].value} vs ${fw}`).toBeLessThanOrEqual(Math.max(TOL.floorAbs, TOL.floorRel * fw))
        expect(Math.abs(Number(got[3].detail.room_share) - Number(want[3].detail.room_share)), `${at} room share`).toBeLessThanOrEqual(TOL.roomShare)
        expect(got[3].detail.room).toBe(want[3].detail.room)
        expect(got[3].detail.room_area).toBe(want[3].detail.room_area)
        // the sightlines: the same things, as far
        const s = sightsOf(
          v,
          sp,
          others.map((o, j) => (j === i ? null : o)),
        )
        expect(s.in_view, `${at} in view`).toBe(p.sense.in_view)
        expect(
          s.sights.map((t) => `${t.kind}:${t.of}`),
          `${at} sights`,
        ).toEqual(p.sense.sights.map((t) => `${t.kind}:${t.of}`))
        s.sights.forEach((t, k) => expect(Math.abs(t.d - p.sense.sights[k].d), `${at} sight ${k}`).toBeLessThanOrEqual(TOL.d))
        expect(s.entrance === null, `${at} entrance`).toBe(p.sense.checks.entrance === null)
        if (s.entrance !== null) expect(Math.abs(s.entrance - (p.sense.checks.entrance ?? 0))).toBeLessThanOrEqual(TOL.d)
      }
    })
})

function labelOf(t: string): string {
  return { adult: 'adult', elderly: 'elderly', teen: 'teenager', child: 'child' }[t] ?? t
}

describe("a figure bent, moved or turned reads its view again", () => {
  it('bends a joint only within the rig’s limits, and an unbent pose leaves the eyes as v1 has them', async () => {
    const { baseSpec, withAngle, angleNow, limitOf, eyeDelta } = await import('../src/demo/poseEdit')
    const stand = baseSpec('adult', 'stand')
    const [lo, hi] = limitOf('kneeL', 'x')
    expect(angleNow(withAngle(stand, 'kneeL', 'x', hi + 90), 'kneeL', 'x')).toBeCloseTo(hi, 6)
    expect(angleNow(withAngle(stand, 'kneeL', 'x', lo - 90), 'kneeL', 'x')).toBeCloseTo(lo, 6)
    expect(eyeDelta('adult', stand, stand)).toBeNull()
    // the spine bent forward moves the eyes down and forward (+z); the neck turned turns the gaze
    const bow = eyeDelta('adult', stand, withAngle(stand, 'spine', 'x', limitOf('spine', 'x')[1]))!
    expect(bow.at[1]).toBeLessThan(-0.01)
    expect(bow.at[2]).toBeGreaterThan(0.01)
    const neck = eyeDelta('adult', stand, withAngle(stand, 'neck', 'y', 30))!
    expect(Math.abs(neck.q[3])).toBeLessThan(0.999)
  })

  it('reads a figure where it stands as the export did, and anew once it has moved', async () => {
    const { liveOf, senseOf } = await import('../src/demo/live')
    const S = prepareSight(field.sight, demo.rooms.length)
    const sp = sightPlan(demo.plan, demo.entrances)
    const run = demo.runs[0]
    const live = run.people.map(liveOf)
    const at = senseOf(S, sp, demo, run.people, live, 0)
    expect(at.in_view).toBe(run.people[0].sense.in_view)
    // within the tolerances the readings are held to above (the floor seen on a 5 cm raster)
    at.readings.forEach((r, k) => expect(Math.abs(r.value - run.people[0].sense.readings[k].value)).toBeLessThanOrEqual(Math.max(0.05, 0.01 * Math.abs(r.value))))
    // turned half round, it looks elsewhere
    const turned = live.map((f, j) => (j === 0 ? { ...f, h: f.h + Math.PI } : f))
    const back = senseOf(S, sp, demo, run.people, turned, 0)
    expect(back.forward[0]).toBeCloseTo(-at.forward[0], 3)
    expect(back.readings.map((r) => r.value)).not.toEqual(at.readings.map((r) => r.value))
  })
})

/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { pointInMulti, pointInPolygon, withoutOutside, type Clinic, type Polygon } from '../src/data'
import { buildCast, MOVE_GAP, MOVE_MAX, openingCast, WalkerSim } from '../src/story/cast'
import {
  CHAPTERS,
  FLOOR_FILL,
  OPEN,
  OPEN_FIRST,
  OPEN_FROM,
  PLACE,
  RAISE,
  fillFit,
  hourOf,
  openingAt,
  PLAYED,
  playedAt,
  scriptAt,
  scriptIndex,
  stateAt,
  STORY_CHAPTERS,
  storySpan,
  type StoryState,
} from '../src/story/script'
import { POSES } from '../src/three/poses'
import type { BodyType } from '../src/three/body'

/** The clinic the site draws, as exported from v1 (scripts/export_clinic.py). */
const clinic = JSON.parse(readFileSync(new URL('../public/data/clinic.json', import.meta.url), 'utf8')) as Clinic

/** tan of half the stage's camera's 20 degrees top to bottom (stage.ts) */
const HALF = Math.tan((10 * Math.PI) / 180)
/** two screens the opening is framed on, px: wide and its height above the brief's box (measured 2026-12-03) */
const SCREENS = { desktop: { w: 1880, usable: 822 }, phone: { w: 390, usable: 673 } }
/** the share of a screen's usable height clear of the header (stage.ts placeCamera: 66 px and 8 more, top and foot) */
const clearOf = (scr: { usable: number }) => (scr.usable - 2 * (66 + 8)) / scr.usable
/** plan m from a shot's middle to its side and to its top on a screen, as stage.ts placeCamera frames it */
function frame(c: StoryState['cam'], scr: { w: number; usable: number }): { x: number; y: number } {
  const aspect = scr.w / scr.usable
  const fit = fillFit(c, aspect, clearOf(scr), 2 * HALF) ?? (aspect < 1.5 ? Math.pow(1.5 / aspect, 0.82) : 1)
  const y = HALF * c.dist * fit
  return { x: y * aspect, y }
}
/** a plan point from an [x, y, ...] */
const pt = (p: readonly number[]) => ({ x: p[0], y: p[1] })

/** The scroll from the first chapter to the last, in steps of 1/200 of a chapter; the opening, in 1/400ths. */
const STEP = 0.005
const scroll = Array.from({ length: Math.round(CHAPTERS.length / STEP) }, (_, i) => i * STEP)
const opening = Array.from({ length: 401 }, (_, i) => i / 400)

describe('the story script', () => {
  it('gives finite values, with every share between 0 and 1', () => {
    for (const s of [...scroll.map((p) => stateAt(p)), ...opening.map((k) => openingAt(k))]) {
      for (const [k, v] of Object.entries(s) as [keyof StoryState, unknown][]) {
        if (k === 'cam') {
          const { narrow, ...cam } = v as StoryState['cam']
          for (const c of [...Object.values(cam), ...Object.values(narrow ?? {})]) expect(Number.isFinite(c)).toBe(true)
          continue
        }
        expect(Number.isFinite(v)).toBe(true)
        if (k === 'wallH' || k === 'day') continue
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1)
      }
    }
  })

  it('moves the camera smoothly through the scroll and through the opening, never jumping between shots', () => {
    const steps = (states: StoryState[]) => {
      for (let i = 1; i < states.length; i++) {
        const a = states[i - 1].cam
        const b = states[i].cam
        expect(Math.abs(b.dist - a.dist)).toBeLessThan(5)
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(1)
        expect(Math.abs(b.az - a.az)).toBeLessThan(1.5)
        expect(Math.abs(b.el - a.el)).toBeLessThan(1.5)
      }
    }
    steps(scroll.map((p) => stateAt(p)))
    steps(opening.map((k) => openingAt(k)))
  })

  it('opens on a plain drawing, seen straight down with north up, and no one in it', () => {
    const s = openingAt(0)
    expect(s.cam.el).toBe(90)
    expect(s.cam.az).toBe(0)
    expect(s.wallH).toBeLessThan(0.05)
    expect(s.rooms).toBe(0)
    for (const k of ['placed', 'walkers', 'beds', 'example'] as const) expect(s[k]).toBe(0)
  })

  it('fills the drawing in a wave, popping up, while the camera pulls up to the whole floor', () => {
    const mid = openingAt((OPEN.wave[0] + OPEN.wave[1]) / 2)
    expect(mid.placed).toBeGreaterThan(0)
    expect(mid.placed).toBeLessThan(1)
    expect(mid.radial).toBe(1)
    expect(mid.pop).toBe(1)
    const start = openingAt(0)
    const end = openingAt(1)
    expect(end.cam.dist).toBeGreaterThan(start.cam.dist * 4)
    for (const k of ['placed', 'walkers', 'beds', 'example'] as const) expect(end[k]).toBe(1)
    expect(end.marks).toBe(1)
    expect(end.pop).toBe(0)
    expect(end.cam.el).toBe(90)
  })

  it('comes up under the opening card on the same drawing, close, flat and full of people', () => {
    const s = stateAt(0)
    expect(s.cam.el).toBe(90)
    expect(s.cam.az).toBe(0)
    expect(s.cam.dist).toBeLessThan(openingAt(1).cam.dist / 3)
    expect(s.wallH).toBeLessThan(0.05)
    expect(s.marks).toBe(1)
    for (const k of ['placed', 'walkers', 'beds', 'example'] as const) expect(s[k]).toBe(1)
    expect(s.pop).toBe(0)
  })

  it('tilts the drawing up to show the bodies, porcelain first and then their skeletons', () => {
    const tilted = stateAt(1.12)
    expect(tilted.wallH).toBeGreaterThan(1)
    expect(tilted.cam.el).toBeLessThan(45)
    expect(tilted.cam.dist).toBeLessThan(40)
    expect(tilted.marks).toBe(0)
    expect(tilted.xray).toBe(0)
    expect(tilted.placed).toBe(1)
    expect(stateAt(1.5).xray).toBe(1)
  })

  it('runs the day only around Animate, forward, from 06:00 to midnight', () => {
    let last = -1
    for (const p of scroll) {
      const { day } = stateAt(p)
      if (day < 0) continue
      expect(p >= 5 && p < 6.2).toBe(true)
      expect(day).toBeGreaterThanOrEqual(last)
      last = day
    }
    expect(stateAt(5.5).day).toBeGreaterThan(0)
    expect(stateAt(5.5).day).toBeLessThan(1)
    expect(hourOf(0)).toBe(6)
    expect(hourOf(1)).toBe(24)
  })

  it('leaves only the example on stage from the question through Revise, and everyone for the day', () => {
    for (const p of [2.5, 3.5, 4.5]) {
      expect(stateAt(p).others).toBe(0)
      expect(stateAt(p).example).toBe(1)
    }
    for (const p of [3.7, 4.5]) expect(stateAt(p).fov).toBe(1)
    for (const p of [0.5, 1.5, 5.5, 9.95]) expect(stateAt(p).others).toBe(1)
  })

  it('draws the access graph in Read and the circulation in Populate, and nowhere else', () => {
    const read = scriptIndex('read')
    const populate = scriptIndex('populate')
    for (const p of scroll) {
      const s = stateAt(p)
      if (p < read + 0.15 || p > read + 0.96) expect(s.graphOn).toBe(0)
      if (p < populate - 0.05 || p > PLACE.fade[1]) expect(s.flows).toBe(0)
    }
    expect(stateAt(read + 0.5).graphOn).toBe(1)
    expect(stateAt(populate + 0.3).flows).toBe(1)
    // Read is seen as Populate is, with no straight-down view between them: the whole floor tilted, the walls
    // standing, the camera still from the moment Raise's tilt gets there until Place moves it in
    const shot = stateAt(populate + 0.5).cam
    expect(shot.el).toBeLessThan(60)
    for (const p of scroll) {
      if (p < RAISE.walls[1] || p > PLACE.push[0]) continue
      const s = stateAt(p)
      expect(s.cam).toEqual(shot)
      expect(s.wallH).toBeGreaterThan(1)
    }
  })

  it('raises the drawing: the whole floor flat and straight down, then tilted, its walls rising as it tilts', () => {
    const raise = scriptIndex('raise')
    expect(raise).toBe(scriptIndex('read') - 1)
    const flat = stateAt(RAISE.tilt[0])
    expect(flat.cam.el).toBe(90)
    expect(flat.cam.az).toBe(0)
    expect(flat.wallH).toBeLessThan(0.01)
    expect(flat.rooms).toBe(0)
    // the whole floor in the shot (data.ts OUTSIDE: x -52.3..0.4, y -0.4..56.5), as Populate's shot frames it
    expect(flat.cam.dist).toBeGreaterThan(180)
    expect(Math.abs(flat.cam.x + 26)).toBeLessThan(1)
    expect(Math.abs(flat.cam.y - 28)).toBeLessThan(1)
    // tilting and rising together, each one way only, eased
    const steps = Array.from({ length: 201 }, (_, i) => RAISE.tilt[0] + ((RAISE.walls[1] - RAISE.tilt[0]) * i) / 200)
    const states = steps.map((p) => stateAt(p))
    for (let i = 1; i < states.length; i++) {
      expect(states[i].cam.el).toBeLessThanOrEqual(states[i - 1].cam.el + 1e-9)
      expect(states[i].wallH).toBeGreaterThanOrEqual(states[i - 1].wallH - 1e-9)
    }
    const mid = stateAt((RAISE.tilt[0] + RAISE.tilt[1]) / 2)
    expect(mid.cam.el).toBeGreaterThan(55)
    expect(mid.cam.el).toBeLessThan(85)
    expect(mid.wallH).toBeGreaterThan(0.1)
    expect(mid.wallH).toBeLessThan(1.2)
    const up = stateAt(RAISE.walls[1])
    expect(up.cam).toEqual(stateAt(scriptIndex('populate') + 0.5).cam)
    expect(up.wallH).toBeCloseTo(1.35, 9)
    // nothing over it, no one on it
    for (const k of ['graphOn', 'flows', 'trips', 'viewLayer', 'windows', 'parse', 'placed', 'rain'] as const) {
      for (const s of states) expect(s[k], k).toBe(0)
    }
  })

  it('draws Populate in two steps after Read has gone: the trips, then Exterior Visibility under them; both gone as the figures fall', () => {
    const populate = scriptIndex('populate')
    // Read's regions gone before the first trip is drawn
    const first = stateAt(populate)
    expect(first.graphOn).toBe(0)
    expect(first.rooms).toBeLessThan(0.2)
    expect(first.trips).toBe(0)
    // (1) the trips, drawing on, alone
    const lines = stateAt(populate + 0.3)
    expect(lines.flows).toBe(1)
    expect(lines.trips).toBeGreaterThan(0.5)
    expect(lines.viewLayer).toBe(0)
    // (2) Exterior Visibility's heatmap under the drawn trips
    const both = stateAt(populate + 0.8)
    expect(both.trips).toBe(1)
    expect(both.flows).toBe(1)
    expect(both.viewLayer).toBe(1)
    // Path Activity's heatmap and the field are not shown
    for (const p of scroll) {
      const s = stateAt(p)
      expect(s.pathLayer).toBe(0)
      expect(s.field).toBe(0)
    }
    // fading together as the drop starts
    const fading = stateAt((PLACE.fade[0] + PLACE.fade[1]) / 2)
    expect(fading.flows).toBeCloseTo(fading.viewLayer, 9)
    expect(fading.flows).toBeGreaterThan(0)
    expect(fading.flows).toBeLessThan(1)
    expect(fading.rain).toBeGreaterThan(0)
    expect(PLACE.fade[0]).toBe(PLACE.rain[0])
  })

  it("ends on Populate's figures rained in, nothing under them but the plan", () => {
    const end = stateAt(CHAPTERS.length - 0.001)
    expect(end.rain).toBe(1)
    for (const k of ['flows', 'viewLayer', 'pathLayer', 'field'] as const) expect(end[k], k).toBe(0)
    // only Populate's own come back, and only in the rain: the story's own arrivals stay off
    for (const k of ['placed', 'beds', 'example'] as const) expect(end[k]).toBe(0)
    expect(end.pop).toBe(0)
  })

  it('keeps the opening in the middle of the screen, nothing shifted aside for copy', () => {
    for (const k of opening) expect(openingAt(k).cam.shift).toBe(0)
  })

  it('starts on the central hall in the middle of the drawing, both its walls in the shot, and pulls straight up', () => {
    // the plan as drawn (without the yard: data.ts OUTSIDE), and its middle
    const c = withoutOutside(clinic)
    const [x0, y0, x1, y1] = c.plan.bounds
    const mid = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }
    const near = openingAt(0).cam
    const end = openingAt(1).cam
    expect(end.x).toBeCloseTo(mid.x, 1)
    expect(end.y).toBeCloseTo(mid.y, 1)
    // the close shot looks down the hall at the drawing's middle across, half way between its walls, and both walls
    // are in it on any screen, half a metre or more in from its edges (decided 2026-12-04: that morning it looked at
    // the floor's middle, on the hall's south wall, and only that wall showed)
    expect(near.x).toBeCloseTo(mid.x, 1)
    const hall = c.plan.spaces.filter((s) => s.name === 'WAITING / ACTIVITY AREA')
    const inHall = (y: number) => hall.some((s) => pointInPolygon(near.x, y, s.poly))
    expect(inHall(near.y)).toBe(true)
    let south = near.y
    let north = near.y
    while (inHall(south - 0.02)) south -= 0.02
    while (inHall(north + 0.02)) north += 0.02
    expect(Math.abs(near.y - (south + north) / 2)).toBeLessThan(0.3)
    for (const scr of Object.values(SCREENS)) {
      const f = frame(near, scr)
      expect(north - near.y).toBeLessThan(f.y - 0.5)
      expect(near.y - south).toBeLessThan(f.y - 0.5)
    }
    // the pull never slides across: every frame on the drawing's middle across, and a zoom about one point up the
    // screen, which holds still in the hall
    for (const k of opening) expect(openingAt(k).cam.x).toBeCloseTo(mid.x, 6)
    const pull = opening.map((k) => openingAt(k).cam).filter((c, i, all) => i > 0 && c.dist > all[i - 1].dist + 1e-6)
    expect(pull.length).toBeGreaterThan(100)
    const still = pull.slice(1).map((b, i) => (pull[i].y * b.dist - b.y * pull[i].dist) / (b.dist - pull[i].dist))
    for (const v of still) expect(v).toBeCloseTo(still[0], 3)
    expect(still[0]).toBeGreaterThan(south)
    expect(still[0]).toBeLessThan(north)
    expect(near.dist).toBeLessThan(40)
    expect(end.dist / near.dist).toBeGreaterThan(5)
  })

  it("starts the opening's wave from the middle of its first shot, on the central hall", () => {
    const c = withoutOutside(clinic)
    const near = openingAt(0).cam
    expect(OPEN_FROM.x).toBeCloseTo(near.x, 6)
    expect(OPEN_FROM.y).toBeCloseTo(near.y, 6)
    expect(OPEN_FIRST.x).toBeCloseTo(near.x, 6)
    expect(OPEN_FIRST.y).toBeCloseTo(near.y, 6)
    const hall = c.plan.spaces.filter((s) => s.name === 'WAITING / ACTIVITY AREA')
    expect(hall.some((s) => pointInPolygon(OPEN_FROM.x, OPEN_FROM.y, s.poly))).toBe(true)
    // OPEN_FIRST is the close shot as a wide screen frames it
    const f = frame(near, SCREENS.desktop)
    expect(OPEN_FIRST.h).toBeCloseTo(f.y, 1)
    expect(OPEN_FIRST.w / f.x).toBeGreaterThan(0.95)
    expect(OPEN_FIRST.w / f.x).toBeLessThan(1.05)
  })

  it("balances the opening's first shot, moving only Populate's standing figures from Central Waiting to the hall", () => {
    const c = withoutOutside(clinic)
    const cast = buildCast(c)
    const open = openingCast(c, cast, OPEN_FIRST)
    // the story's cast is left as v1 placed it
    expect(cast).toEqual(buildCast(c))
    expect(open.placed).toHaveLength(cast.placed.length)
    for (const k of ['walkers', 'patients', 'clinicians', 'sitters'] as const) expect(open[k]).toBe(cast[k])
    const moved = open.placed.map((p, i) => ({ p, was: cast.placed[i] })).filter(({ p, was }) => p.x !== was.x || p.y !== was.y)
    expect(moved.length).toBeGreaterThan(0)
    expect(moved.length).toBeLessThanOrEqual(MOVE_MAX)
    const others = [...cast.sitters, ...cast.clinicians, ...cast.patients, ...new WalkerSim(cast.walkers).at]
    for (const { p, was } of moved) {
      // standing in Central Waiting, right of the shot's middle; now in the hall, in the shot, with room around it
      expect(was.space?.name).toBe('CENTRAL WAITING')
      expect(was.x).toBeGreaterThan(OPEN_FIRST.x)
      expect(['stand', 'talk', 'phone', 'behind', 'cane', 'play']).toContain(was.context)
      expect({ type: p.type, context: p.context, h: p.h }).toEqual({ type: was.type, context: was.context, h: was.h })
      expect(p.space?.name).toBe('WAITING / ACTIVITY AREA')
      expect(Math.abs(p.x - OPEN_FIRST.x)).toBeLessThanOrEqual(OPEN_FIRST.w)
      expect(Math.abs(p.y - OPEN_FIRST.y)).toBeLessThanOrEqual(OPEN_FIRST.h)
      for (const q of [...open.placed.filter((o) => o !== p), ...others]) expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeGreaterThan(MOVE_GAP - 1e-9)
      expect(c.plan.furniture.every((f) => !pointInPolygon(p.x, p.y, f.poly))).toBe(true)
    }
    // as many of the first shot's people left of its middle as right (until 2026-12-04: 13 left, 24 right)
    const count = (placed: { x: number; y: number }[]) => {
      const all = [...placed, ...others, pt(cast.nurse.desk), pt(cast.patient), pt(cast.visitor)]
      const seen = all.filter((q) => Math.abs(q.x - OPEN_FIRST.x) <= OPEN_FIRST.w && Math.abs(q.y - OPEN_FIRST.y) <= OPEN_FIRST.h)
      const left = seen.filter((q) => q.x < OPEN_FIRST.x).length
      return { left, right: seen.length - left }
    }
    const before = count(cast.placed)
    const after = count(open.placed)
    expect(before.right - before.left).toBeGreaterThan(5)
    expect(Math.abs(after.right - after.left)).toBeLessThanOrEqual(2)
  })

  it('fills a phone with the whole floor across its width, clear of the header, and fits a wide screen as before', () => {
    const plan = withoutOutside(clinic).plan
    const [x0, y0, x1, y1] = plan.bounds
    const phone = SCREENS.phone
    const end = openingAt(1).cam
    const aspect = phone.w / phone.usable
    const fit = fillFit(end, aspect, clearOf(phone), 2 * HALF)!
    expect((x1 - x0) / (2 * HALF * end.dist * fit * aspect)).toBeCloseTo(FLOOR_FILL, 2)
    expect((y1 - y0) / (2 * HALF * end.dist * fit)).toBeLessThanOrEqual(clearOf(phone))
    // one share for every frame of the opening, so the pull stays one zoom; until 2026-12-03 it stood 2.2 x back
    for (const k of opening) expect(fillFit(openingAt(k).cam, aspect, clearOf(phone), 2 * HALF)).toBeCloseTo(fit, 9)
    expect(fit).toBeLessThan(1.6)
    // a screen as wide as it is tall or wider, and every shot of the story, fit as they did
    expect(fillFit(end, 1, 0.8, 2 * HALF)).toBeNull()
    expect(fillFit(end, 2.3, 0.8, 2 * HALF)).toBeNull()
    for (const p of scroll) expect(fillFit(stateAt(p).cam, aspect, 0.8, 2 * HALF)).toBeNull()
  })

  it('names each chapter once', () => {
    const ids = CHAPTERS.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('the chapters the story plays', () => {
  const LEFT_OUT = ['open', 'pose', 'question', 'perceive', 'revise', 'animate', 'render', 'problem']
  // the whole story's scroll, Place's held close-up included (script.ts chapterSpan)
  const played = Array.from({ length: Math.round(storySpan() / STEP) }, (_, i) => i * STEP)
  const story = readFileSync(new URL('../src/story/Story.tsx', import.meta.url), 'utf8')

  it('are Raise, Read, Populate and Place, in the script’s order, from one list', () => {
    expect(STORY_CHAPTERS).toEqual(['raise', 'read', 'populate', 'place'])
    expect(PLAYED.map((c) => c.label)).toEqual(['Raise', 'Read', 'Populate', 'Place'])
    const at = STORY_CHAPTERS.map(scriptIndex)
    for (const i of at) expect(i).toBeGreaterThanOrEqual(0)
    for (let k = 1; k < at.length; k++) expect(at[k]).toBeGreaterThan(at[k - 1])
    // the story's scroll is as long as the chapters it plays, each its own length (Place's close-up held)
    expect(story).toMatch(/const SPAN = storySpan\(\)/)
    expect(story).toMatch(/height: `\$\{SPAN \* CH\}vh`/)
    expect(storySpan()).toBeCloseTo(STORY_CHAPTERS.length + PLACE.hold, 9)
  })

  it('keep those left out defined, their copy kept, and unplayed', () => {
    const ids = CHAPTERS.map((c) => c.id as string)
    for (const id of LEFT_OUT) {
      expect(ids, id).toContain(id)
      expect(STORY_CHAPTERS as readonly string[]).not.toContain(id)
      // its copy still in Story.tsx, rendering nothing while the story does not play it
      expect(story, id).toMatch(new RegExp(`<Chapter id="${id}"`))
    }
    expect(story).toMatch(/const i = STORY_CHAPTERS\.indexOf\(props\.id\)\s*if \(i < 0\) return null/)
    expect(CHAPTERS).toHaveLength(LEFT_OUT.length + STORY_CHAPTERS.length)
  })

  it('still plays only Raise, Read, Populate and Place: Perceive and Revise play inside the library reel instead', () => {
    // the library reel's clinic (sections/ReelClinic.tsx) draws their states by its clock; the scroll story never does
    expect([...STORY_CHAPTERS]).toEqual(['raise', 'read', 'populate', 'place'])
    expect(PLAYED.map((c) => c.id)).toEqual(['raise', 'read', 'populate', 'place'])
    for (const id of ['perceive', 'revise'] as const) expect(STORY_CHAPTERS as readonly string[]).not.toContain(id)
    const script = readFileSync(new URL('../src/story/script.ts', import.meta.url), 'utf8')
    expect(script).toMatch(/export const STORY_CHAPTERS: readonly ChapterId\[\] = \['raise', 'read', 'populate', 'place'\]/)
    const clinic = readFileSync(new URL('../src/sections/ReelClinic.tsx', import.meta.url), 'utf8')
    // the film's clinic (library/clinicFilm.ts) builds the story's own states, its moments set by the film's clock
    expect(clinic).toMatch(/clinicFilmAt\(/)
    expect(readFileSync(new URL('../src/library/clinicFilm.ts', import.meta.url), 'utf8')).toMatch(/stateAt\(0\)/)
    expect(clinic).not.toMatch(/STORY_CHAPTERS|playedAt/)
  })

  it('maps the scroll onto each chapter’s own stretch of the script', () => {
    expect(scriptAt(0)).toBe(scriptIndex('raise'))
    expect(scriptAt(1.25)).toBeCloseTo(scriptIndex('read') + 0.25, 9)
    expect(scriptAt(2.25)).toBeCloseTo(scriptIndex('populate') + 0.25, 9)
    expect(scriptAt(PLAYED.length - 0.001)).toBeCloseTo(CHAPTERS.length - 0.001, 9)
    // Place, the last, runs on past its index + 1 by its hold, as far as the story's scroll goes
    expect(scriptAt(storySpan() - 0.001)).toBeCloseTo(CHAPTERS.length + PLACE.hold - 0.001, 9)
    expect(scriptAt(storySpan() + 1)).toBeCloseTo(CHAPTERS.length + PLACE.hold, 9)
    // any list: a chapter's share through it is the same in the script
    expect(scriptAt(1.5, ['pose', 'perceive'])).toBeCloseTo(3.5, 9)
    for (const P of played) {
      const s = playedAt(P)
      const p = scriptAt(P)
      expect({ ...s, cam: null }).toEqual({ ...stateAt(p), cam: null })
    }
  })

  it('opens Raise on its own state, not the end of the problem: the whole floor flat and straight down, no one, nothing over it', () => {
    const populate = stateAt(scriptIndex('populate') + 0.5).cam
    const first = playedAt(0)
    expect(first.cam).toEqual(stateAt(RAISE.tilt[0]).cam)
    expect(first.cam.el).toBe(90)
    expect(first.wallH).toBeLessThan(0.01)
    expect(first.rooms).toBe(0)
    for (const k of ['placed', 'walkers', 'beds', 'example', 'rain', 'xray', 'poseTags', 'tags', 'glow', 'fov', 'routes', 'render', 'revise', 'marks'] as const) {
      expect(first[k], k).toBe(0)
    }
    // the problem's cut-outs: all gone by then
    expect(first.cutGone).toBe(1)
    expect(first.day).toBe(-1)
    for (const k of ['graphOn', 'flows', 'trips', 'pathLayer', 'viewLayer', 'field', 'windows', 'parse'] as const) expect(first[k], k).toBe(0)
    // the flat drawing held until Raise tilts it, and the camera still from there until Place moves it in
    const raise = scriptIndex('raise')
    for (const P of played) {
      const p = scriptAt(P)
      if (p <= RAISE.tilt[0]) expect(playedAt(P).cam, String(P)).toEqual(first.cam)
      if (p >= RAISE.tilt[1] && p <= PLACE.push[0]) expect(playedAt(P).cam, String(P)).toEqual(populate)
    }
    // never jumping on the way
    for (let k = 1; k < played.length; k++) {
      const a = playedAt(played[k - 1]).cam
      const b = playedAt(played[k]).cam
      expect(Math.abs(b.el - a.el)).toBeLessThan(1.5)
      expect(Math.abs(b.az - a.az)).toBeLessThan(1.5)
      expect(Math.abs(b.dist - a.dist)).toBeLessThan(5)
    }
    expect(raise).toBe(8)
  })

  it('with less motion, cuts from the flat drawing to the standing one, and shows the trips whole', () => {
    const at = (p: number) => (p - scriptIndex('raise')) as number
    const from = Math.min(RAISE.tilt[0], RAISE.walls[0])
    const to = Math.max(RAISE.tilt[1], RAISE.walls[1])
    for (const P of played) {
      const p = scriptAt(P)
      const s = playedAt(P, STORY_CHAPTERS, true)
      if (p > from && p < to) {
        // never part way: flat and straight down, or tilted and standing
        const flat = s.cam.el === 90 && s.wallH < 0.01
        const up = s.cam.el === stateAt(to).cam.el && Math.abs(s.wallH - 1.35) < 1e-9
        expect(flat || up, String(P)).toBe(true)
      }
      if (s.flows > 0) expect(s.trips).toBe(1)
    }
    expect(playedAt(at((from + to) / 2 - 0.01), STORY_CHAPTERS, true).cam.el).toBe(90)
    expect(playedAt(at((from + to) / 2 + 0.01), STORY_CHAPTERS, true).wallH).toBeCloseTo(1.35, 9)
    // as it is, otherwise
    expect(playedAt(0.6)).toEqual(playedAt(0.6, STORY_CHAPTERS, false))
    expect(playedAt(0.6).cam.el).toBeLessThan(90)
  })

  it('starts a chapter after one left out on its own first shot, wherever it is', () => {
    // Perceive after Pose, Revise left out before Animate: each holds its own shot until the script's camera is on it
    const perceive = playedAt(1, ['pose', 'perceive', 'animate'])
    expect(perceive.cam).toEqual(stateAt(3.2).cam)
    const animate = playedAt(2, ['pose', 'perceive', 'animate'])
    expect(animate.cam).toEqual(stateAt(5.25).cam)
    // a chapter after the one before it in the script moves as the script does
    expect(playedAt(1, ['read', 'populate']).cam).toEqual(stateAt(scriptIndex('populate')).cam)
    expect(playedAt(1).cam).toEqual(stateAt(scriptIndex('read')).cam)
  })
})

describe('the data', () => {
  it('reads the whole floor as one graph from the main entrance', () => {
    const g = clinic.graph
    expect(g.nodes).toHaveLength(clinic.plan.spaces.length)
    expect(g.entrances.filter((e) => e.main)).toHaveLength(1)
    const reached = g.nodes.filter((n) => n.depth >= 1).length
    expect(reached / g.nodes.length).toBeGreaterThan(0.9)
    expect(g.max_depth).toBeGreaterThan(2)
    for (const lk of g.links) {
      expect(lk.a).toBeLessThan(g.nodes.length)
      expect(lk.b).toBeLessThan(g.nodes.length)
    }
  })

  it('has the trips v1 drew, on the floor', () => {
    expect(clinic.trips.length).toBeGreaterThan(300)
    for (const t of clinic.trips) {
      expect(t.length).toBeGreaterThan(1)
      for (const [x, y] of t) {
        expect(x).toBeGreaterThan(clinic.plan.bounds[0] - 3)
        expect(x).toBeLessThan(clinic.plan.bounds[2] + 3)
        expect(y).toBeGreaterThan(clinic.plan.bounds[1] - 3)
        expect(y).toBeLessThan(clinic.plan.bounds[3] + 3)
      }
    }
  })

  it('opens the nurse example from none of the routes in view to some', () => {
    expect(clinic.example.routes_seen.counter).toBeGreaterThan(clinic.example.routes_seen.desk + 0.2)
  })
})

// --- clearance: every body against the drawing and against one another

const R: Record<BodyType, number> = { adult: 0.2413, elderly: 0.2286, teen: 0.2413, child: 0.2, wheelchair: 0.381 }
/** m a body may come within the drawing past its radius (the plan's coordinates are rounded to a millimetre, and
 *  v1 finds its routes on a 0.1 m grid) */
const TOL = 0.012

type Seg = [number, number, number, number]
/** The drawing's edges in 1 m cells, for distances near a point: walls (the base plan's, with the wall the revision
 *  removes), the furniture of both drawings, and the floor's edge. */
function edgeIndex(polys: Polygon[]) {
  const cells = new Map<string, Seg[]>()
  const key = (i: number, j: number) => `${i},${j}`
  for (const p of polys) {
    for (const ring of p) {
      for (let k = 0; k < ring.length - 1; k++) {
        const s: Seg = [ring[k][0], ring[k][1], ring[k + 1][0], ring[k + 1][1]]
        const i0 = Math.floor(Math.min(s[0], s[2]))
        const i1 = Math.floor(Math.max(s[0], s[2]))
        const j0 = Math.floor(Math.min(s[1], s[3]))
        const j1 = Math.floor(Math.max(s[1], s[3]))
        for (let i = i0; i <= i1; i++)
          for (let j = j0; j <= j1; j++) {
            const c = cells.get(key(i, j)) ?? []
            c.push(s)
            cells.set(key(i, j), c)
          }
      }
    }
  }
  return (x: number, y: number, reach: number) => {
    let best = Infinity
    for (let i = Math.floor(x - reach); i <= Math.floor(x + reach); i++)
      for (let j = Math.floor(y - reach); j <= Math.floor(y + reach); j++)
        for (const [ax, ay, bx, by] of cells.get(key(i, j)) ?? []) {
          const dx = bx - ax
          const dy = by - ay
          const L = dx * dx + dy * dy
          const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0
          best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy))
        }
    return best
  }
}

const furniture = [...clinic.plan.furniture, ...clinic.change.furniture_added.map((poly) => ({ poly, category: 'reception' }))]
const walls = [...clinic.plan.walls]
const edges = edgeIndex([...walls, ...furniture.map((f) => f.poly), ...clinic.plan.walkable])
const inside = (x: number, y: number) =>
  pointInMulti(x, y, clinic.plan.walkable) &&
  !walls.some((w) => pointInPolygon(x, y, w)) &&
  !furniture.some((f) => pointInPolygon(x, y, f.poly))
/** m from (x, y) to the drawing: 0 inside a wall, a piece of furniture or off the floor */
const clear = (x: number, y: number) => (inside(x, y) ? edges(x, y, 1.2) : 0)
/** the same in the revised drawing: the wall out, the counter in its opening, the front desk gone */
const rv = clinic.revised
const edgesRevised = edgeIndex([...rv.walls, ...rv.furniture.map((f) => f.poly), ...rv.walkable])
const clearRevised = (x: number, y: number) =>
  pointInMulti(x, y, rv.walkable) && !rv.walls.some((w) => pointInPolygon(x, y, w)) && !rv.furniture.some((f) => pointInPolygon(x, y, f.poly))
    ? edgesRevised(x, y, 1.2)
    : 0

describe('the cast', () => {
  const cast = buildCast(clinic)

  it('places every body Populate placed, and is the same every time', () => {
    expect(cast.placed).toHaveLength(clinic.population.length)
    expect(JSON.stringify(buildCast(clinic).placed)).toBe(JSON.stringify(cast.placed))
  })

  it('gives each body a pose it can take', () => {
    for (const p of cast.placed) {
      expect(POSES).toHaveProperty(p.context)
      expect(p.type === 'wheelchair').toBe(p.context === 'wheel')
      if (p.context === 'cane') expect(p.type).toBe('elderly')
      if (p.type === 'child') expect(['desk', 'chart', 'phone', 'behind', 'sitRead', 'sit', 'lie']).not.toContain(p.context)
    }
    expect(new Set(cast.placed.map((p) => p.type)).size).toBe(5)
  })

  it('stands every standing body clear of walls, furniture and the floor edge', () => {
    const standing = [
      ...cast.placed.filter((p) => !['sit', 'sitRead', 'lie'].includes(p.context)),
      ...cast.clinicians,
      { x: cast.nurse.desk[0], y: cast.nurse.desk[1], type: 'adult' as BodyType },
      { x: cast.patient[0], y: cast.patient[1], type: 'elderly' as BodyType },
      { x: cast.visitor[0], y: cast.visitor[1], type: 'adult' as BodyType },
    ]
    const bad = standing.filter((p) => clear(p.x, p.y) < R[p.type] - TOL)
    expect(bad.map((p) => `${p.x},${p.y} ${p.type} clear ${clear(p.x, p.y).toFixed(3)}`)).toEqual([])
    // the nurse at the counter stands there only once the revision has taken the desk away
    expect(clearRevised(cast.nurse.counter[0], cast.nurse.counter[1])).toBeGreaterThan(R.adult - TOL)
  })

  it('seats the seated on benches and lays the lying on exam tables', () => {
    const benches = clinic.plan.furniture.filter((f) => f.category === 'bench')
    const tables = clinic.plan.furniture.filter((f) => f.category === 'bed')
    expect(cast.sitters.length).toBeGreaterThan(0)
    expect(cast.patients.length).toBeGreaterThan(0)
    const seated = [...cast.sitters, ...cast.placed.filter((p) => p.context === 'sit' || p.context === 'sitRead')]
    for (const s of seated) {
      expect(benches.some((b) => pointInPolygon(s.x, s.y, b.poly))).toBe(true)
      expect(['adult', 'elderly', 'teen']).toContain(s.type)
    }
    for (const p of [...cast.patients, ...cast.placed.filter((q) => q.context === 'lie')]) {
      expect(tables.some((t) => pointInPolygon(p.x, p.y, t.poly))).toBe(true)
    }
  })

  it('keeps every two bodies apart', () => {
    const bodies = [
      ...cast.placed.map((p) => ({ x: p.x, y: p.y, r: p.context === 'lie' ? 0.2 : ['sit', 'sitRead'].includes(p.context) ? 0.22 : R[p.type] })),
      ...cast.sitters.map((p) => ({ x: p.x, y: p.y, r: 0.22 })),
      ...cast.patients.map((p) => ({ x: p.x, y: p.y, r: 0.2 })),
      ...cast.clinicians.map((p) => ({ x: p.x, y: p.y, r: R.adult })),
      { x: cast.nurse.desk[0], y: cast.nurse.desk[1], r: R.adult },
      { x: cast.patient[0], y: cast.patient[1], r: R.elderly },
      { x: cast.visitor[0], y: cast.visitor[1], r: R.adult },
    ]
    const close: string[] = []
    for (let i = 0; i < bodies.length; i++)
      for (let k = i + 1; k < bodies.length; k++) {
        const a = bodies[i]
        const b = bodies[k]
        if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - 0.03) close.push(`${a.x},${a.y} / ${b.x},${b.y}`)
      }
    expect(close).toEqual([])
  })

  it('walks every walker on clear floor, at its pace, past everyone standing, and rarely near another', () => {
    expect(cast.walkers.length).toBeGreaterThan(12)
    const sim = new WalkerSim(cast.walkers)
    const on = cast.walkers.map(() => true)
    const fixed = [
      ...cast.placed.filter((p) => p.context !== 'lie').map((p) => ({ x: p.x, y: p.y, r: ['sit', 'sitRead'].includes(p.context) ? 0.22 : R[p.type] })),
      ...cast.sitters.map((p) => ({ x: p.x, y: p.y, r: 0.22 })),
      ...cast.clinicians.map((p) => ({ x: p.x, y: p.y, r: R.adult })),
      { x: cast.nurse.desk[0], y: cast.nurse.desk[1], r: R.adult },
      { x: cast.nurse.counter[0], y: cast.nurse.counter[1], r: R.adult },
      { x: cast.patient[0], y: cast.patient[1], r: R.elderly },
      { x: cast.visitor[0], y: cast.visitor[1], r: R.adult },
    ]
    const dt = 1 / 30
    const last = sim.at.map((a) => ({ x: a.x, y: a.y }))
    let near = 0
    let frames = 0
    const wall: string[] = []
    const through: string[] = []
    for (let f = 0; f < 30 * 240; f++) {
      sim.step(dt, on)
      sim.at.forEach((a, i) => {
        const w = cast.walkers[i]
        const r = R[w.type]
        expect(Math.hypot(a.x - last[i].x, a.y - last[i].y)).toBeLessThanOrEqual((w.speed + 0.45) * dt + 1e-6)
        last[i].x = a.x
        last[i].y = a.y
        if (f % 6) return
        if (clear(a.x, a.y) < r - TOL) wall.push(`${w.walk.name} at ${a.x.toFixed(2)},${a.y.toFixed(2)}`)
        for (const b of fixed) if (Math.hypot(a.x - b.x, a.y - b.y) < r + b.r - 0.03) through.push(`${w.walk.name} at ${b.x},${b.y}`)
      })
      if (f % 6) continue
      frames++
      for (let i = 0; i < sim.at.length; i++)
        for (let k = i + 1; k < sim.at.length; k++) {
          const a = sim.at[i]
          const b = sim.at[k]
          if (Math.hypot(a.x - b.x, a.y - b.y) < R[cast.walkers[i].type] + R[cast.walkers[k].type] - 0.05) near++
        }
    }
    expect([...new Set(wall)]).toEqual([])
    expect([...new Set(through)]).toEqual([])
    // two walkers overlapping: in under 1 sampled frame in 200
    expect(near / frames).toBeLessThan(0.005)
    // four minutes of walking at 30 frames a second: 3 to 8 s, depending on the machine
  }, 30_000)

  it('drops the generic cut-outs on clear floor', () => {
    expect(cast.cutouts.length).toBeGreaterThan(30)
    for (const c of cast.cutouts) expect(clear(c.x, c.y)).toBeGreaterThan(R.adult)
  })
})

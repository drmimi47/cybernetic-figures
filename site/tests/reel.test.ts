/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LIBRARY_FIGURES } from '../src/library/cells'
import { LIBRARY_COPY, REEL_COPY } from '../src/library/copy'
import {
  ACCESS_TURN,
  CLINIC_COUNT,
  CLINIC_KEYS,
  CLINIC_SEEN,
  CLINIC_WARM_T,
  FADE,
  LIBRARY_KEYS,
  LOOKS,
  LOOK_TURN,
  POSTER_T,
  REEL,
  REEL_LENGTH,
  accessK,
  accessShare,
  bodiesAt,
  clinicAt,
  clinicP,
  clock,
  fillOf,
  layerFrom,
  layerShownAt,
  layersAt,
  libraryP,
  sceneAt,
  seekKey,
  timeAtX,
  topAt,
  wrap,
} from '../src/library/reel'
import { LIBRARY_VH, NIGHT_OFF, TURNS, TURN, libraryAt } from '../src/library/timeline'
import { ORDER } from '../src/sections/lineupCycle'
import { CHAPTERS, scriptIndex, stateAt } from '../src/story/script'

/** The library's reel (library/reel.ts, sections/Library.tsx): five scenes in one sequence, played by time in a
 *  rounded frame. */

const src = (rel: string) => readFileSync(resolve(__dirname, '../src', rel), 'utf8')
const access = JSON.parse(readFileSync(resolve(__dirname, '../public/data/access.json'), 'utf8')) as { reached: { adult: number; wheelchair: number } }
const clinic = JSON.parse(readFileSync(resolve(__dirname, '../public/data/clinic.json'), 'utf8')) as {
  example: { routes_seen: { desk: number; counter: number } }
}
const FORBIDDEN = ['tracked', 'detected', 'estimated', 'exact match', 'centred', "in the project's style", 'mediapipe', 'yolo', 'coming soon']
const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => (i / n) * REEL_LENGTH)

describe('the reel: its scenes in order', () => {
  it('tells one story: the library, every body, where a wheelchair cannot go, what the nurse sees, the wall opened', () => {
    expect(REEL.map((s) => s.id)).toEqual(['library', 'bodies', 'access', 'sight', 'revise'])
    // the clinic's two on one layer (one stage), the others one each
    expect(REEL.map((s) => s.layer)).toEqual(['library', 'bodies', 'access', 'clinic', 'clinic'])
    // end to end, no gap, from 0 to the loop's length
    expect(REEL[0].from).toBe(0)
    for (let i = 1; i < REEL.length; i++) expect(REEL[i].from).toBe(REEL[i - 1].to)
    expect(REEL[REEL.length - 1].to).toBe(REEL_LENGTH)
  })

  it(`runs about 80 s a loop, each scene long enough to read its words, the clinic's two 22 to 28 s`, () => {
    expect(REEL_LENGTH).toBeGreaterThanOrEqual(75)
    expect(REEL_LENGTH).toBeLessThanOrEqual(85)
    for (const s of REEL) expect(s.to - s.from, s.id).toBeGreaterThanOrEqual(10)
    const clinicLen = REEL[4].to - REEL[3].from
    expect(clinicLen).toBeGreaterThanOrEqual(22)
    expect(clinicLen).toBeLessThanOrEqual(28)
  })

  it('plays each scene in its turn, and loops', () => {
    expect(topAt(0)).toBe('library')
    expect(topAt(REEL[1].from + 0.01)).toBe('bodies')
    expect(topAt(REEL[2].from + 0.01)).toBe('access')
    expect(topAt(REEL[3].from + 0.01)).toBe('sight')
    expect(topAt(REEL[4].from + 0.01)).toBe('revise')
    expect(topAt(REEL_LENGTH - 0.01)).toBe('revise')
    expect(topAt(REEL_LENGTH)).toBe('library')
    expect(wrap(REEL_LENGTH + 3)).toBeCloseTo(3, 9)
    expect(wrap(-1)).toBeCloseTo(REEL_LENGTH - 1, 9)
    expect(sceneAt(REEL[1].from + 2)).toMatchObject({ i: 1, local: 2 })
  })

  it('brings each scene in over the one before, two at most at once, and goes down to the night before the loop', () => {
    for (const t of steps(2000)) {
      const o = layersAt(t)
      const on = Object.values(o).filter((v) => v > 0)
      expect(on.length).toBeLessThanOrEqual(2)
      for (const v of on) expect(v > 0 && v <= 1).toBe(true)
      // the one playing is always among those shown (but in the last instant before the loop)
      if (wrap(t) < REEL_LENGTH - 0.01) expect(o[topAt(t)]).toBeGreaterThan(0)
    }
    // a scene coming in: the one before held whole under it, until it is in
    const b = REEL[1].from
    expect(layersAt(b + FADE / 2)).toMatchObject({ library: 1 })
    expect(layersAt(b + FADE / 2).bodies).toBeGreaterThan(0)
    expect(layersAt(b + FADE / 2).bodies).toBeLessThan(1)
    expect(layersAt(b + FADE + 0.01)).toEqual({ library: 0, bodies: 1, access: 0, sight: 0, revise: 0 })
    // the last going down to the night, the library opening on it with nothing under it
    expect(layersAt(REEL_LENGTH - 0.001).revise).toBeLessThan(0.01)
    expect(layersAt(0)).toEqual({ library: 1, bodies: 0, access: 0, sight: 0, revise: 0 })
  })

  it(`plays the clinic's two scenes on one layer, without a cut between them`, () => {
    for (const t of steps(2000)) {
      const L = layerShownAt(t)
      expect(Object.values(L).filter((v) => v > 0).length).toBeLessThanOrEqual(2)
    }
    // whole from Sight's fade-in to Revise's last FADE s, across the cut between them
    for (let t = REEL[3].from + FADE; t < REEL_LENGTH - FADE; t += 0.05) expect(layerShownAt(t).clinic).toBe(1)
    // coming in over the access plan, which is held whole under it
    expect(layerShownAt(REEL[3].from + FADE / 2)).toMatchObject({ access: 1 })
    expect(layerShownAt(REEL[3].from + FADE / 2).clinic).toBeGreaterThan(0)
    expect(layerShownAt(REEL[3].from + FADE / 2).clinic).toBeLessThan(1)
    // its drawing is handed the time from Sight's start
    expect(layerFrom('clinic')).toBe(REEL[3].from)
    expect(layerFrom('library')).toBe(0)
  })
})

describe('the reel: the library scene', () => {
  it('plays the library timeline once through, one way, by the clock', () => {
    expect(LIBRARY_KEYS[0]).toEqual([0, 0])
    expect(LIBRARY_KEYS[LIBRARY_KEYS.length - 1]).toEqual([REEL[0].to - REEL[0].from, LIBRARY_VH])
    let prev = -1
    for (let t = 0; t <= REEL[0].to; t += 0.05) {
      const p = libraryP(t)
      expect(p).toBeGreaterThanOrEqual(prev)
      expect(p >= 0 && p <= 1).toBe(true)
      prev = p
    }
    expect(libraryP(REEL[0].to)).toBe(1)
    // held at its end while the next scene comes in over it
    expect(libraryP(REEL[0].to + FADE)).toBe(1)
  })

  it('holds each line long enough to read it', () => {
    // s each of the problem's lines is all there, and the answer before the drawing first changes
    const held = (f: (t: number) => number) => {
      let n = 0
      for (let t = 0; t <= REEL[0].to; t += 0.05) if (f(t) > 0.98) n += 0.05
      return n
    }
    expect(held((t) => libraryAt(libraryP(t)).problem[0])).toBeGreaterThanOrEqual(8)
    expect(held((t) => libraryAt(libraryP(t)).problem[1])).toBeGreaterThanOrEqual(3)
    expect(held((t) => libraryAt(libraryP(t)).answer)).toBeGreaterThanOrEqual(6)
    // the night goes up in a second or so, not in a blink
    const at = (vh: number) => LIBRARY_KEYS.find(([, v]) => v === vh)![0]
    expect(at(NIGHT_OFF[1]) - at(NIGHT_OFF[0] + 4)).toBeGreaterThanOrEqual(1)
    // each turn of the drawing (TURN of the timeline) takes over a second, the figure posing to it
    for (const tr of TURNS) {
      const key = LIBRARY_KEYS.findIndex(([, v]) => Math.abs(v / LIBRARY_VH - tr.at) < 1e-9)
      expect(key, `a key at the turn to ${tr.to}`).toBeGreaterThan(0)
      const [t0, v0] = LIBRARY_KEYS[key]
      const [t1, v1] = LIBRARY_KEYS[key + 1]
      expect((TURN * LIBRARY_VH * (t1 - t0)) / (v1 - v0)).toBeGreaterThan(1.1)
    }
  })

  it(`holds the survey's 65% under the problem's lines long enough to read it, near "Not one in the pose you need."`, () => {
    let held = 0
    let first = -1
    for (let t = 0; t <= REEL[0].to; t += 0.05) {
      const s = libraryAt(libraryP(t))
      if (s.survey > 0.98) held += 0.05
      if (s.survey > 0.01 && first < 0) first = t
      // only with the problem's second clause on the stage, never with the answer
      if (s.survey > 0.01) expect(s.problem[1]).toBeGreaterThanOrEqual(s.survey - 1e-9)
      expect(Math.min(s.survey, s.answer)).toBeLessThan(0.01)
    }
    expect(held).toBeGreaterThanOrEqual(3.5)
    // after the second clause has had a moment alone
    const second = LIBRARY_KEYS.length && Array.from({ length: 400 }, (_, i) => i * 0.05).find((t) => libraryAt(libraryP(t)).problem[1] > 0.98)!
    expect(first - second).toBeGreaterThanOrEqual(1)
  })

  it('waits, asking for less motion, on the library pulled all the way out with its lines and the survey', () => {
    expect(topAt(POSTER_T)).toBe('library')
    const s = libraryAt(libraryP(POSTER_T))
    expect(s.problem).toEqual([1, 1])
    expect(s.survey).toBe(1)
    expect(s.cam.zoom).toBeGreaterThan(0.93)
    expect(s.clear).toBe(0)
  })
})

describe('the reel: the bodies', () => {
  const len = REEL[1].to - REEL[1].from

  it('looks at the adult first, then each of the others, the wheelchair user last', () => {
    expect(LOOKS.map((l) => ORDER[l.at])).toEqual(['adult', 'child', 'teen', 'elderly', 'wheelchair'])
    expect(new Set(LOOKS.map((l) => l.at)).size).toBe(ORDER.length)
    expect(LOOKS[0].from).toBe(0)
    for (let i = 1; i < LOOKS.length; i++) expect(LOOKS[i].from - LOOKS[i - 1].from).toBeGreaterThanOrEqual(2)
    // the last held longest, as the plan comes next
    expect(len - LOOKS[LOOKS.length - 1].from).toBeGreaterThanOrEqual(3)
    expect(LOOKS[LOOKS.length - 1].from).toBeLessThan(len)
  })

  it('goes over from one body to the next smoothly, two at most at once', () => {
    let prev = bodiesAt(0).look
    for (let t = 0.02; t <= len; t += 0.02) {
      const b = bodiesAt(t)
      const on = b.look.filter((v) => v > 0.001)
      expect(on.length).toBeLessThanOrEqual(2)
      for (const v of b.look) expect(v >= 0 && v <= 1).toBe(true)
      expect(b.k >= 0 && b.k <= 1).toBe(true)
      // no body lit or put out at once: each changes a little a frame
      b.look.forEach((v, i) => expect(Math.abs(v - prev[i])).toBeLessThan(0.1))
      prev = b.look
    }
    expect(bodiesAt(0)).toEqual({ look: [0, 0, 1, 0, 0], at: 2, from: 2, k: 1 })
    expect(bodiesAt(LOOKS[1].from + LOOK_TURN).look).toEqual([1, 0, 0, 0, 0])
    expect(bodiesAt(len).at).toBe(4)
  })
})

describe('the reel: the access plan', () => {
  it('shows the walking adult first, then the wheelchair user, 46% of the floor in reach', () => {
    const len = REEL[2].to - REEL[2].from
    expect(accessK(0)).toBe(0)
    expect(accessK(ACCESS_TURN[0])).toBe(0)
    expect(accessK(ACCESS_TURN[1])).toBe(1)
    expect(ACCESS_TURN[0]).toBeGreaterThanOrEqual(2.5)
    // the 46% held a good while before the loop goes down to the night
    expect(len - ACCESS_TURN[1]).toBeGreaterThanOrEqual(6)
    expect(accessShare(0, access.reached.adult, access.reached.wheelchair)).toBe(100)
    expect(accessShare(1, access.reached.adult, access.reached.wheelchair)).toBe(46)
    // counting down with the floor, one way
    let prev = 101
    for (let t = 0; t <= len; t += 0.05) {
      const pct = accessShare(accessK(t), access.reached.adult, access.reached.wheelchair)
      expect(pct).toBeLessThanOrEqual(prev)
      prev = pct
    }
  })
})

describe('the reel: the clinic, sight and revise', () => {
  const sight = REEL[3]
  const cut = REEL[4].from - sight.from
  const len = REEL[4].to - sight.from

  it(`plays the story's Perceive and Revise chapters by the clock, one way, never into Animate`, () => {
    expect(CLINIC_KEYS[0]).toEqual([0, scriptIndex('perceive')])
    expect(CLINIC_KEYS[CLINIC_KEYS.length - 1][0]).toBe(len)
    let prev = -1
    for (let t = 0; t <= len; t += 0.05) {
      const p = clinicP(t)
      expect(p).toBeGreaterThanOrEqual(prev)
      prev = p
      expect(p).toBeGreaterThanOrEqual(scriptIndex('perceive'))
      expect(p).toBeLessThan(scriptIndex('animate') - 0.1)
    }
    // Sight is Perceive's; Revise ends in Revise's
    expect(Math.floor(clinicP(cut - 0.01))).toBe(scriptIndex('perceive'))
    expect(Math.floor(clinicP(len))).toBe(scriptIndex('revise'))
    expect(CHAPTERS[scriptIndex('perceive')].id).toBe('perceive')
  })

  it(`shows the story's own states: the routes seen from the desk, then the wall out and the counter in`, () => {
    const atSight = stateAt(clinicP(cut - 1))
    expect(atSight.routes).toBe(1)
    expect(atSight.seen).toBe(1)
    expect(atSight.revise).toBe(0)
    expect(atSight.others).toBe(0)
    const atEnd = stateAt(clinicP(len))
    expect(atEnd.revise).toBe(1)
    expect(atEnd.routes).toBe(1)
    expect(atEnd.walkers).toBe(0)
    expect(atEnd.day).toBe(-1)
  })

  it('states the real numbers, and leaves each on screen long enough to read', () => {
    const desk = Math.round(clinic.example.routes_seen.desk * 100)
    const counter = Math.round(clinic.example.routes_seen.counter * 100)
    expect([desk, counter]).toEqual([0, 45])
    expect(REEL_COPY.sight.pct).toBe(desk)
    expect(REEL_COPY.revise.pct).toBe(counter)
    // seconds each share is whole on the frame: Sight's 0% before the cut, Revise's 45% to the loop's end
    let zero = 0
    let full = 0
    for (let t = 0; t <= len; t += 0.05) {
      const c = clinicAt(t, desk, counter)
      if (c.sight * c.seen > 0.98) zero += 0.05
      if (c.revise > 0.98 && c.pct === counter) full += 0.05
    }
    expect(zero).toBeGreaterThanOrEqual(4)
    expect(full).toBeGreaterThanOrEqual(5)
    // counted up from the desk's share as the wall comes out, one way
    let prev = -1
    for (let t = cut; t <= len; t += 0.05) {
      const pct = clinicAt(t, desk, counter).pct
      expect(pct).toBeGreaterThanOrEqual(prev)
      prev = pct
    }
    expect(clinicAt(cut, desk, counter).pct).toBe(desk)
    // at the story's own moments
    expect(CLINIC_SEEN[0]).toBeCloseTo(3.72, 9)
    expect(CLINIC_COUNT).toEqual([4.2, 4.6])
  })

  it('changes its words at the cut between its two scenes, one line at a time', () => {
    for (let t = 0; t <= len; t += 0.05) {
      const c = clinicAt(t, 0, 45)
      expect(Math.min(c.sight, c.revise)).toBeLessThan(0.01)
    }
    expect(clinicAt(cut - 1, 0, 45).sight).toBe(1)
    expect(clinicAt(cut + 1, 0, 45).revise).toBe(1)
  })

  it('wants its stage only once the reel plays on toward it, well after the opening', () => {
    expect(CLINIC_WARM_T).toBeGreaterThan(REEL[1].from)
    expect(CLINIC_WARM_T).toBeLessThan(sight.from - 10)
    const tsx = src('sections/ReelClinic.tsx')
    expect(tsx).toMatch(/reel\.on\('clinic'/)
    expect(tsx).toMatch(/Stage\.create/)
    expect(tsx).toMatch(/openingAllows/)
    expect(tsx).toMatch(/posters\/reel\//)
    // its posters, taken from the page, for both shapes of the frame
    for (const f of ['sight', 'sight-phone', 'revise', 'revise-phone'])
      expect(existsSync(resolve(__dirname, `../public/posters/reel/${f}.webp`)), f).toBe(true)
  })
})

describe('the reel: its words', () => {
  const all = [
    ...LIBRARY_COPY.problem,
    LIBRARY_COPY.answer,
    ...REEL_COPY.bodies,
    ...REEL_COPY.access,
    ...Object.values(REEL_COPY.share),
    ...Object.values(REEL_COPY.who),
    REEL_COPY.key,
    ...REEL.map((s) => s.name),
    ...REEL.map((s) => s.short),
    ...REEL_COPY.survey,
    ...REEL_COPY.sight.line,
    REEL_COPY.sight.cap,
    REEL_COPY.sight.who,
    ...REEL_COPY.revise.line,
    REEL_COPY.revise.cap,
    REEL_COPY.revise.who,
    ...Object.values(REEL_COPY.routes),
  ]

  it('says each scene on the frame, in the site own words', () => {
    const text = all.join(' ').toLowerCase()
    for (const w of FORBIDDEN) expect(text.includes(w), w).toBe(false)
    expect(text).not.toMatch(/\brain\b|\bmost\b/)
    // the captions: the library's lines, every body's, and the plan's line as Every body had it
    expect(REEL_COPY.bodies).toEqual(['Every body, at its real size.', 'Not one default adult.'])
    expect(REEL_COPY.access[1]).toBe("Each figure tries your plan with its own body, and shows you what it can't reach.")
    expect(LIBRARY_COPY.problem[0]).toContain(`over ${LIBRARY_FIGURES.toLocaleString('en-GB')}`)
    // the apartment's source, which the Swiss Dwellings set asks for
    expect(REEL_COPY.credit).toMatch(/Swiss Dwellings \(Archilyse, CC BY 4\.0\)/)
    // the survey's stat, as the story's Problem chapter says it (Story.tsx), its number the real one
    expect(REEL_COPY.survey).toEqual(['65%', 'of 20 people we surveyed spend more than 30 minutes populating each drawing.'])
    const story = src('story/Story.tsx')
    expect(story).toMatch(/data-count="65"/)
    expect(story).toMatch(/of 20 people we surveyed spend more than 30 minutes populating each drawing/)
    // the clinic's lines, from the Perceive and Revise chapters' own
    expect(story).toContain(REEL_COPY.sight.line[0])
    expect(story).toContain(REEL_COPY.revise.line[0])
    expect(story).toContain(REEL_COPY.revise.line[1])
    expect(story).toContain(REEL_COPY.revise.cap.replace(/\.$/, ''))
    expect(story).toContain(REEL_COPY.sight.cap.replace(/\.$/, ''))
  })

  it('puts every caption on the frame, and the whole sequence in words for a screen reader', () => {
    const tsx = src('sections/Library.tsx')
    const plan = src('sections/AccessPlan.tsx')
    expect(tsx).toMatch(/LIBRARY_COPY\.problem\[0\]/)
    expect(tsx).toMatch(/LIBRARY_COPY\.problem\[1\]/)
    expect(tsx).toMatch(/LIBRARY_COPY\.answer/)
    expect(tsx).toMatch(/REEL_COPY\.bodies\[0\]/)
    expect(plan).toMatch(/REEL_COPY\.access\[0\]/)
    expect(plan).toMatch(/REEL_COPY\.credit/)
    expect(tsx).toMatch(/REEL_COPY\.survey\[0\]/)
    const clinicTsx = src('sections/ReelClinic.tsx')
    for (const k of ['sight.line[0]', 'revise.line[0]', 'sight.cap', 'revise.cap']) expect(clinicTsx).toContain(`{${k}}`)
    // the screen reader's list reads all five, with the clinic's numbers
    expect(tsx).toMatch(/REEL_COPY\.sight\.pct/)
    expect(tsx).toMatch(/REEL_COPY\.revise\.pct/)
    // no status label, no labelled build stage
    for (const f of ['sections/Library.tsx', 'sections/AccessPlan.tsx', 'sections/Lineup.tsx', 'sections/ReelClinic.tsx', 'library/copy.ts']) {
      expect(src(f).toLowerCase(), f).not.toMatch(/coming soon|in development|>\s*(built|tested|proposed)\s*</)
    }
  })
})

describe('the reel: its controls', () => {
  it('seeks along the bar under the pointer, held to its ends', () => {
    expect(timeAtX(0, 400)).toBe(0)
    expect(timeAtX(200, 400)).toBe(REEL_LENGTH / 2)
    expect(timeAtX(-30, 400)).toBe(0)
    expect(timeAtX(900, 400)).toBe(REEL_LENGTH)
    expect(timeAtX(10, 0)).toBe(0)
  })

  it('steps with the keys a slider takes, a scene at a time with Page Up and Down', () => {
    expect(seekKey('ArrowRight', 10)).toBe(15)
    expect(seekKey('ArrowLeft', 2)).toBe(0)
    expect(seekKey('ArrowRight', REEL_LENGTH - 1)).toBeLessThan(REEL_LENGTH)
    expect(seekKey('Home', 30)).toBe(0)
    expect(seekKey('End', 3)).toBeLessThan(REEL_LENGTH)
    expect(seekKey('PageUp', 3)).toBe(REEL[1].from)
    expect(seekKey('PageDown', REEL[2].from + 1)).toBe(REEL[1].from)
    // through all five, and round from the last to the first
    expect(seekKey('PageUp', REEL[2].from + 1)).toBe(REEL[3].from)
    expect(seekKey('PageUp', REEL[3].from + 1)).toBe(REEL[4].from)
    expect(seekKey('PageUp', REEL[4].from + 1)).toBe(0)
    expect(seekKey('PageDown', REEL[4].from + 1)).toBe(REEL[3].from)
    for (const k of ['Enter', ' ', 'a', 'Tab']) expect(seekKey(k, 3)).toBeNull()
  })

  it('fills the bar one part a scene, and tells the time as a video does', () => {
    expect(fillOf(0, 0)).toBe(0)
    expect(fillOf(0, REEL[0].to / 2)).toBeCloseTo(0.5, 9)
    expect(fillOf(0, REEL[1].from + 1)).toBe(1)
    expect(fillOf(1, REEL[0].to / 2)).toBe(0)
    expect(clock(0)).toBe('0:00')
    expect(clock(7.9)).toBe('0:07')
    expect(clock(82)).toBe('1:22')
    expect(clock(REEL_LENGTH)).toBe(`${Math.floor(REEL_LENGTH / 60)}:${String(REEL_LENGTH % 60).padStart(2, '0')}`)
  })

  it('names each scene over its part of the bar, a click on a name going to its start', () => {
    expect(REEL.map((s) => s.short)).toEqual(['Library', 'Bodies', 'Reach', 'Sight', 'Revise'])
    const tsx = src('sections/Library.tsx')
    const css = src('sections/library.css')
    expect(tsx).toMatch(/className=\{`reel__mark/)
    expect(tsx).toMatch(/st\.current\.t = sc\.from/)
    // each mark as long as its part of the bar
    expect(tsx.match(/flexGrow: sc\.to - sc\.from/g)?.length).toBe(2)
    // on a phone, only the scene playing named (the others on hover or focus)
    expect(css).toMatch(/\.reel__mark\.is-on/)
    // the time kept
    expect(tsx).toMatch(/reel__time/)
  })

  it('plays by time, not by the scroll: no pinned stage, a frame that keeps its shape', () => {
    const tsx = src('sections/Library.tsx')
    const css = src('sections/library.css')
    expect(tsx).not.toMatch(/LIBRARY_VH\}vh|getBoundingClientRect\(\)\.top|scrollY/)
    expect(css).not.toMatch(/position:\s*sticky|100vh|100svh/)
    expect(css).toMatch(/\.reel__frame \{[^}]*aspect-ratio: var\(--library-aspect\);/)
    // plays by itself in view, pauses out of it; asking for less motion, waits on the poster moment
    expect(tsx).toMatch(/IntersectionObserver/)
    expect(tsx).toMatch(/loopWhileVisible/)
    expect(tsx).toMatch(/POSTER_T/)
    expect(tsx).toMatch(/role="slider"/)
    expect(tsx).toMatch(/aria-label=\{playing \? 'Pause' : 'Play'\}/)
  })
})

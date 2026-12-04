/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EVERY_BODY, variantOf } from '../src/sections/everyBodyVariant'
import {
  advance,
  columnAt,
  EYE_KEY,
  eyeOf,
  eyeText,
  FIRST,
  hold,
  isScrub,
  keyTo,
  ORDER,
  pick,
  progress,
  SCRUB_PX,
  spokenOf,
  startLineup,
  TURN_S,
  wake,
} from '../src/sections/lineupCycle'
import { BODIES } from '../src/three/body'

const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8')

describe('Every body: which version the page shows', () => {
  it('shows the new version unless the address asks for the previous one', () => {
    expect(EVERY_BODY).toBe('new')
    expect(variantOf('')).toBe('new')
    expect(variantOf('?everybody=previous')).toBe('previous')
    expect(variantOf('?ruler&everybody=previous')).toBe('previous')
    expect(variantOf('?everybody=new')).toBe('new')
    // anything else is the switch's own choice
    expect(variantOf('?everybody=old')).toBe('new')
    expect(variantOf('?body=classic')).toBe('new')
  })

  it('goes back with the one constant: the address can still ask for either', () => {
    expect(variantOf('', 'previous')).toBe('previous')
    expect(variantOf('?everybody=new', 'previous')).toBe('new')
  })

  it('keeps the previous version whole: its components and their styles', () => {
    const lineup = src('sections/LineupPrevious.tsx')
    const plan = src('sections/AccessPlanPrevious.tsx')
    const css = src('sections/sections.css')
    expect(lineup).toMatch(/export default function LineupPrevious\(/)
    expect(plan).toMatch(/export default function AccessPlanPrevious\(/)
    for (const cls of ['lineup__host', 'lineup__captions', 'lineup__name', 'lineup__data']) {
      expect(lineup).toContain(cls)
      expect(css).toContain(`.${cls}`)
    }
    for (const cls of ['access__plan', 'access__num', 'access__cap', 'access__key']) {
      expect(plan).toContain(cls)
      expect(css).toContain(`.${cls}`)
    }
    // the section picks between the two by the switch
    const section = src('sections/EveryBody.tsx')
    expect(section).toContain('everyBodyVariant()')
    expect(section).toContain('LineupPrevious')
    expect(section).toContain('AccessPlanPrevious')
  })
})

describe('Every body: the lineup, left alone and picked', () => {
  it('starts on the adult, moving on by itself, or held there asking for less motion', () => {
    expect(ORDER[FIRST]).toBe('adult')
    expect(startLineup(false)).toEqual({ at: FIRST, auto: true, t: 0 })
    expect(startLineup(true)).toEqual({ at: FIRST, auto: false, t: 0 })
  })

  it('moves on one body every TURN_S, round to the first after the last', () => {
    let c = startLineup(false)
    c = advance(c, TURN_S * 0.5, ORDER.length)
    expect(c.at).toBe(FIRST)
    expect(progress(c)).toBeCloseTo(0.5, 6)
    c = advance(c, TURN_S * 0.5, ORDER.length)
    expect(c.at).toBe(FIRST + 1)
    expect(progress(c)).toBeCloseTo(0, 6)
    // a long frame steps over as many turns as it spans, and wraps
    c = advance(c, TURN_S * 3.25, ORDER.length)
    expect(c.at).toBe((FIRST + 4) % ORDER.length)
    expect(c.t).toBeCloseTo(TURN_S * 0.25, 6)
    expect(advance(c, 0, ORDER.length)).toBe(c)
    expect(advance(c, -1, ORDER.length)).toBe(c)
  })

  it('keeps the body the reader picks, its line full, until it wakes', () => {
    const c = pick(advance(startLineup(false), 1, ORDER.length), 0)
    expect(c).toEqual({ at: 0, auto: false, t: 0 })
    expect(progress(c)).toBe(1)
    expect(advance(c, TURN_S * 10, ORDER.length)).toBe(c)
    // back on the screen: it moves on again from the one shown, not from the adult
    const w = wake(c, false)
    expect(w).toEqual({ at: 0, auto: true, t: 0 })
    expect(advance(w, TURN_S, ORDER.length).at).toBe(1)
    // asking for less motion, it never wakes; one moving on by itself is left as it is
    expect(wake(c, true)).toBe(c)
    const auto = advance(startLineup(false), 1, ORDER.length)
    expect(wake(auto, false)).toBe(auto)
  })

  it('stops where it is when asked for less motion', () => {
    const c = advance(startLineup(false), TURN_S * 1.5, ORDER.length)
    expect(hold(c)).toEqual({ at: c.at, auto: false, t: 0 })
    const held = pick(c, 4)
    expect(hold(held)).toBe(held)
  })
})

describe('Every body: keys and pointers', () => {
  it('steps along the row with the arrow keys, round the ends, and jumps with Home and End', () => {
    const n = ORDER.length
    expect(keyTo('ArrowRight', 2, n)).toBe(3)
    expect(keyTo('ArrowDown', 2, n)).toBe(3)
    expect(keyTo('ArrowLeft', 2, n)).toBe(1)
    expect(keyTo('ArrowUp', 2, n)).toBe(1)
    expect(keyTo('ArrowRight', n - 1, n)).toBe(0)
    expect(keyTo('ArrowLeft', 0, n)).toBe(n - 1)
    expect(keyTo('Home', 3, n)).toBe(0)
    expect(keyTo('End', 1, n)).toBe(n - 1)
    for (const k of ['Enter', ' ', 'Tab', 'a', 'PageDown']) expect(keyTo(k, 2, n)).toBe(-1)
    expect(keyTo('ArrowRight', 0, 0)).toBe(-1)
  })

  it('finds the column under the pointer: five equal ones, held to the ends', () => {
    const w = 1000
    const n = ORDER.length
    expect([0, 199, 200, 399, 500, 799, 800, 999].map((x) => columnAt(x, w, n))).toEqual([0, 0, 1, 1, 2, 3, 4, 4])
    // dragged past either end of the row
    expect(columnAt(-40, w, n)).toBe(0)
    expect(columnAt(1200, w, n)).toBe(n - 1)
    expect(columnAt(10, 0, n)).toBe(0)
  })

  it('tells a drag along the row from a tap and from a scroll', () => {
    expect(isScrub(SCRUB_PX - 1, 0)).toBe(false)
    expect(isScrub(SCRUB_PX, 0)).toBe(true)
    expect(isScrub(-SCRUB_PX * 2, 3)).toBe(true)
    // further down than across: the page's scroll, not the row's
    expect(isScrub(10, 12)).toBe(false)
    expect(isScrub(10, -10)).toBe(false)
  })
})

describe('Every body: the captions', () => {
  it('gives the eye height the body data gives, the one the dashed line is drawn at', () => {
    expect(ORDER).toEqual(['child', 'teen', 'adult', 'elderly', 'wheelchair'])
    // standing, the eyes are the body's own; seated in the chair, lower than the same adult standing
    for (const t of ORDER.slice(0, 4)) expect(eyeOf(t)).toBe(BODIES[t].eye)
    expect(eyeOf('wheelchair')).toBeLessThan(BODIES.wheelchair.eye)
    expect(eyeOf('wheelchair')).toBeGreaterThan(eyeOf('child'))
    // in metres to the centimetre, every number as wide as the others
    expect(EYE_KEY).toBe('Eye level')
    for (const t of ORDER) {
      expect(eyeText(t)).toBe(`${eyeOf(t).toFixed(2)} m`)
      expect(eyeText(t)).toMatch(/^\d\.\d\d m$/)
    }
  })

  it('says only the name and the eye level: no stature, no clear width, no dash', () => {
    const lineup = src('sections/Lineup.tsx')
    const css = src('sections/everybody.css')
    for (const gone of ['sizeOf', 'fmtFtIn', 'clear width', 'bodies__dash']) expect(lineup).not.toContain(gone)
    expect(css).not.toContain('.bodies__dash')
    expect(lineup).toContain('{EYE_KEY}')
    expect(lineup).toContain('{eyeText(t)}')
    // two lines a caption, the name and the eye level, lined up across the row by a subgrid of two rows
    expect(lineup.match(/className="bodies__name"/g)).toHaveLength(1)
    expect(lineup.match(/className="bodies__data[ "]/g)).toHaveLength(1)
    expect(css).toMatch(/\.bodies__pick \{[^}]*grid-row: span 2;[^}]*grid-template-rows: subgrid;/)
    expect(css).toMatch(/\.bodies__row \{[^}]*grid-template-rows: auto auto;/)
    // the previous version keeps its heights and the chair's clear width
    const previous = src('sections/LineupPrevious.tsx')
    expect(previous).toContain(`'30" clear width'`)
    expect(previous).toContain('fmtFtIn(b.stature)')
  })

  it('reads each one out as the caption says it', () => {
    expect(spokenOf('child')).toBe(`Child, eye level ${eyeOf('child').toFixed(2)} m`)
    expect(spokenOf('wheelchair')).toBe(`Wheelchair user, eye level ${eyeOf('wheelchair').toFixed(2)} m`)
    for (const t of ORDER) {
      expect(spokenOf(t)).toBe(`${BODIES[t].label}, eye level ${eyeText(t)}`)
      expect(spokenOf(t)).not.toMatch(/["']|feet|inch|width/)
    }
  })
})

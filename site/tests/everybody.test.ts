/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EYE_KEY, eyeOf, eyeText, ORDER, spokenOf } from '../src/sections/lineupCycle'
import { BODIES } from '../src/three/body'

/** Every body, since 2026-12-07 the library reel's second and third scenes (library/reel.ts, tests/reel.test.ts): the
 *  lineup's captions and the access plan's words. */

const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8')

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
    expect(lineup.match(/className="bodies__name"/g)).toHaveLength(1)
    expect(lineup.match(/className="bodies__data[ "]/g)).toHaveLength(1)
  })

  it('reads each one out as the caption says it', () => {
    expect(spokenOf('child')).toBe(`Child, eye level ${eyeOf('child').toFixed(2)} m`)
    expect(spokenOf('wheelchair')).toBe(`Wheelchair user, eye level ${eyeOf('wheelchair').toFixed(2)} m`)
    for (const t of ORDER) {
      expect(spokenOf(t)).toBe(`${BODIES[t].label}, eye level ${eyeText(t)}`)
      expect(spokenOf(t)).not.toMatch(/["']|feet|inch|width/)
    }
    // the reel's screen-reader list reads them so
    expect(src('sections/Library.tsx')).toContain('ORDER.map(spokenOf)')
  })
})

describe('Every body: in the reel, not a section of its own', () => {
  it('is no longer a section, and its reader-worked versions are gone', () => {
    for (const f of ['EveryBody.tsx', 'everyBodyVariant.ts', 'LineupPrevious.tsx', 'AccessPlanPrevious.tsx']) {
      expect(existsSync(new URL(`../src/sections/${f}`, import.meta.url)), f).toBe(false)
    }
    // the lineup and the plan are the reel's: drawn by its time, nothing to click in them
    for (const f of ['sections/Lineup.tsx', 'sections/AccessPlan.tsx']) {
      const s = src(f)
      expect(s, f).toMatch(/reel\.on\('(bodies|access)'/)
      expect(s, f).not.toMatch(/onClick|onPointer|onKeyDown|role="radio/)
      // drawn by the reel's one loop, not a loop of its own
      expect(s, f).not.toMatch(/loopWhileVisible|requestAnimationFrame/)
    }
  })
})

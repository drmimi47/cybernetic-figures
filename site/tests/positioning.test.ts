import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AXES, CRITERIA, KINDS, TOOLS, US, val, type Axes } from '../src/positioning/data'
import { hit, layoutChart, type Measure } from '../src/positioning/layout'

/** Where it stands (sections/Positioning.tsx): the readings, ported from the positioning prototype, and the chart's
 *  layout on its fixed pair (and, so the placer stays sound, on every other pair too). */

/** text widths without a browser: a little wider than Geist's average letter, so the test errs on the crowded side */
const measure: Measure = (text, px, family, weight) => text.length * px * (family === 'mono' ? 0.6 : weight > 500 ? 0.6 : 0.56)

/** the chart's width in the frame at a 1440 px and a 390 px screen (measured on the page, 2026-12-04) */
const WIDTHS = { 1440: 1137, 390: 340 }

const PAIRS: Axes[] = CRITERIA.flatMap((x) => CRITERIA.filter((y) => y.key !== x.key).map((y) => ({ x: x.key, y: y.key })))

describe('the readings', () => {
  it('has the 30 tools and the product, nine readings each, whole numbers 0 to 10', () => {
    expect(TOOLS).toHaveLength(31)
    expect(CRITERIA).toHaveLength(9)
    expect(new Set(TOOLS.map((t) => t.id)).size).toBe(31)
    for (const t of TOOLS) {
      expect(t.s, t.id).toHaveLength(9)
      for (const v of t.s) {
        expect(Number.isInteger(v), t.id).toBe(true)
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(10)
      }
      expect(KINDS[t.kind], t.id).toBeTruthy()
    }
  })

  it('keeps the prototype’s drawing and people readings', () => {
    const prototype: Record<string, [number, number]> = {
      figurant: [9, 9], skalgubbar: [1, 3], nonscandinavia: [1, 4], packs: [1, 3], compositing: [2, 5], cosmos: [4, 3],
      lumion: [4, 3], twinmotion: [4, 3], renderpeople: [3, 4], anima: [4, 3], rpc: [5, 2], midjourney: [0, 4],
      controlnet: [4, 4], firefly: [1, 5], veras: [5, 3], lookx: [3, 3], mnml: [3, 3], massmotion: [8, 4],
      legion: [8, 4], pathfinder: [8, 5], anylogic: [6, 4], viswalk: [7, 4], unreal: [4, 5], jack: [3, 9],
      ramsis: [2, 9], depthmapx: [8, 0], isovist: [7, 0], forma: [8, 1], testfit: [8, 0], finch: [9, 0], hypar: [9, 1],
    }
    expect(Object.keys(prototype)).toHaveLength(31)
    for (const t of TOOLS) expect([val(t, 'plan'), val(t, 'people')], t.id).toEqual(prototype[t.id])
  })

  it('marks the product’s speed, ease and cost as aims, and nothing else as one', () => {
    const us = TOOLS.find((t) => t.id === US)!
    expect([...(us.aim ?? [])].sort()).toEqual(['afford', 'ease', 'speed'])
    for (const t of TOOLS) if (t.id !== US) expect(t.aim, t.id).toBeUndefined()
  })
})

describe('the chart', () => {
  it('sets skill needed across and control up, the product hollow', () => {
    expect(AXES).toEqual({ x: 'ease', y: 'control' })
    const L = layoutChart(WIDTHS[1440], AXES, measure)
    expect(L.dots.find((d) => d.id === US)!.hollow).toBe(true)
    expect(L.dots.filter((d) => d.hollow)).toHaveLength(1)
    expect(L.axisEnds.map((b) => b.lines.join(' '))).toEqual(['Needs an expert', 'Anyone can use it', 'Fully editable', 'Fixed result'])
    // drawing x people holds no aim: the product is drawn solid
    const P = layoutChart(WIDTHS[1440], { x: 'plan', y: 'people' }, measure)
    expect(P.dots.some((d) => d.hollow)).toBe(false)
  })

  it('names most of the dots on its pair, the product always, at both widths', () => {
    // in the page's own fonts: 30 of 31 at a 1440 px screen, 24 of 31 at 390 px (2026-12-04); with these wider
    // letters, 30 and 23; a little room below that
    const floor = { 1440: 28, 390: 21 }
    for (const [screen, W] of Object.entries(WIDTHS)) {
      const L = layoutChart(W, AXES, measure)
      expect(L.labels.length, screen).toBeGreaterThanOrEqual(floor[screen as unknown as keyof typeof floor])
      expect(L.labels.some((l) => l.id === US), screen).toBe(true)
    }
  })

  for (const [screen, W] of Object.entries(WIDTHS)) {
    it(`places names that never overlap, on every pair at ${screen} px`, () => {
      for (const ax of PAIRS) {
        const L = layoutChart(W, ax, measure)
        const at = `${ax.x}/${ax.y} at ${screen}`
        expect(L.dots, at).toHaveLength(31)
        // the product is always named
        expect(L.labels.some((l) => l.id === US), at).toBe(true)
        for (let i = 0; i < L.labels.length; i++) {
          const a = L.labels[i]
          expect(a.x >= 0 && a.x + a.w <= L.W && a.y >= L.top && a.y + a.h <= L.bot, `${at}: ${a.id} inside`).toBe(true)
          for (let j = i + 1; j < L.labels.length; j++) expect(hit(a, L.labels[j]), `${at}: ${a.id} x ${L.labels[j].id}`).toBe(false)
          // no name covers a dot
          for (const d of L.dots) {
            const nx = Math.max(a.x, Math.min(d.x, a.x + a.w))
            const ny = Math.max(a.y, Math.min(d.y, a.y + a.h))
            expect(Math.hypot(d.x - nx, d.y - ny) >= d.r, `${at}: ${a.id} over the dot of ${d.id}`).toBe(true)
          }
        }
        // dots stay inside the plane
        for (const d of L.dots) expect(d.x - d.r >= 0 && d.x + d.r <= L.W && d.y >= L.top && d.y <= L.bot, `${at}: ${d.id}`).toBe(true)
      }
    }, 120_000)
  }
})

describe('the words', () => {
  const BANNED = /\btracked\b|\bdetected\b|\bestimated\b|exact match|\bcentred\b|in the project['’]s style|\brain\b|mediapipe|yolo|\bbuilt\b|\btested\b|\bproposed\b/i

  it('uses none of the site’s banned words, in the data or the section', () => {
    const words = [
      ...Object.values(KINDS),
      ...CRITERIA.flatMap((c) => [c.name, c.short, c.lo, c.hi]),
      ...TOOLS.flatMap((t) => [t.name, t.label, t.short, t.one]),
    ]
    for (const w of words) expect(w, w).not.toMatch(BANNED)
    const section = readFileSync(new URL('../src/sections/Positioning.tsx', import.meta.url), 'utf8')
    // the text a reader sees: JSX text between tags, and quoted strings
    const visible = [...section.matchAll(/>([^<>{}]+)</g), ...section.matchAll(/'([^'\n]*)'/g)].map((m) => m[1])
    for (const w of visible) expect(w, w).not.toMatch(BANNED)
  })
})

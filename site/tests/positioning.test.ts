import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AXES, CRITERIA, KINDS, TOOLS, US, val, type Axes } from '../src/positioning/data'
import { hit, layoutChart, scales, type Measure } from '../src/positioning/layout'
import { EMPTY, applyEdits, clampPx, dataToPx, nudge, parseState, pxToData, report, toSnippet } from '../src/positioning/edit'

/** Where it stands (sections/Positioning.tsx): the readings, ported from the positioning prototype, and the chart's
 *  layout on its fixed pair (and, so the placer stays sound, on every other pair too). */

/** text widths without a browser: a little wider than Geist's average letter, so the test errs on the crowded side */
const measure: Measure = (text, px, family, weight) => text.length * px * (family === 'mono' ? 0.6 : weight > 500 ? 0.6 : 0.56)

/** the chart's width in the frame at a 1440 px and a 390 px screen (measured on the page, 2026-12-04) */
const WIDTHS = { 1440: 1137, 390: 340 }

const PAIRS: Axes[] = CRITERIA.flatMap((x) => CRITERIA.filter((y) => y.key !== x.key).map((y) => ({ x: x.key, y: y.key })))

describe('the readings', () => {
  it('has the 18 tools and the product, nine readings each, 0 to 10: whole numbers, the chart’s two to 0.01', () => {
    // 30 tools until the author trimmed twelve near-copies and far-off tools (2026-12-05)
    expect(TOOLS).toHaveLength(19)
    expect(CRITERIA).toHaveLength(9)
    expect(new Set(TOOLS.map((t) => t.id)).size).toBe(19)
    // the chart's pair was placed by hand by the author with the dev editor (2026-12-05), to two decimals
    const chart = new Set(CRITERIA.map((c, i) => [c.key, i] as const).filter(([k]) => k === AXES.x || k === AXES.y).map(([, i]) => i))
    for (const t of TOOLS) {
      expect(t.s, t.id).toHaveLength(9)
      for (const [i, v] of t.s.entries()) {
        if (chart.has(i)) expect(Math.abs(v * 100 - Math.round(v * 100)), `${t.id} ${i}`).toBeLessThan(1e-6)
        else expect(Number.isInteger(v), `${t.id} ${i}`).toBe(true)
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
    // every name at a 1440 px screen, all but a few at 390 px (19 dots since 2026-12-05; 30 and 24 of 31 before)
    const floor = { 1440: TOOLS.length, 390: TOOLS.length - 4 }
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
        expect(L.dots, at).toHaveLength(TOOLS.length)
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

describe('the editor (temporary, dev only)', () => {
  const W = WIDTHS[1440]

  it('maps px to readings and back, rounded to 2 decimals', () => {
    for (const [x, y] of [[0, 0], [10, 10], [2.5, 7.25], [6.2, 8.1]]) {
      const p = dataToPx(W, x, y)
      expect(pxToData(W, p.x, p.y)).toEqual({ x, y })
    }
    // the same at a phone's width
    const p = dataToPx(WIDTHS[390], 3.33, 4.44)
    expect(pxToData(WIDTHS[390], p.x, p.y)).toEqual({ x: 3.33, y: 4.44 })
    // up is more: a point higher on the chart reads higher
    expect(dataToPx(W, 0, 10).y).toBeLessThan(dataToPx(W, 0, 0).y)
  })

  it('keeps a dragged point inside the plot area, readings 0 to 10', () => {
    const { box } = scales(W)
    expect(clampPx(W, -500, -500)).toEqual({ x: box.x0, y: box.y0 })
    expect(clampPx(W, 1e5, 1e5)).toEqual({ x: box.x1, y: box.y1 })
    expect(pxToData(W, -500, 1e5)).toEqual({ x: 0, y: 0 })
    expect(pxToData(W, 1e5, -500)).toEqual({ x: 10, y: 10 })
    expect(nudge(9.95, 0.1)).toBe(10)
    expect(nudge(0.05, -0.5)).toBe(0)
    expect(nudge(4, 0.1)).toBe(4.1)
  })

  it('prints the untouched data exactly as data.ts writes it', () => {
    const src = readFileSync(new URL('../src/positioning/data.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
    const start = src.indexOf('export const TOOLS')
    const block = src.slice(start, src.indexOf('\n]\n', start) + 2)
    expect(toSnippet(applyEdits(TOOLS, AXES, EMPTY))).toBe(block)
  })

  it('prints the edits: moved readings replaced, removed tools left out, every other field kept', () => {
    const st = { pos: { lumion: { x: 6.25, y: 8.1 }, [US]: { x: 9, y: 9.5 } }, removed: ['midjourney', 'forma'] }
    const out = applyEdits(TOOLS, AXES, st)
    expect(out).toHaveLength(TOOLS.length - 2)
    expect(out.some((t) => t.id === 'midjourney' || t.id === 'forma')).toBe(false)
    const lumion = out.find((t) => t.id === 'lumion')!
    const before = TOOLS.find((t) => t.id === 'lumion')!
    expect(val(lumion, 'ease')).toBe(6.25)
    expect(val(lumion, 'control')).toBe(8.1)
    expect({ ...lumion, s: undefined }).toEqual({ ...before, s: undefined })
    lumion.s.forEach((v, i) => i !== 3 && i !== 5 && expect(v).toBe(before.s[i]))
    const snip = toSnippet(out)
    expect(snip).not.toMatch(/'midjourney'|'forma'/)
    expect(snip).toContain("T('lumion', 'Lumion', 'Lumion', 'Lumion', 'lib3d', 'Fast, atmospheric stills and films with animated people.', [4, 3, 0, 8.1, 6, 6.25, 5, 9, 2]),")
    expect(snip).toContain("T(US, NAME, NAME, NAME, 'us', ")
    expect(snip).toContain("[9, 9, 9, 9.5, 8, 9, 7, 5, 3], ['speed', 'ease', 'afford']),")
    // the stored form survives a reload, and junk reads as nothing
    expect(parseState(JSON.stringify(st))).toEqual(st)
    expect(parseState('not json')).toEqual(EMPTY)
    expect(report(TOOLS, AXES, st).points).toHaveLength(TOOLS.length - 2)
    // the chart lays out the edited tools: Lumion's dot at its new readings, Figurant's too (it is never nudged)
    const L = layoutChart(W, AXES, measure, out)
    expect(L.dots).toHaveLength(TOOLS.length - 2)
    const us = dataToPx(W, 9, 9.5)
    const d = L.dots.find((o) => o.id === US)!
    expect([d.x, d.y]).toEqual([us.x, us.y])
  })

  it('stays out of the production chart: Positioning loads it only through a dev-guarded dynamic import', () => {
    const src = readFileSync(new URL('../src/sections/Positioning.tsx', import.meta.url), 'utf8')
    expect(src).not.toMatch(/from '\.\.\/positioning\/(editor|edit)'/)
    expect(src).not.toMatch(/import '\.\.\/positioning\/editor/)
    const calls = [...src.matchAll(/(typeof )?import\('\.\.\/positioning\/editor'\)/g)].filter((m) => !m[1])
    expect(calls).toHaveLength(1)
    expect(src).toMatch(/if \(import\.meta\.env\.DEV\) \{[^}]*import\('\.\.\/positioning\/editor'\)/)
  })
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

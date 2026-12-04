import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  AIM_NOTE,
  CRITERIA,
  DEFAULT_AXES,
  DEFAULT_Z,
  DEPTHS,
  FOOTNOTE,
  KINDS,
  TOOLS,
  US,
  WRITTEN_QUADS,
  val,
  type Axes,
} from '../src/positioning/data'
import { hit, layoutChart, quadNames, type Box, type Measure } from '../src/positioning/layout'
import {
  HEAD_ON,
  PITCH_MAX,
  byDepth,
  clampView,
  cubeFrame,
  cubeOf,
  depthCue,
  fitScale,
  layoutCube,
  nearHeadOn,
  projector,
  toBox,
  turn,
  wrapYaw,
} from '../src/positioning/cube'

/** Where it stands (sections/Positioning.tsx): the readings, ported from the positioning prototype, and the chart's
 *  layout for every pair of axes. */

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
  it('opens on skill needed across and control up, the product hollow and the aim noted', () => {
    expect(DEFAULT_AXES).toEqual({ x: 'ease', y: 'control' })
    const L = layoutChart(WIDTHS[1440], DEFAULT_AXES, measure)
    expect(L.aim).toBe(true)
    expect(L.dots.find((d) => d.id === US)!.hollow).toBe(true)
    expect(L.dots.filter((d) => d.hollow)).toHaveLength(1)
    // drawing x people holds no aim: the product is drawn solid
    const P = layoutChart(WIDTHS[1440], { x: 'plan', y: 'people' }, measure)
    expect(P.aim).toBe(false)
    expect(P.dots.some((d) => d.hollow)).toBe(false)
  })

  it('names the corners of the default pair and of drawing x people in words, any other pair from its axes', () => {
    expect(quadNames(DEFAULT_AXES, false).tr.join(' ')).toBe('Every figure editable, by anyone in the studio')
    expect(quadNames({ x: 'plan', y: 'people' }, false)).toBe(WRITTEN_QUADS['plan/people'].wide)
    expect(quadNames({ x: 'plan', y: 'people' }, true)).toBe(WRITTEN_QUADS['plan/people'].phone)
    // swapped, the default pair is any other pair
    expect(quadNames({ x: 'control', y: 'ease' }, false).tr).toEqual(['Anyone in the studio,', 'every figure editable'])
    expect(quadNames({ x: 'sight', y: 'speed' }, false).bl).toEqual(['Hours to days,', 'no view'])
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

describe('the cube', () => {
  const AX3 = { ...DEFAULT_AXES, z: DEFAULT_Z }
  const blockBox = (b: { lines: string[]; x: number; y: number; lh: number; size: number; anchor: string }): Box => {
    const w = Math.max(...b.lines.map((ln) => measure(ln.toUpperCase(), b.size, 'mono', 400) + ln.length * b.size * 0.06))
    const x = b.anchor === 'end' ? b.x - w : b.anchor === 'middle' ? b.x - w / 2 : b.x
    return { x, y: b.y - b.size, w, h: b.size + (b.lines.length - 1) * b.lh }
  }

  it('offers the seven other criteria as depth, and opens on what people see', () => {
    expect(DEPTHS.map((c) => c.key)).toEqual(['plan', 'people', 'sight', 'speed', 'afford', 'finish', 'flow'])
    expect(DEPTHS.some((c) => c.key === DEFAULT_Z)).toBe(true)
  })

  it('turns head-on to nothing, and keeps pitch within its limit while yaw turns freely', () => {
    expect(turn([3, -4, 5], HEAD_ON)).toEqual([3, -4, 5])
    expect(clampView({ yaw: 400, pitch: 95 })).toEqual({ yaw: 400, pitch: PITCH_MAX })
    expect(clampView({ yaw: -10, pitch: -95 })).toEqual({ yaw: -10, pitch: -PITCH_MAX })
    expect(wrapYaw(370)).toBe(10)
    expect(wrapYaw(-190)).toBe(170)
    expect(wrapYaw(180)).toBe(180)
    expect(wrapYaw(-180)).toBe(180)
    expect(nearHeadOn({ yaw: 359, pitch: 2 })).toBe(true)
    expect(nearHeadOn({ yaw: 10, pitch: 0 })).toBe(false)
    // a quarter turn brings the near face round to the right, and lengths are kept
    const [x, y, d] = turn([0, 0, 1], { yaw: 90, pitch: 0 })
    expect(x).toBeCloseTo(1)
    expect(y).toBeCloseTo(0)
    expect(d).toBeCloseTo(0)
    const p = turn([1, 2, 3], { yaw: 37, pitch: -24 })
    expect(Math.hypot(...p)).toBeCloseTo(Math.hypot(1, 2, 3))
    expect(depthCue(HEAD_ON)).toBe(0)
    expect(depthCue({ yaw: 35, pitch: 20 })).toBe(1)
  })

  for (const [screen, W] of Object.entries(WIDTHS)) {
    it(`head-on, is the plane at ${screen} px: every reading, every dot and every name`, () => {
      const c = cubeOf(W)
      const { s, at } = projector(c, HEAD_ON)
      expect(s).toBe(1)
      const plane = layoutChart(W, DEFAULT_AXES, measure)
      // the readings 0 and 10 land on the plane's span
      expect(at(toBox(c, 0, 0, 7)).x).toBe(c.G.x0)
      expect(at(toBox(c, 10, 10, 2)).x).toBe(c.G.x1)
      expect(at(toBox(c, 10, 10, 2)).y).toBe(c.G.y0)
      expect(at(toBox(c, 0, 0, 2)).y).toBe(c.G.y1)
      for (const z of DEPTHS) {
        const L = layoutCube(W, { ...DEFAULT_AXES, z: z.key }, HEAD_ON, measure)
        expect(L.headOn).toBe(true)
        expect(L.dots.map(({ id, x, y, r }) => ({ id, x, y, r })), z.key).toEqual(plane.dots.map(({ id, x, y, r }) => ({ id, x, y, r })))
        expect(L.labels, z.key).toEqual(plane.labels)
        expect(L.fl).toBe(plane.fl)
        // the axis words where the plane prints them; the depth's hidden
        const shown = L.words.filter((w) => w.op > 0)
        expect(shown.map(({ lines, x, y, anchor }) => ({ lines, x, y, anchor }))).toEqual(
          plane.axisEnds.map(({ lines, x, y, anchor }) => ({ lines, x, y, anchor })),
        )
        expect(L.words.filter((w) => w.axis === 'z').every((w) => w.op === 0)).toBe(true)
      }
    })

    it(`fits the turned cube in the frame, and keeps its words apart, at ${screen} px`, () => {
      const c = cubeOf(W)
      for (let yaw = -180; yaw < 180; yaw += 15)
        for (const pitch of [-60, -35, -10, 0, 20, 45, 60]) {
          const v = { yaw, pitch }
          const at = `${yaw}/${pitch} at ${screen}`
          expect(fitScale(c, v), at).toBeLessThanOrEqual(1)
          const F = cubeFrame(W, AX3, v, measure)
          for (const l of F.lines)
            for (const [x, y] of [
              [l.x1, l.y1],
              [l.x2, l.y2],
            ])
              expect(x >= 1.99 && x <= W - 1.99 && y >= F.G.top - 0.01 && y <= F.G.bot + 0.01, at).toBe(true)
          for (const p of F.points) expect(p.x > 2 && p.x < W - 2 && p.y > F.G.top && p.y < F.G.bot, at).toBe(true)
          const words = F.words.filter((w) => w.op > 0.3).map(blockBox)
          for (const b of words) expect(b.x >= -0.5 && b.x + b.w <= W + 0.5 && b.y >= -0.5 && b.y + b.h <= F.G.H + 0.5, at).toBe(true)
          for (let i = 0; i < words.length; i++) for (let j = i + 1; j < words.length; j++) expect(hit(words[i], words[j]), at).toBe(false)
        }
    })
  }

  it('orders by depth: head-on the higher reading is nearer; turned half round, further', () => {
    const c = cubeOf(WIDTHS[1440])
    const near = (v: { yaw: number; pitch: number }, vz: number) => projector(c, v).at(toBox(c, 5, 5, vz)).t
    expect(near(HEAD_ON, 9)).toBeGreaterThan(near(HEAD_ON, 2))
    expect(near({ yaw: 180, pitch: 0 }, 9)).toBeLessThan(near({ yaw: 180, pitch: 0 }, 2))
    // looked at from above, the top is nearer
    const top = projector(c, { yaw: 0, pitch: 40 }).at([0, c.by, 0]).t
    const bottom = projector(c, { yaw: 0, pitch: 40 }).at([0, -c.by, 0]).t
    expect(top).toBeGreaterThan(bottom)
    const F = cubeFrame(WIDTHS[1440], AX3, { yaw: 35, pitch: 20 }, measure)
    const drawn = byDepth(F.points)
    for (let i = 1; i < drawn.length; i++) expect(drawn[i].t).toBeGreaterThanOrEqual(drawn[i - 1].t)
    for (const p of F.points) expect(p.t >= 0 && p.t <= 1).toBe(true)
  })

  it('turned, shows the depth words and hides the corner names; the product stays hollow and is named', () => {
    for (const W of Object.values(WIDTHS)) {
      const L = layoutCube(W, AX3, { yaw: 35, pitch: 20 }, measure)
      expect(L.headOn).toBe(false)
      expect(L.words.filter((w) => w.axis === 'z' && w.op > 0.3)).toHaveLength(2)
      expect(L.dots.find((d) => d.id === US)!.hollow).toBe(true)
      expect(L.labels.some((l) => l.id === US)).toBe(true)
      for (let i = 0; i < L.labels.length; i++)
        for (let j = i + 1; j < L.labels.length; j++) expect(hit(L.labels[i], L.labels[j])).toBe(false)
    }
  })
})

describe('the words', () => {
  const BANNED = /\btracked\b|\bdetected\b|\bestimated\b|exact match|\bcentred\b|in the project['’]s style|\brain\b|mediapipe|yolo|\bbuilt\b|\btested\b|\bproposed\b/i

  it('uses none of the site’s banned words, in the data or the section', () => {
    const words = [
      FOOTNOTE,
      AIM_NOTE,
      ...Object.values(KINDS),
      ...CRITERIA.flatMap((c) => [c.name, c.short, c.lo, c.hi]),
      ...TOOLS.flatMap((t) => [t.name, t.label, t.short, t.one]),
      ...Object.values(WRITTEN_QUADS).flatMap((q) => [q.wide, q.phone].flatMap((v) => Object.values(v).flat())),
    ]
    for (const w of words) expect(w, w).not.toMatch(BANNED)
    const section = readFileSync(new URL('../src/sections/Positioning.tsx', import.meta.url), 'utf8')
    // the text a reader sees: JSX text between tags, and quoted strings
    const visible = [...section.matchAll(/>([^<>{}]+)</g), ...section.matchAll(/'([^'\n]*)'/g)].map((m) => m[1])
    for (const w of visible) expect(w, w).not.toMatch(BANNED)
  })
})

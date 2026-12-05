import { describe, expect, it } from 'vitest'
import { NAME } from '../src/brand'
import { SHOWCASE_COPY, SHOWCASE_ITEMS } from '../src/sections/showcaseCopy'
import {
  advance,
  copiesFor,
  DECAY,
  DRIFT_SPEED,
  FLING_STALE_MS,
  handSpeed,
  MAX_FLING,
  releaseSpeed,
  wrap,
  type Drift,
} from '../src/sections/showcaseDrift'

/** Drawn with Figurant (sections/Showcase.tsx): its words say only what the page may say, its drawings are a strip's
 *  worth at sheet proportions, and its motion (showcaseDrift.ts) loops without a seam, settles a fling into the drift
 *  and comes out the same every time for the same steps. */

const all = [...Object.values(SHOWCASE_COPY), ...SHOWCASE_ITEMS.map((it) => it.alt)].join(' ')

describe('the showcase’s words', () => {
  it('says what the page may say', () => {
    for (const w of [
      /tracked/i,
      /detected/i,
      /estimat/i,
      /exact match/i,
      /centred/i,
      /in the project's style/i,
      /\brain\b/i,
      /mediapipe/i,
      /yolo/i,
      /\b(built|tested|proposed)\b/i,
    ]) {
      expect(all).not.toMatch(w)
    }
  })

  it('names the product as the brand does', () => {
    expect(SHOWCASE_COPY.title).toContain(NAME)
    for (const w of [/onlooker/i, /stand-in/i, /staffage/i, /kinematic.entourage/i]) expect(all).not.toMatch(w)
  })
})

describe('the showcase’s drawings', () => {
  it('fills a strip: six to twelve real drawings, each once, plans, sections and renders among them', () => {
    expect(SHOWCASE_ITEMS.length).toBeGreaterThanOrEqual(6)
    expect(SHOWCASE_ITEMS.length).toBeLessThanOrEqual(12)
    expect(new Set(SHOWCASE_ITEMS.map((it) => it.id)).size).toBe(SHOWCASE_ITEMS.length)
    const kinds = new Set(SHOWCASE_ITEMS.map((it) => it.kind))
    for (const k of ['plan', 'section', 'render'] as const) expect(kinds.has(k), k).toBe(true)
    for (const it of SHOWCASE_ITEMS) {
      expect(it.alt.length, it.id).toBeGreaterThan(10)
      // no black placeholders on the page (the author took them out, 2026-12-05)
      expect(it.src, it.id).toMatch(/^\/showcase\/[a-z-]+\.(jpg|webp|png)$/)
    }
  })

  it('stands at sheet proportions: landscape 4:3 to 16:9, at most two upright', () => {
    const ratios = SHOWCASE_ITEMS.map((it) => it.w / it.h)
    const upright = ratios.filter((r) => r < 1)
    expect(upright.length).toBeLessThanOrEqual(2)
    for (const r of upright) expect(r).toBeGreaterThanOrEqual(0.7)
    for (const r of ratios.filter((r) => r >= 1)) {
      expect(r).toBeGreaterThanOrEqual(4 / 3 - 1e-9)
      expect(r).toBeLessThanOrEqual(16 / 9 + 1e-9)
    }
  })
})

describe('the showcase’s credits', () => {
  it('credits a CC BY-SA image on the page, naming its licence, and no other', () => {
    // Hof des Gastes (Herzogarchitektur) is the one image under CC BY-SA; the rest need no credit on the page
    const bySa = SHOWCASE_ITEMS.filter((it) => it.src === '/showcase/herzog.jpg')
    expect(bySa).toHaveLength(1)
    for (const it of bySa) {
      expect(it.credit).toMatch(/CC BY-SA 4\.0/)
      expect(it.credit).toMatch(/Herzogarchitektur/)
    }
    expect(SHOWCASE_ITEMS.filter((it) => it.credit)).toEqual(bySa)
  })
})

describe('the showcase’s motion', () => {
  const P = 4321.5

  it('wraps into one period, seamlessly, both ways', () => {
    for (const x of [0, -1, -P + 0.25, -P, -P - 0.25, P, P + 3, -5 * P - 7, 12345.6, -98765.4]) {
      const r = wrap(x, P)
      expect(r).toBeLessThanOrEqual(0)
      expect(r).toBeGreaterThan(-P)
      // the same picture: it differs from x by whole periods
      const k = (x - r) / P
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-9)
    }
    expect(Object.is(wrap(-P, P), 0)).toBe(true)
    expect(wrap(10, 0)).toBe(0)
  })

  it('crosses the seam leftwards and rightwards without a jump', () => {
    // stepping a pixel at a time across the boundary, the picture moves a pixel at a time
    for (const dir of [-1, 1]) {
      let raw = dir < 0 ? -P + 5 : -5
      let prev = wrap(raw, P)
      for (let i = 0; i < 20; i++) {
        raw += dir
        const r = wrap(raw, P)
        const moved = wrap(r - prev + P / 2, P) - wrap(P / 2, P) // the step, modulo the period
        expect(Math.abs(moved - dir)).toBeLessThan(1e-6)
        prev = r
      }
    }
  })

  it('drifts leftwards at its speed', () => {
    const s: Drift = { x: -100, v: -DRIFT_SPEED }
    advance(s, 1, -DRIFT_SPEED, DECAY, P)
    expect(s.x).toBeCloseTo(-100 - DRIFT_SPEED, 9)
    expect(s.v).toBeCloseTo(-DRIFT_SPEED, 12)
    expect(DRIFT_SPEED).toBeGreaterThanOrEqual(20)
    expect(DRIFT_SPEED).toBeLessThanOrEqual(30)
  })

  it('lets a fling glide out and decay into the drift, either way', () => {
    for (const fling of [2500, -2500]) {
      const s: Drift = { x: -1000, v: fling }
      let speedBefore = Math.abs(s.v + DRIFT_SPEED)
      for (let i = 0; i < 60 * 4; i++) {
        advance(s, 1 / 60, -DRIFT_SPEED, DECAY, P)
        const excess = Math.abs(s.v + DRIFT_SPEED)
        expect(excess).toBeLessThanOrEqual(speedBefore)
        speedBefore = excess
      }
      expect(s.v).toBeCloseTo(-DRIFT_SPEED, 0)
    }
  })

  it('comes out the same at any frame rate, and the same every time', () => {
    const a: Drift = { x: -200, v: 1800 }
    const b: Drift = { x: -200, v: 1800 }
    for (let i = 0; i < 120; i++) advance(a, 1 / 120, -DRIFT_SPEED, DECAY, P)
    for (let i = 0; i < 60; i++) advance(b, 1 / 60, -DRIFT_SPEED, DECAY, P)
    expect(a.v).toBeCloseTo(b.v, 6)
    expect(wrap(a.x - b.x + P / 2, P)).toBeCloseTo(wrap(P / 2, P), 6)

    const run = () => {
      const s: Drift = { x: -3, v: -900 }
      for (let i = 0; i < 500; i++) advance(s, 1 / 60, -DRIFT_SPEED, DECAY, P)
      return s
    }
    expect(run()).toEqual(run())
  })

  it('stands still for no time, and rests toward 0 when paused', () => {
    const s: Drift = { x: -50, v: -DRIFT_SPEED }
    advance(s, 0, -DRIFT_SPEED, DECAY, P)
    expect(s).toEqual({ x: -50, v: -DRIFT_SPEED })
    for (let i = 0; i < 300; i++) advance(s, 1 / 60, 0, DECAY, P)
    expect(Math.abs(s.v)).toBeLessThan(0.01)
  })

  it('reads the hand’s speed, clamped, and drops a stale fling', () => {
    expect(handSpeed(0, 20, 0.01)).toBeCloseTo(1500, 6)
    expect(handSpeed(0, 1000, 0.001)).toBe(MAX_FLING)
    expect(handSpeed(0, -1000, 0.001)).toBe(-MAX_FLING)
    expect(handSpeed(300, 5, 0)).toBe(300)
    expect(releaseSpeed(1200, 16)).toBe(1200)
    expect(releaseSpeed(1200, FLING_STALE_MS + 1)).toBe(0)
  })

  it('lays enough copies for any window', () => {
    expect(copiesFor(1440, 5000)).toBe(2)
    expect(copiesFor(2560, 2000)).toBe(3)
    expect(copiesFor(1440, 0)).toBe(2)
    for (const [vw, p] of [
      [390, 3000],
      [1440, 1400],
      [3840, 1000],
    ]) {
      // the window's far edge, at the worst x (one period in), still lands on the track
      expect(copiesFor(vw, p) * p).toBeGreaterThanOrEqual(p + vw)
    }
  })
})

import { describe, expect, it } from 'vitest'
import { NAME } from '../src/brand'
import { SHOWCASE_COPY, SHOWCASE_ITEMS } from '../src/sections/showcaseCopy'
import {
  advance,
  bringIntoView,
  copiesFor,
  DECAY,
  DRIFT_SPEED,
  fitLightbox,
  flipFrom,
  FLING_STALE_MS,
  handSpeed,
  LIGHTBOX_CLOSE_MS,
  LIGHTBOX_H,
  LIGHTBOX_MS,
  LIGHTBOX_W,
  MAX_FLING,
  releaseSpeed,
  shortest,
  WHEEL_COARSE,
  WHEEL_EASE,
  WHEEL_GAIN,
  WHEEL_LINE,
  wheelDelta,
  wheelStep,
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

  it('brings a drawing of the first copy into the middle, and keeps it the first copy', () => {
    const vw = 1440
    for (const [offset, width] of [
      [0, 500],
      [300, 500],
      [2000, 520],
      [P - 520, 520],
    ]) {
      const x = bringIntoView(offset, width, vw, P)
      expect(x).toBeLessThanOrEqual(0)
      expect(x).toBeGreaterThan(-P)
      // on screen, whole
      expect(offset + x).toBeGreaterThanOrEqual(0)
      expect(offset + x + width).toBeLessThanOrEqual(vw)
    }
    expect(bringIntoView(2000, 520, vw, P)).toBeCloseTo((vw - 520) / 2 - 2000, 9)
  })

  it('goes the short way round the loop', () => {
    expect(shortest(100, P)).toBe(100)
    expect(shortest(P - 100, P)).toBeCloseTo(-100, 9)
    expect(shortest(-P + 100, P)).toBeCloseTo(100, 9)
    for (const d of [-9000, -2000, 0, 1500, 7000]) {
      const r = shortest(d, P)
      expect(Math.abs(r)).toBeLessThanOrEqual(P / 2 + 1e-9)
      const k = (d - r) / P
      expect(Math.abs(k - Math.round(k))).toBeLessThan(1e-9)
    }
  })
})

describe('the showcase’s wheel', () => {
  it('turns the wheel down into the drawings moving left, and a sideways swipe moves it too', () => {
    // a mouse notch in Chrome: 100 px down, gliding, with the gain
    expect(wheelDelta(0, 100, 0, 1440)).toEqual({ px: -100 * WHEEL_GAIN, glide: true })
    expect(wheelDelta(0, -100, 0, 1440)).toEqual({ px: 100 * WHEEL_GAIN, glide: true })
    // a trackpad's fine steps, either axis, 1:1 and at once
    expect(wheelDelta(0, 6, 0, 1440)).toEqual({ px: -6, glide: false })
    expect(wheelDelta(-8, 1, 0, 1440)).toEqual({ px: 8, glide: false })
    expect(wheelDelta(12, -3, 0, 1440)).toEqual({ px: -12, glide: false })
    // nothing to move
    expect(wheelDelta(0, 0, 0, 1440).px).toBe(0)
  })

  it('reads lines and pages as px, and lets them glide', () => {
    expect(wheelDelta(0, 3, 1, 1440)).toEqual({ px: -3 * WHEEL_LINE * WHEEL_GAIN, glide: true })
    expect(wheelDelta(0, 1, 2, 1200)).toEqual({ px: -1200 * WHEEL_GAIN, glide: true })
    // even one line glides: a line is a notch's
    expect(wheelDelta(0, 1, 1, 1440).glide).toBe(true)
    expect(wheelDelta(0, WHEEL_COARSE - 1, 0, 1440).glide).toBe(false)
    expect(wheelDelta(0, WHEEL_COARSE, 0, 1440).glide).toBe(true)
  })

  it('pays a notch out in full, smoothly, the same at any frame rate', () => {
    const pay = (fps: number, seconds: number) => {
      let owed = -150
      let moved = 0
      let biggest = 0
      for (let i = 0; i < fps * seconds; i++) {
        const step = wheelStep(owed, 1 / fps, WHEEL_EASE)
        owed -= step
        moved += step
        biggest = Math.max(biggest, Math.abs(step))
      }
      return { owed, moved, biggest }
    }
    const a = pay(60, 1)
    const b = pay(120, 1)
    // all but a hair paid within a second, the same either way
    expect(Math.abs(a.owed)).toBeLessThan(0.01)
    expect(a.moved).toBeCloseTo(b.moved, 6)
    // no frame jumps: the first 60 fps frame moves a fifth of the notch, not the whole of it
    expect(a.biggest).toBeLessThan(150 * 0.25)
    // and most of it is done within a fifth of a second
    expect(Math.abs(pay(60, 0.2).owed)).toBeLessThan(150 * 0.1)
    expect(wheelStep(100, 0, WHEEL_EASE)).toBe(0)
  })
})

describe('the showcase’s enlarged drawing', () => {
  it('fits the window, at its own proportions, never past its natural size, in the middle', () => {
    for (const [vw, vh] of [
      [1880, 1000],
      [1000, 800],
      [390, 844],
      [3840, 2160],
    ]) {
      for (const it of SHOWCASE_ITEMS) {
        const r = fitLightbox(it.w, it.h, vw, vh)
        expect(r.width).toBeLessThanOrEqual(vw * LIGHTBOX_W + 1e-6)
        expect(r.height).toBeLessThanOrEqual(vh * LIGHTBOX_H + 1e-6)
        expect(r.width).toBeLessThanOrEqual(it.w + 1e-6)
        expect(r.width / r.height).toBeCloseTo(it.w / it.h, 9)
        expect(r.left + r.width / 2).toBeCloseTo(vw / 2, 9)
        expect(r.top + r.height / 2).toBeCloseTo(vh / 2, 9)
        // as large as the limits allow: one of the three holds it
        const k = r.width / it.w
        expect(Math.max(k, (r.width / vw) / LIGHTBOX_W, (r.height / vh) / LIGHTBOX_H)).toBeCloseTo(1, 9)
      }
    }
    // a 4K window shows the 800 px drawings at their own size, no more
    expect(fitLightbox(1274, 800, 3840, 2160).height).toBe(800)
  })

  it('starts the growth exactly over the drawing in the strip', () => {
    const from = { left: 40, top: 600, width: 541.4, height: 340 }
    const to = { left: 303, top: 100, width: 1274, height: 800 }
    const t = flipFrom(from, to)
    const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+), ([\d.]+)\)/.exec(t)
    expect(m).not.toBeNull()
    const [dx, dy, sx, sy] = m!.slice(1).map(Number)
    // with the origin at the top left, the box's corners land on the strip's drawing's
    expect(to.left + dx).toBeCloseTo(from.left, 6)
    expect(to.top + dy).toBeCloseTo(from.top, 6)
    expect(to.width * sx).toBeCloseTo(from.width, 6)
    expect(to.height * sy).toBeCloseTo(from.height, 6)
    expect(flipFrom(from, { left: 0, top: 0, width: 0, height: 0 })).toBe('none')
  })

  it('grows and shrinks at a gentle pace', () => {
    expect(LIGHTBOX_MS).toBeGreaterThanOrEqual(450)
    expect(LIGHTBOX_MS).toBeLessThanOrEqual(550)
    expect(LIGHTBOX_CLOSE_MS).toBeLessThanOrEqual(LIGHTBOX_MS)
  })
})

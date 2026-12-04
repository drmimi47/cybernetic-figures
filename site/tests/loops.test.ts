import { describe, expect, it } from 'vitest'
import { ANIMATE_HOURS, ANIMATE_RATE, ANIMATE_S, LOOPS, animateDay, type StageLoopId } from '../src/story/loops'
import { hourOf, type StoryState } from '../src/story/script'

const IDS = Object.keys(LOOPS) as StageLoopId[]
/** shares the stage reads as 0..1 (day is -1 when off) */
const SHARES: (keyof StoryState)[] = [
  'wallH',
  'rooms',
  'walkers',
  'placed',
  'example',
  'others',
  'fov',
  'routes',
  'seen',
  'revise',
  'render',
  'tags',
  'poseTags',
  'xray',
  'pop',
  'marks',
]
const times = (to: number) => Array.from({ length: 241 }, (_, i) => (i / 240) * to)

describe('the Plugins window: one loop per plugin, from the story', () => {
  it('has a loop for each plugin the stage plays (Pose and Render have windows of their own: tests/pose.test.ts, tests/render.test.ts)', () => {
    expect(IDS).toEqual(['populate', 'perceive', 'animate'])
    for (const id of IDS) expect(LOOPS[id].id).toBe(id)
  })

  it('gives finite states, shares in 0..1, framed for a panel', () => {
    for (const id of IDS) {
      const loop = LOOPS[id]
      for (const t of times(loop.hold * 2.5)) {
        const s = loop.state(t)
        for (const v of Object.values(s.cam)) expect(Number.isFinite(v)).toBe(true)
        expect(s.cam.shift).toBe(0)
        expect(s.cam.lift).toBe(0)
        for (const k of SHARES) {
          const v = s[k] as number
          expect(Number.isFinite(v), `${id} ${k} at ${t}`).toBe(true)
          // the walls' height is in metres (to 1.35); the rest are shares
          if (k !== 'wallH') {
            expect(v).toBeGreaterThanOrEqual(0)
            expect(v).toBeLessThanOrEqual(1)
          }
        }
        expect(s.day === -1 || (s.day >= 0 && s.day <= 1)).toBe(true)
        const c = loop.curtain(t)
        expect(c).toBeGreaterThanOrEqual(0)
        expect(c).toBeLessThanOrEqual(1)
      }
      const still = loop.state(loop.still)
      expect(Number.isFinite(still.cam.dist)).toBe(true)
    }
  })

  it('shows what each plugin is about', () => {
    // Populate: the plain drawing, empty at the start, every figure arrived by the end, popping up
    const pop0 = LOOPS.populate.state(0)
    const popEnd = LOOPS.populate.state(LOOPS.populate.hold - 0.5)
    expect(pop0.placed).toBe(0)
    expect(popEnd.placed).toBe(1)
    expect(pop0.wallH).toBeLessThan(0.01)
    expect(pop0.cam.el).toBe(90)
    // Perceive: the view and the routes, then the wall out (the counter) and back
    const seen = LOOPS.perceive.state(2.4)
    expect(seen.fov).toBe(1)
    expect(seen.routes).toBe(1)
    expect(seen.revise).toBe(0)
    expect(LOOPS.perceive.state(2.2 + 6).revise).toBe(1)
    expect(LOOPS.perceive.state(2.2 + 9.99).revise).toBeLessThan(0.02)
    // Animate: the close, tilted view over Central Waiting, walls up, porcelain throughout, people on the floor
    for (const t of times(LOOPS.animate.hold)) {
      const s = LOOPS.animate.state(t)
      expect(s.wallH).toBeGreaterThan(1)
      expect(s.xray).toBe(0)
      expect(s.poseTags).toBe(0)
      expect(s.walkers).toBe(1)
      expect(s.cam.el).toBe(36)
      expect(s.cam.dist).toBe(31)
    }
  })

  it('hides Populate wrapping back to the empty drawing', () => {
    const hold = LOOPS.populate.hold
    expect(LOOPS.populate.curtain(hold - 0.01)).toBeGreaterThan(0.95)
    expect(LOOPS.populate.curtain(hold + 0.01)).toBeGreaterThan(0.95)
    expect(LOOPS.populate.curtain(hold / 2)).toBe(0)
  })
})

describe('Animate: the clinic’s afternoon, close up (decided 2026-12-02)', () => {
  const hour = (t: number) => hourOf(animateDay(t))

  it('shows 13:30 to 16:30, three hours, at 10 clock minutes a second, over an 18 s hold', () => {
    expect(ANIMATE_HOURS).toEqual([13.5, 16.5])
    expect(ANIMATE_S).toBe(18)
    expect(LOOPS.animate.hold).toBe(ANIMATE_S)
    expect(ANIMATE_RATE).toBeCloseTo(10, 9)
    // the hold is one pass of 15 to 20 s, and the clock shows 2 to 4 hours of it
    expect(ANIMATE_S).toBeGreaterThanOrEqual(15)
    expect(ANIMATE_S).toBeLessThanOrEqual(20)
    const span = ANIMATE_HOURS[1] - ANIMATE_HOURS[0]
    expect(span).toBeGreaterThanOrEqual(2)
    expect(span).toBeLessThanOrEqual(4)
    expect(hour(0)).toBeCloseTo(13.5, 9)
    expect(hour(ANIMATE_S / 2)).toBeCloseTo(15, 9)
    expect(hour(ANIMATE_S - 1e-9)).toBeCloseTo(16.5, 6)
    // the reduced-motion frame: 15:00
    expect(hourOf(LOOPS.animate.state(LOOPS.animate.still).day)).toBeCloseTo(15, 9)
  })

  it('runs the clock forward at a steady rate, within the afternoon', () => {
    for (let t = 0; t < ANIMATE_S - 0.1; t += 0.1) {
      expect(hour(t)).toBeGreaterThanOrEqual(13.5 - 1e-9)
      expect(hour(t)).toBeLessThan(16.5)
      // clock minutes per second, between two moments a tenth of a second apart
      const rate = ((hour(t + 0.1) - hour(t)) * 60) / 0.1
      expect(rate).toBeCloseTo(ANIMATE_RATE, 6)
      expect(LOOPS.animate.state(t).day).toBeCloseTo(animateDay(t), 12)
    }
  })

  it('is periodic: one pass of its hold, the day, the camera and the curtain alike', () => {
    for (const t of times(ANIMATE_S)) {
      const a = LOOPS.animate.state(t)
      const b = LOOPS.animate.state(t + ANIMATE_S)
      const c = LOOPS.animate.state(t + 3 * ANIMATE_S)
      for (const s of [b, c]) {
        expect(s.day).toBeCloseTo(a.day, 9)
        expect(s.cam.az).toBeCloseTo(a.cam.az, 6)
        expect(LOOPS.animate.curtain(t + ANIMATE_S)).toBeCloseTo(LOOPS.animate.curtain(t), 9)
      }
    }
    // the camera sways back to where it began
    expect(LOOPS.animate.state(ANIMATE_S).cam.az).toBeCloseTo(LOOPS.animate.state(0).cam.az, 9)
  })

  it('wraps from 16:30 back to 13:30 under a paper curtain, clear in between', () => {
    const hold = LOOPS.animate.hold
    expect(LOOPS.animate.curtainInk).toBe('paper')
    expect(LOOPS.animate.curtain(hold - 0.01)).toBeGreaterThan(0.95)
    expect(LOOPS.animate.curtain(hold + 0.01)).toBeGreaterThan(0.95)
    expect(LOOPS.animate.curtain(hold / 2)).toBe(0)
    for (let t = 1; t < hold - 1; t += 0.25) expect(LOOPS.animate.curtain(t)).toBe(0)
  })
})

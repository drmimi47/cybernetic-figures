import { describe, expect, it } from 'vitest'
import type { StoryState } from '../src/story/script'
import { CHAPTERS_NEXT, OPEN, stateAtNext } from '../src/story/scriptNext'

/** The other order of the story (/next): its scroll in steps of 1/200 of a chapter, and its opening in 1/400ths. */
const STEP = 0.005
const scroll = Array.from({ length: Math.round(CHAPTERS_NEXT.length / STEP) }, (_, i) => i * STEP)
const opening = Array.from({ length: 401 }, (_, i) => i / 400)

describe('the story in the other order', () => {
  it('gives finite values, with every share between 0 and 1', () => {
    for (const [p, intro] of [...scroll.map((p) => [p, 1]), ...opening.map((k) => [0, k])]) {
      const s = stateAtNext(p, intro)
      for (const [k, v] of Object.entries(s) as [keyof StoryState, unknown][]) {
        if (k === 'cam') {
          for (const c of Object.values(v as object)) expect(Number.isFinite(c)).toBe(true)
          continue
        }
        expect(Number.isFinite(v)).toBe(true)
        if (k === 'wallH' || k === 'day') continue
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1)
      }
    }
  })

  it('moves the camera smoothly through the scroll and through the opening', () => {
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
    steps(scroll.map((p) => stateAtNext(p, 1)))
    steps(opening.map((k) => stateAtNext(0, k)))
  })

  it('opens on a plain drawing, seen straight down with north up, and no one in it', () => {
    const s = stateAtNext(0, 0)
    expect(s.cam.el).toBe(90)
    expect(s.cam.az).toBe(0)
    expect(s.wallH).toBeLessThan(0.05)
    expect(s.rooms).toBe(0)
    for (const k of ['placed', 'walkers', 'beds', 'example'] as const) expect(s[k]).toBe(0)
  })

  it('fills the drawing in a wave, popping up, while the camera pulls up to the whole floor', () => {
    const mid = stateAtNext(0, (OPEN.wave[0] + OPEN.wave[1]) / 2)
    expect(mid.placed).toBeGreaterThan(0)
    expect(mid.placed).toBeLessThan(1)
    expect(mid.radial).toBe(1)
    expect(mid.pop).toBe(1)
    const start = stateAtNext(0, 0)
    const end = stateAtNext(0, 1)
    expect(end.cam.dist).toBeGreaterThan(start.cam.dist * 4)
    for (const k of ['placed', 'walkers', 'beds', 'example'] as const) expect(end[k]).toBe(1)
    expect(end.marks).toBe(1)
    expect(end.cam.el).toBe(90)
  })

  it('tilts the drawing up to show the bodies, porcelain first and then their skeletons', () => {
    const tilted = stateAtNext(1.12, 1)
    expect(tilted.wallH).toBeGreaterThan(1)
    expect(tilted.cam.el).toBeLessThan(45)
    expect(tilted.cam.dist).toBeLessThan(40)
    expect(tilted.marks).toBe(0)
    expect(tilted.xray).toBe(0)
    expect(tilted.placed).toBe(1)
    expect(stateAtNext(1.5, 1).xray).toBe(1)
  })

  it('leaves only the example on stage from the question through Revise, and everyone for the day', () => {
    for (const p of [2.5, 3.5, 4.5]) {
      const s = stateAtNext(p, 1)
      expect(s.others).toBe(0)
      expect(s.example).toBe(1)
    }
    expect(stateAtNext(3.6, 1).fov).toBe(1)
    const day = stateAtNext(5.5, 1)
    expect(day.others).toBe(1)
    expect(day.day).toBeGreaterThan(0)
  })

  it('reads the drawing flat, straight down, before the figures are placed again', () => {
    const s = stateAtNext(8.5, 1)
    expect(s.graphOn).toBe(1)
    expect(s.wallH).toBeLessThan(0.05)
    expect(s.cam.el).toBe(90)
    expect(s.cam.az).toBe(0)
    expect(s.placed).toBe(0)
    expect(stateAtNext(CHAPTERS_NEXT.length - 0.01, 1).placed).toBe(1)
  })

  it('names each chapter once', () => {
    const ids = CHAPTERS_NEXT.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

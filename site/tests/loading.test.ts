import { describe, expect, it } from 'vitest'
import { WARM_MARGIN, WARM_SCREENS, nearMargin } from '../src/components/useNear'
import { IDLE_STEP_MS, LIBRARY_WARM_MARGIN, LIBRARY_WARM_SCREENS, URGENT_STEP_MS, stepBudget } from '../src/library/warm'
import { STEP_MS, pacer, pickNext, queued, screenDistance } from '../src/three/build'

// When the page's scenes get ready (components/useNear.ts, library/warm.ts, three/build.ts pacer): far enough ahead
// that a fast scroll does not arrive at an empty window, and the library's build in as few frames as its work needs.

describe('warm-up margins', () => {
  it('reach whole screens above and below, never less than none', () => {
    expect(nearMargin(3)).toBe('300% 0px')
    expect(nearMargin(1.5)).toBe('150% 0px')
    expect(nearMargin(-2)).toBe('0% 0px')
  })

  it('build a scene more than the one screen (900 px) that a fast scroll crossed in 0.15 s', () => {
    expect(WARM_SCREENS).toBeGreaterThan(1)
    expect(WARM_MARGIN).toBe(nearMargin(WARM_SCREENS))
  })

  it('build the library further ahead than the other scenes: its build is the longest', () => {
    expect(LIBRARY_WARM_SCREENS).toBeGreaterThan(WARM_SCREENS)
    expect(LIBRARY_WARM_MARGIN).toBe(nearMargin(LIBRARY_WARM_SCREENS))
  })
})

describe('the atlas painting step', () => {
  it('takes what an idle moment has left, within bounds', () => {
    expect(stepBudget(false, 50)).toBe(IDLE_STEP_MS)
    expect(stepBudget(false, 6)).toBe(5)
    expect(stepBudget(false, 0)).toBe(1)
  })

  it('takes its full step once the stage is wanted, or without an idle deadline', () => {
    expect(stepBudget(true, 0.5)).toBe(URGENT_STEP_MS)
    expect(stepBudget(false)).toBe(URGENT_STEP_MS)
  })
})

describe('pacer', () => {
  it('lets a frame be drawn only once its budget of work has passed', async () => {
    let t = 0
    let rests = 0
    const pace = pacer(
      30,
      async () => {
        rests++
        t += 16
      },
      () => t,
    )
    // nine steps of 5 ms: a frame after the sixth (30 ms of work), none before
    for (let i = 0; i < 9; i++) {
      t += 5
      await pace()
    }
    expect(rests).toBe(1)
    // a long step: a frame at once after it
    t += 40
    await pace()
    expect(rests).toBe(2)
  })

  it('by default breathes after warm’s step of work', async () => {
    let t = 0
    let rests = 0
    const pace = pacer(undefined, async () => void rests++, () => t)
    t = STEP_MS - 1
    await pace()
    expect(rests).toBe(0)
    t = STEP_MS
    await pace()
    expect(rests).toBe(1)
  })
})

describe('the build queue', () => {
  // three/build.ts: one build at a time, the one nearest the screen first, wherever the page's order puts its section
  const el = (top: number, h = 400) => ({ getBoundingClientRect: () => ({ top, bottom: top + h, width: 800, height: h }) }) as unknown as Element
  const dist = (e: Element) => screenDistance(e.getBoundingClientRect(), 900)

  it('measures how far an element is from the screen, none where it is on it', () => {
    expect(screenDistance({ top: 100, bottom: 500 }, 900)).toBe(0)
    expect(screenDistance({ top: -300, bottom: 20 }, 900)).toBe(0)
    expect(screenDistance({ top: 1500, bottom: 1900 }, 900)).toBe(600)
    expect(screenDistance({ top: -2000, bottom: -1200 }, 900)).toBe(1200)
    // not laid out (display: none): last
    expect(screenDistance({ top: 0, bottom: 0, width: 0, height: 0 }, 900)).toBe(Infinity)
  })

  it('starts the nearest first, not the first to ask; at one distance, the first to ask', () => {
    const far = { near: el(9000), seq: 0 }
    const near = { near: el(1200), seq: 1 }
    const above = { near: el(-3000), seq: 2 }
    expect(pickNext([far, near, above], dist)).toBe(1)
    expect(pickNext([far, above], dist)).toBe(1)
    // a build that names no place counts as on the screen
    expect(pickNext([near, { seq: 3 }], dist)).toBe(1)
    expect(pickNext([{ near: el(100), seq: 5 }, { near: el(300), seq: 4 }], dist)).toBe(1)
  })

  it('runs one build at a time, every one in the end', async () => {
    const ran: string[] = []
    let live = 0
    const job = (k: string) => async () => {
      live++
      expect(live).toBe(1)
      await new Promise((r) => setTimeout(r, 5))
      ran.push(k)
      live--
      return k
    }
    const out = await Promise.all([queued(job('a')), queued(job('b')), queued(async () => Promise.reject(new Error('x'))).catch(() => 'failed'), queued(job('c'))])
    expect(out).toEqual(['a', 'b', 'failed', 'c'])
    expect(ran).toEqual(['a', 'b', 'c'])
  })
})

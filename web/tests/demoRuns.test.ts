import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import {
  Aborted,
  FRAME_LATE,
  HURRIED_FIND,
  makeCtx,
  release,
  turnAfter,
  untilHurried,
  type DemoApp,
} from '../src/demo/engine'
import { hurryPlayback, playbackPause, type Playback } from '../src/render/useRenders'

// ADR 0150: clicks ahead never queue, a hurried step never waits on its card or on a frame, and the renders'
// playback ends with the hurry. The engine is run against a few stand-ins for the page (no DOM here).

const g = globalThis as unknown as Record<string, unknown>
let frames: (() => void)[] = []
let shown: { querySelectorAll: () => unknown[] } & Record<string, unknown>
beforeEach(() => {
  frames = []
  g.innerWidth = 1200
  g.innerHeight = 800
  shown = { querySelectorAll: () => [], elementsFromPoint: () => [], visibilityState: 'visible' }
  g.document = shown
  // a hidden tab: frames are asked for and never come
  g.requestAnimationFrame = (f: () => void) => frames.push(f)
  g.cancelAnimationFrame = () => {}
})
afterEach(() => {
  vi.useRealTimers()
  release()
  for (const k of ['document', 'requestAnimationFrame', 'cancelAnimationFrame']) delete g[k]
})

const node = () =>
  ({ style: {}, textContent: '', isConnected: true, classList: { add() {}, remove() {} } }) as unknown as HTMLElement
const ctxFor = (signal: AbortSignal, hurry: AbortSignal, app: Partial<DemoApp> = {}) =>
  makeCtx(
    { cursor: node(), caption: node(), ring: node() },
    signal,
    () => ({ hurry: () => {}, ...app }) as DemoApp,
    hurry,
  )
const box = (left: number, top: number) =>
  ({
    ...node(),
    parentElement: null,
    getBoundingClientRect: () => ({ left, top, width: 40, height: 20, right: left + 40, bottom: top + 20 }),
  }) as unknown as HTMLElement

describe('runs chained (Demo.tsx)', () => {
  test('a run plays once the one before has finished, failed or not', async () => {
    let finish!: () => void
    const before = new Promise<void>((_, fail) => (finish = () => fail(new Error('stopped'))))
    let played = false
    const turn = turnAfter(before, new AbortController().signal, new AbortController().signal).then(
      () => (played = true),
    )
    await Promise.resolve()
    expect(played).toBe(false)
    finish()
    await turn
    expect(played).toBe(true)
  })

  test('a run left before its turn is skipped, not queued', async () => {
    let finish!: () => void
    const before = new Promise<void>((done) => (finish = done))
    const hurry = new AbortController()
    const turn = turnAfter(before, new AbortController().signal, hurry.signal)
    hurry.abort() // Next again while the step before is still finishing
    finish()
    await expect(turn).rejects.toBeInstanceOf(Aborted)
  })
})

describe('a hurried step (ADR 0121, 0150)', () => {
  test('waits for the view to glide back only until it is left', async () => {
    const hurry = new AbortController()
    const never = new Promise<void>(() => {})
    const waited = untilHurried(never, hurry.signal)
    hurry.abort()
    await expect(waited).resolves.toBeUndefined()
    await expect(untilHurried(Promise.resolve(), new AbortController().signal)).resolves.toBeUndefined()
  })

  test('looks for an element briefly: one shown with its card is gone once the card is', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const hurry = new AbortController()
    hurry.abort()
    const c = ctxFor(new AbortController().signal, hurry.signal)
    const found = c.find('.shown-with-its-card')
    const failed = expect(found).rejects.toThrow(/Timed out/)
    await vi.advanceTimersByTimeAsync(HURRIED_FIND + 100)
    await failed
  })

  test('still waits in full for what the workbench is doing, and hurries its playback meanwhile', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const hurry = new AbortController()
    hurry.abort()
    const told = vi.fn()
    const c = ctxFor(new AbortController().signal, hurry.signal, { hurry: told })
    let ready = false
    setTimeout(() => (ready = true), 5000) // a plan computing, well past HURRIED_FIND
    const waited = c.until(() => ready, 'the plan to load')
    await vi.advanceTimersByTimeAsync(5100)
    await expect(waited).resolves.toBeUndefined()
    expect(told).toHaveBeenCalled()
  })
})

describe('a hidden tab (no frames)', () => {
  test('the cursor still reaches its target, by the clock', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const c = ctxFor(new AbortController().signal, new AbortController().signal)
    let there = false
    const moved = c.move(box(100, 100)).then(() => (there = true))
    await vi.advanceTimersByTimeAsync(FRAME_LATE * 15)
    await moved
    expect(there).toBe(true)
    expect(frames.length).toBeGreaterThan(0) // frames were asked for, none came
  })

  test('Close still stops the cursor where it is', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })
    const close = new AbortController()
    const c = ctxFor(close.signal, new AbortController().signal)
    const moved = c.move(box(900, 600))
    const stopped = expect(moved).rejects.toBeInstanceOf(Aborted)
    await vi.advanceTimersByTimeAsync(FRAME_LATE)
    close.abort()
    await vi.advanceTimersByTimeAsync(FRAME_LATE * 2)
    await stopped
  })
})

describe('the ring', () => {
  test('one loop follows it for the page, whichever run spotted it last', async () => {
    const a = ctxFor(new AbortController().signal, new AbortController().signal)
    const b = ctxFor(new AbortController().signal, new AbortController().signal)
    await a.spot(box(10, 10))
    await b.spot(box(300, 200)) // the next step's run takes the ring over
    expect(frames.length).toBe(1) // not a loop per run, each still drawing its own element every frame
  })
})

describe("the renders' playback (ADR 0142, 0150)", () => {
  const playback = (): Playback => ({ stash: new Map(), hurried: false, waits: new Set() })

  test('a moment of "rendering…" under way ends with the hurry, and none follow', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const p = playback()
    let ended = false
    const pause = playbackPause(p, 1100).then(() => (ended = true))
    await vi.advanceTimersByTimeAsync(100)
    expect(ended).toBe(false)
    hurryPlayback(p)
    await pause
    expect(ended).toBe(true)
    expect(p.waits.size).toBe(0)
    let next = false
    await playbackPause(p, 1100).then(() => (next = true))
    expect(next).toBe(true) // at once: no timers advanced
  })

  test('unhurried, it takes its time', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let ended = false
    const pause = playbackPause(playback(), 1100).then(() => (ended = true))
    await vi.advanceTimersByTimeAsync(1000)
    expect(ended).toBe(false)
    await vi.advanceTimersByTimeAsync(200)
    await pause
    expect(ended).toBe(true)
  })
})

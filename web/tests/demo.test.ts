import { describe, expect, test } from 'vitest'
import { ease, thumbX, travelMs, typingDelays } from '../src/demo/engine'
import { BRIEF, CAST, DEMO_PLAN, HOSPITAL_BRIEF, HOSPITAL_PLAN, SEEDS, STEPS } from '../src/demo/script'
import { MAX_PEOPLE, readBrief } from '../src/brief'
import { USER_TYPES } from '../src/userTypes'

const words = (s: string) => s.trim().split(/\s+/).length

describe('the demo script', () => {
  test('every step has its own id, a title and a short text', () => {
    expect(new Set(STEPS.map((s) => s.id)).size).toBe(STEPS.length)
    for (const s of STEPS) {
      expect(s.title.trim()).not.toBe('')
      // brief enough to read out while the cursor plays it
      expect(words(s.text)).toBeLessThanOrEqual(45)
    }
  })

  test('short enough for a live demo under 5 minutes', () => {
    expect(STEPS.length).toBeLessThanOrEqual(13)
    // the cursor's part, as the progress bars expect it, under 3 minutes, talked over (ADR 0151, 0152: the nurse
    // station example's two steps)
    for (const s of STEPS) expect(s.ms).toBeGreaterThan(0)
    expect(STEPS.reduce((n, s) => n + s.ms, 0)).toBeLessThan(180_000)
    // read aloud at ~150 words a minute, with room left for the cursor and questions
    const spoken = STEPS.reduce((n, s) => n + words(s.text), 0) / 150
    expect(spoken).toBeLessThan(3)
  })

  test('the cast places every seed once, each a known perceptant type', () => {
    const rows = CAST.flatMap((p) => p.rows).sort((a, b) => a - b)
    expect(rows).toEqual(Array.from({ length: SEEDS }, (_, i) => i))
    const known = new Set<string>(USER_TYPES.map((t) => t.id))
    for (const p of CAST) expect(known.has(p.type)).toBe(true)
  })

  test('the plan is a Swiss one and the brief names someone', () => {
    expect(DEMO_PLAN.startsWith('swiss/swiss_')).toBe(true)
    expect(BRIEF.length).toBeGreaterThan(20)
  })

  test('the hospital ward (ADR 0131): a hundred people of every type and pose, right after the brief', () => {
    expect(HOSPITAL_PLAN).toBe('synthetic/hospital_ward')
    const { people } = readBrief(HOSPITAL_BRIEF)
    expect(people).toHaveLength(100)
    expect(people.length).toBeLessThanOrEqual(MAX_PEOPLE)
    expect(new Set(people.map((p) => p.type))).toEqual(new Set(USER_TYPES.map((t) => t.id)))
    expect(new Set(people.map((p) => p.pose))).toEqual(new Set(['stand', 'walk', 'reach', 'read', 'crouch', 'talk']))
    const ids = STEPS.map((s) => s.id)
    expect(ids.slice(ids.indexOf('brief'), ids.indexOf('adjust') + 1)).toEqual(['brief', 'hospital', 'adjust'])
    // typed in under ~8 s
    expect(typingDelays(HOSPITAL_BRIEF).reduce((a, b) => a + b, 0)).toBeLessThan(8000)
  })
})

describe('the cursor', () => {
  test('ease runs 0 to 1, half way at the middle', () => {
    expect(ease(0)).toBe(0)
    expect(ease(1)).toBe(1)
    expect(ease(0.5)).toBeCloseTo(0.5)
    expect(ease(0.25)).toBeLessThan(0.25)
  })

  test('travel time grows with distance within bounds', () => {
    expect(travelMs(0)).toBe(260)
    expect(travelMs(400)).toBeGreaterThan(travelMs(100))
    expect(travelMs(5000)).toBe(900)
  })

  test('typing is quick, the same on every replay, and pauses after punctuation', () => {
    const text = 'Two parents, a child.'
    const d = typingDelays(text)
    expect(d).toEqual(typingDelays(text))
    expect(d).toHaveLength(text.length)
    expect(Math.min(...d)).toBeGreaterThan(0)
    expect(d[text.indexOf(',') + 1]).toBeGreaterThan(70)
    // the demo's brief types in under ~5 s
    expect(typingDelays(BRIEF).reduce((a, b) => a + b, 0)).toBeLessThan(5000)
  })

  test('a range thumb sits at its value along the track', () => {
    expect(thumbX(100, 214, 0, 1, 0)).toBe(107)
    expect(thumbX(100, 214, 0, 1, 1)).toBe(307)
    expect(thumbX(100, 214, 0, 1, 0.5)).toBe(207)
  })
})

describe('a step left before it is done (ADR 0121)', () => {
  const ctxFor = async (signal: AbortSignal, hurry: AbortSignal) => {
    const { makeCtx } = await import('../src/demo/engine')
    const g = globalThis as unknown as { innerWidth: number; innerHeight: number }
    g.innerWidth ??= 1200
    g.innerHeight ??= 800
    const el = () => ({ style: {}, textContent: '', classList: { add() {}, remove() {} } }) as unknown as HTMLElement
    return makeCtx({ cursor: el(), caption: el(), ring: el() }, signal, () => ({}) as never, hurry)
  }

  test('pauses take no time once the step hurries, and one under way ends then', async () => {
    const hurry = new AbortController()
    const c = await ctxFor(new AbortController().signal, hurry.signal)
    const t0 = Date.now()
    const long = c.pause(10_000)
    setTimeout(() => hurry.abort(), 20)
    await long
    await c.pause(10_000)
    expect(Date.now() - t0).toBeLessThan(1000)
  })

  test('Close still stops a step where it is', async () => {
    const { Aborted } = await import('../src/demo/engine')
    const close = new AbortController()
    const c = await ctxFor(close.signal, new AbortController().signal)
    const p = c.pause(10_000)
    close.abort()
    await expect(p).rejects.toBeInstanceOf(Aborted)
  })
})

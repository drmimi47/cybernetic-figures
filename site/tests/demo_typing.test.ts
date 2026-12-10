import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TYPE_CPS, TYPE_DELAY_S, TYPE_MAX_S, typedCount, typeSeconds } from '../src/demo/typing'

const app = readFileSync(new URL('../src/demo/DemoApp.tsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/sections/demo.css', import.meta.url), 'utf8')

describe('the demo brief, typed in (2026-12-09)', () => {
  it('types nothing during its beat, then evenly to the whole brief', () => {
    expect(typedCount(170, 0)).toBe(0)
    expect(typedCount(170, TYPE_DELAY_S)).toBe(0)
    const mid = typedCount(170, TYPE_DELAY_S + typeSeconds(170) / 2)
    expect(mid).toBeGreaterThan(70)
    expect(mid).toBeLessThan(100)
    expect(typedCount(170, TYPE_DELAY_S + typeSeconds(170))).toBe(170)
    expect(typedCount(170, 60)).toBe(170)
  })

  it('takes the opening’s pace, never longer than its cap', () => {
    expect(typeSeconds(34)).toBeCloseTo(34 / TYPE_CPS)
    expect(typeSeconds(1000)).toBe(TYPE_MAX_S)
  })

  it('starts when the window is in view, ends on a click or Populate with the whole brief, and stands written with less motion', () => {
    expect(app).toMatch(/new IntersectionObserver/)
    expect(app).toMatch(/if \(reducedRef\.current\) setPrompt\(briefRef\.current\)/)
    expect(app).toMatch(/onFocus=\{endTyping\}/)
    expect(app).toMatch(/onPopulate\(briefRef\.current\)/)
    expect(css).toMatch(/\.ws-pill__caret \{/)
    expect(css).toMatch(/\.ws-pill__field\.is-typing \.ws-pill__box \{\s*color: transparent;/)
  })
})

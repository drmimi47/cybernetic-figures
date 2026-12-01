import { describe, expect, test } from 'vitest'
import { GRID_STEPS, gridRes } from '../src/gridRes'

describe('the grid a plan is computed on (ADR 0017, 0130)', () => {
  test('every Swiss plan stays on the 1" grid', () => {
    for (const area of [25, 147, 164]) expect(gridRes(area)).toBe(0.0254)
    expect(gridRes(undefined)).toBe(0.0254)
  })

  test('the demo hospital ward (2,700 m²) is computed on 4" cells', () => {
    expect(gridRes(2707)).toBe(0.1016)
  })

  test('a plan in between gets 2", and a huge one the coarsest step', () => {
    expect(gridRes(1000)).toBe(0.0508)
    expect(gridRes(1e6)).toBe(GRID_STEPS[GRID_STEPS.length - 1])
  })
})

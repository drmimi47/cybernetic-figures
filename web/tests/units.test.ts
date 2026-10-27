import { describe, expect, test } from 'vitest'
import { feetInches, fromIn, toIn } from '../src/units'

describe('feetInches', () => {
  test('the examples in its doc', () => {
    expect(feetInches(0.25)).toBe('9 7/8"')
    expect(feetInches(3.2)).toBe(`10'-6"`)
    expect(feetInches(1.525)).toBe(`5'-0"`)
  })

  test('under a foot: inches only', () => {
    expect(feetInches(0)).toBe('0"')
    expect(feetInches(fromIn(6))).toBe('6"')
  })

  test('fractions to the nearest 1/8", reduced', () => {
    expect(feetInches(fromIn(0.5))).toBe('1/2"')
    expect(feetInches(fromIn(2.25))).toBe('2 1/4"')
    expect(feetInches(fromIn(2.06))).toBe('2"') // under 1/16" rounds down
  })

  test('rounding up to a whole foot carries into the feet', () => {
    expect(feetInches(fromIn(11.99))).toBe(`1'-0"`)
  })

  test('negative lengths keep their sign', () => {
    expect(feetInches(-0.25)).toBe('-9 7/8"')
    expect(feetInches(-3.2)).toBe(`-10'-6"`)
  })
})

test('toIn and fromIn undo each other', () => {
  expect(toIn(0.0254)).toBeCloseTo(1)
  expect(fromIn(toIn(1.7))).toBeCloseTo(1.7)
})

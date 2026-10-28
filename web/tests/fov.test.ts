import { describe, expect, test } from 'vitest'
import { fieldColours, ZBUFFER_CLEAR, ZBUFFER_REACH, zbufferStops } from '../src/fov'

// the vision z-buffer as drawn (ADR 0091, 0110): full within arm's reach, clear a few steps out
describe('zbufferStops', () => {
  test('n + 1 stops from the eyes out to where it clears', () => {
    const { radius, stops } = zbufferStops(8)
    expect(radius).toBe(ZBUFFER_CLEAR)
    expect(stops).toHaveLength(9)
    expect(stops[0].offset).toBe(0)
    expect(stops[8].offset).toBe(1)
  })

  test("full within arm's reach, clear at the radius, never rising", () => {
    const { radius, stops } = zbufferStops()
    for (const s of stops) if (s.offset * radius <= ZBUFFER_REACH) expect(s.priority).toBe(1)
    expect(stops.at(-1)!.priority).toBe(0)
    for (let k = 1; k < stops.length; k++) expect(stops[k].priority).toBeLessThanOrEqual(stops[k - 1].priority)
  })

  test('falls faster than a straight line past reach', () => {
    const { radius, stops } = zbufferStops(40)
    const half = stops.find((s) => s.offset * radius >= (ZBUFFER_REACH + ZBUFFER_CLEAR) / 2)!
    expect(half.priority).toBeLessThan(0.2)
  })
})

test('fieldColours: one distinct colour per field', () => {
  const c = fieldColours(5, 0)
  expect(c).toHaveLength(5)
  expect(new Set(c).size).toBe(5)
})

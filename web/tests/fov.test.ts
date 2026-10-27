import { describe, expect, test } from 'vitest'
import { fieldColours, zbufferStops } from '../src/fov'

// the vision z-buffer (ADR 0091, backend vision.py `View.priority`)
describe('zbufferStops', () => {
  test('n + 1 stops from the eyes out to the farthest floor seen', () => {
    const { stops } = zbufferStops([2, 6], 1.5, 8)
    expect(stops).toHaveLength(9)
    expect(stops[0].offset).toBe(0)
    expect(stops[8].offset).toBe(1)
  })

  test('the radius is the floor distance to the farthest floor seen', () => {
    expect(zbufferStops([2, 5], 3).radius).toBeCloseTo(4) // 3-4-5
  })

  test('priority 1 at the nearest floor seen, 0 at the farthest, never rising', () => {
    const { stops } = zbufferStops([2, 6], 1.5)
    expect(stops[0].priority).toBe(1)
    expect(stops.at(-1)!.priority).toBeCloseTo(0)
    for (let k = 1; k < stops.length; k++) expect(stops[k].priority).toBeLessThanOrEqual(stops[k - 1].priority)
  })

  test('linear in the straight distance from the eyes', () => {
    // eyes on the floor and the nearest floor at them: priority falls straight from 1 to 0
    const { stops } = zbufferStops([0, 4], 0, 4)
    expect(stops.map((s) => s.priority)).toEqual([1, 0.75, 0.5, 0.25, 0])
  })

  test("the farthest floor seen nearer than the eyes' height: no radius", () => {
    expect(zbufferStops([1, 1.2], 1.5).radius).toBe(0)
  })
})

test('fieldColours: one distinct colour per field', () => {
  const c = fieldColours(5, 0)
  expect(c).toHaveLength(5)
  expect(new Set(c).size).toBe(5)
})

import { describe, expect, test } from 'vitest'
import { combineLayers, combineValues, stackOpacity } from '../src/colormap'

const NO_FILL = { cells: new Int32Array(), from: new Int32Array() }

// the rule Populate samples by (backend field/compose.py `combine`, ADR 0026, 0045)
describe('combineValues', () => {
  test('equal influence: the plain mean', () => {
    expect(combineValues([0.2, 0.8], [1, 1])).toBeCloseTo(0.5)
  })

  test('a mean weighted by influence', () => {
    expect(combineValues([0.2, 0.8], [1, 0.75])).toBeCloseTo((0.2 + 0.75 * 0.8) / 1.75)
  })

  test('only the ratio of influences matters', () => {
    expect(combineValues([0.3, 0.9, 0.1], [0.5, 0.5, 0.5])).toBeCloseTo(combineValues([0.3, 0.9, 0.1], [1, 1, 1]))
  })

  test('a layer at influence 0 has no say', () => {
    expect(combineValues([0.3, 0], [1, 0])).toBeCloseTo(0.3)
  })

  test('every influence 0: every spot alike (1)', () => {
    expect(combineValues([0.2, 0.4], [0, 0])).toBe(1)
  })
})

describe('combineLayers', () => {
  test('per cell, the inspector rule (combineValues)', () => {
    const a = [0.1, 0.5, 0.9]
    const b = [0.7, 0.2, 0.4]
    const influence = [1, 0.75]
    const { values } = combineLayers([a, b], influence, [1, 1, 1], NO_FILL)
    values.forEach((v, k) => expect(v).toBeCloseTo(combineValues([a[k], b[k]], influence)))
  })

  test('a wall cell takes its nearest floor cell value and is painted', () => {
    const { values, region } = combineLayers([[0.2, 0.4, 0]], [1], [1, 1, 0], {
      cells: Int32Array.of(2),
      from: Int32Array.of(0),
    })
    expect(values[2]).toBeCloseTo(0.2)
    expect([...region]).toEqual([1, 1, 1])
  })
})

test('stackOpacity: sheets of opacity w each, 1 - prod(1 - w)', () => {
  expect(stackOpacity([])).toBe(0)
  expect(stackOpacity([1])).toBe(1)
  expect(stackOpacity([0.5, 0.5])).toBeCloseTo(0.75)
})

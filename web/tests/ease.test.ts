import { describe, expect, test } from 'vitest'
import { ease, viewBetween, viewDistance } from '../src/ease'

const zoomedIn = [4, 3, 2, 1] as const // a 2 x 1 m view, centre (5, 3.5)
const fitted = [0, 0, 16, 8] as const // the fit: 16 x 8 m, centre (8, 4)

describe('viewBetween', () => {
  test('starts on the first view and lands on the second', () => {
    expect(viewBetween(zoomedIn, fitted, 0)).toEqual([...zoomedIn])
    viewBetween(zoomedIn, fitted, 1).forEach((v, i) => expect(v).toBeCloseTo(fitted[i]))
  })

  test('the scale changes geometrically: half way is the geometric mean, not the average', () => {
    const [, , w, h] = viewBetween(zoomedIn, fitted, 0.5)
    expect(w).toBeCloseTo(Math.sqrt(2 * 16)) // not 9
    expect(h).toBeCloseTo(Math.sqrt(1 * 8))
  })

  test('the centre moves in a straight line, eased', () => {
    const [x, y, w, h] = viewBetween(zoomedIn, fitted, 0.25)
    const e = ease(0.25)
    expect(x + w / 2).toBeCloseTo(5 + 3 * e)
    expect(y + h / 2).toBeCloseTo(3.5 + 0.5 * e)
  })

  test('keeps the aspect when both views share it', () => {
    for (const t of [0.1, 0.4, 0.8]) {
      const [, , w, h] = viewBetween(zoomedIn, fitted, t)
      expect(w / h).toBeCloseTo(2)
    }
  })
})

describe('viewDistance', () => {
  test('zero for the same view, relative to the target size otherwise', () => {
    expect(viewDistance(fitted, fitted)).toBe(0)
    expect(viewDistance([1.6, 0, 16, 8], fitted)).toBeCloseTo(0.1) // panned by a tenth of the plan
    expect(viewDistance(zoomedIn, fitted)).toBeCloseTo(14 / 16)
  })
})

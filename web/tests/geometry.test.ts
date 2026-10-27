import { describe, expect, test } from 'vitest'
import type { Geometry, Grid } from '../src/api'
import {
  area,
  bounded,
  contains,
  distanceTo,
  fitBox,
  fitInto,
  labelPoint,
  pathD,
  perimeterVertices,
  viewPoint,
  wrapAngle,
  zoomed,
  type ViewBox,
} from '../src/geometry'

const rect = (x0: number, y0: number, x1: number, y1: number) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
  [x0, y0],
]
const square: Geometry = { type: 'Polygon', coordinates: [rect(0, 0, 4, 4)] }
// a 4 x 4 m square with a 2 x 2 m hole in the middle
const ring: Geometry = { type: 'Polygon', coordinates: [rect(0, 0, 4, 4), rect(1, 1, 3, 3)] }

describe('polygons', () => {
  test('contains: inside, outside, and in a hole', () => {
    expect(contains(ring, 0.5, 0.5)).toBe(true)
    expect(contains(ring, 5, 5)).toBe(false)
    expect(contains(ring, 2, 2)).toBe(false)
  })

  test('area: holes subtracted', () => {
    expect(area(square)).toBeCloseTo(16)
    expect(area(ring)).toBeCloseTo(12)
    expect(area({ type: 'MultiPolygon', coordinates: [[rect(0, 0, 1, 1)], [rect(5, 5, 7, 6)]] })).toBeCloseTo(3)
  })

  test('distanceTo: 0 inside, else to the nearest edge (a hole is outside)', () => {
    expect(distanceTo(ring, 0.5, 0.5)).toBe(0)
    expect(distanceTo(ring, 6, 2)).toBeCloseTo(2)
    expect(distanceTo(ring, 7, 8)).toBeCloseTo(5) // to the corner (4, 4)
    expect(distanceTo(ring, 2, 2)).toBeCloseTo(1)
  })

  test('labelPoint: the centroid', () => {
    const [x, y] = labelPoint({ type: 'Polygon', coordinates: [rect(2, 1, 6, 3)] })
    expect(x).toBeCloseTo(4)
    expect(y).toBeCloseTo(2)
  })

  test('pathD: y negated for SVG', () => {
    expect(pathD({ type: 'Polygon', coordinates: [rect(0, 0, 2, 1)] })).toBe(
      'M0.000,0.000L2.000,0.000L2.000,-1.000L0.000,-1.000L0.000,0.000Z',
    )
  })

  test('perimeterVertices: corners inside the other polygon dropped', () => {
    // two overlapping squares: each has one corner inside the other
    const a: Geometry = { type: 'Polygon', coordinates: [rect(0, 0, 2, 2)] }
    const b: Geometry = { type: 'Polygon', coordinates: [rect(1, 1, 3, 3)] }
    const key = ([x, y]: [number, number]) => `${x},${y}`
    expect(perimeterVertices([a, b]).map(key).sort()).toEqual(['0,0', '0,2', '1,3', '2,0', '3,1', '3,3'])
  })
})

test('wrapAngle: within -π..π', () => {
  expect(wrapAngle(2 * Math.PI + 0.5)).toBeCloseTo(0.5)
  expect(wrapAngle((-3 * Math.PI) / 2)).toBeCloseTo(Math.PI / 2)
  expect(wrapAngle(-0.25)).toBeCloseTo(-0.25)
})

describe('the view', () => {
  const grid: Grid = { x0: 0, y0: 0, res: 0.5, nx: 10, ny: 4 } // 5 x 2 m

  test('fitBox: the grid, y negated, padded', () => {
    const [x, y, w, h] = fitBox(grid)
    expect(x).toBeCloseTo(-0.3)
    expect(y).toBeCloseTo(-2.3)
    expect(w).toBeCloseTo(5.6)
    expect(h).toBeCloseTo(2.6)
  })

  test('fitInto: the screen aspect, with the padded plan inside', () => {
    const [x, y, w, h] = fitInto(grid, 1200, 800, { l: 300, r: 0, t: 60, b: 0 })
    expect(w / h).toBeCloseTo(1200 / 800)
    const [bx, by, bw, bh] = fitBox(grid)
    expect(x).toBeLessThanOrEqual(bx)
    expect(y).toBeLessThanOrEqual(by)
    expect(x + w).toBeGreaterThanOrEqual(bx + bw)
    expect(y + h).toBeGreaterThanOrEqual(by + bh)
  })

  test('viewPoint: the screen centre is the view centre', () => {
    expect(viewPoint([0, 0, 10, 10], 100, 100, 50, 50)).toEqual({ x: 5, y: 5 })
    expect(viewPoint([0, 0, 10, 10], 100, 100, 0, 0)).toEqual({ x: 0, y: 0 })
  })

  const plan: ViewBox = [0, 0, 10, 10]

  test('zoomed: the point under the cursor stays put', () => {
    const [x, y, w, h] = zoomed([0, 0, 10, 10], 0.5, 4, 6, plan)
    // (4, 6) was 40% across and 60% down; it still is
    expect((4 - x) / w).toBeCloseTo(0.4)
    expect((6 - y) / h).toBeCloseTo(0.6)
  })

  test('zoomed: stops at the zoom limits', () => {
    const inner = zoomed([0, 0, 10, 10], 1e-6, 5, 5, plan)
    expect(inner[2]).toBeGreaterThan(0)
    expect(zoomed(inner, 0.5, 5, 5, plan)).toEqual(inner) // no further in
    const outer = zoomed([0, 0, 10, 10], 1e6, 5, 5, plan)
    expect(outer[2]).toBeLessThan(1e6)
    expect(zoomed(outer, 2, 5, 5, plan)).toEqual(outer) // no further out
  })

  test('bounded: a view far off the plan is pulled back, one over it left alone', () => {
    const [x, y, w, h] = bounded([100, 100, 2, 2], plan)
    expect(x + w / 2).toBeLessThan(12)
    expect(y + h / 2).toBeLessThan(12)
    expect(bounded([3, 3, 2, 2], plan)).toEqual([3, 3, 2, 2])
  })
})

import { expect, test } from 'vitest'
import type { Geometry } from '../src/api'
import { wallSnapper } from '../src/measure'

const wall = (x0: number, y0: number, x1: number, y1: number): Geometry => ({
  type: 'Polygon',
  coordinates: [
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
      [x0, y0],
    ],
  ],
})
// a 4 m wall, 20 cm thick, drawn as two walls meeting at x = 2
const walls = [wall(0, 0, 2, 0.2), wall(2, 0, 4, 0.2)]
const PX_PER_M = 200 // a corner within 8 cm, an edge within 5 cm

test('a corner near the pointer wins over an edge', () => {
  expect(wallSnapper(walls).snap(0.03, 0.02, PX_PER_M)).toEqual({ x: 0, y: 0, kind: 'corner' })
})

test('else the nearest point on an outline edge', () => {
  const s = wallSnapper(walls).snap(1, 0.24, PX_PER_M)
  expect(s.kind).toBe('edge')
  expect(s.x).toBeCloseTo(1)
  expect(s.y).toBeCloseTo(0.2)
})

test('the seam between two walls is not an edge to snap to', () => {
  expect(wallSnapper(walls).snap(2.03, 0.1, PX_PER_M)).toEqual({ x: 2.03, y: 0.1, kind: 'free' })
})

test('far from every wall: the pointer itself', () => {
  expect(wallSnapper(walls).snap(2, 1, PX_PER_M)).toEqual({ x: 2, y: 1, kind: 'free' })
})

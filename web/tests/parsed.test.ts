import { expect, test } from 'vitest'
import type { Geometry } from '../src/api'
import { isSilent, markOrder, type ElementKind, type PlanElement } from '../src/parsed'

const square: Geometry = {
  type: 'Polygon',
  coordinates: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 0],
    ],
  ],
}
const element = (kind: ElementKind, geometry: Geometry[] = [square]): PlanElement => ({
  key: `${kind}:1`,
  kind,
  id: '1',
  title: kind,
  rows: [],
  geometry,
  box: false,
})

test('an element with no geometry is silent: nothing shows on the drawing', () => {
  expect(isSilent(element('source', []))).toBe(true)
  expect(isSilent(element('issue', []))).toBe(true)
  expect(isSilent(element('issue'))).toBe(false) // a warning naming a door highlights it
  expect(isSilent(element('room'))).toBe(false)
})

test('highlights are drawn floor first, thin openings on top', () => {
  const order = (['door', 'room', 'walkable', 'walls', 'window'] as const).map((k) => element(k))
  order.sort((a, b) => markOrder(a) - markOrder(b))
  expect(order.map((e) => e.kind)).toEqual(['walkable', 'room', 'walls', 'window', 'door'])
})

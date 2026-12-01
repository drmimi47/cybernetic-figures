import { describe, expect, test } from 'vitest'
import { fitRegion } from '../src/geometry'
import { atLeast, walkRequest, type SightCheck } from '../src/sense/walk'
import { NURSE_CORNER, OPEN_PLAN, SIGHT_GOALS, SIGHT_PEOPLE, sightCheck } from '../src/demo/script'

describe('the nurse station example (ADR 0151, 0152)', () => {
  test('the stages show in order: the nurse sees, the routes, the walk', () => {
    expect(atLeast('walk', 'routes')).toBe(true)
    expect(atLeast('routes', 'walk')).toBe(false)
    expect(atLeast('routes', 'watch')).toBe(true)
    expect(atLeast('watch', 'routes')).toBe(false)
  })

  test('the request: the walker, the others in focus but the watcher, numbers to the millimetre', () => {
    const check: SightCheck = { ...sightCheck([2, 0, 1], 'routes') }
    const at = (x: number, y: number) => ({ x, y, heading: 0, value: 0 })
    const req = walkRequest('p', 0.1, check, [at(1.00049, 2), at(3, 4), at(5.12345, 6)], [0.2, 0.3, 0.25])!
    expect(req.walker).toEqual({ x: 5.123, y: 6, r: 0.25 })
    // seed 0 is the watcher: moving it asks for no new routes
    expect(req.others).toEqual([{ x: 3, y: 4, r: 0.3 }])
    expect(req.goals).toEqual(SIGHT_GOALS)
    const moved = walkRequest('p', 0.1, check, [at(9, 9), at(3, 4), at(5.12345, 6)], [0.2, 0.3, 0.25])
    expect(moved).toEqual(req)
    // no walker placed: no request
    expect(walkRequest('p', 0.1, check, [at(0, 0)], [0.2])).toBeNull()
  })

  test("the demo's scene: a patient, the nurse, a visitor; the revision the nurse moves in", () => {
    expect(SIGHT_PEOPLE).toHaveLength(3)
    const c = sightCheck([7, 8, 9], 'watch')
    expect([c.walker, c.watcher, c.focus]).toEqual([7, 8, [7, 8, 9]])
    expect(c.walked).toBeLessThan(SIGHT_GOALS.length)
    expect(OPEN_PLAN).toBe('synthetic/hospital_ward_open')
    // the L's inside corner: west of where the nurse stood, in Nurse station B (x 40.4-48, y 15-21.6)
    expect(NURSE_CORNER.x).toBeLessThan(SIGHT_PEOPLE[1].x)
    expect(NURSE_CORNER.x).toBeGreaterThan(40.4)
    expect(NURSE_CORNER.y).toBeGreaterThan(15)
    expect(NURSE_CORNER.y).toBeLessThan(21.6)
  })

  test('fitRegion: the box inside the screen, its aspect kept', () => {
    const [x, y, w, h] = fitRegion([32, 5, 52, 28], 1200, 800, { l: 300, r: 0, t: 60, b: 0 })
    expect(w / h).toBeCloseTo(1200 / 800)
    // the view is in SVG space (y flipped): the box spans x 32-52 and y -28 to -5
    expect(x).toBeLessThanOrEqual(32)
    expect(y).toBeLessThanOrEqual(-28)
    expect(x + w).toBeGreaterThanOrEqual(52)
    expect(y + h).toBeGreaterThanOrEqual(-5)
  })
})

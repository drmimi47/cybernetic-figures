import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { samePolygon, type Clinic, type Polygon } from '../src/data'
import { inAny, wallInfill, type Rect } from '../src/story/poche'

const clinic = JSON.parse(readFileSync(new URL('../public/data/clinic.json', import.meta.url), 'utf8')) as Clinic

const box = (x0: number, y0: number, x1: number, y1: number): Polygon => [
  [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
    [x0, y0],
  ],
]
const area = (rs: Rect[]) => rs.reduce((s, [x0, y0, x1, y1]) => s + (x1 - x0) * (y1 - y0), 0)
const covers = (rs: Rect[], x: number, y: number) => rs.some(([x0, y0, x1, y1]) => x > x0 && x < x1 && y > y0 && y < y1)

describe('poché: the voids inside the walls, filled', () => {
  // a double wall 4 m long: two 0.1 m leaves round a 0.1 m cavity, closed at both ends
  const double = [box(0, 0, 4, 0.1), box(0, 0.2, 4, 0.3), box(0, 0.1, 0.1, 0.2), box(3.9, 0.1, 4, 0.2)]

  it('fills the cavity a wall closes round, and only it', () => {
    const { kept, removed } = wallInfill(double, [])
    expect(area(kept)).toBeCloseTo(3.8 * 0.1, 9)
    expect(removed).toEqual([])
    expect(covers(kept, 2, 0.15)).toBe(true)
    expect(covers(kept, 2, 0.05)).toBe(false) // the leaf itself is drawn already
  })

  it('leaves a cavity open at one end, and so a doorway, alone', () => {
    const open = double.slice(0, 3)
    expect(wallInfill(open, []).kept).toEqual([])
  })

  it('leaves a room alone: too wide, or claimed by one', () => {
    // a 2 x 2 m room closed by walls on every side, with no room record
    const ring = [box(0, 0, 2.2, 0.1), box(0, 2.1, 2.2, 2.2), box(0, 0.1, 0.1, 2.1), box(2.1, 0.1, 2.2, 2.1)]
    expect(wallInfill(ring, []).kept).toEqual([])
    // a thin void a room claims (a closet)
    expect(wallInfill(double, [box(0.1, 0.1, 3.9, 0.2)]).kept).toEqual([])
  })

  it('puts the part a revision opens with the wall it removes', () => {
    // the floor the revision opens: x 1 to 3, through the wall
    const { kept, removed } = wallInfill(double, [], [box(1, -0.5, 3, 0.8)])
    expect(area(kept)).toBeCloseTo(1.8 * 0.1, 9)
    expect(area(removed)).toBeCloseTo(2 * 0.1, 9)
    expect(covers(removed, 2, 0.15)).toBe(true)
    expect(covers(kept, 0.5, 0.15) && covers(kept, 3.5, 0.15)).toBe(true)
  })

  it('follows a wall that is not square to the axes', () => {
    // two leaves 0.1 m apart, the upper one skewed 0.2 m over 4 m, closed at both ends
    const skew: Polygon = [
      [
        [0, 0.2],
        [4, 0.4],
        [4, 0.5],
        [0, 0.3],
        [0, 0.2],
      ],
    ]
    const walls = [box(0, 0, 4, 0.1), skew, box(0, 0.1, 0.1, 0.25), box(3.9, 0.1, 4, 0.45)]
    const { kept } = wallInfill(walls, [])
    // the void between them: a trapezoid 3.8 m long, from 0.105 m (x = 0.1) to 0.295 m (x = 3.9) high
    const want = 3.8 * ((0.105 + 0.295) / 2)
    expect(Math.abs(area(kept) - want)).toBeLessThan(0.01)
    // along the skewed leaf, the fill keeps within a couple of cm of it: not short of it, and not past it
    for (const x of [0.3, 0.9, 1.55, 2.2, 2.85, 3.5]) {
      const edge = 0.2 + 0.05 * x
      expect(covers(kept, x, edge - 0.02)).toBe(true)
      expect(covers(kept, x, edge + 0.02)).toBe(false)
    }
  })
})

describe('poché in the clinic', () => {
  const plan = clinic.plan
  const rooms = plan.spaces.map((s) => s.poly)
  const inRoom = inAny(rooms)
  const opened = clinic.revised.spaces.filter((s) => !plan.spaces.some((p) => samePolygon(p.poly, s.poly)))
  const fill = wallInfill(
    plan.walls,
    rooms,
    opened.map((s) => s.poly),
  )

  it('opens only Reception, where the revision takes its wall out', () => {
    expect(opened.map((s) => s.name)).toEqual(['RECEPTION'])
  })
  const all = [...fill.kept, ...fill.removed]

  it('fills the cavities of its double walls, and nothing of a room, a door or a window', () => {
    // 100 cavities, 38.65 m2 together (shapely, on the same pieces)
    expect(area(all)).toBeGreaterThan(38.5)
    expect(area(all)).toBeLessThan(38.9)
    const doors = inAny(plan.doors.map((d) => d.poly))
    const windows = inAny(plan.windows.map((w) => w.poly))
    for (const [x0, y0, x1, y1] of all) {
      const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2]
      expect(inRoom(x, y) || doors(x, y) || windows(x, y)).toBe(false)
    }
  })

  it('fills the wall between Reception and Central Waiting, and sinks its middle with the wall the revision takes out', () => {
    // the cavity between the wall's two leaves, in the opening the revision makes
    expect(covers(fill.removed, -12.9, 28.38)).toBe(true)
    expect(covers(fill.kept, -12.9, 28.38)).toBe(false)
    // the hollow jamb at its west end stays, filled
    expect(covers(fill.kept, -14.99, 28.8)).toBe(true)
    // the opening itself, and Central Waiting beyond it, stay floor
    expect(covers(all, -12.9, 28.0)).toBe(false)
    expect(covers(all, -12.9, 28.8)).toBe(false)
  })
})

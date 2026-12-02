/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { pointInMulti, pointInPolygon, type Clinic, type Polygon } from '../src/data'
import { buildCast, WalkerSim } from '../src/story/cast'
import { CHAPTERS, OPEN, hourOf, stateAt, type StoryState } from '../src/story/script'
import { POSES } from '../src/three/poses'
import type { BodyType } from '../src/three/body'

/** The clinic the site draws, as exported from v1 (scripts/export_clinic.py). */
const clinic = JSON.parse(readFileSync(new URL('../public/data/clinic.json', import.meta.url), 'utf8')) as Clinic

/** The scroll from the first chapter to the last, in steps of 1/200 of a chapter; the opening, in 1/400ths. */
const STEP = 0.005
const scroll = Array.from({ length: Math.round(CHAPTERS.length / STEP) }, (_, i) => i * STEP)
const opening = Array.from({ length: 401 }, (_, i) => i / 400)

describe('the story script', () => {
  it('gives finite values, with every share between 0 and 1', () => {
    for (const s of [...scroll.map((p) => stateAt(p)), ...opening.map((k) => stateAt(0, k))]) {
      for (const [k, v] of Object.entries(s) as [keyof StoryState, unknown][]) {
        if (k === 'cam') {
          for (const c of Object.values(v as object)) expect(Number.isFinite(c)).toBe(true)
          continue
        }
        expect(Number.isFinite(v)).toBe(true)
        if (k === 'wallH' || k === 'day') continue
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1)
      }
    }
  })

  it('moves the camera smoothly through the scroll and through the opening, never jumping between shots', () => {
    const steps = (states: StoryState[]) => {
      for (let i = 1; i < states.length; i++) {
        const a = states[i - 1].cam
        const b = states[i].cam
        expect(Math.abs(b.dist - a.dist)).toBeLessThan(5)
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(1)
        expect(Math.abs(b.az - a.az)).toBeLessThan(1.5)
        expect(Math.abs(b.el - a.el)).toBeLessThan(1.5)
      }
    }
    steps(scroll.map((p) => stateAt(p)))
    steps(opening.map((k) => stateAt(0, k)))
  })

  it('opens on a plain drawing, seen straight down with north up, and no one in it', () => {
    const s = stateAt(0, 0)
    expect(s.cam.el).toBe(90)
    expect(s.cam.az).toBe(0)
    expect(s.wallH).toBeLessThan(0.05)
    expect(s.rooms).toBe(0)
    for (const k of ['placed', 'walkers', 'beds', 'example'] as const) expect(s[k]).toBe(0)
  })

  it('fills the drawing in a wave, popping up, while the camera pulls up to the whole floor', () => {
    const mid = stateAt(0, (OPEN.wave[0] + OPEN.wave[1]) / 2)
    expect(mid.placed).toBeGreaterThan(0)
    expect(mid.placed).toBeLessThan(1)
    expect(mid.radial).toBe(1)
    expect(mid.pop).toBe(1)
    const start = stateAt(0, 0)
    const end = stateAt(0, 1)
    expect(end.cam.dist).toBeGreaterThan(start.cam.dist * 4)
    for (const k of ['placed', 'walkers', 'beds', 'example'] as const) expect(end[k]).toBe(1)
    expect(end.marks).toBe(1)
    expect(end.pop).toBe(0)
    expect(end.cam.el).toBe(90)
  })

  it('tilts the drawing up to show the bodies, porcelain first and then their skeletons', () => {
    const tilted = stateAt(1.12)
    expect(tilted.wallH).toBeGreaterThan(1)
    expect(tilted.cam.el).toBeLessThan(45)
    expect(tilted.cam.dist).toBeLessThan(40)
    expect(tilted.marks).toBe(0)
    expect(tilted.xray).toBe(0)
    expect(tilted.placed).toBe(1)
    expect(stateAt(1.5).xray).toBe(1)
  })

  it('runs the day only around Animate, forward, from 06:00 to midnight', () => {
    let last = -1
    for (const p of scroll) {
      const { day } = stateAt(p)
      if (day < 0) continue
      expect(p >= 5 && p < 6.2).toBe(true)
      expect(day).toBeGreaterThanOrEqual(last)
      last = day
    }
    expect(stateAt(5.5).day).toBeGreaterThan(0)
    expect(stateAt(5.5).day).toBeLessThan(1)
    expect(hourOf(0)).toBe(6)
    expect(hourOf(1)).toBe(24)
  })

  it('leaves only the example on stage from the question through Revise, and everyone for the day', () => {
    for (const p of [2.5, 3.5, 4.5]) {
      expect(stateAt(p).others).toBe(0)
      expect(stateAt(p).example).toBe(1)
    }
    for (const p of [3.7, 4.5]) expect(stateAt(p).fov).toBe(1)
    for (const p of [0.5, 1.5, 5.5, 9.95]) expect(stateAt(p).others).toBe(1)
  })

  it('draws the access graph in Read and the circulation in Populate, and nowhere else', () => {
    for (const p of scroll) {
      const s = stateAt(p)
      if (p < 8.15 || p > 9.1) expect(s.graphOn).toBe(0)
      if (p < 9.0 || p > 9.7) expect(s.flows).toBe(0)
    }
    expect(stateAt(8.5).graphOn).toBe(1)
    expect(stateAt(9.3).flows).toBe(1)
    // while the graph is shown whole, the plan is a drawing: walls down, seen straight down, north up
    for (const p of scroll) {
      const s = stateAt(p)
      if (s.graphOn < 1) continue
      expect(s.wallH).toBeLessThan(0.05)
      expect(s.cam.el).toBe(90)
      expect(s.cam.az).toBe(0)
    }
  })

  it('ends on the clinic placed again, and keeps the copy at the top of a narrow screen for the title only', () => {
    const end = stateAt(CHAPTERS.length - 0.001)
    for (const k of ['placed', 'beds', 'example', 'field'] as const) expect(end[k]).toBe(1)
    expect(end.pop).toBe(0)
    expect(stateAt(0).top).toBe(1)
    for (const p of [1.5, 4.5, 9.5]) expect(stateAt(p).top).toBe(0)
  })

  it('names each chapter once', () => {
    const ids = CHAPTERS.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('the data', () => {
  it('reads the whole floor as one graph from the main entrance', () => {
    const g = clinic.graph
    expect(g.nodes).toHaveLength(clinic.plan.spaces.length)
    expect(g.entrances.filter((e) => e.main)).toHaveLength(1)
    const reached = g.nodes.filter((n) => n.depth >= 1).length
    expect(reached / g.nodes.length).toBeGreaterThan(0.9)
    expect(g.max_depth).toBeGreaterThan(2)
    for (const lk of g.links) {
      expect(lk.a).toBeLessThan(g.nodes.length)
      expect(lk.b).toBeLessThan(g.nodes.length)
    }
  })

  it('has the trips v1 drew, on the floor', () => {
    expect(clinic.trips.length).toBeGreaterThan(300)
    for (const t of clinic.trips) {
      expect(t.length).toBeGreaterThan(1)
      for (const [x, y] of t) {
        expect(x).toBeGreaterThan(clinic.plan.bounds[0] - 3)
        expect(x).toBeLessThan(clinic.plan.bounds[2] + 3)
        expect(y).toBeGreaterThan(clinic.plan.bounds[1] - 3)
        expect(y).toBeLessThan(clinic.plan.bounds[3] + 3)
      }
    }
  })

  it('opens the nurse example from none of the routes in view to some', () => {
    expect(clinic.example.routes_seen.counter).toBeGreaterThan(clinic.example.routes_seen.desk + 0.2)
  })
})

// --- clearance: every body against the drawing and against one another

const R: Record<BodyType, number> = { adult: 0.2413, elderly: 0.2286, teen: 0.2413, child: 0.2, wheelchair: 0.381 }
/** m a body may come within the drawing past its radius (the plan's coordinates are rounded to a millimetre, and
 *  v1 finds its routes on a 0.1 m grid) */
const TOL = 0.012

type Seg = [number, number, number, number]
/** The drawing's edges in 1 m cells, for distances near a point: walls (the base plan's, with the wall the revision
 *  removes), the furniture of both drawings, and the floor's edge. */
function edgeIndex(polys: Polygon[]) {
  const cells = new Map<string, Seg[]>()
  const key = (i: number, j: number) => `${i},${j}`
  for (const p of polys) {
    for (const ring of p) {
      for (let k = 0; k < ring.length - 1; k++) {
        const s: Seg = [ring[k][0], ring[k][1], ring[k + 1][0], ring[k + 1][1]]
        const i0 = Math.floor(Math.min(s[0], s[2]))
        const i1 = Math.floor(Math.max(s[0], s[2]))
        const j0 = Math.floor(Math.min(s[1], s[3]))
        const j1 = Math.floor(Math.max(s[1], s[3]))
        for (let i = i0; i <= i1; i++)
          for (let j = j0; j <= j1; j++) {
            const c = cells.get(key(i, j)) ?? []
            c.push(s)
            cells.set(key(i, j), c)
          }
      }
    }
  }
  return (x: number, y: number, reach: number) => {
    let best = Infinity
    for (let i = Math.floor(x - reach); i <= Math.floor(x + reach); i++)
      for (let j = Math.floor(y - reach); j <= Math.floor(y + reach); j++)
        for (const [ax, ay, bx, by] of cells.get(key(i, j)) ?? []) {
          const dx = bx - ax
          const dy = by - ay
          const L = dx * dx + dy * dy
          const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0
          best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy))
        }
    return best
  }
}

const furniture = [...clinic.plan.furniture, ...clinic.change.furniture_added.map((poly) => ({ poly, category: 'reception' }))]
const walls = [...clinic.plan.walls]
const edges = edgeIndex([...walls, ...furniture.map((f) => f.poly), ...clinic.plan.walkable])
const inside = (x: number, y: number) =>
  pointInMulti(x, y, clinic.plan.walkable) &&
  !walls.some((w) => pointInPolygon(x, y, w)) &&
  !furniture.some((f) => pointInPolygon(x, y, f.poly))
/** m from (x, y) to the drawing: 0 inside a wall, a piece of furniture or off the floor */
const clear = (x: number, y: number) => (inside(x, y) ? edges(x, y, 1.2) : 0)
/** the same in the revised drawing: the wall out, the counter in its opening, the front desk gone */
const rv = clinic.revised
const edgesRevised = edgeIndex([...rv.walls, ...rv.furniture.map((f) => f.poly), ...rv.walkable])
const clearRevised = (x: number, y: number) =>
  pointInMulti(x, y, rv.walkable) && !rv.walls.some((w) => pointInPolygon(x, y, w)) && !rv.furniture.some((f) => pointInPolygon(x, y, f.poly))
    ? edgesRevised(x, y, 1.2)
    : 0

describe('the cast', () => {
  const cast = buildCast(clinic)

  it('places every body Populate placed, and is the same every time', () => {
    expect(cast.placed).toHaveLength(clinic.population.length)
    expect(JSON.stringify(buildCast(clinic).placed)).toBe(JSON.stringify(cast.placed))
  })

  it('gives each body a pose it can take', () => {
    for (const p of cast.placed) {
      expect(POSES).toHaveProperty(p.context)
      expect(p.type === 'wheelchair').toBe(p.context === 'wheel')
      if (p.context === 'cane') expect(p.type).toBe('elderly')
      if (p.type === 'child') expect(['desk', 'chart', 'phone', 'behind', 'sitRead', 'sit', 'lie']).not.toContain(p.context)
    }
    expect(new Set(cast.placed.map((p) => p.type)).size).toBe(5)
  })

  it('stands every standing body clear of walls, furniture and the floor edge', () => {
    const standing = [
      ...cast.placed.filter((p) => !['sit', 'sitRead', 'lie'].includes(p.context)),
      ...cast.clinicians,
      { x: cast.nurse.desk[0], y: cast.nurse.desk[1], type: 'adult' as BodyType },
      { x: cast.patient[0], y: cast.patient[1], type: 'elderly' as BodyType },
      { x: cast.visitor[0], y: cast.visitor[1], type: 'adult' as BodyType },
    ]
    const bad = standing.filter((p) => clear(p.x, p.y) < R[p.type] - TOL)
    expect(bad.map((p) => `${p.x},${p.y} ${p.type} clear ${clear(p.x, p.y).toFixed(3)}`)).toEqual([])
    // the nurse at the counter stands there only once the revision has taken the desk away
    expect(clearRevised(cast.nurse.counter[0], cast.nurse.counter[1])).toBeGreaterThan(R.adult - TOL)
  })

  it('seats the seated on benches and lays the lying on exam tables', () => {
    const benches = clinic.plan.furniture.filter((f) => f.category === 'bench')
    const tables = clinic.plan.furniture.filter((f) => f.category === 'bed')
    expect(cast.sitters.length).toBeGreaterThan(0)
    expect(cast.patients.length).toBeGreaterThan(0)
    const seated = [...cast.sitters, ...cast.placed.filter((p) => p.context === 'sit' || p.context === 'sitRead')]
    for (const s of seated) {
      expect(benches.some((b) => pointInPolygon(s.x, s.y, b.poly))).toBe(true)
      expect(['adult', 'elderly', 'teen']).toContain(s.type)
    }
    for (const p of [...cast.patients, ...cast.placed.filter((q) => q.context === 'lie')]) {
      expect(tables.some((t) => pointInPolygon(p.x, p.y, t.poly))).toBe(true)
    }
  })

  it('keeps every two bodies apart', () => {
    const bodies = [
      ...cast.placed.map((p) => ({ x: p.x, y: p.y, r: p.context === 'lie' ? 0.2 : ['sit', 'sitRead'].includes(p.context) ? 0.22 : R[p.type] })),
      ...cast.sitters.map((p) => ({ x: p.x, y: p.y, r: 0.22 })),
      ...cast.patients.map((p) => ({ x: p.x, y: p.y, r: 0.2 })),
      ...cast.clinicians.map((p) => ({ x: p.x, y: p.y, r: R.adult })),
      { x: cast.nurse.desk[0], y: cast.nurse.desk[1], r: R.adult },
      { x: cast.patient[0], y: cast.patient[1], r: R.elderly },
      { x: cast.visitor[0], y: cast.visitor[1], r: R.adult },
    ]
    const close: string[] = []
    for (let i = 0; i < bodies.length; i++)
      for (let k = i + 1; k < bodies.length; k++) {
        const a = bodies[i]
        const b = bodies[k]
        if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - 0.03) close.push(`${a.x},${a.y} / ${b.x},${b.y}`)
      }
    expect(close).toEqual([])
  })

  it('walks every walker on clear floor, at its pace, past everyone standing, and rarely near another', () => {
    expect(cast.walkers.length).toBeGreaterThan(12)
    const sim = new WalkerSim(cast.walkers)
    const on = cast.walkers.map(() => true)
    const fixed = [
      ...cast.placed.filter((p) => p.context !== 'lie').map((p) => ({ x: p.x, y: p.y, r: ['sit', 'sitRead'].includes(p.context) ? 0.22 : R[p.type] })),
      ...cast.sitters.map((p) => ({ x: p.x, y: p.y, r: 0.22 })),
      ...cast.clinicians.map((p) => ({ x: p.x, y: p.y, r: R.adult })),
      { x: cast.nurse.desk[0], y: cast.nurse.desk[1], r: R.adult },
      { x: cast.nurse.counter[0], y: cast.nurse.counter[1], r: R.adult },
      { x: cast.patient[0], y: cast.patient[1], r: R.elderly },
      { x: cast.visitor[0], y: cast.visitor[1], r: R.adult },
    ]
    const dt = 1 / 30
    const last = sim.at.map((a) => ({ x: a.x, y: a.y }))
    let near = 0
    let frames = 0
    const wall: string[] = []
    const through: string[] = []
    for (let f = 0; f < 30 * 240; f++) {
      sim.step(dt, on)
      sim.at.forEach((a, i) => {
        const w = cast.walkers[i]
        const r = R[w.type]
        expect(Math.hypot(a.x - last[i].x, a.y - last[i].y)).toBeLessThanOrEqual((w.speed + 0.45) * dt + 1e-6)
        last[i].x = a.x
        last[i].y = a.y
        if (f % 6) return
        if (clear(a.x, a.y) < r - TOL) wall.push(`${w.walk.name} at ${a.x.toFixed(2)},${a.y.toFixed(2)}`)
        for (const b of fixed) if (Math.hypot(a.x - b.x, a.y - b.y) < r + b.r - 0.03) through.push(`${w.walk.name} at ${b.x},${b.y}`)
      })
      if (f % 6) continue
      frames++
      for (let i = 0; i < sim.at.length; i++)
        for (let k = i + 1; k < sim.at.length; k++) {
          const a = sim.at[i]
          const b = sim.at[k]
          if (Math.hypot(a.x - b.x, a.y - b.y) < R[cast.walkers[i].type] + R[cast.walkers[k].type] - 0.05) near++
        }
    }
    expect([...new Set(wall)]).toEqual([])
    expect([...new Set(through)]).toEqual([])
    // two walkers overlapping: in under 1 sampled frame in 200
    expect(near / frames).toBeLessThan(0.005)
    // four minutes of walking at 30 frames a second: 3 to 8 s, depending on the machine
  }, 30_000)

  it('drops the generic cut-outs on clear floor', () => {
    expect(cast.cutouts.length).toBeGreaterThan(30)
    for (const c of cast.cutouts) expect(clear(c.x, c.y)).toBeGreaterThan(R.adult)
  })
})

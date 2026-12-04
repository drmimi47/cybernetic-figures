import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bbox, distToPolygon, OUTSIDE, pointInPolygon, withoutOutside, type Clinic } from '../src/data'
import { buildCast } from '../src/story/cast'

const raw = JSON.parse(readFileSync(new URL('../public/data/clinic.json', import.meta.url), 'utf8')) as Clinic
const c = withoutOutside(raw)
const yard = raw.plan.spaces.find((s) => s.name === 'MECH. YARD')!
const [, , , yardTop] = bbox(yard.poly)
const below = (poly: [number, number][][]) => bbox(poly)[3] < yardTop - 0.05

describe('the drawing without the space outside the building', () => {
  it('leaves the mechanical yard off, in the plan and the revised plan', () => {
    expect(OUTSIDE).toContain('MECH. YARD')
    for (const p of [c.plan, c.revised]) {
      expect(p.spaces.some((s) => s.name === 'MECH. YARD')).toBe(false)
      expect(p.spaces.length).toBe(raw.plan.spaces.length - 1)
    }
  })

  it('takes its walls and gates with it, and keeps the building wall it stands against', () => {
    for (const p of [c.plan, c.revised]) {
      expect(p.walls.some(below)).toBe(false)
      expect(p.doors.some((d) => below(d.poly))).toBe(false)
    }
    expect(raw.plan.walls.length - c.plan.walls.length).toBeLessThan(10)
    // the building's own wall along the yard's top edge stays
    const along = c.plan.walls.filter((w) => {
      const [x0, y0, x1, y1] = bbox(w)
      return y0 <= yardTop + 0.05 && y1 >= yardTop - 0.05 && x1 > -38 && x0 < -30
    })
    expect(along.length).toBeGreaterThan(0)
  })

  it('draws the slab in to the building', () => {
    expect(c.plan.bounds[1]).toBeGreaterThan(yardTop - 0.6)
    expect(c.plan.bounds[1]).toBeGreaterThan(raw.plan.bounds[1] + 8)
    expect([c.plan.bounds[0], c.plan.bounds[2], c.plan.bounds[3]]).toEqual([
      raw.plan.bounds[0],
      raw.plan.bounds[2],
      raw.plan.bounds[3],
    ])
  })

  it('keeps the access graph whole: one node a space, every link to a node there, the same rooms linked', () => {
    expect(c.graph.nodes.length).toBe(c.plan.spaces.length)
    c.graph.nodes.forEach((n, i) => expect(n.name).toBe(c.plan.spaces[i].name))
    const name = (g: Clinic['graph'], i: number) => (i < 0 ? 'outside' : g.nodes[i].name)
    const pairs = (g: Clinic['graph']) => g.links.map((l) => `${name(g, l.a)}|${name(g, l.b)}|${l.x.toFixed(2)}`)
    const kept = raw.graph.links.filter((l) => raw.graph.nodes[l.a].name !== 'MECH. YARD' && (l.b < 0 || raw.graph.nodes[l.b].name !== 'MECH. YARD'))
    expect(pairs(c.graph)).toEqual(pairs({ ...raw.graph, links: kept }))
    expect(c.graph.entrances.length).toBe(raw.graph.entrances.length - 2)
    expect(c.graph.entrances.some((e) => e.main)).toBe(true)
  })

  it("drops Path Activity's trips into it, and only those", () => {
    const into = (t: [number, number][]) => t.some(([x, y]) => pointInPolygon(x, y, yard.poly))
    expect(c.trips.some(into)).toBe(false)
    expect(c.trips.length).toBe(raw.trips.filter((t) => !into(t)).length)
    expect(raw.trips.length - c.trips.length).toBeLessThan(10)
  })

  it("leaves out the people Populate placed there, and casts everyone else as before", () => {
    const inYard = (p: { x: number; y: number }) => pointInPolygon(p.x, p.y, yard.poly)
    expect(raw.population.filter(inYard).length).toBeGreaterThan(0)
    expect(c.population.some(inYard)).toBe(false)
    expect(c.population.length).toBe(raw.population.filter((p) => !inYard(p)).length)
    // the export's staging is kept whole, so the cast's draws run as before; the cast leaves the yard's people out
    expect(c.cast).toBe(raw.cast)
    const before = buildCast(raw).placed.filter((p) => !inYard(p))
    const after = buildCast(c).placed
    expect(after.some(inYard)).toBe(false)
    expect(after.map((p) => [p.x, p.y, p.type, p.context])).toEqual(before.map((p) => [p.x, p.y, p.type, p.context]))
  })

  it('leaves no one outside the drawing, in any part of the cast', () => {
    const cast = buildCast(c)
    const inside = (x: number, y: number) => c.plan.spaces.some((s) => distToPolygon(x, y, s.poly) <= 0.3)
    const everyone: [number, number][] = [
      ...cast.placed.map((p): [number, number] => [p.x, p.y]),
      ...cast.sitters.map((p): [number, number] => [p.x, p.y]),
      ...cast.patients.map((p): [number, number] => [p.x, p.y]),
      ...cast.clinicians.map((p): [number, number] => [p.x, p.y]),
      ...cast.cutouts.map((p): [number, number] => [p.x, p.y]),
      ...cast.renders.map(([x, y]): [number, number] => [x, y]),
      ...c.cast.walkers.flatMap((w) => w.pts),
      [cast.nurse.desk[0], cast.nurse.desk[1]],
      cast.patient,
      cast.visitor,
    ]
    expect(everyone.filter(([x, y]) => !inside(x, y))).toEqual([])
  })
})

/** The data the site draws, exported once from v1 by scripts/export_clinic.py and scripts/export_v1_data.py
 *  (public/data/). Plan coordinates are metres with y up (north); polygons are rings of [x, y]. */

export type Pt = [number, number]
export type Ring = Pt[]
export type Polygon = Ring[]
export type MultiPolygon = Polygon[]

export interface Door {
  poly: Polygon
  swing: MultiPolygon
  width?: number
  exterior?: boolean
}
export interface Window {
  poly: Polygon
  sill: number
  head: number
}
export interface Space {
  id: string
  name: string
  type: string
  poly: Polygon
}
export interface Furniture {
  category: string
  name: string
  poly: Polygon
  height: number
}
export interface Plan {
  bounds: [number, number, number, number]
  walls: Polygon[]
  doors: Door[]
  windows: Window[]
  spaces: Space[]
  furniture: Furniture[]
  walkable: MultiPolygon
}
export interface Grid {
  x0: number
  y0: number
  res: number
  nx: number
  ny: number
}
export interface Placement {
  x: number
  y: number
  value: number
  heading?: number
}
export interface View {
  outline: MultiPolygon
  binocular: MultiPolygon
  gaze: [number, number, number]
}
export interface Route {
  name: string
  line: Pt[] | null
  length: number
}
export interface Walk {
  routes: Route[]
  walk: { samples: [number, number, number][]; s: number[] } | null
}
/** The plan as read, as an access graph: each space a node, each door a link (b = -1: to the outside), each
 *  space's depth in doors from the main entrance (-1: not reached through a door). A long space (a corridor, a hub)
 *  is drawn as its middle line (`spine`), its node on it. */
export interface Graph {
  nodes: { x: number; y: number; type: string; name: string; area: number; depth: number; spine: Pt[][] }[]
  /** (x, y): the door, or the middle of the open edge; pa, pb: where the link meets space a and space b (its node, or
   *  the nearest point of its middle line); open: the two spaces meet along an edge with no wall on it (no door) */
  links: { a: number; b: number; x: number; y: number; pa: Pt; pb: Pt | null; exterior: boolean; open: boolean }[]
  entrances: { x: number; y: number; main: boolean }[]
  max_depth: number
}

/** The site's staging of the population (scripts/export_clinic.py `stage`): positions are final, clear of walls,
 *  furniture and one another. */
export interface Staged {
  x: number
  y: number
  value: number
  /** stand: on the floor; sit: on a bench (bench = its furniture index); lie: on an exam table (table); counter:
   *  at a counter, facing it */
  kind: 'stand' | 'sit' | 'lie' | 'counter'
  h?: number
  /** m from its centre to the nearest wall, edge of the floor or furniture */
  clear?: number
  bench?: number
  table?: number
}
export interface StagedWalk {
  name: string
  /** body radius (m) the route was found for */
  r: number
  chair: boolean
  /** the route, every 0.4 m, and how far right (or left) of its way a walker may keep at each point (m) */
  pts: Pt[]
  right: number[]
  left: number[]
  length: number
}
export interface Clinic {
  credit: string
  plan: Plan
  revised: Plan
  change: {
    walls_removed: MultiPolygon
    walls_added: MultiPolygon
    furniture_removed: Polygon[]
    furniture_added: Polygon[]
  }
  graph: Graph
  field: Grid
  /** Path Activity's own trips (v1 /api/lines, ADR 0052) */
  trips: Pt[][]
  population: Placement[]
  example: {
    eye: number
    nurse: { desk: [number, number, number]; counter: [number, number, number] }
    patient: Pt
    visitor: Pt
    goals: { name: string; x: number; y: number }[]
    views: { desk: View; counter: View }
    walks: { desk: Walk; counter: Walk }
    /** share of the patient's routes (as drawn before the change) each view takes in */
    routes_seen: { desk: number; counter: number }
    routes_seen_revised: number
  }
  cast: {
    placed: Staged[]
    sitters: { x: number; y: number; h: number; bench: number }[]
    patients: { x: number; y: number; hx: number; hy: number; table: number; placed: boolean }[]
    clinicians: { x: number; y: number; h: number; table: number }[]
    walkers: StagedWalk[]
    cutouts: { x: number; y: number }[]
    /** the render chapter's floor spots: x, y, heading */
    renders: [number, number, number][]
  }
}
export interface Access {
  plan_id: string
  plan: Plan
  grid: Grid
  radius: { adult: number; wheelchair: number }
  reached: { adult: number; wheelchair: number }
}

const cache = new Map<string, Promise<unknown>>()

function json<T>(path: string): Promise<T> {
  if (!cache.has(path)) cache.set(path, fetch(path).then((r) => r.json()))
  return cache.get(path) as Promise<T>
}

let clinic: Promise<Clinic> | null = null
export const loadClinic = () => (clinic ??= json<Clinic>('/data/clinic.json').then(withoutOutside))

/** Spaces the clinic's model has outside the building, left off the site's drawing: the mechanical yard behind
 *  Receiving is an open yard (hairline screen walls, two gates), and drawn as floor it read as part of the building. */
export const OUTSIDE = ['MECH. YARD']
/** m: how near a wall, door or entrance must lie to an outside space, all of it, to go with it */
const OUTSIDE_NEAR = 0.1

/** The clinic without its outside spaces (OUTSIDE): each space, with the walls and doors that lie wholly in it or on
 *  its edge, its node in the access graph and its links (the links' ends renumbered), the entrances through it, and
 *  Path Activity's trips into it, the placements Populate made there, and the slab's bounds drawn in to what is left
 *  (the stage crops v1's layers to the plan). The cast is staged from the export as it is and leaves out whoever
 *  stands outside the rooms drawn (cast.ts), so everyone else is cast as before; the chapters count what is drawn.
 *  A drawing decision of the site's, not v1's reading. */
export function withoutOutside(c: Clinic): Clinic {
  const gone = new Set(c.plan.spaces.flatMap((s, i) => (OUTSIDE.includes(s.name) ? [i] : [])))
  if (!gone.size) return c
  const zones = [...gone].map((i) => c.plan.spaces[i].poly)
  const near = (x: number, y: number) => zones.some((z) => distToPolygon(x, y, z) <= OUTSIDE_NEAR)
  const outside = (poly: Polygon) => poly[0].every(([x, y]) => near(x, y))
  const keepPlan = (p: Plan): Plan => {
    const spaces = p.spaces.filter((s) => !OUTSIDE.includes(s.name))
    const walls = p.walls.filter((w) => !outside(w))
    const doors = p.doors.filter((d) => !outside(d.poly))
    return { ...p, spaces, walls, doors, bounds: boundsOf([...walls, ...spaces.map((s) => s.poly)]) }
  }
  const index = new Map<number, number>()
  const nodes = c.graph.nodes.filter((_, i) => {
    if (gone.has(i)) return false
    index.set(i, index.size)
    return true
  })
  const links = c.graph.links
    .filter((l) => !gone.has(l.a) && !gone.has(l.b))
    .map((l) => ({ ...l, a: index.get(l.a)!, b: l.b < 0 ? l.b : index.get(l.b)! }))
  const entrances = c.graph.entrances.filter((e) => !near(e.x, e.y))
  const trips = c.trips.filter((t) => !t.some(([x, y]) => zones.some((z) => pointInPolygon(x, y, z))))
  const population = c.population.filter((p) => !near(p.x, p.y))
  return {
    ...c,
    plan: keepPlan(c.plan),
    revised: keepPlan(c.revised),
    graph: { ...c.graph, nodes, links, entrances },
    trips,
    population,
  }
}

function boundsOf(polys: Polygon[]): [number, number, number, number] {
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const p of polys) {
    const [x0, y0, x1, y1] = bbox(p)
    b[0] = Math.min(b[0], x0)
    b[1] = Math.min(b[1], y0)
    b[2] = Math.max(b[2], x1)
    b[3] = Math.max(b[3], y1)
  }
  return b
}
export const loadAccess = () => json<Access>('/data/access.json')

/** Any polygon nesting as a multipolygon. */
export function multi(g: Polygon | MultiPolygon): MultiPolygon {
  // a door drawn without its swing has none
  if (!g.length) return []
  const depth = (v: unknown): number => (Array.isArray(v) ? 1 + depth(v[0]) : 0)
  return depth(g) === 4 ? (g as MultiPolygon) : [g as Polygon]
}

export function pointInRing(x: number, y: number, ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function pointInPolygon(x: number, y: number, poly: Polygon): boolean {
  if (!pointInRing(x, y, poly[0])) return false
  for (let h = 1; h < poly.length; h++) if (pointInRing(x, y, poly[h])) return false
  return true
}

export function pointInMulti(x: number, y: number, mp: MultiPolygon): boolean {
  return mp.some((p) => pointInPolygon(x, y, p))
}

/** The walls' main direction (rad), from their edges weighted by length, folded to a quarter turn: a plan turned by
 *  minus this lies square to the page. */
export function mainAngle(walls: Polygon[]): number {
  let sx = 0
  let sy = 0
  for (const wall of walls)
    for (const ring of wall)
      for (let i = 1; i < ring.length; i++) {
        const dx = ring[i][0] - ring[i - 1][0]
        const dy = ring[i][1] - ring[i - 1][1]
        const len = Math.hypot(dx, dy)
        const a = Math.atan2(dy, dx) * 4
        sx += Math.cos(a) * len
        sy += Math.sin(a) * len
      }
  return Math.atan2(sy, sx) / 4
}

/** Axis-aligned bounds of a polygon's outer ring. */
export function bbox(poly: Polygon): [number, number, number, number] {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const [x, y] of poly[0]) {
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
  }
  return [x0, y0, x1, y1]
}

export function centroid(poly: Polygon): Pt {
  const r = poly[0]
  let a = 0
  let cx = 0
  let cy = 0
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1]
    a += f
    cx += (r[j][0] + r[i][0]) * f
    cy += (r[j][1] + r[i][1]) * f
  }
  if (Math.abs(a) < 1e-9) return r[0]
  return [cx / (3 * a), cy / (3 * a)]
}

export function samePolygon(a: Polygon, b: Polygon): boolean {
  const ra = a[0]
  const rb = b[0]
  if (ra.length !== rb.length) return false
  return ra.every(([x, y], i) => Math.abs(x - rb[i][0]) < 1e-6 && Math.abs(y - rb[i][1]) < 1e-6)
}

/** Distance from a point to a ring's edges (inside or out). */
export function distToEdges(x: number, y: number, r: Ring): number {
  let best = Infinity
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[j]
    const [bx, by] = r[i]
    const dx = bx - ax
    const dy = by - ay
    const L = dx * dx + dy * dy
    const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy))
  }
  return best
}

/** A small deterministic random generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Distance from a point to a polygon's outer ring (0 inside). */
export function distToPolygon(x: number, y: number, poly: Polygon): number {
  if (pointInPolygon(x, y, poly)) return 0
  const r = poly[0]
  let best = Infinity
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[j]
    const [bx, by] = r[i]
    const dx = bx - ax
    const dy = by - ay
    const L = dx * dx + dy * dy
    const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy))
  }
  return best
}

import type { Plan } from '../data'
import type { Reading, SightTo } from '../perceive/perceptants'
import type { BandJson, Field, GridDef, VisionParams } from './field'

/** What a figure in the demo window sees, worked out in the browser as v1's Sense step works it out
 *  (backend/src/kinematic_entourage/field/vision.py `look`, sense/report.py, sense/measures/*.py, ADR 0087, 0089), on
 *  v1's own occluders for the flat (demo/field.ts, exported per band of eye heights by scripts/export_demo.py), so a
 *  figure moved, turned or posed reads its view again as v1 would:
 *  - the field of view: both eyes' isopters (v1's eight meridians, a closed Catmull-Rom spline), the highest and lowest
 *    sight line at each bearing found every 3 degrees of elevation and refined in 11 halvings, every 0.5 degree of
 *    bearing about the line of sight and at the field's own side edges; the body's torso and neck hide what is under
 *    and behind the eyes;
 *  - sight across the plan: rays at those bearings and at and either side of every corner the eyes may see, to the
 *    first edge of what stops sight (`cast`), as v1's;
 *  - the measures: View depth (the line of sight to the floor, a wall, the plan's outline or the body), View out and
 *    Enclosure (shares of the bearings counted), and Floor seen, which v1 measures as an area of polygons and this
 *    counts on cells of SIGHT_RES (export_demo.py, 5 cm): the floor in sight, in the field's reach on the floor, not
 *    hidden by the body or by what the eyes see over;
 *  - the sightlines and the entrance check: export_demo.py's rule (the nearest three people, two doors and two kitchen
 *    counters its view reaches and no wall crosses, a wall where it sees fewer than three), by export_perceptants.py's
 *    `Sight` test.
 *  Tolerances against v1's own numbers at the exported places are in tests/demo_live.test.ts. Pure: no DOM. */

export enum Hit {
  NONE = 0,
  WALL = 1,
  OBSTACLE = 2,
  VOID = 3,
  OUT = 4,
  FLOOR = 5,
  BODY = 6,
}
const HIT_NAME = ['none', 'wall', 'obstacle', 'void', 'out', 'floor', 'body'] as const

const TAU = Math.PI * 2
const D2R = Math.PI / 180
/** vision.py's constants */
const SIDE = 1e-5
const ELEVATIONS = 61
const REFINE = 11
const MERIDIANS = 1440
const EXIT = 0.3

type Ring = number[][]
type Poly = Ring[]

export interface Band {
  lo: number
  hi: number
  seg: Float64Array
  kind: Uint8Array
  size: number
  solid: Poly[]
  exits: { kind: string; id: string; polys: Poly[] }[]
  railings: Poly[]
  low: { polys: Poly[]; top: number; box: [number, number, number, number] }[]
  /** the floor the floor seen is counted on: per cell, its room (k + 1, 0 none) and 128 if it can be seen */
  floor: Uint8Array
  /** the cells that can be seen: their index and middle */
  cells: { i: Int32Array; x: Float64Array; y: Float64Array }
  /** the edges' ends, once each */
  corners: Float64Array
}

export interface Sight {
  bands: Band[]
  grid: GridDef
  vision: VisionParams
  measures: Field['sight']['measures']
  /** cells of each room's floor (by the plan's spaces, less the walls) */
  roomCells: number[]
  table: { whole: Float32Array; both: Float32Array }
}

const boxOf = (polys: Poly[]): [number, number, number, number] => {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const p of polys)
    for (const [x, y] of p[0]) {
      x0 = Math.min(x0, x)
      y0 = Math.min(y0, y)
      x1 = Math.max(x1, x)
      y1 = Math.max(y1, y)
    }
  return [x0, y0, x1, y1]
}

/** The exported sight data made ready to look with (once). */
export function prepareSight(s: Field['sight'], rooms: number): Sight {
  const g = s.grid
  const table = isopterTable(s.vision)
  // the rooms are the same on every raster
  const roomCells = Array.from({ length: rooms }, () => 0)
  const f0 = s.floors[0]
  for (let i = 0; i < f0.length; i++) if (f0[i] & 127) roomCells[(f0[i] & 127) - 1]++
  const bands = s.bands.map((b: BandJson): Band => {
    const floor = s.floors[b.raster]
    const idx: number[] = []
    for (let i = 0; i < floor.length; i++) if (floor[i] & 128) idx.push(i)
    const cells = { i: Int32Array.from(idx), x: new Float64Array(idx.length), y: new Float64Array(idx.length) }
    idx.forEach((i, k) => {
      const r = Math.floor(i / g.nx)
      cells.x[k] = g.x0 + (i - r * g.nx + 0.5) * g.res
      cells.y[k] = g.y0 + (r + 0.5) * g.res
    })
    const seen = new Set<string>()
    const corners: number[] = []
    for (let i = 0; i < b.seg.length; i += 2) {
      const key = `${b.seg[i]},${b.seg[i + 1]}`
      if (seen.has(key)) continue
      seen.add(key)
      corners.push(b.seg[i], b.seg[i + 1])
    }
    return {
      lo: b.lo,
      hi: b.hi,
      seg: Float64Array.from(b.seg),
      kind: Uint8Array.from(b.kind),
      size: b.size,
      solid: b.solid,
      exits: b.exits.map((e) => ({ kind: e.kind, id: e.id, polys: e.rings })),
      railings: b.railings,
      low: b.low.map((l) => ({ polys: l.rings, top: l.top, box: boxOf(l.rings) })),
      floor,
      cells,
      corners: Float64Array.from(corners),
    }
  })
  return { bands, grid: g, vision: s.vision, measures: s.measures, roomCells, table }
}

/** the band holding eyes `h` m above the floor (lo < h <= hi; past either end, the nearest) */
export function bandOf(s: Sight, h: number): Band {
  return s.bands.find((b) => h > b.lo && h <= b.hi) ?? (h <= s.bands[0].lo ? s.bands[0] : s.bands[s.bands.length - 1])
}

// ---------------------------------------------------------------------------------------------------------------
// geometry

/** a point inside a polygon (its outline, not its holes), its edge counting as inside */
export function inPoly(p: Poly, x: number, y: number): boolean {
  let inside = false
  for (const ring of p) {
    let c = false
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
    }
    if (ring === p[0]) inside = c
    else if (c) return false
  }
  return inside
}

const inPolys = (ps: Poly[], x: number, y: number) => ps.some((p) => inPoly(p, x, y))

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const l = dx * dx + dy * dy
  const t = l > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}

/** m from a point to polygons (0 inside) */
export function polysDist(ps: Poly[], x: number, y: number): number {
  let d = Infinity
  for (const p of ps) {
    if (inPoly(p, x, y)) return 0
    for (const r of p) for (let i = 1; i < r.length; i++) d = Math.min(d, segDist(x, y, r[i - 1][0], r[i - 1][1], r[i][0], r[i][1]))
  }
  return d
}

/** the point of polygons' edges nearest a point */
function nearestOnEdges(ps: Poly[], x: number, y: number): [number, number] {
  let best: [number, number] = [x, y]
  let d = Infinity
  for (const p of ps)
    for (const r of p)
      for (let i = 1; i < r.length; i++) {
        const [ax, ay] = r[i - 1]
        const [bx, by] = r[i]
        const dx = bx - ax
        const dy = by - ay
        const l = dx * dx + dy * dy
        const t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0
        const qx = ax + t * dx
        const qy = ay + t * dy
        const e = Math.hypot(x - qx, y - qy)
        if (e < d) {
          d = e
          best = [qx, qy]
        }
      }
  return best
}

function segsCross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const o = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => (qx - px) * (ry - py) - (qy - py) * (rx - px)
  const d1 = o(cx, cy, dx, dy, ax, ay)
  const d2 = o(cx, cy, dx, dy, bx, by)
  const d3 = o(ax, ay, bx, by, cx, cy)
  const d4 = o(ax, ay, bx, by, dx, dy)
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true
  const on = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    Math.min(px, qx) - 1e-12 <= rx && rx <= Math.max(px, qx) + 1e-12 && Math.min(py, qy) - 1e-12 <= ry && ry <= Math.max(py, qy) + 1e-12
  return (
    (d1 === 0 && on(cx, cy, dx, dy, ax, ay)) ||
    (d2 === 0 && on(cx, cy, dx, dy, bx, by)) ||
    (d3 === 0 && on(ax, ay, bx, by, cx, cy)) ||
    (d4 === 0 && on(ax, ay, bx, by, dx, dy))
  )
}

/** whether the segment a-b meets polygons (shapely `intersects`) */
export function segMeets(ps: Poly[], ax: number, ay: number, bx: number, by: number): boolean {
  for (const p of ps) {
    if (inPoly(p, ax, ay) || inPoly(p, bx, by)) return true
    for (const r of p) for (let i = 1; i < r.length; i++) if (segsCross(ax, ay, bx, by, r[i - 1][0], r[i - 1][1], r[i][0], r[i][1])) return true
  }
  return false
}

/** a polygon's centroid (shapely's, of its outline) */
export function centroid(ring: Ring): [number, number] {
  let a = 0
  let cx = 0
  let cy = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]
    a += f
    cx += (ring[j][0] + ring[i][0]) * f
    cy += (ring[j][1] + ring[i][1]) * f
  }
  return [cx / (3 * a), cy / (3 * a)]
}

const mod = (a: number, n: number) => ((a % n) + n) % n

// ---------------------------------------------------------------------------------------------------------------
// the field of view (vision.py)

const ISOPTER = ['temporal', 'up_temporal', 'up', 'up_nasal', 'nasal', 'down_nasal', 'down', 'down_temporal'] as const

/** vision.py `_isopter_table`: the cosine of the whole field's and both eyes' reach every 1 / MERIDIANS of a turn */
function isopterTable(p: VisionParams): { whole: Float32Array; both: Float32Array } {
  const reach = ISOPTER.map((k) => Math.fround(p[k] * D2R))
  const eye = (m: number) => {
    const t = Math.fround(mod(m, TAU) / (TAU / 8))
    const i = Math.floor(t)
    const s = t - i
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => reach[mod(i + k, 8)])
    return b + 0.5 * s * (c - a + s * (2 * a - 5 * b + 4 * c - d + s * (3 * (b - c) + d - a)))
  }
  const whole = new Float32Array(MERIDIANS + 1)
  const both = new Float32Array(MERIDIANS + 1)
  for (let k = 0; k <= MERIDIANS; k++) {
    const m = k * (TAU / MERIDIANS)
    const r = eye(m)
    const l = eye(Math.PI - m)
    whole[k] = Math.cos(Math.max(r, l))
    both[k] = Math.cos(Math.min(r, l))
  }
  return { whole, both }
}

type Frame = { f: number[]; u: number[]; left: number[] }

/** vision.py `head_frame` */
function headFrame(forward: number[], up: number[]): Frame {
  const n = (v: number[]) => {
    const l = Math.hypot(v[0], v[1], v[2])
    return v.map((c) => c / l)
  }
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const f = n(forward)
  const d = up[0] * f[0] + up[1] * f[1] + up[2] * f[2]
  let u = [up[0] - f[0] * d, up[1] - f[1] * d, up[2] - f[2] * d]
  if (Math.hypot(u[0], u[1], u[2]) < 1e-6) u = cross(f, Math.abs(f[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])
  u = n(u)
  return { f, u, left: cross(u, f) }
}

/** vision.py `_in_field` for one sight line: in the whole field, in the part both eyes see */
function inField(theta: number, e: number, fr: Frame, tb: Sight['table']): [boolean, boolean] {
  const ce = Math.cos(e)
  const se = Math.sin(e)
  const x = ce * Math.cos(theta)
  const y = ce * Math.sin(theta)
  const dot = (v: number[]) => x * v[0] + y * v[1] + se * v[2]
  const ahead = dot(fr.f)
  const above = dot(fr.u)
  const right = -dot(fr.left)
  const t = mod(Math.atan2(above, right), TAU) * (MERIDIANS / TAU)
  const i = Math.min(Math.floor(t), MERIDIANS - 1)
  const s = t - i
  const w = tb.whole[i] + s * (tb.whole[i + 1] - tb.whole[i])
  const b = tb.both[i] + s * (tb.both[i + 1] - tb.both[i])
  return [ahead >= w, ahead >= b]
}

const ELEV = Array.from({ length: ELEVATIONS }, (_, k) => (-90 + (180 * k) / (ELEVATIONS - 1)) * D2R)

/** vision.py `_bands` at one bearing: the whole field's top and bottom elevation, then both eyes'; NaN where none */
function bandsAt(theta: number, fr: Frame, tb: Sight['table']): [number, number, number, number] {
  const m = ELEVATIONS
  const out: number[] = []
  for (const which of [0, 1] as const) {
    let first = -1
    let last = -1
    for (let k = 0; k < m; k++)
      if (inField(theta, ELEV[k], fr, tb)[which]) {
        if (first < 0) first = k
        last = k
      }
    if (first < 0) {
      out.push(NaN, NaN)
      continue
    }
    for (const [iIn, iOut] of [
      [last, last + 1],
      [first, first - 1],
    ]) {
      if (iOut < 0 || iOut >= m) {
        out.push(ELEV[iIn])
        continue
      }
      let a = ELEV[iIn]
      let b = ELEV[iOut]
      for (let r = 0; r < REFINE; r++) {
        const mid = (a + b) / 2
        if (inField(theta, mid, fr, tb)[which]) a = mid
        else b = mid
      }
      out.push(a)
    }
  }
  return out as [number, number, number, number]
}

/** whether the whole field takes in any sight line at a bearing */
function reaches(theta: number, fr: Frame, tb: Sight['table']): boolean {
  for (let k = 0; k < ELEVATIONS; k++) if (inField(theta, ELEV[k], fr, tb)[0]) return true
  return false
}

/** vision.py `_cast`: how far rays from (ox, oy) at `angles` run before the first edge, and which (-1: none) */
export function cast(ox: number, oy: number, angles: ArrayLike<number>, band: Band): { dist: Float64Array; which: Int32Array } {
  const n = angles.length
  const dist = new Float64Array(n).fill(Infinity)
  const which = new Int32Array(n).fill(-1)
  if (!n) return { dist, which }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => mod(angles[a], TAU) - mod(angles[b], TAU))
  const sa = new Float64Array(2 * n)
  order.forEach((r, k) => {
    sa[k] = mod(angles[r], TAU)
    sa[k + n] = sa[k] + TAU
  })
  const lower = (v: number, right: boolean) => {
    let lo = 0
    let hi = sa.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (right ? sa[mid] <= v : sa[mid] < v) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  const ux = new Float64Array(n)
  const uy = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    ux[i] = Math.cos(angles[i])
    uy[i] = Math.sin(angles[i])
  }
  const seg = band.seg
  for (let s = 0; s < seg.length / 4; s++) {
    const wx = seg[4 * s] - ox
    const wy = seg[4 * s + 1] - oy
    const px = seg[4 * s + 2] - ox
    const py = seg[4 * s + 3] - oy
    const a0 = mod(Math.atan2(wy, wx), TAU)
    const a1 = mod(Math.atan2(py, px), TAU)
    const d = mod(a1 - a0, TAU)
    const flip = d > Math.PI
    const start = flip ? a1 : a0
    const span = flip ? TAU - d : d
    const lo = lower(start - 1e-12, false)
    const hi = lower(start + span + 1e-12, true)
    const ex = px - wx
    const ey = py - wy
    for (let k = lo; k < hi; k++) {
      const r = order[k % n]
      const den = ux[r] * ey - uy[r] * ex
      if (Math.abs(den) <= 1e-12) continue
      const t = (wx * ey - wy * ex) / den
      const f = (wx * uy[r] - wy * ux[r]) / den
      if (t > 1e-9 && f >= -1e-9 && f <= 1 + 1e-9 && t < dist[r]) {
        dist[r] = t
        which[r] = s
      }
    }
  }
  return { dist, which }
}

/** vision.py `_disc` */
function disc(qx: number, qy: number, theta: number, r: number): [number, number] {
  const b = qx * Math.cos(theta) + qy * Math.sin(theta)
  const d = b * b - (qx * qx + qy * qy - r * r)
  const root = Math.sqrt(Math.max(d, 0))
  const hit = d >= 0 && root - b > 0
  return hit ? [Math.max(-b - root, 0), root - b] : [Infinity, -Infinity]
}

/** vision.py `_cylinder` along one direction */
function cylinder(qx: number, qy: number, h: number, d: number[], r: number, z0: number, z1: number): number {
  let t = Infinity
  if (h > z1) {
    const tc = d[2] < -1e-9 ? (z1 - h) / d[2] : Infinity
    if (Number.isFinite(tc)) {
      const ax = qx + d[0] * tc
      const ay = qy + d[1] * tc
      if (ax * ax + ay * ay <= r * r) t = tc
    }
  }
  if (qx * qx + qy * qy > r * r) {
    const a = d[0] * d[0] + d[1] * d[1]
    const b = 2 * (d[0] * qx + d[1] * qy)
    const dd = b * b - 4 * a * (qx * qx + qy * qy - r * r)
    const t1 = (-b - Math.sqrt(Math.max(dd, 0))) / (2 * a)
    const z = h + d[2] * t1
    if (a > 1e-12 && dd >= 0 && t1 > 0 && z >= z0 && z <= z1) t = Math.min(t, t1)
  }
  return t
}

/** One field of view across the plan (vision.py `View`), with what the floor seen is counted from. */
export interface View {
  eye: number[]
  forward: number[]
  up: number[]
  body: number[] | null
  origin: [number, number]
  /** bearings, sorted; `even` the ones every `step` (the reports count those) */
  bearing: Float64Array
  even: Uint8Array
  reach: Float64Array
  wall: Float64Array
  wallHit: Uint8Array
  near: Float64Array
  far: Float64Array
  gaze: number[]
  gazeDist: number
  gazeHit: Hit
  band: Band
  /** the region in sight about the origin: its rays and how far each runs, sorted by bearing */
  rays: Float64Array
  dists: Float64Array
}

/** vision.py `look`: eyes at `eye` (plan m, z above the floor) along `forward`, the head's top toward `up`, the body
 *  standing at `body` (plan x, y; null: none). */
export function look(s: Sight, eye: number[], forward: number[], up: number[], body: number[] | null): View {
  const p = s.vision
  const tb = s.table
  const fr = headFrame(forward, up)
  const f = fr.f
  const u = fr.u
  const h = Math.max(eye[2], 0.01)
  const e3 = [eye[0], eye[1], h]
  const band = bandOf(s, h)
  // where sight starts: the eyes, or out of a wall they lean into
  let o: [number, number] = [e3[0], e3[1]]
  if (inPolys(band.solid, o[0], o[1])) {
    if (body && !inPolys(band.solid, body[0], body[1])) o = [body[0], body[1]]
    else {
      const [qx, qy] = nearestOnEdges(band.solid, o[0], o[1])
      const l = Math.max(Math.hypot(qx - o[0], qy - o[1]), 1e-9)
      o = [qx + ((qx - o[0]) / l) * 1e-3, qy + ((qy - o[1]) / l) * 1e-3]
    }
  }
  const heading = Math.hypot(f[0], f[1]) > 1e-6 ? Math.atan2(f[1], f[0]) : Math.atan2(u[1], u[0])
  const n = Math.round(360 / p.step)
  const even = Array.from({ length: n }, (_, k) => heading + (k * TAU) / n)
  const evenBands = even.map((t) => bandsAt(t, fr, tb))
  const has = evenBands.map((b) => !Number.isNaN(b[0]))
  // the field's side edges, between the bearings where it starts and stops reaching the plan
  const edges: number[] = []
  for (let i = 0; i < n; i++) {
    if (has[i] === has[(i + 1) % n]) continue
    let a = even[i]
    let c = even[i] + TAU / n
    for (let r = 0; r < REFINE; r++) {
      const m = (a + c) / 2
      if (reaches(m, fr, tb) === has[i]) a = m
      else c = m
    }
    edges.push(has[i] ? a : c)
  }
  const all = [...even.map((t, k) => ({ t: mod(t, TAU), even: 1, b: evenBands[k] })), ...edges.map((t) => ({ t: mod(t, TAU), even: 0, b: bandsAt(t, fr, tb) }))]
  all.sort((a, b) => a.t - b.t)
  const L = all.length
  const theta = Float64Array.from(all, (a) => a.t)
  const isEven = Uint8Array.from(all, (a) => a.even)
  // where the field's sight lines meet the floor along each bearing, less what the body hides
  const reach = new Float64Array(L)
  const near = new Float64Array(L)
  const far = new Float64Array(L)
  const qx = body ? e3[0] - body[0] : 0
  const qy = body ? e3[1] - body[1] : 0
  for (let k = 0; k < L; k++) {
    const [top, bot] = all[k].b
    let hideIn = Infinity
    let hideOut = -Infinity
    let neckFrom = Infinity
    if (body) {
      const [ti, to] = disc(qx, qy, theta[k], p.torso * h)
      hideIn = ti
      hideOut = to / (1 - p.shoulders)
      neckFrom = disc(qx, qy, theta[k], p.neck * h)[0] / (1 - p.shoulders)
    }
    const nr = bot < 0 ? h / Math.tan(-bot) : Infinity
    const fa = top < 0 ? h / Math.tan(-top) : Infinity
    near[k] = Number.isNaN(nr) ? Infinity : nr
    far[k] = Number.isNaN(fa) ? -Infinity : fa
    const farSeen = Math.min(far[k], neckFrom)
    const nearSeen = hideIn <= near[k] ? Math.max(near[k], hideOut) : near[k]
    reach[k] = Number.isNaN(top) ? 0 : top >= 0 ? Infinity : nearSeen < farSeen ? farSeen : 0
  }
  // sight across the plan: rays at the bearings, and at and either side of every corner it may see
  const big = band.size
  const c0 = cast(o[0], o[1], theta, band)
  const wall = c0.dist
  const w = Float64Array.from(wall, (v) => (v === Infinity ? big : v))
  const cs = band.corners
  const ca: number[] = []
  const unsure: number[] = []
  for (let i = 0; i < cs.length; i += 2) {
    const a = mod(Math.atan2(cs[i + 1] - o[1], cs[i] - o[0]), TAU)
    const d = Math.hypot(cs[i] - o[0], cs[i + 1] - o[1])
    // numpy's searchsorted (left) on the sorted bearings
    let lo = 0
    let hi = L
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (theta[mid] < a) lo = mid + 1
      else hi = mid
    }
    const k = lo % L
    const nearby = Math.max(w[mod(k - 2, L)], w[mod(k - 1, L)], w[k], w[(k + 1) % L])
    if (d > nearby + 1e-6) unsure.push(ca.length, d)
    ca.push(a)
  }
  const keep = new Uint8Array(ca.length).fill(1)
  if (unsure.length) {
    const idx = unsure.filter((_, j) => j % 2 === 0)
    const tried = cast(
      o[0],
      o[1],
      idx.map((i) => ca[i]),
      band,
    ).dist
    idx.forEach((i, j) => (keep[i] = unsure[2 * j + 1] <= tried[j] + 1e-6 ? 1 : 0))
  }
  const seenCa = ca.filter((_, i) => keep[i])
  const extra = [...seenCa.map((a) => a - SIDE), ...seenCa, ...seenCa.map((a) => a + SIDE)]
  const xd = cast(o[0], o[1], extra, band).dist
  const rayList = [...Array.from(theta, (t, k) => ({ t, d: Math.min(wall[k], big) })), ...extra.map((t, k) => ({ t: mod(t, TAU), d: Math.min(xd[k], big) }))]
  rayList.sort((a, b) => a.t - b.t)
  const rays = Float64Array.from(rayList, (r) => r.t)
  const dists = Float64Array.from(rayList, (r) => r.d)
  // the line of sight
  const fh = Math.hypot(f[0], f[1])
  const tBody = body
    ? Math.min(
        cylinder(qx, qy, h, f, p.torso * h, 0, p.shoulders * h),
        cylinder(qx, qy, h, f, p.neck * h, p.shoulders * h, h),
      )
    : Infinity
  const tFloor = f[2] < -1e-9 ? h / -f[2] : Infinity
  let tWall = Infinity
  let wallKind = Hit.OUT
  if (fh > 1e-6) {
    const g = cast(o[0], o[1], [Math.atan2(f[1], f[0])], band)
    tWall = g.dist[0] / fh
    wallKind = g.which[0] >= 0 ? (band.kind[g.which[0]] as Hit) : Hit.OUT
  }
  let t = Math.min(tBody, tFloor, tWall)
  let gazeHit: Hit
  if (!Number.isFinite(t)) {
    gazeHit = Hit.NONE
    t = 0
  } else gazeHit = t === tBody ? Hit.BODY : t === tFloor ? Hit.FLOOR : wallKind
  const gaze = [e3[0] + f[0] * t, e3[1] + f[1] * t, gazeHit === Hit.FLOOR ? 0 : e3[2] + f[2] * t]
  return {
    eye: e3,
    forward: f,
    up: u,
    body,
    origin: o,
    bearing: theta,
    even: isEven,
    reach,
    wall: w,
    wallHit: Uint8Array.from(c0.which, (i) => (i >= 0 ? band.kind[i] : Hit.OUT)),
    near,
    far,
    gaze,
    gazeDist: t,
    gazeHit,
    band,
    rays,
    dists,
  }
}

// ---------------------------------------------------------------------------------------------------------------
// the reports (sense/measures)

/** vision.py `View.exits`: what views out leaving the plan at `points` pass through, once each */
function exits(view: View, points: [number, number][]): [string, string][] {
  const out = new Map<string, [string, string]>()
  for (const [x, y] of points) {
    let best = Infinity
    let name: [string, string] = ['edge', '']
    for (const e of view.band.exits) {
      const d = polysDist(e.polys, x, y)
      if (d < best && d <= EXIT) {
        best = d
        name = [e.kind, e.id]
      }
    }
    if (view.band.railings.length) {
      const d = polysDist(view.band.railings, x, y)
      if (d < best && d <= EXIT) name = ['railing', '']
    }
    const key = name.join('|')
    if (!out.has(key)) out.set(key, name)
  }
  return [...out.values()]
}

/** how far a star region about (ox, oy) reaches along bearing `a`: straight between its rays (sorted, with `r`) */
function starAt(rays: Float64Array, r: Float64Array, a: number): number {
  const n = rays.length
  let lo = 0
  let hi = n
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (rays[mid] < a) lo = mid + 1
    else hi = mid
  }
  const j = lo % n
  const i = mod(lo - 1, n)
  // the edge between the rays either side, met along the bearing
  const ax = Math.cos(rays[i]) * r[i]
  const ay = Math.sin(rays[i]) * r[i]
  const bx = Math.cos(rays[j]) * r[j]
  const by = Math.sin(rays[j]) * r[j]
  const ux = Math.cos(a)
  const uy = Math.sin(a)
  const ex = bx - ax
  const ey = by - ay
  const den = ux * ey - uy * ex
  if (Math.abs(den) < 1e-15) return Math.min(r[i], r[j])
  const t = (ax * ey - ay * ex) / den
  return t > 0 ? t : 0
}

/** The floor in sight, in the field's reach on the floor, not hidden by the body or by what the eyes see over
 *  (vision.py `View.footprint`), counted on the band's cells: how many, and how many in each room. */
export function floorSeen(s: Sight, view: View): { cells: number; byRoom: number[]; res: number } {
  const p = s.vision
  const band = view.band
  const [ox, oy] = view.origin
  const [ex, ey, h] = view.eye
  const big = band.size
  // the ring of floor the field lands on, about the eyes
  const L = view.bearing.length
  const hiR = new Float64Array(L)
  const loR = new Float64Array(L)
  for (let k = 0; k < L; k++) {
    const seen = view.near[k] < view.far[k]
    hiR[k] = seen ? Math.min(view.far[k], big) : 0
    loR[k] = seen ? Math.min(view.near[k], big) : 0
  }
  // what the eyes see over (and have in sight: one of its corners or edges' middles in the region in sight), each
  // hiding the floor behind it out to where its top's shadow ends
  const inSight = (x: number, y: number) => Math.hypot(x - ox, y - oy) <= starAt(view.rays, view.dists, mod(Math.atan2(y - oy, x - ox), TAU))
  const low = band.low
    .filter((l) => l.top > 0 && l.top < h)
    .filter((l) =>
      l.polys.some((p) =>
        p[0].some((q, i) => {
          const r = p[0][(i + 1) % p[0].length]
          return inSight(q[0], q[1]) || inSight((q[0] + r[0]) / 2, (q[1] + r[1]) / 2)
        }),
      ),
    )
    .map((l) => ({ ...l, k: h / (h - l.top) }))
  const torsoK = 1 / (1 - p.shoulders)
  const body = view.body
  const tR = p.torso * h
  const nR = p.neck * h
  const gap = body ? Math.hypot(body[0] - ex, body[1] - ey) - nR : -1
  const neckK = gap > 0 ? big / gap + torsoK : 0
  const rooms = s.roomCells.map(() => 0)
  let count = 0
  const { i: idx, x: xs, y: ys } = band.cells
  const segDisc = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, r: number) => segDist(cx, cy, ax, ay, bx, by) <= r
  for (let c = 0; c < idx.length; c++) {
    const x = xs[c]
    const y = ys[c]
    // in sight of the origin
    const dxo = x - ox
    const dyo = y - oy
    const ro = Math.hypot(dxo, dyo)
    if (ro > starAt(view.rays, view.dists, mod(Math.atan2(dyo, dxo), TAU))) continue
    // in the ring the field lands on, about the eyes
    const dx = x - ex
    const dy = y - ey
    const d = Math.hypot(dx, dy)
    const a = mod(Math.atan2(dy, dx), TAU)
    if (d > starAt(view.bearing, hiR, a) || d < starAt(view.bearing, loR, a)) continue
    // hidden by the body: the segment from where the floor point's line of sight passes the shoulders' height to it
    if (body) {
      if (segDisc(ex + dx / torsoK, ey + dy / torsoK, x, y, body[0], body[1], tR)) continue
      if (gap > 0 && segDisc(ex + dx / neckK, ey + dy / neckK, ex + dx / torsoK, ey + dy / torsoK, body[0], body[1], nR)) continue
    }
    let hidden = false
    for (const l of low) {
      const [bx0, by0, bx1, by1] = l.box
      const sx = ex + dx / l.k
      const sy = ey + dy / l.k
      if (Math.max(x, sx) < bx0 || Math.min(x, sx) > bx1 || Math.max(y, sy) < by0 || Math.min(y, sy) > by1) continue
      if (segMeets(l.polys, sx, sy, x, y)) {
        hidden = true
        break
      }
    }
    if (hidden) continue
    count++
    const room = band.floor[idx[c]] & 127
    if (room) rooms[room - 1]++
  }
  return { cells: count, byRoom: rooms, res: s.grid.res }
}

const r4 = (v: number) => Math.round(v * 1e4) / 1e4

/** The room the eyes are in: the first of the plan's spaces covering them (sense/report.py `standpoint`), or -1. */
export function roomAt(plan: Plan, x: number, y: number): number {
  return plan.spaces.findIndex((s) => inPoly(s.poly, x, y))
}

/** v1's four readings of a view (sense/measures/*.py `compute`, in sense/report.py's order), `room` the eyes' room
 *  (-1: none) and `rooms` each room's name and floor area. */
export function readingsOf(s: Sight, view: View, room: number, rooms: { name: string; area: number }[]): Reading[] {
  const m = s.measures
  const L = view.bearing.length
  let counted = 0
  let out = 0
  let close = 0
  const outPts: [number, number][] = []
  for (let k = 0; k < L; k++) {
    if (!view.even[k] || !(view.reach[k] > 0)) continue
    counted++
    const toWall = view.reach[k] >= view.wall[k]
    const hit = toWall ? view.wallHit[k] : Hit.FLOOR
    const dist = toWall ? view.wall[k] : view.reach[k]
    if (hit === Hit.OUT) {
      out++
      outPts.push([view.origin[0] + Math.cos(view.bearing[k]) * dist, view.origin[1] + Math.sin(view.bearing[k]) * dist])
    }
    if (hit === Hit.WALL && dist <= m.enclosure.near) close++
  }
  const kinds = exits(view, outPts).map(([k]) => k)
  const depth: Record<string, string | number | null> = { ends: HIT_NAME[view.gazeHit] }
  if (view.gazeHit === Hit.OUT) depth.through = exits(view, [[view.gaze[0], view.gaze[1]]])[0][0]
  const fs = floorSeen(s, view)
  const cell = fs.res * fs.res
  // the share of the room's floor (the room less its walls), both counted on the same cells
  const share = room >= 0 && s.roomCells[room] ? fs.byRoom[room] / s.roomCells[room] : 0
  return [
    { measure: 'view_depth', label: 'View depth', unit: 'm', value: r4(view.gazeDist), detail: depth },
    {
      measure: 'view_out',
      label: 'View out',
      unit: 'share',
      value: r4(counted ? out / counted : 0),
      detail: {
        windows: kinds.filter((k) => k === 'window').length,
        doors: kinds.filter((k) => k === 'door').length,
        railing: kinds.includes('railing') ? 1 : 0,
        edge: kinds.includes('edge') ? 1 : 0,
      },
    },
    { measure: 'enclosure', label: 'Enclosure', unit: 'share', value: r4(counted ? close / counted : 0), detail: { near: m.enclosure.near } },
    {
      measure: 'floor_seen',
      label: 'Floor seen',
      unit: 'm2',
      value: r4(fs.cells * cell),
      detail: { room: room >= 0 ? rooms[room].name : null, room_share: r4(share), room_area: room >= 0 ? rooms[room].area : 0 },
    },
  ]
}

// ---------------------------------------------------------------------------------------------------------------
// the sightlines (export_demo.py, by export_perceptants.py `Sight`)

/** export_perceptants.py's and export_demo.py's constants */
export const SIGHT_RULE = {
  people: 3,
  doors: 2,
  things: 2,
  sights: 6,
  reachM: 14,
  nearM: 0.6,
  wallUnder: 3,
  side: 100,
  doorZ: 1.0,
  wallZ: 1.2,
  face: 0.08,
  reach: { door: 0.3, wall: 0.05 } as Record<string, number>,
  short: { wall: 0.12, door: 0.4, entrance: 0.4 } as Record<string, number>,
}

/** what the sightlines' test needs of the plan, made once */
export interface SightPlan {
  walls: Poly[]
  doors: { c: [number, number] }[]
  counters: { i: number; poly: Poly; c: [number, number]; z: number }[]
  entrances: number[]
}

export function sightPlan(plan: Plan, entrances: number[]): SightPlan {
  return {
    walls: plan.walls,
    doors: plan.doors.map((d) => ({ c: centroid(d.poly[0]) })),
    counters: plan.furniture.flatMap((f, i) => (f.category === 'counter' ? [{ i, poly: f.poly, c: centroid(f.poly[0]), z: f.height }] : [])),
    entrances,
  }
}

/** A figure as another sees it: where its eyes are, and what it is called. */
export interface Other {
  eye: number[]
  label: string
}

const round = (v: number, nd: number) => Math.round(v * 10 ** nd) / 10 ** nd

/** The sightlines' test from `view`'s eyes (export_perceptants.py `Sight`). */
export class SightTest {
  readonly head: number
  constructor(
    readonly view: View,
    readonly sp: SightPlan,
  ) {
    const f = view.forward
    this.head = Math.hypot(f[0], f[1]) > 1e-6 ? Math.atan2(f[1], f[0]) : Math.atan2(view.up[1], view.up[0])
  }

  bearing(th: number): number {
    const b = this.view.bearing
    let best = 0
    let d = Infinity
    for (let k = 0; k < b.length; k++) {
      const e = Math.abs(mod(b[k] - th + Math.PI, TAU) - Math.PI)
      if (e < d) {
        d = e
        best = k
      }
    }
    return best
  }

  crosses(x: number, y: number, short: number): boolean {
    const [ox, oy] = this.view.origin
    const d = Math.hypot(x - ox, y - oy)
    if (d <= short + 0.3) return false
    const k = (d - short) / d
    return segMeets(this.sp.walls, ox, oy, ox + (x - ox) * k, oy + (y - oy) * k)
  }

  test(x: number, y: number, kind: string): { d: number; off: number; why: 'field' | 'view' | null } {
    const [ox, oy] = this.view.origin
    const d = Math.hypot(x - ox, y - oy)
    const th = Math.atan2(y - oy, x - ox)
    const off = (mod(th - this.head + Math.PI, TAU) - Math.PI) / D2R
    const k = this.bearing(th)
    if (Math.abs(off) > SIGHT_RULE.side || !(this.view.reach[k] > 0)) return { d, off, why: 'field' }
    if (this.view.wall[k] < d - (SIGHT_RULE.reach[kind] ?? 0.05)) return { d, off, why: 'view' }
    return { d, off, why: null }
  }

  seen(x: number, y: number, kind: string): number | null {
    const t = this.test(x, y, kind)
    if (t.why || this.crosses(x, y, SIGHT_RULE.short[kind] ?? 0.05)) return null
    return t.d
  }
}

/** What a figure sees, as the demo window shows it (demo/data.ts DemoSense), from its view. */
export function sightsOf(view: View, sp: SightPlan, others: (Other | null)[]): { sights: SightTo[]; in_view: number; entrance: number | null } {
  const R = SIGHT_RULE
  const t = new SightTest(view, sp)
  const [ox, oy] = view.origin
  const near = (x: number, y: number) => Math.hypot(x - ox, y - oy) <= R.reachM
  const line = (kind: SightTo['kind'], label: string, of: number, x: number, y: number, z: number, test: string): SightTo | null => {
    const d = t.seen(x, y, test)
    if (d === null) return null
    return { kind, label, of, at: [round(x, 3), round(y, 3), round(z, 3)], d: round(d, 2), off: round(t.test(x, y, test).off, 1) }
  }
  const people: SightTo[] = []
  others.forEach((o, j) => {
    if (!o) return
    const s = line('figure', o.label, j, o.eye[0], o.eye[1], o.eye[2] - R.face, 'figure')
    if (s) people.push(s)
  })
  const doors: SightTo[] = []
  sp.doors.forEach((d, j) => {
    if (!near(d.c[0], d.c[1])) return
    const ent = sp.entrances.includes(j)
    const s = line(ent ? 'entrance' : 'door', ent ? 'entrance door' : 'door', j, d.c[0], d.c[1], R.doorZ, 'door')
    if (s && s.d >= R.nearM) doors.push(s)
  })
  const things: SightTo[] = []
  for (const f of sp.counters) {
    if (!near(f.c[0], f.c[1]) && polysDist([f.poly], ox, oy) > R.reachM) continue
    let s = line('counter', 'kitchen counter', f.i, f.c[0], f.c[1], f.z, 'furniture')
    if (!s) {
      const [qx, qy] = inPoly(f.poly, ox, oy) ? [ox, oy] : nearestOnEdges([f.poly], ox, oy)
      s = line('counter', 'kitchen counter', f.i, qx, qy, f.z, 'furniture')
    }
    if (s && s.d >= R.nearM) things.push(s)
  }
  const byD = <T extends SightTo>(xs: T[]) => [...xs].sort((a, b) => a.d - b.d)
  const sights: SightTo[] = byD([...byD(people).slice(0, R.people), ...byD(doors).slice(0, R.doors), ...byD(things).slice(0, R.things)]).slice(0, R.sights)
  if (sights.length < R.wallUnder) {
    const k = t.bearing(t.head)
    const d = view.wall[k]
    if (Number.isFinite(d) && d < R.reachM) {
      const z = Math.min(R.wallZ, view.eye[2] - 0.1)
      sights.push({ kind: 'wall', label: 'wall', of: null, at: [round(ox + d * Math.cos(t.head), 3), round(oy + d * Math.sin(t.head), 3), round(z, 3)], d: round(d, 2), off: 0 })
    }
  }
  const ds = sp.entrances.map((j) => t.seen(sp.doors[j].c[0], sp.doors[j].c[1], 'entrance')).filter((d): d is number => d !== null)
  return { sights, in_view: people.length, entrance: ds.length ? round(Math.min(...ds), 2) : null }
}

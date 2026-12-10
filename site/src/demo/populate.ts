import type { GridDef, PopulateBody } from './field'

/** v1's Populate (backend/src/kinematic_entourage/seeds/populate.py, ADR 0010, 0016, 0018, 0026, 0117), run in the
 *  browser on v1's own arrays (demo/field.ts): each body centre is drawn with probability proportional to
 *  max(value, FLOOR_VALUE) ^ TOLERANCE on the floor a body of its radius fits on and can reach, value = every layer's
 *  mean weighted by its influence (shown or not; every influence 0: every spot alike), and none closer than two radii
 *  to one already placed (v1's hard discs: weighted random sequential placement, each draw from the cumulative weights
 *  and kept only if still free, the weights rebuilt over the free points after REBUILD_AFTER misses; a run that jams
 *  short is tried again, ATTEMPTS in all, the fullest kept). Its heading: the facing of the most influential layer that
 *  has one (Exterior Visibility's, while its influence is above 0), else the direction v1's workbench fixes by where it
 *  stands (web/src/move.ts `facingOf`). Activity never reaches here (ADR 0117): only how many, and the body.
 *
 *  What differs from v1: the points are v1's grid every 4th cell (a 4" lattice; v1 draws on every 1" cell), the
 *  layers' values to 1/255, and the random numbers are this file's own (mulberry32, from the seed), so a seed here
 *  does not give v1's placements for the same seed. */

/** v1's defaults (populate.py) */
export const TOLERANCE = 1.5
export const FLOOR_VALUE = 0.05
const ATTEMPTS = 5
const REBUILD_AFTER = 32
/** m: v1's default body (compose.py ADULT_BODY_RADIUS) and a wheelchair's (userTypes.ts AID_RADIUS, 30" clear) */
export const BODY_RADIUS = 0.2413
export const AID_RADIUS = (30 * 0.0254) / 2

export type LayerName = 'path_activity' | 'exterior_visibility'

/** A seeded random stream, 0 <= x < 1 (mulberry32). */
export function stream(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The layers' mean weighted by `influence` at each point (v1's compose.combine: every influence 0, every spot 1). */
export function combine(values: Record<LayerName, ArrayLike<number>>, influence: Record<LayerName, number>, n: number): Float32Array {
  const names = Object.keys(influence) as LayerName[]
  const total = names.reduce((a, k) => a + Math.max(0, influence[k]), 0)
  const out = new Float32Array(n)
  if (total <= 0) return out.fill(1)
  for (const k of names) {
    const w = Math.max(0, influence[k]) / total
    if (w <= 0) continue
    const v = values[k]
    for (let i = 0; i < n; i++) out[i] += v[i] * w
  }
  return out
}

/** v1's sampling weights: max(value, FLOOR_VALUE) ^ tolerance on the floor, 0 off it. */
export function samplingWeights(value: ArrayLike<number>, floor: ArrayLike<number>, tolerance = TOLERANCE): Float64Array {
  const w = new Float64Array(value.length)
  for (let i = 0; i < w.length; i++) w[i] = floor[i] ? Math.max(value[i], FLOOR_VALUE) ** tolerance : 0
  return w
}

/** One run of weighted random sequential placement: up to n point indices, none closer than `minDist` m. */
function run(w: Float64Array, g: GridDef, n: number, minDist: number, rand: () => number): number[] {
  const free = new Uint8Array(w.length)
  for (let i = 0; i < w.length; i++) free[i] = w[i] > 0 ? 1 : 0
  const k = Math.ceil(minDist / g.res)
  const cdf = new Float64Array(w.length)
  const build = (all: boolean) => {
    let s = 0
    for (let i = 0; i < w.length; i++) {
      s += all || free[i] ? w[i] : 0
      cdf[i] = s
    }
  }
  build(true)
  const out: number[] = []
  let misses = 0
  while (out.length < n) {
    const total = cdf[cdf.length - 1]
    if (total <= 0) break
    // the first point whose cumulative weight passes the draw (numpy's searchsorted, side "right")
    const r = rand() * total
    let lo = 0
    let hi = cdf.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (cdf[mid] > r) hi = mid
      else lo = mid + 1
    }
    const i = lo
    if (!free[i]) {
      if (++misses >= REBUILD_AFTER) {
        build(false)
        misses = 0
      }
      continue
    }
    out.push(i)
    misses = 0
    const iy = Math.floor(i / g.nx)
    const ix = i - iy * g.nx
    for (let dy = -k; dy <= k; dy++)
      for (let dx = -k; dx <= k; dx++) {
        const y = iy + dy
        const x = ix + dx
        if (y < 0 || x < 0 || y >= g.ny || x >= g.nx) continue
        if (Math.hypot(dx, dy) * g.res < minDist - 1e-9 || (dx === 0 && dy === 0)) free[y * g.nx + x] = 0
      }
  }
  return out
}

/** v1's workbench's fixed direction for a spot it has no facing for (web/src/move.ts `facingOf`), radians */
export function facingOf(x: number, y: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
  return (s - Math.floor(s)) * 2 * Math.PI
}

export interface Placed {
  x: number
  y: number
  /** radians ccw from +x */
  h: number
  /** the layers' mean there */
  value: number
}

export interface PopulateResult {
  placed: Placed[]
  requested: number
  /** fewer placed than asked for: how many fit (v1's warning) */
  short: boolean
}

const r4 = (v: number) => Math.round(v * 1e4) / 1e4

/** Up to `n` bodies of `body`'s radius on its floor, by `influence`, from `seed`. Deterministic for a seed. */
export function populate(body: PopulateBody, g: GridDef, n: number, influence: Record<LayerName, number>, seed: number, tolerance = TOLERANCE): PopulateResult {
  const size = g.nx * g.ny
  const value = combine(body.values, influence, size)
  const w = samplingWeights(value, body.floor, tolerance)
  let best: number[] = []
  for (let a = 0; a < ATTEMPTS && best.length < n; a++) {
    // an independent stream per attempt, from the seed
    const cells = run(w, g, n, 2 * body.radius, stream(Math.imul(seed + 1, 0x9e3779b1) ^ (a * 0x85ebca6b)))
    if (cells.length > best.length) best = cells
  }
  // the facing of the most influential layer that has one: Exterior Visibility's, while it has any influence
  const faced = influence.exterior_visibility > 0
  const placed = best.map((i) => {
    const iy = Math.floor(i / g.nx)
    const x = r4(g.x0 + (i - iy * g.nx) * g.res)
    const y = r4(g.y0 + iy * g.res)
    const f = faced ? body.facing[i] : NaN
    return { x, y, h: Number.isNaN(f) ? facingOf(x, y) : f, value: value[i] }
  })
  return { placed, requested: n, short: placed.length < n }
}

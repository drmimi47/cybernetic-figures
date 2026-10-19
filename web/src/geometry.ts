import type { Geometry, Grid } from './api'

export type ViewBox = [number, number, number, number]

/** SVG viewBox fitting the raster grid (y negated), with padding in metres. */
export function fitBox(g: Grid, pad = 0.3): ViewBox {
  const w = g.nx * g.res, h = g.ny * g.res
  return [g.x0 - pad, -(g.y0 + h) - pad, w + 2 * pad, h + 2 * pad]
}

/** Screen margins (px) kept clear of floating HUD cards when fitting the plan. */
export interface Inset { l: number; r: number; t: number; b: number }

/** viewBox with the screen's aspect that fits `fitBox(g)` into the part of a `w`×`h` px screen
 *  left clear by `inset` (falls back to a small even margin when the screen is too narrow). */
export function fitInto(g: Grid, w: number, h: number, inset: Inset): ViewBox {
  const [bx, by, bw, bh] = fitBox(g)
  let { l, r, t, b } = inset
  if (w - l - r < 200 || h - t - b < 160) l = r = t = b = 24
  const aw = w - l - r, ah = h - t - b
  const s = Math.min(aw / bw, ah / bh) // px per metre
  return [bx + bw / 2 - (l + aw / 2) / s, by + bh / 2 - (t + ah / 2) / s, w / s, h / s]
}

// World coordinates are metres with +y north; SVG y grows downward, so we negate y.
function ringPath(ring: number[][]): string {
  return ring.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(3)},${(-y).toFixed(3)}`).join('') + 'Z'
}

export function pathD(g: Geometry): string {
  if (g.type === 'Polygon') return g.coordinates.map(ringPath).join('')
  return g.coordinates.map((p) => p.map(ringPath).join('')).join('')
}

/** Distinct ring vertices of the geometries (closing duplicates and shared joints merged to 1 mm). */
export function vertices(gs: Geometry[]): [number, number][] {
  const seen = new Map<string, [number, number]>()
  for (const g of gs) {
    const rings = g.type === 'Polygon' ? g.coordinates : g.coordinates.flat()
    for (const r of rings) for (const [x, y] of r) seen.set(`${Math.round(x * 1000)},${Math.round(y * 1000)}`, [x, y])
  }
  return [...seen.values()]
}

/** Area-weighted centroid of the largest exterior ring (good enough for labels). */
export function labelPoint(g: Geometry): [number, number] {
  const rings = g.type === 'Polygon' ? [g.coordinates[0]] : g.coordinates.map((p) => p[0])
  let best: [number, number] = [0, 0]
  let bestA = -1
  for (const r of rings) {
    let a = 0, cx = 0, cy = 0
    for (let i = 0; i < r.length - 1; i++) {
      const [x0, y0] = r[i], [x1, y1] = r[i + 1]
      const c = x0 * y1 - x1 * y0
      a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c
    }
    if (Math.abs(a) > bestA && a !== 0) { bestA = Math.abs(a); best = [cx / (3 * a), cy / (3 * a)] }
  }
  return best
}

function inRing(x: number, y: number, r: number[][]): boolean {
  let inside = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Even-odd point-in-polygon test (holes respected). */
export function contains(g: Geometry, x: number, y: number): boolean {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates
  return polys.some((rings) => rings.reduce((acc, r) => (inRing(x, y, r) ? !acc : acc), false))
}

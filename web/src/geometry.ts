import type { Geometry, Grid } from './api'

export type ViewBox = [number, number, number, number]

/** SVG viewBox fitting the raster grid (y negated), with padding in metres. */
export function fitBox(g: Grid, pad = 0.3): ViewBox {
  const w = g.nx * g.res,
    h = g.ny * g.res
  return [g.x0 - pad, -(g.y0 + h) - pad, w + 2 * pad, h + 2 * pad]
}

/** Screen margins (px) kept clear of the canvas's floating controls when fitting the plan. */
export interface Inset {
  l: number
  r: number
  t: number
  b: number
}

/** viewBox with the screen's aspect that fits `fitBox(g)` into the part of a `w`×`h` px screen
 *  left clear by `inset` (falls back to a small even margin when the screen is too narrow). */
export function fitInto(g: Grid, w: number, h: number, inset: Inset): ViewBox {
  return fitView(fitBox(g), w, h, inset)
}

/** viewBox with the screen's aspect that fits the plan region x0-x1, y0-y1 (m, y up) into the part of a
 *  `w`×`h` px screen left clear by `inset` (the live demo's close-ups, ADR 0151). */
export function fitRegion(region: [number, number, number, number], w: number, h: number, inset: Inset): ViewBox {
  const [x0, y0, x1, y1] = region
  return fitView([x0, -y1, x1 - x0, y1 - y0], w, h, inset)
}

function fitView([bx, by, bw, bh]: ViewBox, w: number, h: number, inset: Inset): ViewBox {
  let { l, r, t, b } = inset
  if (w - l - r < 200 || h - t - b < 160) l = r = t = b = 24
  const aw = w - l - r,
    ah = h - t - b
  const s = Math.min(aw / bw, ah / bh) // px per metre
  return [bx + bw / 2 - (l + aw / 2) / s, by + bh / 2 - (t + ah / 2) / s, w / s, h / s]
}

// zoom limits (ADR 0073): in until the view's shorter side is NEAREST m (a figure and its circle fill it),
// out until the plan's box spans 1 / FURTHEST of the view's width or height, whichever it fills more of
const NEAREST = 1.2 // m
const FURTHEST = 2.5 // ADR 0080: was 4
// ADR 0080: a pan or zoom keeps the view's centre over the plan's box, grown by PAN_SLACK of its longer side
const PAN_SLACK = 0.1

/** The view `vb` zoomed by f about the SVG point (px, py), within the zoom limits for the plan's box
 *  `plan` (a view already past a limit may still move back toward it). */
export const zoomed = ([x, y, w, h]: ViewBox, f: number, px: number, py: number, plan: ViewBox): ViewBox => {
  if (f > 1) f = Math.min(f, Math.max(1, FURTHEST / Math.min(w / plan[2], h / plan[3])))
  else f = Math.max(f, Math.min(1, NEAREST / Math.min(w, h)))
  return [px - (px - x) * f, py - (py - y) * f, w * f, h * f]
}

/** The view `vb` moved, if need be, so its centre stays over the plan's box `plan` (ADR 0080). */
export const bounded = ([x, y, w, h]: ViewBox, plan: ViewBox): ViewBox => {
  const pad = PAN_SLACK * Math.max(plan[2], plan[3])
  const clamp = (c: number, lo: number, len: number) => Math.min(Math.max(c, lo - pad), lo + len + pad)
  const cx = clamp(x + w / 2, plan[0], plan[2]),
    cy = clamp(y + h / 2, plan[1], plan[3])
  return [cx - w / 2, cy - h / 2, w, h]
}

/** The SVG point under screen point (sx, sy) of a `W`×`H` px canvas showing `vb` (fitted with 'meet'). */
export const viewPoint = ([x, y, w, h]: ViewBox, W: number, H: number, sx: number, sy: number) => {
  const s = Math.min(W / w, H / h)
  return { x: x + w / 2 + (sx - W / 2) / s, y: y + h / 2 + (sy - H / 2) / s }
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
function vertices(gs: Geometry[]): [number, number][] {
  const seen = new Map<string, [number, number]>()
  for (const g of gs) {
    const rings = g.type === 'Polygon' ? g.coordinates : g.coordinates.flat()
    for (const r of rings) for (const [x, y] of r) seen.set(`${Math.round(x * 1000)},${Math.round(y * 1000)}`, [x, y])
  }
  return [...seen.values()]
}

// perimeterVertices: a vertex is on the outside of the joined geometry when any of PROBES points PROBE_R
// (m) around it is outside every polygon (offset half a step so probes don't run along axis-aligned edges)
const PROBES = 16,
  PROBE_R = 0.004

/** A test of whether (x, y) is inside any of the geometries (each tried within its bounding box first). */
export function coveredBy(gs: Geometry[]): (x: number, y: number) => boolean {
  const boxes = gs.map((g) => {
    const pts = (g.type === 'Polygon' ? g.coordinates : g.coordinates.flat()).flat()
    return [
      Math.min(...pts.map((p) => p[0])),
      Math.min(...pts.map((p) => p[1])),
      Math.max(...pts.map((p) => p[0])),
      Math.max(...pts.map((p) => p[1])),
    ]
  })
  return (x, y) =>
    gs.some((g, k) => x >= boxes[k][0] && x <= boxes[k][2] && y >= boxes[k][1] && y <= boxes[k][3] && contains(g, x, y))
}

/** `vertices` on the perimeter of the geometries joined: corners that fall inside another polygon, or on
 *  a seam where two polygons meet, are dropped. */
export function perimeterVertices(gs: Geometry[]): [number, number][] {
  const covered = coveredBy(gs)
  return vertices(gs).filter(([x, y]) => {
    for (let k = 0; k < PROBES; k++) {
      const t = ((k + 0.5) / PROBES) * 2 * Math.PI
      if (!covered(x + PROBE_R * Math.cos(t), y + PROBE_R * Math.sin(t))) return true
    }
    return false
  })
}

/** Area-weighted centroid of the largest exterior ring (good enough for labels). */
export function labelPoint(g: Geometry): [number, number] {
  const rings = g.type === 'Polygon' ? [g.coordinates[0]] : g.coordinates.map((p) => p[0])
  let best: [number, number] = [0, 0]
  let bestA = -1
  for (const r of rings) {
    let a = 0,
      cx = 0,
      cy = 0
    for (let i = 0; i < r.length - 1; i++) {
      const [x0, y0] = r[i],
        [x1, y1] = r[i + 1]
      const c = x0 * y1 - x1 * y0
      a += c
      cx += (x0 + x1) * c
      cy += (y0 + y1) * c
    }
    if (Math.abs(a) > bestA && a !== 0) {
      bestA = Math.abs(a)
      best = [cx / (3 * a), cy / (3 * a)]
    }
  }
  return best
}

function inRing(x: number, y: number, r: number[][]): boolean {
  let inside = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i],
      [xj, yj] = r[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** `a` (radians) within -π..π. */
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** The polygons of a geometry, each its rings (exterior first). */
export const polygons = (g: Geometry) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)

/** Even-odd point-in-polygon test (holes respected). */
export function contains(g: Geometry, x: number, y: number): boolean {
  return polygons(g).some((rings) => rings.reduce((acc, r) => (inRing(x, y, r) ? !acc : acc), false))
}

function ringArea(r: number[][]): number {
  let a = 0
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]
  return Math.abs(a) / 2
}

/** Area (m²) of a polygonal geometry, holes subtracted. */
export const area = (g: Geometry) =>
  polygons(g).reduce((s, [outer, ...holes]) => s + ringArea(outer) - holes.reduce((h, r) => h + ringArea(r), 0), 0)

/** Distance (m) from (x, y) to the nearest edge of `g`, 0 inside it. */
export function distanceTo(g: Geometry, x: number, y: number): number {
  if (contains(g, x, y)) return 0
  let best = Infinity
  for (const rings of polygons(g))
    for (const r of rings)
      for (let i = 0; i < r.length - 1; i++) {
        const [ax, ay] = r[i],
          [bx, by] = r[i + 1]
        const dx = bx - ax,
          dy = by - ay
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
        best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy))
      }
  return best
}

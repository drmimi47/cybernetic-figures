import { fitsAt, type Field } from './field'

/** The new demo window's Animate panel: the way a figure walks to a spot clicked on the plan, the shortest its body
 *  fits along (by the exported fit rasters, field.ts `fitsAt`: v1's Context.local_floor_mask for its radius). A search
 *  over a lattice of STEP m (8 neighbours, no corner cut), then the way pulled taut: each bend dropped where the body
 *  fits straight past it, checked every CHECK m. Pure: no DOM; tests/demo_ui.test.ts holds it. Plan metres, y up. */

/** m: the lattice the way is searched on, and how finely a straight stretch is checked */
export const STEP = 0.1
const CHECK = 0.02
/** m: how far from a spot clicked, or from where the figure stands, the nearest spot it fits may be taken instead */
export const SNAP = 0.3

export interface Way {
  /** from where the figure stands to the spot, bends between (plan m) */
  points: [number, number][]
  /** m along it */
  length: number
}

/** whether a body of `radius` fits all along the straight from a to b */
export function clearLine(f: Field['fits'], radius: number, a: readonly [number, number], b: readonly [number, number]): boolean {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1])
  const n = Math.max(1, Math.ceil(d / CHECK))
  for (let k = 0; k <= n; k++) if (!fitsAt(f, radius, a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)) return false
  return true
}

/** The nearest spot to (x, y) within SNAP where a body of `radius` fits (itself if it fits there), or null. */
export function fitNear(f: Field['fits'], radius: number, x: number, y: number): [number, number] | null {
  if (fitsAt(f, radius, x, y)) return [x, y]
  let best: [number, number] | null = null
  let bd = Infinity
  const r = SNAP
  const s = f.grid.res * 2
  for (let dy = -r; dy <= r; dy += s)
    for (let dx = -r; dx <= r; dx += s) {
      const d = Math.hypot(dx, dy)
      if (d > r || d >= bd) continue
      if (fitsAt(f, radius, x + dx, y + dy)) {
        bd = d
        best = [x + dx, y + dy]
      }
    }
  return best
}

/** The shortest way a body of `radius` fits along from (x0, y0) to (x1, y1), or null where there is none (the spot is
 *  out of its reach, or nowhere near a spot it fits). */
export function wayTo(f: Field['fits'], radius: number, x0: number, y0: number, x1: number, y1: number): Way | null {
  const start = fitNear(f, radius, x0, y0)
  const goal = fitNear(f, radius, x1, y1)
  if (!start || !goal) return null
  const g = f.grid
  // the lattice over the fit raster's extent
  const ox = g.x0
  const oy = g.y0
  const nx = Math.max(1, Math.ceil((g.nx * g.res) / STEP))
  const ny = Math.max(1, Math.ceil((g.ny * g.res) / STEP))
  const n = nx * ny
  const open = new Uint8Array(n)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) open[j * nx + i] = fitsAt(f, radius, ox + (i + 0.5) * STEP, oy + (j + 0.5) * STEP) ? 1 : 0
  const cellOf = (x: number, y: number) => {
    const i = Math.min(nx - 1, Math.max(0, Math.floor((x - ox) / STEP)))
    const j = Math.min(ny - 1, Math.max(0, Math.floor((y - oy) / STEP)))
    return j * nx + i
  }
  const s = cellOf(start[0], start[1])
  const t = cellOf(goal[0], goal[1])
  // the straight way, where it is clear, needs no search
  if (clearLine(f, radius, start, goal)) return finish([start, goal], [x0, y0])
  // the end cells count as open: the body fits at the spots themselves
  open[s] = 1
  open[t] = 1
  const cost = new Float32Array(n).fill(Infinity)
  const from = new Int32Array(n).fill(-1)
  const done = new Uint8Array(n)
  const ti = t % nx
  const tj = (t / nx) | 0
  const h = (c: number) => {
    const dx = Math.abs((c % nx) - ti)
    const dy = Math.abs(((c / nx) | 0) - tj)
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy)
  }
  const heap = new Heap()
  cost[s] = 0
  heap.push(s, h(s))
  let found = false
  while (heap.size) {
    const c = heap.pop()
    if (done[c]) continue
    done[c] = 1
    if (c === t) {
      found = true
      break
    }
    const ci = c % nx
    const cj = (c / nx) | 0
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue
        const i = ci + di
        const j = cj + dj
        if (i < 0 || j < 0 || i >= nx || j >= ny) continue
        const m = j * nx + i
        if (!open[m] || done[m]) continue
        // a diagonal step only where both sides of it are open: no corner cut
        if (di && dj && (!open[cj * nx + i] || !open[j * nx + ci])) continue
        const w = cost[c] + (di && dj ? Math.SQRT2 : 1)
        if (w < cost[m]) {
          cost[m] = w
          from[m] = c
          heap.push(m, w + h(m))
        }
      }
  }
  if (!found) return null
  const cells: [number, number][] = []
  for (let c = t; c !== -1; c = from[c]) cells.push([ox + ((c % nx) + 0.5) * STEP, oy + (((c / nx) | 0) + 0.5) * STEP])
  cells.reverse()
  cells[0] = start
  cells[cells.length - 1] = goal
  return finish(taut(f, radius, cells), [x0, y0])
}

/** the way pulled taut: from each point kept, on to the furthest one the body fits straight to */
function taut(f: Field['fits'], radius: number, pts: [number, number][]): [number, number][] {
  const out: [number, number][] = [pts[0]]
  let at = 0
  while (at < pts.length - 1) {
    let next = at + 1
    for (let k = pts.length - 1; k > at + 1; k--)
      if (clearLine(f, radius, pts[at], pts[k])) {
        next = k
        break
      }
    out.push(pts[next])
    at = next
  }
  return out
}

/** the way from where the figure stands (if it was moved to the nearest spot it fits, from there) and its length */
function finish(pts: [number, number][], at: [number, number]): Way {
  const points: [number, number][] = pts[0][0] === at[0] && pts[0][1] === at[1] ? pts : [at, ...pts]
  let length = 0
  for (let k = 1; k < points.length; k++) length += Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1])
  return { points, length }
}

/** a binary heap of cells by priority, least first */
class Heap {
  private c: number[] = []
  private p: number[] = []
  get size(): number {
    return this.c.length
  }
  push(cell: number, pri: number): void {
    const { c, p } = this
    c.push(cell)
    p.push(pri)
    let i = c.length - 1
    while (i > 0) {
      const up = (i - 1) >> 1
      if (p[up] <= p[i]) break
      ;[c[up], c[i]] = [c[i], c[up]]
      ;[p[up], p[i]] = [p[i], p[up]]
      i = up
    }
  }
  pop(): number {
    const { c, p } = this
    const top = c[0]
    const lc = c.pop()!
    const lp = p.pop()!
    if (c.length) {
      c[0] = lc
      p[0] = lp
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < c.length && p[l] < p[m]) m = l
        if (r < c.length && p[r] < p[m]) m = r
        if (m === i) break
        ;[c[m], c[i]] = [c[i], c[m]]
        ;[p[m], p[i]] = [p[i], p[m]]
        i = m
      }
    }
    return top
  }
}

/** A point `s` m along a way, and the heading there (radians ccw from +x, along the stretch it is on). */
export function pointAlong(way: Way, s: number): { x: number; y: number; h: number } {
  const pts = way.points
  let left = Math.max(0, Math.min(way.length, s))
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1]
    const [bx, by] = pts[k]
    const d = Math.hypot(bx - ax, by - ay)
    if (left <= d || k === pts.length - 1) {
      const t = d > 0 ? Math.min(1, left / d) : 1
      return { x: ax + (bx - ax) * t, y: ay + (by - ay) * t, h: Math.atan2(by - ay, bx - ax) }
    }
    left -= d
  }
  const [x, y] = pts[pts.length - 1]
  return { x, y, h: 0 }
}

/** The heading `s` m along a way, averaged over `span` m round it (as walk/motion.ts `Route.heading`), so a bend is
 *  turned, not snapped: radians ccw from +x. */
export function headingAlong(way: Way, s: number, span = 0.6): number {
  const a = pointAlong(way, Math.max(0, s - span / 2))
  const b = pointAlong(way, Math.min(way.length, s + span / 2))
  return Math.hypot(b.x - a.x, b.y - a.y) > 1e-6 ? Math.atan2(b.y - a.y, b.x - a.x) : b.h
}

/** The way still to walk from `s` m along: where the walker is, then the bends ahead. */
export function wayAhead(way: Way, s: number): [number, number][] {
  const at = pointAlong(way, s)
  const out: [number, number][] = [[at.x, at.y]]
  let acc = 0
  for (let k = 1; k < way.points.length; k++) {
    acc += Math.hypot(way.points[k][0] - way.points[k - 1][0], way.points[k][1] - way.points[k - 1][1])
    if (acc > s) out.push(way.points[k])
  }
  return out
}

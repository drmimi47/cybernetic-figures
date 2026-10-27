import { useEffect, useState } from 'react'
import { api, type Fits, type Placement } from './api'

// Moving seeds (ADR 0064, 0083): a seed dragged on the plan, or by its gumball, goes where its body fits, by
// Populate's rule (the backend's /api/fits, one mask per body radius): clear of walls by its body circle and
// on the floor reached from the entrance. It walks there over that floor in small steps, sliding along walls, so it
// passes from room to room only through doors its body fits through, and stops at the floor's edge.
const STEP = 2 // cells: the longest step of a seed's walk (more than the 0.7 cell a slide's snap to a cell
// centre can lose)
const SLIDE = 3 // cells: how far from a step's end a seed looks for floor its body fits on (it slides along a
// wall; the floor on a wall's two sides is at least a body's width plus the wall apart, so it cannot cross)
const REACH = 1.5 // m: how far a seed dropped where its body does not fit looks for the nearest spot where it does

/** Facing (radians, counter-clockwise from +x): the layer's where it gives one, else a direction fixed by
 *  where the seed stands (the same every time it is drawn there, ADR 0038). */
export function facingOf(p: Placement): number {
  if (p.heading != null) return p.heading
  const s = Math.sin(p.x * 12.9898 + p.y * 78.233) * 43758.5453
  return (s - Math.floor(s)) * 2 * Math.PI
}

/** `p` moved to (x, y) as a whole: it keeps its facing (a random one is fixed where it was drawn). */
export const movedTo = (p: Placement, x: number, y: number): Placement => ({ ...p, x, y, heading: facingOf(p) })

export const fitsKey = (plan: string, radius: number) => `${plan}|${radius.toFixed(4)}`

// the masks asked for, the current plan's only
const cache = new Map<string, Promise<Fits>>()
export function fitsFor(plan: string, res: number, radius: number): Promise<Fits> {
  const key = fitsKey(plan, radius)
  for (const k of cache.keys()) if (!k.startsWith(`${plan}|`)) cache.delete(k)
  let f = cache.get(key)
  if (!f) {
    f = api.fits(plan, res, radius)
    f.catch(() => cache.delete(key))
    cache.set(key, f)
  }
  return f
}

/** Where a seed moved may put bodies of these radii on `plan` (`fitsFor`), fetched while `on`. */
export function useFits(plan: string | null, res: number, radii: number[], on: boolean): Map<string, Fits> {
  const [fits, setFits] = useState<Map<string, Fits>>(() => new Map())
  const wanted = plan && on ? [...new Set(radii.map((r) => fitsKey(plan, r)))].sort() : []
  const key = wanted.join(';')
  useEffect(() => {
    if (!plan || !on) return
    let live = true
    for (const r of radii)
      fitsFor(plan, res, r).then(
        (f) => live && setFits((m) => (m.has(fitsKey(plan, r)) ? m : new Map(m).set(fitsKey(plan, r), f))),
        () => {}, // a seed whose floor the API cannot give stays where it is
      )
    return () => {
      live = false
    }
  }, [plan, res, key]) // eslint-disable-line react-hooks/exhaustive-deps -- `key` stands for `radii` and `on`
  return fits
}

/** Where a body dropped at (x, y) goes: there when it fits, else the nearest cell centre where it fits;
 *  null when there is none within `reach` (m). */
function settle(f: Fits, x: number, y: number, reach = REACH): [number, number] | null {
  const { x0, y0, res, nx, ny } = f.grid
  const fx = (x - x0) / res,
    fy = (y - y0) / res
  const ix = Math.floor(fx),
    iy = Math.floor(fy)
  const fits = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && f.fits[j * nx + i] === 1
  if (fits(ix, iy)) return [x, y]
  let bi = -1,
    bj = -1,
    bestD = Infinity
  const take = (i: number, j: number) => {
    if (!fits(i, j)) return
    const d = Math.hypot(i + 0.5 - fx, j + 0.5 - fy)
    if (d < bestD) {
      bestD = d
      bi = i
      bj = j
    }
  }
  // rings of cells around the pointer's, outwards; ring k is at least k - 0.5 cells away
  for (let k = 1; k <= Math.ceil(reach / res) && k - 0.5 < bestD; k++) {
    for (let i = ix - k; i <= ix + k; i++) {
      take(i, iy - k)
      take(i, iy + k)
    }
    for (let j = iy - k + 1; j < iy + k; j++) {
      take(ix - k, j)
      take(ix + k, j)
    }
  }
  if (bi < 0 || bestD * res > reach) return null
  return [x0 + (bi + 0.5) * res, y0 + (bj + 0.5) * res]
}

/** A body at `from` walked toward `to` over the floor where it fits: where it gets to. It goes in steps
 *  of up to STEP cells, each ending at the nearest spot where it fits within SLIDE cells (along a wall it
 *  slides), and stops where a step no longer brings it nearer. A body that does not fit at `from` first
 *  takes the nearest spot where it does (`settle`). */
export function walk(f: Fits, from: [number, number], to: [number, number]): [number, number] {
  const { res } = f.grid
  let at = settle(f, from[0], from[1])
  if (!at) return from
  let left = Math.hypot(to[0] - at[0], to[1] - at[1])
  for (let n = 0; left > 1e-6 && n < 4 * Math.ceil(left / (STEP * res)) + 8; n++) {
    const k = Math.min(1, (STEP * res) / left)
    const next = settle(f, at[0] + (to[0] - at[0]) * k, at[1] + (to[1] - at[1]) * k, SLIDE * res)
    if (!next) break
    const d = Math.hypot(to[0] - next[0], to[1] - next[1])
    if (d >= left - 1e-6) break
    at = next
    left = d
  }
  return at
}

/** A body at `from` moved straight toward `to` (a gumball arrow's drag, ADR 0083): as far along the line as
 *  it fits, stopping at the first wall or the floor's edge rather than sliding off the line. A body that does
 *  not fit at `from` walks instead (`walk`). */
export function along(f: Fits, from: [number, number], to: [number, number]): [number, number] {
  const { x0, y0, res, nx, ny } = f.grid
  const fits = (x: number, y: number) => {
    const i = Math.floor((x - x0) / res),
      j = Math.floor((y - y0) / res)
    return i >= 0 && j >= 0 && i < nx && j < ny && f.fits[j * nx + i] === 1
  }
  if (!fits(from[0], from[1])) return walk(f, from, to)
  const n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (res / 2)) // half-cell steps
  let at = from
  for (let k = 1; k <= n; k++) {
    const next: [number, number] = [from[0] + ((to[0] - from[0]) * k) / n, from[1] + ((to[1] - from[1]) * k) / n]
    if (!fits(next[0], next[1])) break
    at = next
  }
  return at
}

const NUDGE = 3 // m: how far a seed whose body no longer fits where it stands may be moved to where it does

/** Where a body of radius `r` at (x, y) goes when it no longer fits there (a wider body, ADR 0066): (x, y)
 *  itself when it fits clear of walls and of `others` (bodies at their centres, with their radii), else the
 *  nearest cell centre where it does, on the floor it can walk to from where it stands (not past a wall);
 *  null when there is none within NUDGE. */
export function clearSpot(
  f: Fits,
  x: number,
  y: number,
  r: number,
  others: { x: number; y: number; r: number }[],
): [number, number] | null {
  const { x0, y0, res, nx, ny } = f.grid
  const clear = (px: number, py: number) => others.every((o) => Math.hypot(px - o.x, py - o.y) >= r + o.r)
  const ix = Math.floor((x - x0) / res),
    iy = Math.floor((y - y0) / res)
  if (ix >= 0 && iy >= 0 && ix < nx && iy < ny && f.fits[iy * nx + ix] === 1 && clear(x, y)) return [x, y]
  // the floor it stands on (a body pushed into a wall: the nearest spot off it), then outwards over it
  const start = settle(f, x, y)
  if (!start) return null
  const s = Math.floor((start[1] - y0) / res) * nx + Math.floor((start[0] - x0) / res)
  const seen = new Uint8Array(nx * ny)
  const queue = [s]
  seen[s] = 1
  let best = -1,
    bestD = Infinity
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q]
    const i = c % nx,
      j = (c - i) / nx
    const cx = x0 + (i + 0.5) * res,
      cy = y0 + (j + 0.5) * res
    const d = Math.hypot(cx - x, cy - y)
    if (d < bestD && clear(cx, cy)) {
      bestD = d
      best = c
    }
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const a = i + di,
          b = j + dj
        if (a < 0 || b < 0 || a >= nx || b >= ny) continue
        const k = b * nx + a
        if (seen[k] || f.fits[k] !== 1) continue
        seen[k] = 1
        if (Math.hypot(x0 + (a + 0.5) * res - x, y0 + (b + 0.5) * res - y) <= NUDGE) queue.push(k)
      }
  }
  if (best < 0) return null
  const bi = best % nx
  return [x0 + (bi + 0.5) * res, y0 + ((best - bi) / nx + 0.5) * res]
}

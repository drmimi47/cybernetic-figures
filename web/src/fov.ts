import { api, type Sight } from './api'
import { materialIdHues } from './materialIds'

// Display > FOV (ADR 0060): each posed figure's field of view on the plan, from its eyes (head.ts) along
// its gaze (its facing turned by the head's turn in its posture). The field is a human visual field, not
// a camera's: both eyes see BINOCULAR degrees each side of the line of sight, one eye or the other out to
// MONOCULAR (Panero and Zelnik, Human Dimension and Interior Space: about 60° binocular and 94-104°
// monocular each side). Rays every STEP degrees run out to RANGE, the first cell the eyes cannot see
// across at their height (the API's sight mask: walls and solid sills above the eye stop sight, windows
// and open doors do not, as in Exterior Visibility), or the plan's outline: a ray out of a window or over
// a parapet ends where the open air begins. Only the turn of the head on the plan is used, not its tilt
// up or down. Each figure's field is in its own material-ID colour (`fieldColours`).

export const BINOCULAR = 60 // degrees each side of the line of sight: seen with both eyes
export const MONOCULAR = 100 // degrees each side: the edge of the visual field, seen with one eye
const RANGE = 12 // m: how far a ray is followed
const STEP = 0.5 // degrees between rays
const START = 0.3 // m: a ray starting inside something solid (eyes over a wall) may leave it within this
const LEVEL = 0.05 // m: eye heights are rounded to this, so figures of one height share a sight mask
const OPEN_AIR = 2 // a sight mask's value for the open air around the plan (1: seen across, 0: stops sight)

/** `n` fields' colours: material-ID colours (materialIds.ts) from the hue `start`, as far apart as `n`
 *  allows, so each figure's field reads apart from its neighbours'. */
export const fieldColours = (n: number, start: number) =>
  materialIdHues(n, start).map(({ h, l }) => `hsl(${h} 100% ${l}%)`)

/** The eye height (m) a sight mask is computed for. */
export const eyeLevel = (h: number) => Math.min(2.5, Math.max(0.2, Math.round(h / LEVEL) * LEVEL))
export const sightKey = (plan: string, h: number) => `${plan}|${eyeLevel(h).toFixed(2)}`

// the sight masks asked for, the current plan's only
const cache = new Map<string, Promise<Sight>>()
export function sightFor(plan: string, h: number): Promise<Sight> {
  const key = sightKey(plan, h)
  for (const k of cache.keys()) if (!k.startsWith(`${plan}|`)) cache.delete(k)
  let s = cache.get(key)
  if (!s) {
    s = api.sight(plan, eyeLevel(h))
    s.catch(() => cache.delete(key))
    cache.set(key, s)
  }
  return s
}

/** A field of view: the eye, and the end of each ray from the gaze's right edge to its left one
 *  (plan metres); the line of sight is ray `(ends.length - 1) / 2`. */
export interface Field {
  eye: [number, number]
  ends: [number, number][]
}

/** The field of view of an eye at (x, y) looking along `gaze` (radians, counter-clockwise from +x),
 *  `half` degrees each side, in `sight`. */
export function castField(sight: Sight, x: number, y: number, gaze: number, half = MONOCULAR): Field {
  const { x0, y0, res, nx, ny } = sight.grid
  const step = res / 2
  const n = Math.round(half / STEP)
  const ends: [number, number][] = []
  for (let i = -n; i <= n; i++) {
    const a = gaze + ((i * STEP) / 180) * Math.PI
    const dx = Math.cos(a),
      dy = Math.sin(a)
    let clear = false // left whatever the eye started in
    let t = 0
    for (; t < RANGE; t += step) {
      const ix = Math.floor((x + dx * t - x0) / res),
        iy = Math.floor((y + dy * t - y0) / res)
      // off the grid is the open air around the plan: the field ends at the plan's outline
      const cell = ix < 0 || iy < 0 || ix >= nx || iy >= ny ? OPEN_AIR : sight.see[iy * nx + ix]
      if (cell === OPEN_AIR) break
      if (cell > 0) clear = true
      else if (clear || t > START) break
    }
    ends.push([x + dx * Math.min(t, RANGE), y + dy * Math.min(t, RANGE)])
  }
  return { eye: [x, y], ends }
}

/** The rays of `f` within `half` degrees of its line of sight, as an SVG polygon's points (y flipped). */
export function fieldPoints(f: Field, half: number): string {
  const mid = (f.ends.length - 1) / 2
  const k = Math.min(mid, Math.round(half / STEP))
  const pts = [f.eye, ...f.ends.slice(mid - k, mid + k + 1)]
  return pts.map(([x, y]) => `${x.toFixed(3)},${(-y).toFixed(3)}`).join(' ')
}

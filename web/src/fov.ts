import type { PlanPolygons } from './api'
import { pathD } from './geometry'
import { materialIdHues } from './materialIds'

// The field of view (ADR 0060, 0086, 0089; Sense's, ADR 0101): each posed figure's field of view on the plan, from its posed head,
// by the API (sense/views.ts): the floor it sees, the part both eyes see, and the line of sight to where it
// ends. Each figure's field is in its own material-ID colour.

/** `n` fields' colours: material-ID colours (materialIds.ts) from the hue `start`, as far apart as `n`
 *  allows, so each figure's field reads apart from its neighbours'. */
export const fieldColours = (n: number, start: number) =>
  materialIdHues(n, start).map(({ h, l }) => `hsl(${h} 100% ${l}%)`)

// the vision z-buffer's falloff on the plan (ADR 0110), m along the floor from the eyes' plan point: full
// within arm's reach, where things are within touch, then falling fast (as the cube of the way across) to
// clear a few steps out, where things are still within a step or two
export const ZBUFFER_REACH = 0.875
export const ZBUFFER_CLEAR = 2.5

/** The vision z-buffer (ADR 0091, 0110) as a radial gradient about the eyes' plan point, over the floor the
 *  field of view sees: each stop's offset (a share of the radius, ZBUFFER_CLEAR) and priority there, 1 out to
 *  ZBUFFER_REACH and falling to 0 at ZBUFFER_CLEAR, clear beyond. `n` stops; the gradient is straight between
 *  them. (The backend's `View.priority` still ranks the whole field linearly.) */
export function zbufferStops(n = 24) {
  const radius = ZBUFFER_CLEAR
  const stops = Array.from({ length: n + 1 }, (_, k) => {
    const offset = k / n
    const t = Math.min(1, Math.max(0, (offset * radius - ZBUFFER_REACH) / (radius - ZBUFFER_REACH)))
    return { offset, priority: (1 - t) ** 3 }
  })
  return { radius, stops }
}

/** Plan polygons with holes (plan m, y up) as an SVG path (y flipped), to fill even-odd. */
export const planPath = (polygons: PlanPolygons) => pathD({ type: 'MultiPolygon', coordinates: polygons })

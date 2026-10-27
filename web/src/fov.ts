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

/** The vision z-buffer (ADR 0091, backend vision.py `View.priority`) as a radial gradient about the eyes'
 *  plan point: each stop's offset (a share of the radius out to the farthest floor seen) and priority there,
 *  1 at the nearest floor seen and 0 at the farthest, linear in the straight distance from eyes `h` m above
 *  the floor. `n` stops; the gradient is straight between them. */
export function zbufferStops([near, far]: [number, number], h: number, n = 16) {
  const radius = Math.sqrt(Math.max(far * far - h * h, 0))
  const stops = Array.from({ length: n + 1 }, (_, k) => {
    const offset = k / n
    const d = Math.hypot(offset * radius, h)
    return { offset, priority: Math.min(1, Math.max(0, (far - d) / Math.max(far - near, 1e-9))) }
  })
  return { radius, stops }
}

/** Plan polygons with holes (plan m, y up) as an SVG path (y flipped), to fill even-odd. */
export const planPath = (polygons: PlanPolygons) => pathD({ type: 'MultiPolygon', coordinates: polygons })

import type { MultiPolygon, Pt } from '../data'
import { VIEW, type Perceptant } from './perceptants'

/** A perceptant's field of view drawn small, for its entry in the agent log (display only, from v1's own field): the
 *  floor it sees and the part both eyes see, about its eyes, and its line of sight to where it ends. Turned as the
 *  window's camera turns the plan (VIEW), so it points the way the figure faces in the drawing, and on one scale for
 *  all of them, a log's out from the eyes, so a field a metre deep and one thirty metres deep both read: SIGHT_RIM
 *  metres reach the rim, and faint rings mark SIGHT_RINGS. */

/** m at the mark's rim */
export const SIGHT_RIM = 40
/** m: the faint rings drawn for scale */
export const SIGHT_RINGS = [1, 10]
/** m: the longest piece of an edge drawn straight (a straight edge bends on a log scale) */
const PIECE = 0.3
/** the most pieces one edge is cut into */
const PIECES = 48

const D = Math.PI / 180

/** px from the centre: how far a point `d` m from the eyes lands on a mark of radius `r` px */
export const sightRadius = (d: number, r: number) => (r * Math.log1p(Math.min(Math.max(d, 0), SIGHT_RIM))) / Math.log1p(SIGHT_RIM)

/** px from the mark's centre (x right, y down) of a point `dx`, `dy` plan m from the eyes, on a mark of radius `r` px:
 *  turned as the camera turns the plan (north up and a little to the left, east to the right and a little up). */
export function sightPoint(dx: number, dy: number, r: number): Pt {
  const d = Math.hypot(dx, dy)
  if (d < 1e-9) return [0, 0]
  const a = VIEW.az * D
  const sx = dx * Math.cos(a) + dy * Math.sin(a)
  const sy = dy * Math.cos(a) - dx * Math.sin(a)
  const k = sightRadius(d, r) / d
  return [sx * k, -sy * k]
}

/** An SVG path of a field's polygons about `eye`, each edge cut into pieces so it bends as the scale does */
function path(mp: MultiPolygon, eye: Pt, r: number): string {
  const out: string[] = []
  for (const poly of mp) {
    for (const ring of poly) {
      if (ring.length < 3) continue
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]
        const n = Math.max(1, Math.min(PIECES, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / PIECE)))
        for (let k = 0; k < n; k++) {
          const t = k / n
          const [x, y] = sightPoint(a[0] + (b[0] - a[0]) * t - eye[0], a[1] + (b[1] - a[1]) * t - eye[1], r)
          out.push(`${i === 0 && k === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
        }
      })
      out.push('Z')
    }
  }
  return out.join('')
}

export interface SightMark {
  /** the floor it sees, and the part both eyes see (SVG paths, px about the centre) */
  field: string
  both: string
  /** where its line of sight ends (px about the centre) */
  end: Pt
  /** px: the scale's rings */
  rings: number[]
}

/** A perceptant's sight mark, `r` px in radius */
export function sightMark(p: Pick<Perceptant, 'eye' | 'view'>, r: number): SightMark {
  const eye: Pt = [p.eye[0], p.eye[1]]
  return {
    field: path(p.view.outline, eye, r),
    both: path(p.view.binocular, eye, r),
    end: sightPoint(p.view.gaze[0] - eye[0], p.view.gaze[1] - eye[1], r),
    rings: SIGHT_RINGS.map((m) => sightRadius(m, r)),
  }
}

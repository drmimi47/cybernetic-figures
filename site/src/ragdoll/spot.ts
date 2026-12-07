import { P, type Point } from './body'

/** Where on the figure a click lands, for the reaction it plays (react.ts `reactionFor`): the head or the face (a
 *  flinch), the chest or a shoulder (a stumble back: the author, 2026-12-06, only there), anywhere else (a wave back).
 *  Each zone is a capsule between two of the body's points (body.ts), and a click is inside it when the pointer's ray
 *  passes within its radius (times the pointer's slack, wider for a finger), whatever part is in front: so a forearm
 *  across the chest still counts as the chest. The face is asked first. Pure, so tests/ragdoll.test.ts can hold it. */

export type Spot = 'face' | 'chest' | 'body'

/** a zone: two points, a radius (m), and the share of the way from the first to the second where it begins */
export type Zone = readonly [Point, Point, number, number]

/** m: the head's reach, from the head joint to the skull; generous, so a finger finds it */
export const HEAD_R = 0.13

/** the head and the face */
export const FACE_ZONES: readonly Zone[] = [['head', 'skull', HEAD_R, 0]]

/** the chest (the trunk from under the breastbone up to the neck, not the belly) and the shoulders (a capsule from one
 *  shoulder joint to the other, its round ends taking in the ball of each shoulder) */
export const CHEST_ZONES: readonly Zone[] = [
  ['spine', 'neck', 0.14, 0.35],
  ['shoulderL', 'shoulderR', 0.085, 0],
]

/** The nearest approach of a ray (origin `o`, unit direction `d`) to the segment between points `a` and `b` of `pts`
 *  (x, y, z in turn), the segment taken from share `from` of its length on: `gap` (m) between them, `t` the share of
 *  the way along the segment, `s` the distance along the ray (never behind its origin). Writes into `out`. */
export function rayToSegment(
  o: ArrayLike<number>,
  d: ArrayLike<number>,
  pts: ArrayLike<number>,
  a: number,
  b: number,
  from: number,
  out: { gap: number; t: number; s: number },
): void {
  const ax = pts[a * 3]
  const ay = pts[a * 3 + 1]
  const az = pts[a * 3 + 2]
  const ux = pts[b * 3] - ax
  const uy = pts[b * 3 + 1] - ay
  const uz = pts[b * 3 + 2] - az
  const wx = o[0] - ax
  const wy = o[1] - ay
  const wz = o[2] - az
  const bb = d[0] * ux + d[1] * uy + d[2] * uz
  const cc = ux * ux + uy * uy + uz * uz
  const dd = d[0] * wx + d[1] * wy + d[2] * wz
  const ee = ux * wx + uy * wy + uz * wz
  const den = cc - bb * bb
  let t = den > 1e-9 ? (ee - bb * dd) / den : 0
  t = Math.max(from, Math.min(1, t))
  const s = Math.max(0, t * bb - dd)
  const gx = o[0] + d[0] * s - (ax + ux * t)
  const gy = o[1] + d[1] * s - (ay + uy * t)
  const gz = o[2] + d[2] * s - (az + uz * t)
  out.gap = Math.sqrt(gx * gx + gy * gy + gz * gz)
  out.t = t
  out.s = s
}

const near = { gap: 0, t: 0, s: 0 }

function inside(zones: readonly Zone[], o: ArrayLike<number>, d: ArrayLike<number>, pts: ArrayLike<number>, slack: number): boolean {
  for (const [a, b, r, from] of zones) {
    rayToSegment(o, d, pts, P[a], P[b], from, near)
    if (near.gap <= r * slack) return true
  }
  return false
}

/** Where a ray from the pointer lands on the figure whose points are `pts` (it is assumed to land on it at all). */
export function spotOf(o: ArrayLike<number>, d: ArrayLike<number>, pts: ArrayLike<number>, slack = 1): Spot {
  if (inside(FACE_ZONES, o, d, pts, slack)) return 'face'
  if (inside(CHEST_ZONES, o, d, pts, slack)) return 'chest'
  return 'body'
}

import type { Placement } from './api'
import { fromIn } from './units'

/** Who is placed: each user type sets a person's shoulder width (inches) (ADR 0035, 0036).
 *  Rounded typical widths, one per type; adult is ADR 0019's 19". */
export const USER_TYPES = [
  { id: 'child', label: 'Child', shoulder: 12 },
  { id: 'teenager', label: 'Teenager', shoulder: 16 },
  { id: 'adult', label: 'Adult', shoulder: 19 },
  { id: 'elderly', label: 'Elderly', shoulder: 18 },
] as const
export type UserTypeId = (typeof USER_TYPES)[number]['id']

/** No user type: the person's size is the shoulder width alone (the default, ADR 0037). */
export const UNSPECIFIED = 'Unspecified'

/** Display name of a user type, or UNSPECIFIED. */
export const typeLabel = (id: UserTypeId | null) => USER_TYPES.find((t) => t.id === id)?.label ?? UNSPECIFIED

/** Body radius (m) of a user type. */
export const radiusOf = (id: UserTypeId) => fromIn(USER_TYPES.find((t) => t.id === id)!.shoulder) / 2

/** People whose bodies overlap another's (centre distance < sum of radii); `skip` people (hidden) are
 *  left out. */
export function overlapping(placements: Placement[], radii: number[], skip: ReadonlySet<number> = new Set()): Set<number> {
  const out = new Set<number>()
  for (let i = 0; i < placements.length; i++) {
    if (skip.has(i)) continue
    for (let j = i + 1; j < placements.length; j++) {
      if (skip.has(j)) continue
      const d = Math.hypot(placements[i].x - placements[j].x, placements[i].y - placements[j].y)
      if (d < radii[i] + radii[j] - 1e-6) { out.add(i); out.add(j) }
    }
  }
  return out
}

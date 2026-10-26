import type { Placement } from './api'
import { fromIn } from './units'

/** Participant types (ADR 0049; "user types" in ADR 0035, 0036): a seed given one becomes that participant,
 *  sized by its shoulder width (inches). Rounded typical widths, one per type; adult is ADR 0019's 19".
 *  `height` (inches, rounded) and the shoulder width size its mannequin (ADR 0053, 0054): the mean of the
 *  male and female figures, so the figure stays genderless. Child = age 8 and teenager = age 14 (CDC 2000
 *  stature-for-age medians, 128.0 and 162.3 cm), adult = 20 and over and elderly = 80 and over (NHANES
 *  2015-2018 means, Fryar et al. 2021, tables 9 and 11: 168.3 and 163.0 cm). */
export const USER_TYPES = [
  { id: 'child', label: 'Child', shoulder: 12, height: 50 },
  { id: 'teenager', label: 'Teenager', shoulder: 16, height: 64 },
  { id: 'adult', label: 'Adult', shoulder: 19, height: 66 },
  { id: 'elderly', label: 'Elderly', shoulder: 18, height: 64 },
] as const
export type UserTypeId = (typeof USER_TYPES)[number]['id']

/** No participant type: the dot is a plain seed at the default body, with no width or aid of its own (the
 *  default, ADR 0037, 0049, 0069); a seed may later become something other than a person. */
export const UNSPECIFIED = 'Seed'

/** Display name of a participant type, or UNSPECIFIED (a plain seed). */
export const typeLabel = (id: UserTypeId | null) => USER_TYPES.find((t) => t.id === id)?.label ?? UNSPECIFIED

/** Mobility aid: the person takes a wheelchair's clear floor space, 30" wide (ADA 2010 305.3: 30" x 48").
 *  Bodies are circles, so the 48" length is left out; 30" still passes 32" doors and 36" routes
 *  (ADA 404.2.3, 403.5.1), where a 48" circle would not (ADR 0043). */
export const AID_WIDTH = 30 // in
export const AID_RADIUS = fromIn(AID_WIDTH) / 2

/** Body radius (m) of a user type. */
export const radiusOf = (id: UserTypeId) => fromIn(USER_TYPES.find((t) => t.id === id)!.shoulder) / 2

/** Standing height (m) of a user type: a participant's default (Participant type > body height, ADR 0070). */
export const heightOf = (id: UserTypeId) => fromIn(USER_TYPES.find((t) => t.id === id)!.height)

/** People whose bodies overlap another's (centre distance < sum of radii); `skip` people (hidden) are
 *  left out. */
export function overlapping(
  placements: Placement[],
  radii: number[],
  skip: ReadonlySet<number> = new Set(),
): Set<number> {
  const out = new Set<number>()
  for (let i = 0; i < placements.length; i++) {
    if (skip.has(i)) continue
    for (let j = i + 1; j < placements.length; j++) {
      if (skip.has(j)) continue
      const d = Math.hypot(placements[i].x - placements[j].x, placements[i].y - placements[j].y)
      if (d < radii[i] + radii[j] - 1e-6) {
        out.add(i)
        out.add(j)
      }
    }
  }
  return out
}

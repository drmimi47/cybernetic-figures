import { FIG } from './shapes'

/** The figures' bodies: v1's participant types at their measured sizes (ADR 0035, 0043, 0053, 0070), and the
 *  proportions a body of that stature has. */

export type BodyType = 'child' | 'teen' | 'adult' | 'elderly' | 'wheelchair'

export interface Body {
  type: BodyType
  /** m, standing height (a wheelchair user's when standing) */
  stature: number
  /** m, body width: shoulder breadth for walkers, the chair's 30" clear width is the aid's (ADR 0043) */
  breadth: number
  /** head height as a share of stature: 1/7.5 for an adult, 1/6.4 for a child */
  head: number
  /** hip joint height as a share of stature */
  hip: number
  /** shoulder joint height as a share of stature */
  shoulder: number
  /** limb girth relative to the canonical adult's */
  girth: number
  /** m, eye height when standing (the figure's own eyes; a seated figure's is lower, see eyeHeight) */
  eye: number
  label: string
}

const inch = 0.0254

/** v1's types (web/src/userTypes.ts): mean statures from CDC / NHANES, body widths from ADR 0035. The head, hip and
 *  shoulder shares are the lay figure's (rig.ts FIG, since 2026-12-03): the adult's are its own, and each other type
 *  keeps the difference it had from the adult before (a child's head a larger share, its hips lower). Until then the
 *  heads were 1/7.5 of an adult (now 1/7.09), the hips 0.53 and the shoulders 0.818 (the shoulder's top; now the
 *  joint's own height). */
const HEAD = FIG.head * 7.5
export const BODIES: Record<BodyType, Body> = {
  child: { type: 'child', stature: 50 * inch, breadth: 12 * inch, head: HEAD / 6.4, hip: 0.4855, shoulder: 0.7815, girth: 0.86, eye: 0, label: 'Child' },
  teen: { type: 'teen', stature: 64 * inch, breadth: 16 * inch, head: HEAD / 7.2, hip: 0.5205, shoulder: 0.7965, girth: 0.9, eye: 0, label: 'Teenager' },
  adult: { type: 'adult', stature: 66 * inch, breadth: 19 * inch, head: FIG.head, hip: FIG.hip, shoulder: FIG.shoulder, girth: 1, eye: 0, label: 'Adult' },
  elderly: { type: 'elderly', stature: 64 * inch, breadth: 18 * inch, head: HEAD / 7.4, hip: 0.5205, shoulder: 0.7915, girth: 0.97, eye: 0, label: 'Elderly' },
  wheelchair: {
    type: 'wheelchair',
    stature: 66 * inch,
    breadth: 30 * inch,
    head: FIG.head,
    hip: FIG.hip,
    shoulder: FIG.shoulder,
    girth: 1,
    eye: 0,
    label: 'Wheelchair user',
  },
}
for (const b of Object.values(BODIES)) {
  // the eyes sit 0.48 of the head below the crown: 0.932 of stature for an adult (rig.ts `eye`)
  b.eye = b.stature * (1 - b.head * 0.48)
}

/** m: a seated figure's eye height (a wheelchair user's), from its seat height. */
export function seatedEye(body: Body, seat = 0.48): number {
  // hip joint above the seat, then up the trunk to the eyes
  return seat + 0.075 * (body.stature / 1.7) + (body.eye - body.hip * body.stature) - 0.02
}

export const fmtFtIn = (m: number) => {
  const total = Math.round(m / inch)
  return `${Math.floor(total / 12)}'${total % 12}"`
}

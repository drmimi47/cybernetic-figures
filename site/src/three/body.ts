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

/** v1's types (web/src/userTypes.ts): mean statures from CDC / NHANES, body widths from ADR 0035. */
export const BODIES: Record<BodyType, Body> = {
  child: { type: 'child', stature: 50 * inch, breadth: 12 * inch, head: 1 / 6.4, hip: 0.49, shoulder: 0.8, girth: 0.86, eye: 0, label: 'Child' },
  teen: { type: 'teen', stature: 64 * inch, breadth: 16 * inch, head: 1 / 7.2, hip: 0.525, shoulder: 0.815, girth: 0.9, eye: 0, label: 'Teenager' },
  adult: { type: 'adult', stature: 66 * inch, breadth: 19 * inch, head: 1 / 7.5, hip: 0.53, shoulder: 0.818, girth: 1, eye: 0, label: 'Adult' },
  elderly: { type: 'elderly', stature: 64 * inch, breadth: 18 * inch, head: 1 / 7.4, hip: 0.525, shoulder: 0.81, girth: 0.97, eye: 0, label: 'Elderly' },
  wheelchair: { type: 'wheelchair', stature: 66 * inch, breadth: 30 * inch, head: 1 / 7.5, hip: 0.53, shoulder: 0.818, girth: 1, eye: 0, label: 'Wheelchair user' },
}
for (const b of Object.values(BODIES)) {
  // eyes sit 0.06 of the head below the crown's half: about 0.936 of stature for an adult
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

/** Display units: the backend and PlanModel work in metres; the workbench shows feet and inches. */
export const M_PER_FT = 0.3048
const M_PER_IN = 0.0254

export const toFt = (m: number) => m / M_PER_FT
export const fromFt = (ft: number) => ft * M_PER_FT
export const toIn = (m: number) => m / M_PER_IN
export const fromIn = (inch: number) => inch * M_PER_IN

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/** Architectural dimension to the nearest 1/8": 0.25 m -> 9 7/8" · 3.2 m -> 10'-6" · 1.525 m -> 5'-0" */
export function feetInches(m: number): string {
  const eighths = Math.round(toIn(Math.abs(m)) * 8)
  const sign = m < 0 ? '-' : ''
  const ft = Math.floor(eighths / 96)
  const whole = Math.floor((eighths % 96) / 8)
  const frac = eighths % 8
  const g = gcd(frac, 8)
  const fracStr = frac ? `${frac / g}/${8 / g}` : ''
  const inches = whole && fracStr ? `${whole} ${fracStr}` : fracStr || `${whole}`
  return ft ? `${sign}${ft}'-${inches}"` : `${sign}${inches}"`
}

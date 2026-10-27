/** `n` material-ID colours, fully saturated: hues (degrees) spread evenly around the wheel from `start`,
 *  lightness (%) alternating between neighbouring hues. */
export const materialIdHues = (n: number, start: number) =>
  Array.from({ length: n }, (_, i) => ({ h: (start + (i * 360) / n) % 360, l: i % 2 ? 62 : 45 }))

/** Hues (degrees) dealt by the Display chips: doors, windows, the
 *  entrance and the walkable floor a new one each time their Display chip is switched on, people (the
 *  placement seeds) one per Populate; the fields of view (Display > Field of view) start from a new one each
 *  time that option is switched on. */
export type FeatureHues = Partial<Record<'door' | 'window' | 'entrance' | 'walkable' | 'person' | 'fov', number>>
// hues of the undealt defaults (index.css --door / --entrance orange, --accent blue; windows are grey) and
// of the overlap red
const DEFAULT_HUE: FeatureHues = { door: 20, entrance: 20, person: 210 }
const OVERLAP_HUE = 0
// a dealt hue stays this far (degrees) from the others on the plan, so doors, windows and people stay told apart
const CLEAR = 30

const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b) % 360, 360 - (Math.abs(a - b) % 360))

/** A random fully saturated hue at least CLEAR degrees from each of `others`. */
function featureHue(others: number[]): number {
  let h = Math.random() * 360
  for (let k = 0; k < 64 && others.some((o) => hueGap(h, o) < CLEAR); k++) h = Math.random() * 360
  return h
}

/** A new hue for `f`, clear of the other features' hues and the people's; for people also clear of the
 *  overlap red (their previous hue is among the others, so each arrangement visibly changes colour). */
export function dealHue(f: keyof FeatureHues, hues: FeatureHues = {}): number {
  const features = (['door', 'window', 'entrance', 'walkable'] as const).filter((g) => g !== f)
  const others = features.flatMap((g) => hues[g] ?? DEFAULT_HUE[g] ?? [])
  return featureHue([...others, hues.person ?? DEFAULT_HUE.person!, ...(f === 'person' ? [OVERLAP_HUE] : [])])
}

/** The CSS colour of a dealt hue (dark enough to read on the white plan and the light heatmap). */
export const hueColour = (h: number) => `hsl(${h} 100% 45%)`

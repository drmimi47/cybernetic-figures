/** Plan features coloured separately in debug view; each is a CSS variable used in index.css. */
const DEBUG_FEATURES = ['wall', 'wall-outline', 'window', 'door', 'door-unused', 'entrance', 'joint', 'person'] as const
export type DebugPalette = Record<(typeof DEBUG_FEATURES)[number], string>

/** Material-ID colours, as render software tints each material: fully saturated hues spread evenly
 *  around the colour wheel from a random start and dealt to the features in random order, so every
 *  click gives a new set and no two features are closer than 360/8 degrees. Lightness alternates
 *  between neighbouring hues so they also differ in brightness. */
export function materialIdPalette(): DebugPalette {
  const n = DEBUG_FEATURES.length
  const start = Math.random() * 360
  const colours = Array.from({ length: n }, (_, i) => `hsl(${(start + (i * 360) / n) % 360} 100% ${i % 2 ? 62 : 45}%)`)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[colours[i], colours[j]] = [colours[j], colours[i]]
  }
  return Object.fromEntries(DEBUG_FEATURES.map((f, i) => [f, colours[i]])) as DebugPalette
}

/** Hues (degrees) dealt outside debug view, as the debug chip deals a new palette: doors, windows and the
 *  entrance a new one each time their Display chip is switched on, people (the placement seeds) one per
 *  Populate. */
export type FeatureHues = Partial<Record<'door' | 'window' | 'entrance' | 'person', number>>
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
  const features = (['door', 'window', 'entrance'] as const).filter((g) => g !== f)
  const others = features.flatMap((g) => hues[g] ?? DEFAULT_HUE[g] ?? [])
  return featureHue([...others, hues.person ?? DEFAULT_HUE.person!, ...(f === 'person' ? [OVERLAP_HUE] : [])])
}

/** The CSS colour of a dealt hue (dark enough to read on the white plan and the light heatmap). */
export const hueColour = (h: number) => `hsl(${h} 100% 45%)`

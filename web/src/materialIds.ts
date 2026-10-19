/** Plan features coloured separately in debug view; each is a CSS variable used in index.css. */
const DEBUG_FEATURES = ['wall', 'wall-outline', 'window', 'door', 'door-unused', 'entrance', 'joint'] as const
export type DebugPalette = Record<(typeof DEBUG_FEATURES)[number], string>

/** Material-ID colours, as render software tints each material: fully saturated hues spread evenly
 *  around the colour wheel from a random start and dealt to the features in random order, so every
 *  click gives a new set and no two features are closer than 360/7 degrees. Lightness alternates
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

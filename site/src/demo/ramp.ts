/** How the demo window draws the layers on the plan: as v1's workbench draws them (web/src/colormap.ts, its Syntax
 *  step's heatmap; docs/results/2026-10-18-layer-colour-and-populate-audit.md). One ramp for every layer, on the
 *  absolute value: black at 0 (walls, no reason for a figure) to white at 1, linear, no stretch per layer and no contour
 *  lines; the shown layers mixed as their mean weighted by influence (data.ts `mixField`, v1's `combineLayers`), painted
 *  on the floor and under the walls (the export's wall fill), the whole sheet at the opacity of the layers laid as
 *  sheets of their influence each, 1 - prod(1 - w) (v1's `stackOpacity`, ADR 0045). Drawn from v1's own grid (1"
 *  cells) and smoothed as it is scaled. Colour-ready: the ramp is data (`LAYER_RAMP`), any number of stops, so the
 *  layers take another ramp by changing it here. Kept free of components and of the DOM, so the tests can read it. */

export interface RampStop {
  /** the value it stands at, 0..1 */
  at: number
  /** #rrggbb */
  color: string
}

/** v1's ramp (web/src/colormap.ts `gradientCss` and `grey`): black at 0, white at 1. */
export const LAYER_RAMP: readonly RampStop[] = [
  { at: 0, color: '#000000' },
  { at: 1, color: '#ffffff' },
]

/** The ramp as v1 writes it for its scale bar (`gradientCss`), stops evenly spaced. */
export const rampCss = (stops: readonly RampStop[] = LAYER_RAMP) => `linear-gradient(to right, ${stops.map((s) => s.color).join(', ')})`

const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

/** The ramp as 256 colours (r, g, b each), entry k for the value k / 255, linear between stops: v1 rounds a value to
 *  its grey level (`grey`: round(v * 255)), so the canvas looks a value up by the same rounding. */
export function rampLut(stops: readonly RampStop[] = LAYER_RAMP): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 3)
  const s = [...stops].sort((a, b) => a.at - b.at)
  const cs = s.map((x) => rgbOf(x.color))
  for (let k = 0; k < 256; k++) {
    const v = k / 255
    let j = 0
    while (j < s.length - 2 && v > s[j + 1].at) j++
    const a = s[j]
    const b = s[Math.min(j + 1, s.length - 1)]
    const t = b.at > a.at ? Math.max(0, Math.min(1, (v - a.at) / (b.at - a.at))) : 0
    for (let c = 0; c < 3; c++) lut[k * 3 + c] = Math.round(cs[j][c] + (cs[Math.min(j + 1, s.length - 1)][c] - cs[j][c]) * t)
  }
  return lut
}

/** The opacity of layers drawn as sheets of opacity `w` each (0..1): 1 - prod(1 - w) (v1's `stackOpacity`). A layer
 *  hidden counts as 0. */
export function stackOpacity(weights: readonly number[]): number {
  return 1 - weights.reduce((a, w) => a * (1 - Math.max(0, Math.min(1, w))), 1)
}

/** The mixed values painted through the ramp into `out` (RGBA, the grid's rows as they come), opaque where `region`
 *  holds and clear elsewhere (v1's `rasterToDataURL`). */
export function paintRamp(values: ArrayLike<number>, region: ArrayLike<number>, out: Uint8ClampedArray, lut: Uint8ClampedArray = rampLut()): void {
  for (let i = 0; i < values.length; i++) {
    const o = i * 4
    if (!region[i]) {
      out[o + 3] = 0
      continue
    }
    const k = Math.round(Math.min(1, Math.max(0, values[i])) * 255) * 3
    out[o] = lut[k]
    out[o + 1] = lut[k + 1]
    out[o + 2] = lut[k + 2]
    out[o + 3] = 255
  }
}

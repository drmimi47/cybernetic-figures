// Colour ramp and raster -> image conversion.
// Greys, black = 0 (walls, unsuitable) -> white = 1; see docs/results/2026-10-18-layer-colour-and-populate-audit.md.

/** Grey level 0-255 for a value in [0, 1]. */
const grey = (t: number) => Math.round(Math.min(1, Math.max(0, t)) * 255)

export const gradientCss = 'linear-gradient(to right, #000000, #ffffff)'

/** A layer as drawn: the room floor plus wall cells filled from their nearest floor cell (`LayerData.wallFill`),
 *  so the heatmap runs under the drawn walls without gaps. Returns values and the region to paint. */
export function withWallFill(
  values: ArrayLike<number>,
  domain: ArrayLike<number>,
  fill: { cells: Int32Array; from: Int32Array },
) {
  const v = Float32Array.from(values)
  const region = Uint8Array.from(domain)
  for (let k = 0; k < fill.cells.length; k++) {
    v[fill.cells[k]] = values[fill.from[k]]
    region[fill.cells[k]] = 1
  }
  return { values: v, region }
}

/** Weights of a mean: each layer's influence, or all alike when every influence is 0 (no layer guides). */
const meanWeights = (influence: number[]) => (influence.some((w) => w > 0) ? influence : influence.map(() => 1))

/** Several layers combined as Populate samples them (backend field/compose.py `combine`, ADR 0026, 0045):
 *  their mean weighted by influence (0-1 each), each with its wall fill. */
export function combineLayers(
  layers: ArrayLike<number>[],
  influence: number[],
  domain: ArrayLike<number>,
  fill: { cells: Int32Array; from: Int32Array },
) {
  const filled = layers.map((l) => withWallFill(l, domain, fill))
  const w = meanWeights(influence)
  const total = w.reduce((a, x) => a + x, 0)
  const out = { values: new Float32Array(filled[0].values.length), region: filled[0].region }
  for (let k = 0; k < out.values.length; k++) {
    let s = 0
    for (let j = 0; j < filled.length; j++) s += w[j] * filled[j].values[k]
    out.values[k] = s / total
  }
  return out
}

/** The same rule for one cell (inspector). With every influence 0 Populate treats every spot alike (1). */
export function combineValues(values: number[], influence: number[]): number {
  if (!influence.some((w) => w > 0)) return 1
  return values.reduce((a, v, j) => a + influence[j] * v, 0) / influence.reduce((a, x) => a + x, 0)
}

/** Opacity of layers drawn as sheets of opacity `influence` each (ADR 0045): 1 - prod(1 - w). Their colours
 *  mix by weight (`combineLayers`), so no layer covers another. */
export function stackOpacity(influence: number[]): number {
  return 1 - influence.reduce((a, w) => a * (1 - w), 1)
}

/** Render a [ny, nx] row-major raster (iy = 0 at the bottom, values in [0, 1]) to a data URL. */
export function rasterToDataURL(
  values: ArrayLike<number>,
  region: ArrayLike<number> | null,
  nx: number,
  ny: number,
): string {
  const canvas = document.createElement('canvas')
  canvas.width = nx
  canvas.height = ny
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(nx, ny)
  for (let row = 0; row < ny; row++) {
    const iy = ny - 1 - row
    for (let ix = 0; ix < nx; ix++) {
      const i = iy * nx + ix
      const o = (row * nx + ix) * 4
      if (region && !region[i]) {
        img.data[o + 3] = 0
        continue
      }
      const v = grey(values[i])
      img.data[o] = v
      img.data[o + 1] = v
      img.data[o + 2] = v
      img.data[o + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return canvas.toDataURL()
}

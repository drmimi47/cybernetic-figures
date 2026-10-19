// Colour ramp and raster -> image conversion.
// Greys, black = 0 (walls, unsuitable) -> white = 1; see docs/results/2026-10-18-layer-colour-and-populate-audit.md.

/** Grey level 0-255 for a value in [0, 1]. */
const grey = (t: number) => Math.round(Math.min(1, Math.max(0, t)) * 255)

export const gradientCss = 'linear-gradient(to right, #000000, #ffffff)'

/** A layer as drawn: the room floor plus wall cells filled from their nearest floor cell (`LayerData.wallFill`),
 *  so the heatmap runs under the drawn walls without gaps. Returns values and the region to paint. */
export function withWallFill(values: ArrayLike<number>, domain: ArrayLike<number>, fill: { cells: Int32Array; from: Int32Array }) {
  const v = Float32Array.from(values)
  const region = Uint8Array.from(domain)
  for (let k = 0; k < fill.cells.length; k++) {
    v[fill.cells[k]] = values[fill.from[k]]
    region[fill.cells[k]] = 1
  }
  return { values: v, region }
}

/** Several layers combined as Populate samples them (backend field/compose.py `combine`, ADR 0026): their
 *  unweighted mean, every layer alike, each with its wall fill. */
export function combineLayers(layers: ArrayLike<number>[], domain: ArrayLike<number>, fill: { cells: Int32Array; from: Int32Array }) {
  const filled = layers.map((l) => withWallFill(l, domain, fill))
  const out = { values: new Float32Array(filled[0].values.length), region: filled[0].region }
  for (let k = 0; k < out.values.length; k++) {
    let s = 0
    for (const l of filled) s += l.values[k]
    out.values[k] = s / filled.length
  }
  return out
}

/** The same rule for one cell (inspector). */
export function combineValues(values: number[]): number {
  return values.reduce((a, v) => a + v, 0) / values.length
}

/** Render a [ny, nx] row-major raster (iy = 0 at the bottom, values in [0, 1]) to a data URL. */
export function rasterToDataURL(values: ArrayLike<number>, region: ArrayLike<number> | null, nx: number, ny: number): string {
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
      if (region && !region[i]) { img.data[o + 3] = 0; continue }
      const v = grey(values[i])
      img.data[o] = v; img.data[o + 1] = v; img.data[o + 2] = v; img.data[o + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return canvas.toDataURL()
}

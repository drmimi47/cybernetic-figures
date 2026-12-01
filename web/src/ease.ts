/** Ease in and out (cubic), t in [0, 1]: the demo's cursor and the plan's glide back to its fit. */
export const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

/** A view box [x, y, w, h] part way (`t` in [0, 1], eased) from `a` to `b`: the centre moves in a line and
 *  the scale changes geometrically, so a zoom out and a pan read as one steady move. */
export function viewBetween(
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
  t: number,
): [number, number, number, number] {
  const e = ease(t)
  const w = a[2] * (b[2] / a[2]) ** e,
    h = a[3] * (b[3] / a[3]) ** e
  const cx = a[0] + a[2] / 2 + (b[0] + b[2] / 2 - (a[0] + a[2] / 2)) * e
  const cy = a[1] + a[3] / 2 + (b[1] + b[3] / 2 - (a[1] + a[3] / 2)) * e
  return [cx - w / 2, cy - h / 2, w, h]
}

/** How far view box `a` is from `b`, relative to `b`'s size (0: the same view). */
export function viewDistance(a: readonly number[], b: readonly number[]): number {
  const s = Math.max(b[2], b[3])
  return Math.max(...a.map((x, i) => Math.abs(x - b[i]) / s))
}

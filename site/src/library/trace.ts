/** A mask traced to its outline (the film's shot 2, library/scene.ts `standOutline`): the edge where a coverage grid
 *  crosses half, found by marching squares (each corner's value read between its samples, so the line lies on the
 *  edge to a fraction of a sample) and joined into closed loops, the holes included. Pure. */

/** `v`: a `w` x `h` grid of coverage, 0..1, row by row from the top; sample (i, j) stands at (ox + (i + 0.5) * cell,
 *  oy + (j + 0.5) * cell). The edge at `level`, as an SVG path of closed loops, in the same units as ox, oy and cell. */
export function traceMask(v: ArrayLike<number>, w: number, h: number, { level = 0.5, cell = 1, ox = 0, oy = 0, smoothing = 0 } = {}): string {
  // the grid padded with an empty sample all round, so every loop closes
  const W = w + 2
  const H = h + 2
  const g = new Float32Array(W * H)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) g[(j + 1) * W + i + 1] = v[j * w + i]
  const at = (i: number, j: number) => g[j * W + i]
  // an edge's key: the horizontal one from sample (i, j) to (i + 1, j), or the vertical one from (i, j) to (i, j + 1)
  const hk = (i: number, j: number) => (j * W + i) * 2
  const vk = (i: number, j: number) => (j * W + i) * 2 + 1
  const point = new Map<number, [number, number]>()
  const cross = (a: number, b: number) => (Math.abs(b - a) < 1e-9 ? 0.5 : (level - a) / (b - a))
  const edgePoint = (key: number): [number, number] => {
    let p = point.get(key)
    if (p) return p
    const k = key >> 1
    const i = k % W
    const j = (k - i) / W
    if (key & 1) {
      const f = cross(at(i, j), at(i, j + 1))
      p = [i, j + f]
    } else {
      const f = cross(at(i, j), at(i + 1, j))
      p = [i + f, j]
    }
    point.set(key, p)
    return p
  }
  const segs: [number, number][] = []
  for (let j = 0; j < H - 1; j++)
    for (let i = 0; i < W - 1; i++) {
      const a = at(i, j) >= level ? 8 : 0
      const b = at(i + 1, j) >= level ? 4 : 0
      const c = at(i + 1, j + 1) >= level ? 2 : 0
      const d = at(i, j + 1) >= level ? 1 : 0
      const n = a | b | c | d
      if (n === 0 || n === 15) continue
      const T = hk(i, j)
      const B = hk(i, j + 1)
      const L = vk(i, j)
      const R = vk(i + 1, j)
      const mid = (at(i, j) + at(i + 1, j) + at(i + 1, j + 1) + at(i, j + 1)) / 4 >= level
      switch (n) {
        case 1:
        case 14:
          segs.push([L, B])
          break
        case 2:
        case 13:
          segs.push([B, R])
          break
        case 3:
        case 12:
          segs.push([L, R])
          break
        case 4:
        case 11:
          segs.push([T, R])
          break
        case 6:
        case 9:
          segs.push([T, B])
          break
        case 7:
        case 8:
          segs.push([L, T])
          break
        case 5:
          // the two inside corners (top right, bottom left) joined through the middle, or apart
          if (mid) segs.push([L, T], [B, R])
          else segs.push([T, R], [L, B])
          break
        case 10:
          if (mid) segs.push([T, R], [L, B])
          else segs.push([L, T], [B, R])
          break
      }
    }
  // each edge's segments (two at most), then the loops walked from segment to segment
  const by = new Map<number, number[]>()
  segs.forEach(([p, q], s) => {
    for (const e of [p, q]) {
      const l = by.get(e)
      if (l) l.push(s)
      else by.set(e, [s])
    }
  })
  const used = new Uint8Array(segs.length)
  const out: string[] = []
  for (let s0 = 0; s0 < segs.length; s0++) {
    if (used[s0]) continue
    used[s0] = 1
    const start = segs[s0][0]
    let e = segs[s0][1]
    const loop = [edgePoint(start), edgePoint(e)]
    for (;;) {
      const next = (by.get(e) ?? []).find((s) => !used[s])
      if (next === undefined) break
      used[next] = 1
      e = segs[next][0] === e ? segs[next][1] : segs[next][0]
      if (e === start) break
      loop.push(edgePoint(e))
    }
    const pts = relax(loop, smoothing)
    out.push(`M${pts.map(([x, y]) => `${(ox + (x - 0.5) * cell).toFixed(2)} ${(oy + (y - 0.5) * cell).toFixed(2)}`).join('L')}Z`)
  }
  return out.join('')
}

/** A closed loop's points each drawn a quarter of the way to its two neighbours' middle, `n` times over: the samples'
 *  steps eased out of the line, which moves it by well under a sample. Pure. */
export function relax(loop: [number, number][], n: number): [number, number][] {
  let p = loop
  if (p.length < 4) return p
  for (let k = 0; k < n; k++) {
    const m = p.length
    p = p.map(([x, y], i) => {
      const [ax, ay] = p[(i - 1 + m) % m]
      const [bx, by] = p[(i + 1) % m]
      return [(ax + 2 * x + bx) / 4, (ay + 2 * y + by) / 4]
    })
  }
  return p
}

/** A `w` x `h` alpha mask read back from the GPU (RGBA bytes, rows from the bottom), `f` samples a side to a cell:
 *  the coverage of each cell (0..1), rows from the top, (w / f) x (h / f). Pure. */
export function coverage(rgba: Uint8Array, w: number, h: number, f: number): { v: Float32Array; w: number; h: number } {
  const cw = Math.floor(w / f)
  const ch = Math.floor(h / f)
  const v = new Float32Array(cw * ch)
  const n = f * f * 255
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      let sum = 0
      for (let y = 0; y < f; y++) {
        // the readback's rows run from the bottom
        const row = h - 1 - (j * f + y)
        for (let x = 0; x < f; x++) sum += rgba[(row * w + i * f + x) * 4 + 3]
      }
      v[j * cw + i] = sum / n
    }
  return { v, w: cw, h: ch }
}

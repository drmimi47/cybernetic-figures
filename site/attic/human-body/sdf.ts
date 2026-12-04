/** A signed distance field made of a few dozen primitives, and its surface as a mesh (docs/v2/mannequin-body.md §3).
 *
 *  The primitives (ellipsoids, round cones, half-spaces) are Inigo Quilez's distance functions
 *  (iquilezles.org/articles/distfunctions); they are combined by smooth minimum (iquilezles.org/articles/smin) into
 *  groups, and the groups by a function the caller gives (`Field.combine`). `polygonise` turns the field's zero set
 *  into triangles by surface nets (Gibson 1998; 0fps.net, "Smooth Voxel Terrain"), evaluating the field only near the
 *  surface: a coarse pass finds the blocks the surface may cross, the fine grid is filled in those alone. Each vertex
 *  is then pulled onto the surface by Newton steps and takes the field's gradient as its normal, so a body shades
 *  smooth whatever its triangles. Everything is deterministic: the same field gives the same mesh. */

export type Vec3 = [number, number, number]

/** a 3 x 3 rotation, row-major: world to the primitive's own frame */
export type Mat3 = [number, number, number, number, number, number, number, number, number]

export const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1]

/** smooth minimum of a and b over a blend of k (m): the quadratic polynomial one */
export function smin(a: number, b: number, k: number): number {
  if (k <= 0) return Math.min(a, b)
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

/** smooth maximum */
export function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k)
}

export interface Prim {
  /** which group it belongs to (Field.combine reads the groups) */
  group: number
  /** joined to its group by smooth union, or carved out of it by smooth subtraction */
  op: 'add' | 'sub'
  /** the blend (m) */
  k: number
  /** the distance at (x, y, z) */
  d(x: number, y: number, z: number): number
  /** a box it lies within: min x, y, z, max x, y, z */
  box: [number, number, number, number, number, number]
}

/** An ellipsoid: centre, radii in its own frame, the frame's rotation (world to local). Quilez's improved bound. */
export function ellipsoid(group: number, c: Vec3, r: Vec3, rot: Mat3 = IDENTITY, k = 0.02, op: 'add' | 'sub' = 'add'): Prim {
  const [cx, cy, cz] = c
  const [rx, ry, rz] = r
  const m = rot
  const ext = Math.max(rx, ry, rz)
  return {
    group,
    op,
    k,
    box: [cx - ext, cy - ext, cz - ext, cx + ext, cy + ext, cz + ext],
    d(x, y, z) {
      const px = x - cx
      const py = y - cy
      const pz = z - cz
      const lx = m[0] * px + m[1] * py + m[2] * pz
      const ly = m[3] * px + m[4] * py + m[5] * pz
      const lz = m[6] * px + m[7] * py + m[8] * pz
      const ax = lx / rx
      const ay = ly / ry
      const az = lz / rz
      const k0 = Math.sqrt(ax * ax + ay * ay + az * az)
      const bx = ax / rx
      const by = ay / ry
      const bz = az / rz
      const k1 = Math.sqrt(bx * bx + by * by + bz * bz)
      if (k1 < 1e-12) return -Math.min(rx, ry, rz)
      return (k0 * (k0 - 1)) / k1
    },
  }
}

/** A round cone from a (radius ra) to b (radius rb): a capsule whose radius changes along it. Its section may be
 *  an ellipse: `sx` and `sz` stretch it across (along `side`, a direction square to a..b, and across both). */
export function cone(group: number, a: Vec3, b: Vec3, ra: number, rb: number, k = 0.02, op: 'add' | 'sub' = 'add', squash?: { side: Vec3; sx: number; sz: number }): Prim {
  // the cone's frame: y along a..b, x along `side` (made square to y), z across both
  const ax = b[0] - a[0]
  const ay = b[1] - a[1]
  const az = b[2] - a[2]
  const len = Math.hypot(ax, ay, az) || 1e-9
  const uy: Vec3 = [ax / len, ay / len, az / len]
  let side: Vec3 = squash?.side ?? (Math.abs(uy[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1])
  const dot = side[0] * uy[0] + side[1] * uy[1] + side[2] * uy[2]
  side = [side[0] - dot * uy[0], side[1] - dot * uy[1], side[2] - dot * uy[2]]
  const sl = Math.hypot(...side) || 1
  const ux: Vec3 = [side[0] / sl, side[1] / sl, side[2] / sl]
  const uz: Vec3 = [ux[1] * uy[2] - ux[2] * uy[1], ux[2] * uy[0] - ux[0] * uy[2], ux[0] * uy[1] - ux[1] * uy[0]]
  const sx = squash?.sx ?? 1
  const sz = squash?.sz ?? 1
  const smin3 = Math.min(sx, sz)
  // Quilez's round cone, sdRoundCone(p, a, b, r1, r2), in the cone's frame: t along it, the section across
  const r1 = ra
  const r2 = rb
  const l2 = len * len
  const rr = r1 - r2
  const a2 = l2 - rr * rr
  const il2 = 1 / l2
  const l4 = l2 * l2
  const ext = Math.max(ra, rb) * Math.max(sx, sz)
  return {
    group,
    op,
    k,
    box: [
      Math.min(a[0], b[0]) - ext,
      Math.min(a[1], b[1]) - ext,
      Math.min(a[2], b[2]) - ext,
      Math.max(a[0], b[0]) + ext,
      Math.max(a[1], b[1]) + ext,
      Math.max(a[2], b[2]) + ext,
    ],
    d(x, y, z) {
      const px = x - a[0]
      const py = y - a[1]
      const pz = z - a[2]
      const t = px * uy[0] + py * uy[1] + pz * uy[2]
      const qx = (px * ux[0] + py * ux[1] + pz * ux[2]) / sx
      const qz = (px * uz[0] + py * uz[1] + pz * uz[2]) / sz
      // y = pa . ba, z = y - l2, x2 = |pa l2 - ba y|^2 = across^2 l2^2 (the part along the axis cancels)
      const across2 = qx * qx + qz * qz
      const yv = t * len
      const zv = yv - l2
      const x2 = across2 * l4
      const y2 = yv * yv * l2
      const z2 = zv * zv * l2
      const kk = Math.sign(rr) * rr * rr * x2
      let dist: number
      if (Math.sign(zv) * a2 * z2 > kk) dist = Math.sqrt(x2 + z2) * il2 - r2
      else if (Math.sign(yv) * a2 * y2 < kk) dist = Math.sqrt(x2 + y2) * il2 - r1
      else dist = (Math.sqrt(x2 * a2 * il2) + yv * rr) * il2 - r1
      return dist * smin3
    },
  }
}

/** The half-space below a plane (inside where (p - at) . n < 0), for carving with `op: 'sub'` (n points into what is
 *  kept). */
export function halfSpace(group: number, at: Vec3, n: Vec3, k = 0.004, box?: Prim['box']): Prim {
  const l = Math.hypot(...n) || 1
  const nx = n[0] / l
  const ny = n[1] / l
  const nz = n[2] / l
  return {
    group,
    op: 'sub',
    k,
    box: box ?? [-1e3, -1e3, -1e3, 1e3, 1e3, 1e3],
    d(x, y, z) {
      // the carved region is where the point is below the plane: its distance is how far above it is
      return (x - at[0]) * nx + (y - at[1]) * ny + (z - at[2]) * nz
    },
  }
}

export const BIG = 1e9

export interface Field {
  prims: Prim[]
  groups: number
  /** the field from its groups' values (BIG where a group is not near) */
  combine(g: Float64Array): number
}

/** Each group's value at (x, y, z), from the primitives listed (indices into field.prims, sorted adds before subs
 *  within a group). */
export function groupValues(field: Field, list: Int32Array | number[], x: number, y: number, z: number, out: Float64Array): Float64Array {
  out.fill(BIG)
  const prims = field.prims
  for (let i = 0; i < list.length; i++) {
    const p = prims[list[i]]
    const v = p.d(x, y, z)
    const g = p.group
    const cur = out[g]
    if (p.op === 'add') out[g] = cur >= BIG ? v : smin(cur, v, p.k)
    else if (cur < BIG) out[g] = smax(cur, -v, p.k)
  }
  return out
}

/** The prims (indices) whose boxes, grown by `margin`, meet the box lo..hi; adds before subs, each by group. */
export function primsNear(field: Field, lo: Vec3, hi: Vec3, margin: number): Int32Array {
  const out: number[] = []
  field.prims.forEach((p, i) => {
    const b = p.box
    if (b[0] - margin > hi[0] || b[3] + margin < lo[0]) return
    if (b[1] - margin > hi[1] || b[4] + margin < lo[1]) return
    if (b[2] - margin > hi[2] || b[5] + margin < lo[2]) return
    out.push(i)
  })
  // subtractions after the adds they carve
  out.sort((a, b) => {
    const pa = field.prims[a]
    const pb = field.prims[b]
    if (pa.op !== pb.op) return pa.op === 'add' ? -1 : 1
    return a - b
  })
  return Int32Array.from(out)
}

export interface Polygonised {
  positions: Float32Array
  normals: Float32Array
  index: Uint32Array
  /** for each vertex, the prims near it (indices into the field's list of lists, `lists`) */
  near: Int32Array
  lists: Int32Array[]
}

/** The field's surface as triangles, on a grid of `h` m over `lo`..`hi`. `swell` (m) grows the field before the
 *  surface is found, so parts thinner than the grid survive; the vertices are then pulled back onto the true surface. */
export function polygonise(field: Field, lo: Vec3, hi: Vec3, h: number, swell = 0): Polygonised {
  const B = 4 // fine cells a block, each way
  const nx = Math.ceil((hi[0] - lo[0]) / (h * B)) * B
  const ny = Math.ceil((hi[1] - lo[1]) / (h * B)) * B
  const nz = Math.ceil((hi[2] - lo[2]) / (h * B)) * B
  const bx = nx / B
  const by = ny / B
  const bz = nz / B
  const g = new Float64Array(field.groups)
  const maxK = field.prims.reduce((m, p) => Math.max(m, p.k), 0)
  // a prim further than this from a block cannot change the field's values there that matter (within a block's
  // reach of the surface): its distance exceeds every blend
  const margin = maxK + h * B
  const value = (list: Int32Array, x: number, y: number, z: number) => field.combine(groupValues(field, list, x, y, z, g)) - swell

  // the coarse pass: each block's centre, with the prims near the block
  const lists: Int32Array[] = []
  const listOf = new Int32Array(bx * by * bz).fill(-1)
  const half = (h * B) / 2
  const reach = Math.sqrt(3) * half * 1.35 + h
  for (let k = 0; k < bz; k++) {
    for (let j = 0; j < by; j++) {
      for (let i = 0; i < bx; i++) {
        const x0 = lo[0] + i * B * h
        const y0 = lo[1] + j * B * h
        const z0 = lo[2] + k * B * h
        const list = primsNear(field, [x0, y0, z0], [x0 + B * h, y0 + B * h, z0 + B * h], margin)
        if (list.length === 0) continue
        const d = value(list, x0 + half, y0 + half, z0 + half)
        if (Math.abs(d) > reach) continue
        listOf[i + bx * (j + by * k)] = lists.length
        lists.push(list)
      }
    }
  }

  // the fine grid's values, filled in the blocks the surface may cross
  const sx = nx + 1
  const sy = ny + 1
  const node = (i: number, j: number, k: number) => i + sx * (j + sy * k)
  const val = new Float32Array(sx * sy * (nz + 1)).fill(NaN)
  for (let k = 0; k < bz; k++) {
    for (let j = 0; j < by; j++) {
      for (let i = 0; i < bx; i++) {
        const li = listOf[i + bx * (j + by * k)]
        if (li < 0) continue
        const list = lists[li]
        for (let c = 0; c <= B; c++) {
          for (let b = 0; b <= B; b++) {
            for (let a = 0; a <= B; a++) {
              const n = node(i * B + a, j * B + b, k * B + c)
              if (!Number.isNaN(val[n])) continue
              val[n] = value(list, lo[0] + (i * B + a) * h, lo[1] + (j * B + b) * h, lo[2] + (k * B + c) * h)
            }
          }
        }
      }
    }
  }

  // surface nets: a vertex in each cell the surface crosses, at the mean of its edges' crossings
  const cellIndex = new Int32Array(nx * ny * nz).fill(-1)
  const cell = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  const pos: number[] = []
  const nearOf: number[] = []
  const corner = new Float64Array(8)
  const EDGES = [
    [0, 1], [2, 3], [4, 5], [6, 7], // along x
    [0, 2], [1, 3], [4, 6], [5, 7], // along y
    [0, 4], [1, 5], [2, 6], [3, 7], // along z
  ]
  for (let k = 0; k < bz; k++) {
    for (let j = 0; j < by; j++) {
      for (let i = 0; i < bx; i++) {
        const li = listOf[i + bx * (j + by * k)]
        if (li < 0) continue
        for (let c = 0; c < B; c++) {
          for (let b = 0; b < B; b++) {
            for (let a = 0; a < B; a++) {
              const ci = i * B + a
              const cj = j * B + b
              const ck = k * B + c
              let inside = 0
              let bad = false
              for (let q = 0; q < 8; q++) {
                const v = val[node(ci + (q & 1), cj + ((q >> 1) & 1), ck + ((q >> 2) & 1))]
                if (Number.isNaN(v)) bad = true
                corner[q] = v
                if (v < 0) inside++
              }
              if (bad || inside === 0 || inside === 8) continue
              let mx = 0
              let my = 0
              let mz = 0
              let n = 0
              for (const [p, q] of EDGES) {
                const vp = corner[p]
                const vq = corner[q]
                if (vp < 0 === vq < 0) continue
                const t = vp / (vp - vq)
                const px = p & 1
                const py = (p >> 1) & 1
                const pz = (p >> 2) & 1
                const qx = q & 1
                const qy = (q >> 1) & 1
                const qz = (q >> 2) & 1
                mx += px + (qx - px) * t
                my += py + (qy - py) * t
                mz += pz + (qz - pz) * t
                n++
              }
              cellIndex[cell(ci, cj, ck)] = pos.length / 3
              pos.push(lo[0] + (ci + mx / n) * h, lo[1] + (cj + my / n) * h, lo[2] + (ck + mz / n) * h)
              nearOf.push(li)
            }
          }
        }
      }
    }
  }

  // a quad across each grid edge the surface crosses, joining the four cells round it
  const idx: number[] = []
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) idx.push(a, c, b, a, d, c)
    else idx.push(a, b, c, a, c, d)
  }
  for (let k = 1; k < nz; k++) {
    for (let j = 1; j < ny; j++) {
      for (let i = 1; i < nx; i++) {
        const v0 = val[node(i, j, k)]
        if (Number.isNaN(v0)) continue
        const in0 = v0 < 0
        // along x: the cells (i, j-1..j, k-1..k)
        const vx = val[node(i + 1, j, k)]
        if (!Number.isNaN(vx) && in0 !== vx < 0 && i + 1 <= nx) {
          quad(cellIndex[cell(i, j - 1, k - 1)], cellIndex[cell(i, j, k - 1)], cellIndex[cell(i, j, k)], cellIndex[cell(i, j - 1, k)], !in0)
        }
        const vy = val[node(i, j + 1, k)]
        if (!Number.isNaN(vy) && in0 !== vy < 0) {
          quad(cellIndex[cell(i - 1, j, k - 1)], cellIndex[cell(i - 1, j, k)], cellIndex[cell(i, j, k)], cellIndex[cell(i, j, k - 1)], !in0)
        }
        const vz = val[node(i, j, k + 1)]
        if (!Number.isNaN(vz) && in0 !== vz < 0) {
          quad(cellIndex[cell(i - 1, j - 1, k)], cellIndex[cell(i, j - 1, k)], cellIndex[cell(i, j, k)], cellIndex[cell(i - 1, j, k)], !in0)
        }
      }
    }
  }

  // each vertex onto the true surface (Newton steps along the gradient, never more than a cell and a little a step),
  // and the gradient as its normal
  const positions = Float32Array.from(pos)
  const normals = new Float32Array(positions.length)
  const probe = prober(field, h * 0.2)
  for (let v = 0; v < positions.length / 3; v++) settle(probe, lists[nearOf[v]], positions, normals, v, h * 1.2, 2)
  return { positions, normals, index: Uint32Array.from(idx), near: Int32Array.from(nearOf), lists }
}

/** the field's value and gradient at a point, into out: [d, gx, gy, gz] */
export type Probe = (list: Int32Array, x: number, y: number, z: number, out: number[]) => number[]

/** A probe of the field from four samples on a tetrahedron's corners `e` m out (Quilez's normal). */
export function prober(field: Field, e: number): Probe {
  const g = new Float64Array(field.groups)
  const f = (list: Int32Array, a: number, b: number, c: number) => field.combine(groupValues(field, list, a, b, c, g))
  return (list, x, y, z, out) => {
    const a = f(list, x + e, y - e, z - e)
    const b = f(list, x - e, y - e, z + e)
    const c = f(list, x - e, y + e, z - e)
    const d = f(list, x + e, y + e, z + e)
    out[0] = (a + b + c + d) / 4
    out[1] = (a - b - c + d) / (4 * e)
    out[2] = (-a - b + c + d) / (4 * e)
    out[3] = (-a + b - c + d) / (4 * e)
    return out
  }
}

const gv = [0, 0, 0, 0]
/** Pull vertex `v` of `positions` onto the surface by up to `iterations` Newton steps along the gradient, each at most
 *  `maxStep` m, and write the gradient there, normalised, as its normal. */
export function settle(probe: Probe, list: Int32Array, positions: Float32Array, normals: Float32Array, v: number, maxStep: number, iterations: number): void {
  let x = positions[v * 3]
  let y = positions[v * 3 + 1]
  let z = positions[v * 3 + 2]
  probe(list, x, y, z, gv)
  for (let it = 0; it < iterations; it++) {
    const g2 = gv[1] * gv[1] + gv[2] * gv[2] + gv[3] * gv[3]
    if (g2 < 1e-8 || Math.abs(gv[0]) < 1e-5) break
    let s = gv[0] / g2
    const step = Math.abs(s) * Math.sqrt(g2)
    if (step > maxStep) s *= maxStep / step
    x -= s * gv[1]
    y -= s * gv[2]
    z -= s * gv[3]
    probe(list, x, y, z, gv)
  }
  positions[v * 3] = x
  positions[v * 3 + 1] = y
  positions[v * 3 + 2] = z
  const l = Math.hypot(gv[1], gv[2], gv[3]) || 1
  normals[v * 3] = gv[1] / l
  normals[v * 3 + 1] = gv[2] / l
  normals[v * 3 + 2] = gv[3] / l
}

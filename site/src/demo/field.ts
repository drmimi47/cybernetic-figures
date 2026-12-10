/** What the demo window works out in the browser from v1's own numbers (public/data/demo_field.json, written by
 *  scripts/export_demo.py `export_field`): Populate's layers, floor and facing at its two bodies, where each body fits
 *  clear of walls, and what stops sight across the plan for eyes at each height. Decoded once; kept free of components
 *  and of three.js, so the tests can read it. Plan metres, y up. */

/** A grid's cells: the middle of cell (0, 0) at (x0, y0) for Populate's points, the corner for the others (as v1's
 *  Grid), `res` m apart, nx across, ny up. */
export interface GridDef {
  x0: number
  y0: number
  res: number
  nx: number
  ny: number
}

export interface FieldBodyJson {
  radius: number
  /** runs: 1 where a body of this radius fits and can reach (v1's Context.floor_mask) */
  floor: string
  path_activity: string
  exterior_visibility: string
  facing: string
}

export interface BandJson {
  /** m: the eye heights it holds for, lo < eye <= hi */
  lo: number
  hi: number
  /** the edges that stop sight (x0, y0, x1, y1 each) and what each is (v1's Hit: 1 wall, 2 obstacle, 3 void, 4 out) */
  seg: number[]
  kind: number[]
  /** m: further than any sight line runs */
  size: number
  /** what stops sight, as polygons (eyes leaning into it see from out of it) */
  solid: number[][][][]
  /** the openings on the plan's outline a view out passes through */
  exits: { kind: string; id: string; rings: number[][][][] }[]
  /** the walls seen over (a balcony's railing) */
  railings: number[][][][]
  /** what the eyes see over, with its top: it hides the floor just behind it */
  low: { rings: number[][][][]; top: number }[]
  /** which floor raster it counts the floor seen on */
  raster: number
}

export interface VisionParams {
  temporal: number
  up_temporal: number
  up: number
  up_nasal: number
  nasal: number
  down_nasal: number
  down: number
  down_temporal: number
  step: number
  torso: number
  shoulders: number
  neck: number
}

export interface FieldJson {
  plan_id: string
  populate: GridDef & { bodies: FieldBodyJson[] }
  fits: GridDef & { radii: number[]; levels: string }
  sight: {
    grid: GridDef
    rasters: string[]
    bands: BandJson[]
    vision: VisionParams
    measures: {
      view_depth: { close: number; long: number }
      view_out: { some: number }
      enclosure: { near: number; enclosed: number; open: number }
      floor_seen: { most: number; little: number }
    }
  }
}

/** base64 to bytes (atob in the browser, Buffer under Node) */
export function bytesOf(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const s = atob(b64)
    const out = new Uint8Array(s.length)
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
    return out
  }
  const B = (globalThis as unknown as { Buffer: { from(s: string, enc: string): Uint8Array } }).Buffer
  return new Uint8Array(B.from(b64, 'base64'))
}

/** runs (value, then how many as uint16 little-endian; export_demo.py `rle`) to `n` values */
export function unrun(b64: string, n: number): Uint8Array {
  const b = bytesOf(b64)
  const out = new Uint8Array(n)
  let at = 0
  for (let i = 0; i + 2 < b.length; i += 3) {
    const v = b[i]
    const k = b[i + 1] | (b[i + 2] << 8)
    if (v) out.fill(v, at, Math.min(n, at + k))
    at += k
  }
  if (at !== n) throw new Error(`runs give ${at} cells, not ${n}`)
  return out
}

/** One of Populate's bodies (v1's default body, or a wheelchair's): per point of its grid, whether a body fits and
 *  can reach it, each layer's value there (0..1) and the facing's heading there (radians, or NaN: none). */
export interface PopulateBody {
  radius: number
  floor: Uint8Array
  values: Record<'path_activity' | 'exterior_visibility', Float32Array>
  facing: Float32Array
}

export interface Field {
  populate: { grid: GridDef; bodies: PopulateBody[] }
  fits: { grid: GridDef; radii: number[]; levels: Uint8Array }
  sight: FieldJson['sight'] & { floors: Uint8Array[] }
}

/** The JSON decoded. */
export function decodeField(j: FieldJson): Field {
  const pg = j.populate
  const n = pg.nx * pg.ny
  const bodies = pg.bodies.map((b): PopulateBody => {
    const floor = unrun(b.floor, n)
    const at: number[] = []
    for (let i = 0; i < n; i++) if (floor[i]) at.push(i)
    const val = (s: string) => {
      const raw = bytesOf(s)
      const v = new Float32Array(n)
      at.forEach((i, k) => (v[i] = raw[k] / 255))
      return v
    }
    const fr = bytesOf(b.facing)
    const facing = new Float32Array(n).fill(NaN)
    at.forEach((i, k) => {
      if (fr[k]) facing[i] = ((fr[k] - 1) / 255) * Math.PI * 2
    })
    return { radius: b.radius, floor, values: { path_activity: val(b.path_activity), exterior_visibility: val(b.exterior_visibility) }, facing }
  })
  const fg = j.fits
  const sg = j.sight.grid
  return {
    populate: { grid: { x0: pg.x0, y0: pg.y0, res: pg.res, nx: pg.nx, ny: pg.ny }, bodies },
    fits: { grid: { x0: fg.x0, y0: fg.y0, res: fg.res, nx: fg.nx, ny: fg.ny }, radii: fg.radii, levels: unrun(fg.levels, fg.nx * fg.ny) },
    sight: { ...j.sight, floors: j.sight.rasters.map((r) => unrun(r, sg.nx * sg.ny)) },
  }
}

/** the Zurich flat's file (data.ts DEMO_SRC's); demo/plans.json names each sample plan's */
export const FIELD_SRC = '/data/demo_field.json'
const loaded = new Map<string, Promise<Field>>()
/** A plan's field, fetched and decoded once a file (the Zurich flat's unless another is named). Only /data/ files. */
export function loadField(src: string = FIELD_SRC): Promise<Field> {
  if (!src.startsWith('/data/')) throw new Error(`not a /data/ file: ${src}`)
  let p = loaded.get(src)
  if (!p) {
    p = fetch(src).then(async (r) => decodeField((await r.json()) as FieldJson))
    loaded.set(src, p)
  }
  return p
}

/** Whether a body of `radius` fits at (x, y), clear of walls, as v1's grid has it (Context.local_floor_mask): the
 *  smallest of the exported bodies at least as wide must fit at the cell holding the point. */
export function fitsAt(f: Field['fits'], radius: number, x: number, y: number): boolean {
  const { grid: g, radii, levels } = f
  const i = Math.floor((x - g.x0) / g.res)
  const j = Math.floor((y - g.y0) / g.res)
  if (i < 0 || j < 0 || i >= g.nx || j >= g.ny) return false
  let need = radii.findIndex((r) => r >= radius - 1e-6)
  if (need < 0) need = radii.length - 1
  return levels[j * g.nx + i] >= need + 1
}

/** The point on the way from (x0, y0) to (x1, y1) furthest along it that a body of `radius` reaches without leaving the
 *  floor it fits on, in steps of `step` m: a figure dragged into a wall stops at the wall. Where it does not fit even
 *  where it stands, it goes where it is taken if it fits there, and stays otherwise. */
export function reachTo(f: Field['fits'], radius: number, x0: number, y0: number, x1: number, y1: number, step = 0.02): [number, number] {
  if (!fitsAt(f, radius, x0, y0)) return fitsAt(f, radius, x1, y1) ? [x1, y1] : [x0, y0]
  const d = Math.hypot(x1 - x0, y1 - y0)
  const n = Math.max(1, Math.ceil(d / step))
  let bx = x0
  let by = y0
  for (let k = 1; k <= n; k++) {
    const x = x0 + ((x1 - x0) * k) / n
    const y = y0 + ((y1 - y0) * k) / n
    if (!fitsAt(f, radius, x, y)) break
    bx = x
    by = y
  }
  return [bx, by]
}

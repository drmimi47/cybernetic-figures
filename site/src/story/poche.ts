import { bbox, pointInPolygon, type Polygon } from '../data'

/** Poché: the cut walls of a plan drawn solid, as a plan draws them.
 *
 *  v1 reads the clinic's walls from the IFC as pieces, each a single ring with no holes (788 of them). A double or
 *  furred wall comes as its leaves, with the cavity between them left out; drawn piece by piece, such a wall is an ink
 *  outline round a strip of paper. This is a drawing convention laid over v1's geometry, not a change to it: a void is
 *  filled as wall when wall pieces close round it on every side, it is no wider than `CAVITY_MAX`, and no room of the
 *  plan claims it. Nothing open is filled (a doorway or an opening is open to the rooms on either side of it), and no
 *  room is (a room claims its floor, and is wider). In the clinic that is 100 voids, 0.04 to 0.38 m wide, 38.7 m2
 *  together; the one other closed void is a toilet, which its room claims.
 *
 *  Exact for walls square to the axes: the voids are found on a grid whose lines run through every wall vertex. Along
 *  a wall that is not square, the grid is refined so the fill follows it to within about `SKEW_TOL`. Where the grid
 *  cannot keep a void apart from the floor beside it, the two read as one, too wide or a room's, and stay empty. */

/** m: the widest void between wall pieces drawn as wall, measured as 2 x its area / its perimeter (its width, for a
 *  long strip); the clinic's widest cavity is 0.38 m, its narrowest room 0.32 m (and a room claims its floor) */
export const CAVITY_MAX = 0.5
/** m: about the most a fill may fall short of, or run into, a wall that is not square to the axes */
const SKEW_TOL = 0.01
/** m: coordinates closer than this are one grid line */
const EPS = 1e-6

/** [x0, y0, x1, y1], plan m */
export type Rect = [number, number, number, number]

/** A test for "inside one of these polygons", with each polygon's bounds checked first. */
export function inAny(polys: Polygon[]): (x: number, y: number) => boolean {
  const boxes = polys.map(bbox)
  return (x, y) =>
    polys.some((p, k) => {
      const [x0, y0, x1, y1] = boxes[k]
      return x >= x0 && x <= x1 && y >= y0 && y <= y1 && pointInPolygon(x, y, p)
    })
}

/** The voids inside `walls` (the plan's, before any revision), as rectangles. `kept` stand with the walls; `removed`
 *  is what lies in `opened`, the floor a revision opens by taking a wall out (the rooms it changes), outside every one
 *  of `rooms`: it goes with the wall the revision removes. */
export function wallInfill(
  walls: Polygon[],
  rooms: Polygon[],
  opened: Polygon[] = [],
  maxWidth = CAVITY_MAX,
): { kept: Rect[]; removed: Rect[] } {
  if (!walls.length) return { kept: [], removed: [] }

  // the grid: a line through every vertex of the walls and of the opened floor, a cell of margin round all. Along a
  // wall edge that is not square, lines SKEW_TOL apart across its short side, and across its long side close enough
  // that it drifts less than SKEW_TOL between them: a cell it crosses is then within SKEW_TOL of it
  const xv: number[] = []
  const yv: number[] = []
  for (const ring of opened.flat()) {
    for (const [x, y] of ring) {
      xv.push(x)
      yv.push(y)
    }
  }
  for (const wall of walls) {
    for (const ring of wall) {
      for (let k = 0; k < ring.length; k++) {
        const [ax, ay] = ring[k]
        const [bx, by] = ring[(k + 1) % ring.length]
        xv.push(ax)
        yv.push(ay)
        const dx = Math.abs(bx - ax)
        const dy = Math.abs(by - ay)
        if (dx > EPS && dy > EPS) {
          const along = (lines: number[], a: number, b: number, step: number) => {
            for (let t = Math.min(a, b) + step; t < Math.max(a, b); t += step) lines.push(t)
          }
          along(xv, ax, bx, dx >= dy ? (SKEW_TOL * dx) / dy : SKEW_TOL)
          along(yv, ay, by, dx >= dy ? SKEW_TOL : (SKEW_TOL * dy) / dx)
        }
      }
    }
  }
  const xs = gridLines(xv)
  const ys = gridLines(yv)
  const nx = xs.length - 1
  const ny = ys.length - 1
  const n = nx * ny

  // each cell is wall if its centre is in a wall piece
  const VOID = 0
  const WALL = 1
  const OUT = 2
  const cell = new Uint8Array(n)
  for (const wall of walls) {
    const [x0, y0, x1, y1] = bbox(wall)
    const i0 = lowerBound(xs, x0 - EPS)
    const i1 = lowerBound(xs, x1 - EPS)
    const j0 = lowerBound(ys, y0 - EPS)
    const j1 = lowerBound(ys, y1 - EPS)
    for (let j = j0; j < j1; j++) {
      const cy = (ys[j] + ys[j + 1]) / 2
      for (let i = i0; i < i1; i++) {
        const c = j * nx + i
        if (cell[c] === VOID && pointInPolygon((xs[i] + xs[i + 1]) / 2, cy, wall)) cell[c] = WALL
      }
    }
  }

  // the void cells joined to `start` (4-connected), each marked `mark` in `cell` as it is reached; `reached` collects
  // them. The margin is void, so a flood from inside never reaches the grid's edge.
  const stack = new Int32Array(n)
  const flood = (start: number, mark: number, reached?: number[]) => {
    let top = 0
    const visit = (m: number) => {
      if (cell[m] !== VOID) return
      cell[m] = mark
      stack[top++] = m
      reached?.push(m)
    }
    visit(start)
    while (top) {
      const c = stack[--top]
      const i = c % nx
      if (i > 0) visit(c - 1)
      if (i < nx - 1) visit(c + 1)
      if (c >= nx) visit(c - nx)
      if (c < n - nx) visit(c + nx)
    }
  }
  // the void the pieces do not close round: everything reached from the margin
  flood(0, OUT)

  // each closed void: filled if it is thin and no room claims it
  const roomBoxes = rooms.map(bbox)
  const openedBoxes = opened.map(bbox)
  // the polygons whose bounds meet a void's, as one test
  const near = (polys: Polygon[], boxes: Rect[], [x0, y0, x1, y1]: Rect) =>
    inAny(polys.filter((_, k) => boxes[k][0] <= x1 && boxes[k][2] >= x0 && boxes[k][1] <= y1 && boxes[k][3] >= y0))
  const fill = new Uint8Array(n) // 1: kept, 2: removed
  for (let start = 0, mark = OUT + 1; start < n; start++) {
    if (cell[start] !== VOID) continue
    // marks run 3..255 and round again: two voids never touch (they would be one), so a neighbour with this mark is
    // this void
    const id = mark
    mark = mark === 255 ? OUT + 1 : mark + 1
    const cells: number[] = []
    flood(start, id, cells)
    const size = (c: number) => {
      const i = c % nx
      const j = (c - i) / nx
      return { x: (xs[i] + xs[i + 1]) / 2, y: (ys[j] + ys[j + 1]) / 2, w: xs[i + 1] - xs[i], h: ys[j + 1] - ys[j] }
    }
    let area = 0
    let perimeter = 0
    const box: Rect = [Infinity, Infinity, -Infinity, -Infinity]
    for (const c of cells) {
      const { x, y, w, h } = size(c)
      area += w * h
      if (cell[c - 1] !== id) perimeter += h
      if (cell[c + 1] !== id) perimeter += h
      if (cell[c - nx] !== id) perimeter += w
      if (cell[c + nx] !== id) perimeter += w
      box[0] = Math.min(box[0], x)
      box[1] = Math.min(box[1], y)
      box[2] = Math.max(box[2], x)
      box[3] = Math.max(box[3], y)
    }
    if ((2 * area) / perimeter > maxWidth) continue
    const claimed = near(rooms, roomBoxes, box)
    const opens = near(opened, openedBoxes, box)
    let roomArea = 0
    for (const c of cells) {
      const { x, y, w, h } = size(c)
      if (claimed(x, y)) roomArea += w * h
    }
    if (roomArea >= area / 2) continue
    for (const c of cells) {
      const { x, y } = size(c)
      fill[c] = opens(x, y) && !claimed(x, y) ? 2 : 1
    }
  }
  return { kept: rectangles(fill, 1, xs, ys), removed: rectangles(fill, 2, xs, ys) }
}

/** Sorted, distinct grid lines, with a cell of margin on either side. */
function gridLines(values: number[]): number[] {
  const v = [...values].sort((a, b) => a - b)
  const out = [v[0] - 1]
  for (const x of v) if (x - out[out.length - 1] > EPS) out.push(x)
  out.push(out[out.length - 1] + 1)
  return out
}

/** The first index whose value is >= v. */
function lowerBound(a: number[], v: number): number {
  let lo = 0
  let hi = a.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (a[mid] < v) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** The cells marked `value`, merged into rectangles: runs along each row, stacked while the row below has the same run. */
function rectangles(mask: Uint8Array, value: number, xs: number[], ys: number[]): Rect[] {
  const nx = xs.length - 1
  const ny = ys.length - 1
  const out: Rect[] = []
  let above = new Map<number, number>()
  for (let j = 0; j < ny; j++) {
    const here = new Map<number, number>()
    let i = 0
    while (i < nx) {
      if (mask[j * nx + i] !== value) {
        i++
        continue
      }
      let k = i
      while (k < nx && mask[j * nx + k] === value) k++
      const key = i * (nx + 1) + k
      const at = above.get(key)
      if (at !== undefined) {
        out[at][3] = ys[j + 1]
        here.set(key, at)
      } else {
        out.push([xs[i], ys[j], xs[k], ys[j + 1]])
        here.set(key, out.length - 1)
      }
      i = k
    }
    above = here
  }
  return out
}

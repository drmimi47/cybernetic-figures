import type { Geometry } from './api'
import { contains, perimeterVertices } from './geometry'

// The Measure tool's snapping (ADR 0075): to the outline of the walls joined, on the plan's own geometry
// (metres, y up). A wall corner on that outline wins within CORNER px of the pointer; else the nearest point
// on an outline edge within EDGE px; else the pointer itself. An edge, or the part of one, inside another
// wall or on a seam between two is not on the outline: a point there has no side outside every wall.
export const CORNER = 16 // px
export const EDGE = 10 // px
const PROBES = 8,
  PROBE_R = 0.004 // m: how far round a point the outline test looks

export type Snap = { x: number; y: number; kind: 'corner' | 'edge' | 'free' }

export interface Snapper {
  /** The point to measure from for the pointer at (x, y), `pxPerM` px to the metre on screen. */
  snap(x: number, y: number, pxPerM: number): Snap
}

type Seg = { ax: number; ay: number; bx: number; by: number; x0: number; y0: number; x1: number; y1: number }

/** Snapping to the outline of these walls. */
export function wallSnapper(walls: Geometry[]): Snapper {
  const corners = perimeterVertices(walls)
  const segs: Seg[] = []
  const boxes = walls.map((g) => {
    const rings = g.type === 'Polygon' ? g.coordinates : g.coordinates.flat()
    for (const r of rings)
      for (let k = 0; k + 1 < r.length; k++) {
        const [ax, ay] = r[k],
          [bx, by] = r[k + 1]
        segs.push({
          ax,
          ay,
          bx,
          by,
          x0: Math.min(ax, bx),
          y0: Math.min(ay, by),
          x1: Math.max(ax, bx),
          y1: Math.max(ay, by),
        })
      }
    const pts = rings.flat()
    return [
      Math.min(...pts.map((p) => p[0])),
      Math.min(...pts.map((p) => p[1])),
      Math.max(...pts.map((p) => p[0])),
      Math.max(...pts.map((p) => p[1])),
    ]
  })
  const covered = (x: number, y: number) =>
    walls.some(
      (g, k) => x >= boxes[k][0] && x <= boxes[k][2] && y >= boxes[k][1] && y <= boxes[k][3] && contains(g, x, y),
    )
  const onOutline = (x: number, y: number) => {
    for (let k = 0; k < PROBES; k++) {
      const t = ((k + 0.5) / PROBES) * 2 * Math.PI
      if (!covered(x + PROBE_R * Math.cos(t), y + PROBE_R * Math.sin(t))) return true
    }
    return false
  }
  return {
    snap(x, y, pxPerM) {
      const rc = CORNER / pxPerM
      let best: [number, number] | null = null,
        bd = rc
      for (const c of corners) {
        const d = Math.hypot(c[0] - x, c[1] - y)
        if (d <= bd) {
          bd = d
          best = c
        }
      }
      if (best) return { x: best[0], y: best[1], kind: 'corner' }
      // the nearest points on edges within reach, nearest first, the first on the outline wins
      const re = EDGE / pxPerM
      const near: { d: number; x: number; y: number }[] = []
      for (const s of segs) {
        if (x < s.x0 - re || x > s.x1 + re || y < s.y0 - re || y > s.y1 + re) continue
        const dx = s.bx - s.ax,
          dy = s.by - s.ay
        const l2 = dx * dx + dy * dy
        const t = l2 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / l2)) : 0
        const px = s.ax + t * dx,
          py = s.ay + t * dy
        const d = Math.hypot(px - x, py - y)
        if (d <= re) near.push({ d, x: px, y: py })
      }
      near.sort((a, b) => a.d - b.d)
      for (const n of near) if (onOutline(n.x, n.y)) return { x: n.x, y: n.y, kind: 'edge' }
      return { x, y, kind: 'free' }
    },
  }
}

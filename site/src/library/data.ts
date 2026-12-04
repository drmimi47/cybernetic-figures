import type { BodyType } from '../three/body'
import type { PoseSpec } from '../three/poses'
import type { SceneId } from './timeline'

/** The library section's answer, as scripts/export_library.mjs wrote it (public/data/library.json): five small
 *  sections drawn for this page, and the one figure's pose solved for each. Section metres, y up, the floor at 0. */

export type Pt = [number, number]

export interface LibraryScene {
  id: SceneId
  /** the parts cut by the section, filled in poché (drawn over the figure) */
  cut: Pt[][]
  /** the lines beyond it (drawn under the figure) */
  lines: Pt[][]
  figure: {
    body: BodyType
    spec: PoseSpec
    /** m: where its feet's origin stands, and degrees it is turned (0 faces the viewer, -90 left) */
    pos: [number, number, number]
    heading: number
    /** the solve's remaining cost */
    cost: number
    /** where its named points ended up, world m (x, y, z) */
    effs: Record<string, [number, number, number]>
  }
}

export interface LibraryData {
  note: string
  /** m: the region every drawing is framed by beside the library (x0, x1, y0, y1), and closer in once it takes the
   *  whole stage */
  frame: [number, number, number, number]
  close: [number, number, number, number]
  slab: number
  stair: { x0: number; rise: number; going: number; n: number; waist: number; rail: number; tread: { k: number; x: Pt; y: number }[] }
  bench: { seat: number; x0: number; x1: number; back: number }
  desk: { top: number; x0: number; x1: number; chair: number; cx0: number; cx1: number }
  rail: { x: number; top: number; edge: number }
  door: { x0: number; x1: number; head: number; ceiling: number; leaf: number }
  scenes: LibraryScene[]
}

/** m: how far a drawing is moved across so the figure stands at x 0 in every one: it holds still while the drawing
 *  changes round it */
export const shiftOf = (sc: LibraryScene): number => -sc.figure.pos[0]

let cached: Promise<LibraryData> | null = null

export function loadLibrary(): Promise<LibraryData> {
  cached ??= fetch('/data/library.json').then((r) => {
    if (!r.ok) throw new Error(`library.json: ${r.status}`)
    return r.json() as Promise<LibraryData>
  })
  return cached
}

/** An SVG path for polylines in section m (SVG's y runs down: the section's y is negated). */
export function pathOf(lines: Pt[][], close = false): string {
  return lines
    .map((l) => l.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(3)} ${(-y).toFixed(3)}`).join('') + (close ? 'Z' : ''))
    .join('')
}

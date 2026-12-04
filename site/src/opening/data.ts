import type { Polygon, Pt } from '../data'
import type { BodyType } from '../three/body'
import type { PoseSpec } from '../three/poses'

/** The opening's two drawn proposals, as their exporters wrote them (scripts/export_park.py, export_house.py): plain
 *  data, loaded only when the opening first needs them. */

/** The poses the park uses from the shared list (three/poses.ts) */
export const PARK_SHARED = ['stand', 'walk', 'talk', 'phone', 'behind', 'play', 'reach', 'cane', 'wheel', 'chart'] as const

/** v1's two runs on the Bend: the whole riverfront, and the road bridge's deck alone (a selection populated again) */
export type ParkRun = 'riverfront' | 'bridge'

export interface ParkFigure {
  id: number
  /** which of v1's runs placed it, and its index in that run's placements */
  run: ParkRun
  i: number
  /** the space of the riverfront's plan it stands in (park.py) */
  space: string
  /** plan m, where v1's Populate placed it */
  x: number
  y: number
  /** the placement field's value there (v1) */
  value: number
  /** plan degrees (counter-clockwise from east): the heading v1 gave it, and the one it has (lying, the way its feet
   *  point); `turned` when the two differ */
  v1: number | null
  h: number
  turned: boolean
  body: BodyType
  /** a shared pose's name, or one of the park's own (`ParkData.poses`) */
  pose: string
  /** posed one at a time by hand (scripts/park_cast.py CAST), or by its area's fixed rule (RULES) */
  by: 'hand' | 'rule'
  /** a walker's place in its stride, held */
  phase?: number
}

export interface ParkData {
  name: string
  title: string
  note: string
  brief: string
  /** v1's Populate, as it ran on each plan */
  populate: Record<
    ParkRun,
    {
      layer: string
      blend: string[]
      influence: Record<string, number>
      count: number
      seed: number
      res: number
      /** layer parameters changed from layers.yaml for the run */
      overrides: Record<string, Record<string, number>>
    }
  >
  /** plan m: x0, y0, x1, y1 */
  extent: [number, number, number, number]
  drawing: {
    block: Polygon
    /** the land, the water cut out of it */
    ground: Polygon[]
    water: Polygon[]
    /** m: the water's surface, below the ground (0) */
    waterY: number
    /** what stands over the water (the bridges' decks, the pool, the boardwalk), drawn with a depth */
    structures: Polygon[]
    streets: Polygon[]
    crosswalks: Polygon[]
    /** plan degrees: the way the traffic runs over each crossing */
    crossdirs: number[]
    /** the main streets' centre lines */
    centre: Pt[][]
    buildings: Polygon[]
    /** the city's other buildings, beyond the riverfront */
    context: Polygon[]
    yards: Polygon[]
    paths: Polygon[]
    paving: Polygon[]
    lawns: Polygon[]
    beds: Polygon[]
    marsh: Polygon[]
    sand: Polygon[]
    playground: Polygon[]
    decks: Polygon[]
    pool: Polygon[]
    /** the seating steps' treads and the decks' planks */
    steps: Pt[][]
    planks: Pt[][]
    /** the bridges' railings, railH high */
    rails: Pt[][]
    railH: number
    benches: Polygon[]
    /** x, y, radius */
    tables: [number, number, number][]
    play: Polygon[]
    trees: [number, number, number][]
  }
  /** the park's own poses, solved for each body that takes one */
  poses: Record<string, Partial<Record<BodyType, PoseSpec>>>
  /** m: how far each contact of those poses ended up from the ground */
  contacts: Record<string, Partial<Record<BodyType, Record<string, number>>>>
  /** what some of those poses hold (a rod and its line, a camera, a bike): line segments in the figure's own frame
   *  (x0, y0, z0, x1, y1, z1, ... m; it faces +z), drawn from its solved hands */
  props: Record<string, Partial<Record<BodyType, number[]>>>
  figures: ParkFigure[]
}

export interface HouseFigure {
  id: string
  body: BodyType
  /** m */
  stature: number
  /** the shared pose it settles from as it arrives */
  blend: 'desk' | 'talk' | 'lie'
  /** its pose, solved */
  spec: PoseSpec
  /** section m: x along the section, y up, z beyond the cut */
  pos: [number, number, number]
  /** degrees: +90 faces right on the drawing */
  heading: number
  /** degrees: the gaze added on top of the pose, [yaw, pitch] (pitch down +) */
  look: [number, number]
  /** m: how far each contact ended up from what it rests on */
  contacts: Record<string, number>
}

export interface HouseData {
  name: string
  title: string
  note: string
  brief: string
  /** section m: x0, x1, y0, y1 (y up): the drawing whole, and close on its figures */
  frames: { full: [number, number, number, number]; zoom: [number, number, number, number] }
  figures: HouseFigure[]
}

/** One loft figure's silhouette, as scripts/export_loft_figures.py registered it: a real person v1's Render model made
 *  from the posed mannequin seen side-on, keyed and cut at one half, in a square image over `region`. */
export interface LoftSilhouette {
  /** the type the model was told, as v1 names it */
  type: string
  /** section m: x0, x1, y0, y1 (y up): the square its image covers, the reference's */
  region: [number, number, number, number]
  /** section m: the silhouette's box, and its mannequin's */
  box: [number, number, number, number]
  mannequin_box: [number, number, number, number]
  model: string
  /** which of its generations it is, and how many were made */
  generation: number
  generations: number
  why: string
  /** the registration: the person's even scale and shift (px on the square), mirrored if it faced the other way */
  scale: number
  offset_px: [number, number]
  mirrored: boolean
  /** how well its outline covers the mannequin's: shared area over joined area */
  iou: number
}

export interface LoftData {
  prompt_version: string
  style: string
  /** px: each image's side */
  size: number
  figures: Record<string, LoftSilhouette>
}

export async function loadPark(): Promise<ParkData> {
  const r = await fetch('/data/park.json')
  if (!r.ok) throw new Error(`park.json: ${r.status}`)
  return r.json()
}

/** The loft's silhouettes: their registration and each one's image (grey levels: how much of a pixel it covers). */
export interface Silhouettes {
  loft: LoftData
  images: Record<string, HTMLImageElement>
}

async function loadSilhouettes(): Promise<Silhouettes> {
  const r = await fetch('/renders/loft/loft.json')
  if (!r.ok) throw new Error(`loft.json: ${r.status}`)
  const loft = (await r.json()) as LoftData
  const images: Record<string, HTMLImageElement> = {}
  await Promise.all(
    Object.keys(loft.figures).map(async (id) => {
      const img = new Image()
      img.src = `/renders/loft/${id}.silhouette.png`
      await img.decode()
      images[id] = img
    }),
  )
  return { loft, images }
}

export async function loadHouse(): Promise<{ data: HouseData; back: string; front: string; silhouettes: Silhouettes }> {
  const [[d, b, f], silhouettes] = await Promise.all([
    Promise.all(['/data/house.json', '/data/house-back.svg', '/data/house-front.svg'].map((u) => fetch(u))),
    loadSilhouettes(),
  ])
  for (const r of [d, b, f]) if (!r.ok) throw new Error(`${r.url}: ${r.status}`)
  return { data: await d.json(), back: await b.text(), front: await f.text(), silhouettes }
}

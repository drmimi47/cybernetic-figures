// Typed client for the workbench API (backend/src/kinematic_entourage/server.py).

export type Geometry =
  { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] }

export interface PlanEntry {
  id: string
  group: string
  name: string
  file: string
  /** m2: the plan's floor area (the list comes smallest first) */
  area: number
}

export interface Space {
  id: string
  name: string
  space_type: string
  geometry: Geometry
}
export interface Wall {
  id: string
  geometry: Geometry
}
export interface Opening {
  id: string
  kind: 'door' | 'window'
  geometry: Geometry
  width: number
  exterior: boolean
  /** IFC door operation (e.g. SINGLE_SWING_LEFT, SLIDING_TO_LEFT); null when the source does not say. */
  operation?: string | null
  /** Floor swept by the door leaves, when the source records the swing. */
  swing?: Geometry | null
}
/** Text on the drawing, as read (backend model.Text, ADR 0077). */
export interface PlanText {
  id: string
  text: string
  /** Its box on the plan along its baseline: the first corner starts the baseline, the second ends it. */
  geometry: Geometry
  /** Character height (m), null when the source does not say. */
  height?: number | null
}
/** Furniture the drawing carried, left out of the plan the layers read (backend model.Obstacle). */
export interface Furniture {
  id: string
  category: string
  name: string
  geometry: Geometry
  height?: number | null
}
export interface Level {
  id: string
  name: string
  spaces: Space[]
  walls: Wall[]
  openings: Opening[]
  texts?: PlanText[]
}
export interface PlanModel {
  name: string
  levels: Level[]
  warnings: string[]
  source: { kind: string; notes: string[] }
}
export interface Issue {
  severity: 'error' | 'warning' | 'info'
  level: string
  message: string
}

export interface ParamSchema {
  name: string
  default: number
  value: number
  type: 'float' | 'int'
  /** Plain name shown in the workbench; `desc` is its hover text. Advanced ones show under Advanced settings. */
  label: string
  advanced: boolean
  desc: string
  unit: string
  min: number | null
  max: number | null
  step: number | null
}
export interface LayerSchema {
  name: string
  label: string
  summary: string
  rationale: string
  /** Default influence 0-1, until the slider is moved (ADR 0045, 0051). */
  influence: number
  /** The geometry behind the layer's values it can draw (ADR 0052): its toggle's label, and how many to draw
   *  by default when the viewer chooses the number (sampled trips; 0 = fixed). */
  lines: { label: string; count: number } | null
  params: ParamSchema[]
}
export interface Meta {
  layers: LayerSchema[]
  body_radius: number
  /** The visual field each figure's view is cast with (ADR 0086). */
  vision: VisionField
}
export interface PlanResponse {
  plan: PlanModel
  issues: Issue[]
  /** The floor the layers are computed on: rooms and the gaps of the doors that touch them, minus walls. */
  walkable?: Geometry
  /** The first level's furniture, removed from `plan` (the layers read furniture-free plans). */
  furniture?: Furniture[]
}

export interface Grid {
  x0: number
  y0: number
  res: number
  nx: number
  ny: number
}
/** A door onto undrawn ground (backend field/entrances.py); `outward` points out of the plan. */
export interface Entrance {
  door: string
  outward: [number, number]
  inferred: boolean
}
export interface LayerStats {
  min: number
  max: number
  mean: number
  nonzero: number
}

/** Layer parameters by layer, each by name (layers.yaml's blocks, or the values changed in them). */
export type LayerParams = Record<string, Record<string, number>>

export interface LayerData {
  grid: Grid
  bodyRadius: number
  layerParams: LayerParams
  domain: Uint8Array
  /** Display only: wall cells painted with the value of floor cell `from` (heatmap runs under the walls). */
  wallFill: { cells: Int32Array; from: Int32Array }
  entrances: Entrance[]
  /** Doors no route can use: 'no room' (touches no space) or 'too narrow' (at this body radius). */
  doorStatus: Record<string, 'no room' | 'too narrow'>
  layers: Record<string, Float32Array>
  stats: Record<string, LayerStats>
  warnings: string[]
  elapsed: number
}

export interface LayersRequest {
  plan_id: string
  res: number
  body_radius: number
  layer_params: LayerParams
}

/** /api/lines: polylines in plan metres, [x, y] points (ADR 0052). */
export type Polyline = [number, number][]

interface LinesRequest extends LayersRequest {
  layer: string
  count: number
  seed: number
}

/** A placed body centre (backend seeds/populate.py) and the layer value there. */
export interface Placement {
  x: number
  y: number
  value: number
  /** Facing direction (radians, counter-clockwise from +x) when the layer has one (exterior_visibility). */
  heading?: number
  /** 0-1: how clearly the layer points one way here (in the seed's tooltip). */
  facing_confidence?: number
}
interface PopulateRequest {
  plan_id: string
  layer: string
  res: number
  body_radius: number
  count: number
  seed: number
  /** Layers averaged with `layer` before sampling (ADR 0026); the workbench sends every layer. */
  blend: string[]
  /** 0-1 per layer: its weight in that mean, the influence sliders (ADR 0045). */
  influence: Record<string, number>
  /** Sampling weight = layer value ^ tolerance (ADR 0016). */
  tolerance: number
  layer_params: LayerParams
}
export interface Population {
  layer: string
  /** Layers averaged with `layer` for these placements. */
  blend: string[]
  /** Each layer's influence (0-1) in that mean (ADR 0045). */
  influence?: Record<string, number>
  /** Body radius (m) the placements were spaced for. */
  body_radius: number
  /** Sampling weight exponent used (ADR 0016). */
  tolerance: number
  requested: number
  placements: Placement[]
  warnings: string[]
}

/** /api/layers as sent: rasters base64-encoded (uint8 domain, little-endian int32 / float32). */
interface RawLayers {
  grid: Grid
  body_radius: number
  layer_params: LayerParams
  domain: string
  wall_fill: { cells: string; from: string }
  entrances: Entrance[]
  door_status: LayerData['doorStatus']
  layers: Record<string, string>
  stats: Record<string, LayerStats>
  warnings: string[]
  elapsed_s: number
}

async function json<T>(r: Response): Promise<T> {
  if (!r.ok) {
    let msg = `${r.status} ${r.statusText}`
    try {
      const b = await r.json()
      msg = typeof b.detail === 'string' ? b.detail : JSON.stringify(b.detail)
    } catch {
      /* not json */
    }
    throw new Error(msg)
  }
  return r.json() as Promise<T>
}

const get = <T>(url: string) => fetch(url).then((r) => json<T>(r))
const post = <T>(url: string, body: unknown, signal?: AbortSignal) =>
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  }).then((r) => json<T>(r))

function bytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
const f32 = (b64: string) => new Float32Array(bytes(b64).buffer)
const i32 = (b64: string) => new Int32Array(bytes(b64).buffer)

export type Vec3 = [number, number, number]

/** A visual field (backend field/vision.py, ADR 0086, 0088, 0090): one eye's measured reach from the line of
 *  sight, in degrees, along eight meridians (temporal: toward its ear, nasal: toward the nose); the other
 *  eye's is it mirrored. The whole field is where either eye sees, the part both eyes see where both do. */
export interface VisionField {
  temporal: number
  up_temporal: number
  up: number
  up_nasal: number
  nasal: number
  down_nasal: number
  down: number
  down_temporal: number
  /** The body that hides what lies below and behind the eyes, in shares of the eye height: the torso's
   *  radius and top (the shoulders), and the neck's radius above it up to the eyes (ADR 0088). */
  torso: number
  shoulders: number
  neck: number
}

/** A posed figure's eyes on the plan (plan m, z above the level): where they are, the line of sight and the
 *  head's top. `id` is the seed's placement index. */
export interface Viewer {
  id: number
  eye: Vec3
  forward: Vec3
  up: Vec3
  /** Where its body stands (plan m): its own body hides what lies below and behind its eyes (ADR 0088). */
  body?: [number, number]
}

/** What ends the line of sight (ADR 0089): a wall, an obstacle, the edge of an undrawn area (a void), the
 *  plan's outline (a view out, through a window or a door), the floor, the figure's own body, or nothing
 *  (straight up). */
export type ViewHit = 'wall' | 'obstacle' | 'void' | 'out' | 'floor' | 'body' | 'none'

/** Plan polygons (plan m): each one's outline, then its holes. */
export type PlanPolygons = [number, number][][][]

/** A viewer's field of view where it lands on the plan (ADR 0086, 0089), as the plan draws it: the floor it
 *  sees (`outline`) and the part both eyes see (`binocular`), exact along walls, from corners and behind what
 *  it sees over, none, one or several polygons with holes; where the line of sight ends (`gaze`) and what
 *  ends it; the vision z-buffer's near and far depths (`depth`, m: the straight distance from the eyes to the
 *  nearest and farthest floor it sees; 0, 0 with none, ADR 0091). */
export interface View {
  id: number
  outline: PlanPolygons
  binocular: PlanPolygons
  gaze: Vec3
  gazeHit: ViewHit
  depth: [number, number]
}

/** A measure of the Sense step (backend sense/measures, ADR 0087): its unit is "m", "m2" or "share" (a
 *  0-1 fraction, shown as a percentage). */
export interface Measure {
  name: string
  label: string
  unit: 'm' | 'm2' | 'share'
  summary: string
}

/** A measure's number for a viewer, and the numbers behind it. */
export interface Reading {
  measure: string
  label: string
  unit: Measure['unit']
  value: number
  detail: Record<string, number | string | null>
}

/** A viewer's report (ADR 0087): the room its eyes are in, every measure's reading, and the phrases they
 *  give (each states its number). `id` is the seed's placement index. */
export interface Report {
  id: number
  room: { id: string; name: string; type: string } | null
  eye_height: number
  readings: Reading[]
  phrases: { measure: string; text: string }[]
}

/** The ways a figure might walk (ADR 0151, 0152, backend sense/walk.py): from where the walker stands, its body
 *  radius, to the designer's goals (one walked), round the other figures standing there. */
export interface WalkRequest {
  plan_id: string
  res: number
  walker: { x: number; y: number; r: number }
  goals: { name: string; x: number; y: number }[]
  walked: number
  others: { x: number; y: number; r: number }[]
}

/** The walk along a route: its samples ([x, y, heading]) and how far along each is (m). */
export interface Walk {
  samples: [number, number, number][]
  s: number[]
}

/** /api/walk's answer: each goal's route (null: out of reach) and the walked one's walk. */
export interface WalkResult {
  routes: { name: string; line: [number, number][] | null; length: number | null }[]
  walked: number
  walk: Walk | null
}

/** What a revised drawing changes in a plan (ADR 0152, /api/changes): the walls taken out and put up (null:
 *  none), and the furniture only the base has and only the revision has. */
export interface PlanChanges {
  walls_removed: Geometry | null
  walls_added: Geometry | null
  furniture_removed: Furniture[]
  furniture_added: Furniture[]
}

/** Where a seed moved on the plan may put a body of `bodyRadius` (m), by Populate's rule (ADR 0064): 1 where
 *  it fits clear of walls and is reached from the entrance, else 0; [iy, ix], y up, row-major. */
export interface Fits {
  grid: Grid
  bodyRadius: number
  fits: Uint8Array
}

export const api = {
  plans: () => get<PlanEntry[]>('/api/plans'),
  plan: (id: string) => get<PlanResponse>(`/api/plans/${id}`),
  meta: () => get<Meta>('/api/meta'),
  populate: (req: PopulateRequest) => post<Population>('/api/populate', req),
  view: (planId: string, viewers: Viewer[], signal?: AbortSignal) =>
    post<{ views: (Omit<View, 'gazeHit'> & { gaze_hit: ViewHit })[] }>(
      '/api/view',
      { plan_id: planId, viewers },
      signal,
    ).then((d) => d.views.map(({ gaze_hit, ...v }): View => ({ ...v, gazeHit: gaze_hit }))),
  reports: (planId: string, viewers: Viewer[], signal?: AbortSignal) =>
    post<{ measures: Measure[]; reports: Report[] }>('/api/reports', { plan_id: planId, viewers }, signal),
  walk: (req: WalkRequest, signal?: AbortSignal) => post<WalkResult>('/api/walk', req, signal),
  changes: (base: string, revised: string) =>
    get<PlanChanges>(`/api/changes?base=${encodeURIComponent(base)}&revised=${encodeURIComponent(revised)}`),
  fits: (planId: string, res: number, bodyRadius: number) =>
    post<{ grid: Grid; body_radius: number; fits: string }>('/api/fits', {
      plan_id: planId,
      res,
      body_radius: bodyRadius,
    }).then((d): Fits => ({ grid: d.grid, bodyRadius: d.body_radius, fits: bytes(d.fits) })),
  lines: (req: LinesRequest, signal?: AbortSignal) =>
    post<{ lines: Polyline[] }>('/api/lines', req, signal).then((d) => d.lines),
  async layers(req: LayersRequest, signal?: AbortSignal): Promise<LayerData> {
    const d = await post<RawLayers>('/api/layers', req, signal)
    return {
      grid: d.grid,
      bodyRadius: d.body_radius,
      layerParams: d.layer_params,
      domain: bytes(d.domain),
      wallFill: { cells: i32(d.wall_fill.cells), from: i32(d.wall_fill.from) },
      entrances: d.entrances,
      doorStatus: d.door_status,
      layers: Object.fromEntries(Object.entries(d.layers).map(([k, v]) => [k, f32(v)])),
      stats: d.stats,
      warnings: d.warnings,
      elapsed: d.elapsed_s,
    }
  },
}

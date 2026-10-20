// Typed client for the workbench API (backend/src/kinematic_entourage/server.py).

export type Geometry =
  | { type: 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] }

export interface PlanEntry { id: string; group: string; name: string; file: string }

export interface Space { id: string; name: string; space_type: string; geometry: Geometry }
export interface Wall { id: string; geometry: Geometry }
export interface Opening {
  id: string; kind: 'door' | 'window'; geometry: Geometry; width: number; exterior: boolean
  /** IFC door operation (e.g. SINGLE_SWING_LEFT, SLIDING_TO_LEFT); null when the source does not say. */
  operation?: string | null
  /** Floor swept by the door leaves, when the source records the swing. */
  swing?: Geometry | null
}
export interface Level { id: string; name: string; spaces: Space[]; walls: Wall[]; openings: Opening[] }
export interface PlanModel { name: string; levels: Level[]; warnings: string[]; source: { kind: string; notes: string[] } }
export interface Issue { severity: 'error' | 'warning' | 'info'; level: string; message: string }

export interface ParamSchema {
  name: string; default: number; value: number; type: 'float' | 'int'
  /** Plain name shown in the workbench; `desc` is its hover text. Advanced ones sit under Advanced. */
  label: string; advanced: boolean
  desc: string; unit: string; min: number | null; max: number | null; step: number | null
}
export interface LayerSchema {
  name: string; label: string; summary: string; rationale: string
  params: ParamSchema[]
}
export interface Meta { layers: LayerSchema[]; body_radius: number }
export interface PlanResponse { plan: PlanModel; issues: Issue[] }

export interface Grid { x0: number; y0: number; res: number; nx: number; ny: number }
/** A door onto undrawn ground (backend field/entrances.py); `outward` points out of the plan. */
export interface Entrance { door: string; outward: [number, number]; inferred: boolean }
export interface LayerStats { min: number; max: number; mean: number; nonzero: number }

export interface LayerData {
  grid: Grid
  bodyRadius: number
  layerParams: Record<string, Record<string, number>>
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
  plan_id: string; res: number; body_radius: number
  layer_params: Record<string, Record<string, number>>
}

/** A placed body centre (backend seeds/populate.py) and the layer value there. */
export interface Placement {
  x: number; y: number; value: number
  /** Facing direction (radians, counter-clockwise from +x) when the layer has one (outlook). */
  heading?: number
  /** 0-1: how clearly the layer points one way here (tick length). */
  facing_confidence?: number
}
export interface PopulateRequest {
  plan_id: string; layer: string; res: number; body_radius: number; count: number; seed: number
  /** Layers averaged with `layer` before sampling (ADR 0026); the workbench sends every layer. */
  blend: string[]
  /** 0-1 per layer: its weight in that mean, the influence sliders (ADR 0045). */
  influence: Record<string, number>
  /** Sampling weight = layer value ^ tolerance (ADR 0016). */
  tolerance: number
  layer_params: Record<string, Record<string, number>>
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

async function json<T>(r: Response): Promise<T> {
  if (!r.ok) {
    let msg = `${r.status} ${r.statusText}`
    try { const b = await r.json(); msg = typeof b.detail === 'string' ? b.detail : JSON.stringify(b.detail) } catch { /* not json */ }
    throw new Error(msg)
  }
  return r.json() as Promise<T>
}

function bytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
const f32 = (b64: string) => new Float32Array(bytes(b64).buffer)
const i32 = (b64: string) => new Int32Array(bytes(b64).buffer)

export const api = {
  plans: () => fetch('/api/plans').then((r) => json<PlanEntry[]>(r)),
  plan: (id: string) => fetch(`/api/plans/${id}`).then((r) => json<PlanResponse>(r)),
  meta: () => fetch('/api/meta').then((r) => json<Meta>(r)),
  populate: (req: PopulateRequest) => fetch('/api/populate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req),
  }).then((r) => json<Population>(r)),
  async layers(req: LayersRequest, signal?: AbortSignal): Promise<LayerData> {
    const r = await fetch('/api/layers', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req), signal,
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = await json<any>(r)
    const layers: Record<string, Float32Array> = {}
    for (const [k, v] of Object.entries(d.layers as Record<string, string>)) layers[k] = f32(v)
    return {
      grid: d.grid, bodyRadius: d.body_radius, layerParams: d.layer_params,
      domain: bytes(d.domain), wallFill: { cells: i32(d.wall_fill.cells), from: i32(d.wall_fill.from) }, entrances: d.entrances, doorStatus: d.door_status, layers, stats: d.stats, warnings: d.warnings,
      elapsed: d.elapsed_s,
    }
  },
}

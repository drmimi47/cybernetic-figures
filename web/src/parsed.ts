// The Parse step's results (ADR 0076, 0077): what the plan parser found, one element per room, door, window,
// text and piece of furniture, plus the walls, the entrance, the walkable floor, warnings and the source's
// conversion notes. Read from the PlanModel and the layers' door status and warnings only; nothing here changes
// what the layers compute.
import type { Entrance, Geometry, LayerData, PlanResponse } from './api'
import { area, contains, distanceTo, labelPoint, perimeterVertices, polygons } from './geometry'
import { feetInches } from './units'

export type ElementKind =
  'room' | 'door' | 'window' | 'entrance' | 'walls' | 'walkable' | 'text' | 'furniture' | 'issue' | 'source'

export interface PlanElement {
  /** `kind:id`, unique in the plan. */
  key: string
  kind: ElementKind
  id: string
  title: string
  /** Label / value rows under the title. */
  rows: [string, string][]
  /** Free notes under the rows (the source's conversion notes). */
  notes?: string[]
  /** Plan geometry it stands for, highlighted when the element is hovered or selected (may be empty). */
  geometry: Geometry[]
  /** Highlight a padded box around the geometry (thin openings) rather than the shape itself. */
  box: boolean
}

export const KIND_LABEL: Record<ElementKind, string> = {
  room: 'Room',
  door: 'Door',
  window: 'Window',
  entrance: 'Entrance',
  walls: 'Walls',
  walkable: 'Walkable floor',
  text: 'Text',
  furniture: 'Furniture',
  issue: 'Warning',
  source: 'Source',
}

/** Each kind's colour (ADR 0080): its tag in the Results, and its highlight on the plan. Every kind has a
 *  hue of its own, none grey or black; a warning is always red. */
export const KIND_COLOUR: Record<ElementKind, string> = {
  room: '#7048e8', // violet
  door: '#e8590c', // orange
  window: '#1c7ed6', // blue
  entrance: '#d6336c', // pink
  walls: '#ae3ec9', // grape
  walkable: '#2f9e44', // green
  text: '#0c8599', // teal
  furniture: '#a0612b', // brown
  issue: '#e03131', // red
  source: '#66a80f', // lime
}

/** An element with nothing to show on the plan (no geometry: the source, a warning naming no door or window):
 *  its card is tagged Silent, so no highlight is not mistaken for a bug (ADR 0093). */
export const isSilent = (e: PlanElement) => e.geometry.length === 0

// the order the highlights are drawn in, the first underneath (ADR 0093): the floor, the rooms on it and their
// walls, then the small and thin elements on top, where they stay visible
const MARK_ORDER: ElementKind[] = [
  'walkable',
  'room',
  'walls',
  'furniture',
  'text',
  'window',
  'door',
  'entrance',
  'issue',
  'source',
]
export const markOrder = (e: PlanElement) => MARK_ORDER.indexOf(e.kind)

const SQFT_PER_M2 = 10.7639
// a door or window touches a room when the middle of one of its faces (its two longest sides) is this close
// to the room (m): openings sit in the wall between rooms, their faces on the rooms' edges (their corners
// would also reach rooms round the wall's end)
const TOUCH = 0.06

/** Midpoints of the two longest sides of each part's outline: an opening's faces. */
const faces = (g: Geometry) =>
  polygons(g).flatMap(([ring]) =>
    ring
      .slice(0, -1)
      .map((a, i) => ({ a, b: ring[i + 1] }))
      .sort((u, v) => Math.hypot(v.b[0] - v.a[0], v.b[1] - v.a[1]) - Math.hypot(u.b[0] - u.a[0], u.b[1] - u.a[1]))
      .slice(0, 2)
      .map(({ a, b }) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]),
  )

type Box = [number, number, number, number]
/** A geometry's bounding box (its outer rings'): min x, min y, max x, max y. */
function bounds(g: Geometry): Box {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [ring] of polygons(g))
    for (const [x, y] of ring) {
      b[0] = Math.min(b[0], x)
      b[1] = Math.min(b[1], y)
      b[2] = Math.max(b[2], x)
      b[3] = Math.max(b[3], y)
    }
  return b
}

const sqft = (m2: number) => `${Math.round(m2 * SQFT_PER_M2).toLocaleString()} sq ft (${m2.toFixed(1)} m²)`
const pretty = (s: string) => s.toLowerCase().replace(/_/g, ' ')
const SOURCE_KIND: Record<string, string> = { 'swiss-dwellings': 'Swiss Dwellings', ifc: 'IFC' }
const sourceLabel = (kind: string) => SOURCE_KIND[kind] ?? kind

/** Every element the parser found on the plan's first level, rooms renamed by `names` (space id -> name);
 *  `layerWarnings` (the entrance search's and the layers', from /api/layers) join the plan's warnings. */
export function parsePlan(
  plan: PlanResponse,
  entrances: Entrance[],
  doorStatus: LayerData['doorStatus'],
  layerWarnings: string[] = [],
  names: Record<string, string> = {},
): PlanElement[] {
  const level = plan.plan.levels[0]
  if (!level) return []
  const name = (id: string, fallback: string) => names[id] ?? fallback
  const spaces = level.spaces.map((s) => ({ ...s, name: name(s.id, s.name), box: bounds(s.geometry) }))
  // the rooms an opening touches, found once per opening; a room whose box lies TOUCH or more from a face is
  // ruled out without measuring (on a 2,700 m² floor, every room asked about every door again took ~0.6 s of
  // the main thread as the plan opened)
  const touched = new Map<Geometry, typeof spaces>()
  const near = (b: Box, x: number, y: number) =>
    x > b[0] - TOUCH && x < b[2] + TOUCH && y > b[1] - TOUCH && y < b[3] + TOUCH
  const touchingRooms = (g: Geometry) => {
    let rooms = touched.get(g)
    if (!rooms) {
      const fs = faces(g)
      rooms = spaces.filter((s) => fs.some(([x, y]) => near(s.box, x, y) && distanceTo(s.geometry, x, y) < TOUCH))
      touched.set(g, rooms)
    }
    return rooms
  }
  const touching = (g: Geometry) => touchingRooms(g).map((s) => s.name)
  // the room a small element (a text's box, a piece of furniture) stands in
  const roomOf = (g: Geometry) => {
    const [x, y] = labelPoint(g)
    return spaces.find((s) => contains(s.geometry, x, y))?.name ?? 'outside the rooms'
  }
  const height = (h?: number | null) => (h ? feetInches(h) : 'not recorded')
  const entranceIds = new Set(entrances.map((e) => e.door))
  const out: PlanElement[] = []

  for (const s of spaces) {
    const doors = level.openings.filter(
      (o) => o.kind === 'door' && touchingRooms(o.geometry).some((r) => r.id === s.id),
    )
    out.push({
      key: `room:${s.id}`,
      kind: 'room',
      id: s.id,
      title: s.name,
      rows: [
        ['Type', pretty(s.space_type)],
        ['Area', sqft(area(s.geometry))],
        ['Doors', doors.length ? String(doors.length) : 'none'],
      ],
      geometry: [s.geometry],
      box: false,
    })
  }
  for (const o of level.openings.filter((o) => o.kind === 'door')) {
    const rooms = touching(o.geometry)
    const status = doorStatus[o.id]
    out.push({
      key: `door:${o.id}`,
      kind: 'door',
      id: o.id,
      title: rooms.length > 1 ? rooms.join(' ↔ ') : rooms.length ? `${rooms[0]} ↔ outside` : 'Door in no room',
      rows: [
        ['Width', feetInches(o.width)],
        ['Swing', o.operation ? pretty(o.operation) : 'not recorded'],
        [
          'Status',
          entranceIds.has(o.id)
            ? 'entrance'
            : status === 'no room'
              ? 'ignored: touches no room'
              : status === 'too narrow'
                ? 'too narrow for the body'
                : 'walkable',
        ],
      ],
      geometry: [o.geometry],
      box: true,
    })
  }
  for (const o of level.openings.filter((o) => o.kind === 'window')) {
    const rooms = touching(o.geometry)
    out.push({
      key: `window:${o.id}`,
      kind: 'window',
      id: o.id,
      title: rooms.length ? `${rooms.join(' / ')} window` : 'Window',
      rows: [
        ['Width', feetInches(o.width)],
        ['Faces', o.exterior ? 'outside' : 'inside'],
      ],
      geometry: [o.geometry],
      box: true,
    })
  }
  for (const e of entrances) {
    const door = level.openings.find((o) => o.id === e.door)
    if (!door) continue
    const rooms = touching(door.geometry)
    out.push({
      key: `entrance:${e.door}`,
      kind: 'entrance',
      id: e.door,
      title: rooms.length ? `Into ${rooms.join(' / ')}` : 'Entrance',
      rows: [
        ['Door', e.door],
        ['Found', e.inferred ? 'inferred (no door clearly opens onto undrawn ground)' : 'opens onto undrawn ground'],
      ],
      geometry: [door.geometry],
      box: true,
    })
  }
  if (level.walls.length) {
    const walls = level.walls.map((w) => w.geometry)
    out.push({
      key: 'walls:all',
      kind: 'walls',
      id: 'all',
      title: `${level.walls.length} wall segments`,
      rows: [
        ['Footprint', sqft(walls.reduce((s, g) => s + area(g), 0))],
        ['Outline corners', String(perimeterVertices(walls).length)],
      ],
      geometry: walls,
      box: false,
    })
  }
  if (plan.walkable) {
    const parts = polygons(plan.walkable).length
    out.push({
      key: 'walkable:floor',
      kind: 'walkable',
      id: 'floor',
      title: 'Floor the layers are computed on',
      rows: [
        ['Area', sqft(area(plan.walkable))],
        ['Parts', parts === 1 ? '1 (connected)' : `${parts} (gaps or islands: the plan may be incomplete)`],
      ],
      geometry: [plan.walkable],
      box: false,
    })
  }
  for (const t of level.texts ?? []) {
    const ring = polygons(t.geometry)[0][0]
    const angle = Math.round((Math.atan2(ring[1][1] - ring[0][1], ring[1][0] - ring[0][0]) * 180) / Math.PI)
    out.push({
      key: `text:${t.id}`,
      kind: 'text',
      id: t.id,
      title: t.text,
      rows: [
        ['Text', `“${t.text}”`],
        ['Room', roomOf(t.geometry)],
        ['Height', height(t.height)],
        ['Angle', `${angle}°`],
      ],
      geometry: [t.geometry],
      box: false,
    })
  }
  for (const f of plan.furniture ?? []) {
    out.push({
      key: `furniture:${f.id}`,
      kind: 'furniture',
      id: f.id,
      title: f.name || pretty(f.category),
      rows: [
        ['Category', pretty(f.category)],
        ['Room', roomOf(f.geometry)],
        ['Height', height(f.height)],
        ['Status', 'left out: the layers read the plan without furniture'],
      ],
      geometry: [f.geometry],
      box: false,
    })
  }
  const warnings = [
    ...new Set([
      ...plan.issues.filter((i) => i.severity !== 'info').map((i) => i.message),
      ...plan.plan.warnings,
      ...(level.spaces.length ? [] : ['No rooms found']),
      ...layerWarnings,
    ]),
  ]
  warnings.forEach((w, k) => {
    // a warning naming a door or window highlights it
    const named = level.openings.filter((o) => new RegExp(`\\b${o.id}\\b`).test(w))
    out.push({
      key: `issue:${k}`,
      kind: 'issue',
      id: String(k + 1),
      title: w,
      rows: [],
      geometry: named.map((o) => o.geometry),
      box: true,
    })
  })
  const src = plan.plan.source
  out.push({
    key: 'source:plan',
    kind: 'source',
    id: plan.plan.name,
    title: sourceLabel(src.kind),
    rows: [['Levels', String(plan.plan.levels.length)]],
    notes: src.notes,
    geometry: [],
    box: false,
  })
  return out
}

/** The element on the plan at (x, y) (m): a door, window or text within `tol` (m) first, then a piece of
 *  furniture, a wall, a room. */
export function elementAt(elements: PlanElement[], x: number, y: number, tol: number): PlanElement | null {
  const near = (kinds: ElementKind[], d: number) =>
    elements
      .filter((e) => kinds.includes(e.kind) && e.geometry.length)
      .map((e) => ({ e, d: Math.min(...e.geometry.map((g) => distanceTo(g, x, y))) }))
      .filter((c) => c.d <= d)
      .sort((a, b) => a.d - b.d)[0]?.e ?? null
  return near(['door', 'window', 'text'], tol) ?? near(['furniture'], 0) ?? near(['walls'], 0) ?? near(['room'], 0)
}

/** The elements as Markdown, one section per element. */
export function toMarkdown(planName: string, elements: PlanElement[]): string {
  const lines = [`# Parsed plan: ${planName}`, '']
  for (const e of elements) {
    lines.push(`## ${KIND_LABEL[e.kind]}: ${e.title}`, '')
    if (e.kind !== 'issue') lines.push(`- ID: \`${e.id}\``)
    for (const [k, v] of e.rows) lines.push(`- ${k}: ${v}`)
    for (const n of e.notes ?? []) lines.push(`- ${n}`)
    lines.push('')
  }
  return lines.join('\n')
}

/** The elements as JSON (geometry left out: it is the plan's own, in the PlanModel). */
export function toJson(planName: string, elements: PlanElement[]): string {
  return JSON.stringify(
    {
      plan: planName,
      elements: elements.map((e) => ({
        kind: e.kind,
        id: e.id,
        title: e.title,
        ...Object.fromEntries(e.rows.map(([k, v]) => [k.toLowerCase().replace(/ /g, '_'), v])),
        ...(e.notes ? { notes: e.notes } : {}),
      })),
    },
    null,
    2,
  )
}

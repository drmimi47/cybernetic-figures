import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { multi, pointInMulti, rng, type Clinic, type Polygon, type Pt, type View } from '../data'
import { PALETTE } from '../palette'
import { breath, prebuild, queued, roomEnvironment, warm, type Environment, type Prebuilt } from '../three/build'
import { COLOR } from '../three/materials'
import { bodiesReady, Crowd, CROWD_DETAIL, Figure } from '../three/crowd'
import type { BodyType } from '../three/body'
import { blankPose, evalPose, mixPose, POSES, type PoseName, type PoseQ } from '../three/poses'
import { buildCast, isCorridor, openingCast, spaceAt, WalkerSim, type Cast } from './cast'
import { kindFloor, kindInk } from './kinds'
import { buildField, buildPlan, CUT, pocheUniforms, ribbon, shapeOf, type PlanModel } from './plan3d'
import {
  cascadeStart,
  catchUp,
  DROP,
  dropAt,
  dropStyle,
  fallSpec,
  figureClock,
  flailSpecs,
  inSight,
  leaveDelay,
  leaveShare,
  leaveSize,
  leaveStretch,
  onFeet,
  releaseRanks,
  releaseTimes,
  stepCascade,
  type Cascade,
  type DropAt,
  type DropStyle,
} from './rain'
import { buildFlows, buildGraph, type FlowUniforms, type GraphUniforms } from './syntax3d'
import { fillFit, hourOf, OPEN_FIRST, OPEN_FROM, POSE_A, POSE_B, type Shot, type StoryState } from './script'
import { pixelRatio } from '../zoom'

/** px: the page's fixed header (chrome.css .nav), which tags fade under */
const HEADER = 66
/** the most device px a CSS px the stage draws at, following the page's zoom up to this (../zoom.ts) */
const STAGE_DPR = 1.75

/** The story's stage: the clinic as a model, its people, the plan as read, its circulation, the nurse's sight, and
 *  a camera, all set from a StoryState each frame. */

const D = Math.PI / 180
/** degrees: the camera's field of view, top to bottom */
const FOV = 20
/** 2 tan(FOV / 2): the floor's height in the picture over the camera's distance, straight down */
const FOV_K = 2 * Math.tan((FOV / 2) * D)

/** How far the camera stands back from a shot's own distance, as a share of it (`placeCamera`): on a phone's opening as
 *  far as shows the whole floor across its width (script.ts `fillFit`), else further back on a screen less wide than
 *  3:2, or one whose copy column takes more of it than the shots were framed for (`roomier`). `aspect` is the
 *  picture's width over its usable height (`usable` px, above a dock). Pure. */
export function standBack(c: Shot, aspect: number, usable: number, roomier = 1): number {
  const fill = fillFit(c, aspect, (usable - 2 * (HEADER + 8)) / usable, FOV_K)
  return fill ?? Math.max(aspect < 1.5 ? Math.pow(1.5 / aspect, 0.82) : 1, roomier)
}

/** A panel's straight-down shot (the opening's) in a box `w` x `h` px whose foot keeps `dock` px clear (Opening.tsx
 *  `dockPx`), as `placeCamera` frames it: px a metre of the floor, and the px in the box its point lands on (from the
 *  box's top left). Straight down on the flat drawing, the picture is the plan scaled and moved, so the opening's
 *  posters (Opening.tsx) are laid under its canvas by this. Pure. */
export function panelFloor(c: Shot, w: number, h: number, dock: number): { scale: number; x: number; y: number } {
  const usable = Math.max(1, h - Math.min(dock, h * 0.5))
  return { scale: usable / (c.dist * standBack(c, w / usable, usable) * FOV_K), x: w / 2, y: usable / 2 }
}
const rotOf = (planHeading: number) => planHeading + Math.PI / 2
/** a lying figure's heading, from the direction its head lies in (the lie pose: crowd.ts) */
const lieHeading = (hx: number, hy: number) => Math.atan2(-hx, hy)
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
/** A value 0..1 that arrives later for later `order`s, so a crowd comes in as a wave. */
export const stagger = (k: number, order: number, spread = 0.6) => smooth((k - order * spread) / (1 - spread))
/** 0..1, overshooting a little before it settles: a figure popping up */
export const backOut = (t: number) => {
  const c = 1.9
  const u = clamp01(t) - 1
  return 1 + (c + 1) * u * u * u + c * u * u
}
/** plan m: where arrivals that come in a wave start from: the middle of the opening's first shot, on the central hall,
 *  so its figures pop up there first and out from it (script.ts `OPEN_FROM`; on 2026-12-03 the front desk) */
const WAVE_FROM: Pt = [OPEN_FROM.x, OPEN_FROM.y]

/** The pose a figure takes standing where a seat, a table or a counter held it: the opening's drawing has no furniture
 *  (its walls and its people only), so no one there sits, lies or leans on what is not drawn. A sitter or a patient
 *  stands (an older one on a cane), a reader holds what they read, and staff at a counter carry a chart. Decided
 *  2026-12-04 at the user's request: until then the opening's flat drawing held 3D benches, tables and counters,
 *  standing up out of walls not yet raised. */
function upright(pose: PoseName, type: BodyType): PoseName {
  if (pose === 'sitRead') return 'phone'
  if (pose === 'desk') return 'chart'
  if (pose === 'sit' || pose === 'lie') return type === 'elderly' ? 'cane' : 'stand'
  return pose
}

const LIGHT = {
  bg: new THREE.Color(PALETTE.paper),
  slab: COLOR.floor.clone(),
  // the floor once the walls stand: a step down from the flat drawing's white, so the porcelain figures and the walls'
  // grey sides stand off it; the flat drawing (the opening's, Raise's start) keeps its white (the contrast pass of
  // 2026-12-08; three/materials.ts COLOR.floor, COLOR.floorRaised)
  slabRaised: COLOR.floorRaised.clone(),
  cap: new THREE.Color(PALETTE.ink),
  // the walls' sides and the furniture: greys a step under the floor (three/materials.ts COLOR.wall, COLOR.furniture)
  side: COLOR.wall.clone(),
  furn: COLOR.furniture.clone(),
}
const DARK = {
  bg: new THREE.Color(PALETTE.night),
  slab: new THREE.Color(PALETTE.night2),
  cap: new THREE.Color('#d9d5cc'),
  side: new THREE.Color('#2a2b30'),
  furn: new THREE.Color('#303137'),
}

/** v1's kinds of space (kinds.ts): the ink itself for its node in the access graph, and a floor of the same hue at
 *  its own step of grey, so the kinds stay apart under the page's grey layer */
const kindColor = (type: string) => new THREE.Color(kindInk(type))
const kindTint = (type: string) => new THREE.Color(kindFloor(type))

// the renders v1 kept; its two rejected tries (one faces the wrong way, one is drawn from behind) are not shown
export const RENDERS = [
  { file: '9ed233111508a742e5fc4057', half: 0.4943, type: 'adult' },
  { file: '248d60ed0d3a28af8c8cd1ef', half: 0.3996, type: 'child' },
  { file: '7fc6bfc7decff707989fd3ac', half: 0.3826, type: 'elderly' },
  { file: '0e5eeee01bb481a2996b3956', half: 0.6621, type: 'adult' },
  { file: '2848aa8099db37c5c6381a06', half: 0.4674, type: 'teen' },
] as const

/** Plain names for some of the plan's rooms, for the Parse cards that name them (the plan itself is not labelled:
 *  the Read chapter had more text than picture). */
const ROOM_NAMES = new Map<string, string>([
  ['CENTRAL WAITING', 'Central waiting'],
  ['WAITING / ACTIVITY AREA', 'Waiting & activity'],
  ['RECEPTION', 'Reception'],
  ['PHARM. DISP.', 'Pharmacy'],
  ['LAB', 'Lab'],
  ['TEAM INTERACTION', 'Team room'],
  ['PROVIDER CUBICLES', 'Provider cubicles'],
  ["IMMUNIZ'N ROOM", 'Immunizations'],
  ['INTERACTION STATION', 'Exam room'],
  ['PEDIATRIC WAITING', 'Pediatric waiting'],
])

interface Actor {
  f: Figure
  shown: number
}

interface Tag {
  el: HTMLElement
  at: THREE.Vector3
  vis: (s: StoryState) => number
  last: number
  /** shown on wide screens only */
  wideOnly?: boolean
  /** a Parse card: kept whole inside the picture, its dot (--dx) still on the spot it names */
  card?: boolean
  /** px: the tag's width, measured once (a tag's text never changes) */
  w?: number
}

/** Crop a layer's plane (plan3d.ts `buildField`: one quad over the field's grid) to the plan's bounds, the outer
 *  walls' faces, its texture with it. */
function cropToPlan(mesh: THREE.Mesh, grid: Clinic['field'], bounds: [number, number, number, number]): void {
  const w = grid.nx * grid.res
  const h = grid.ny * grid.res
  const [x0, y0, x1, y1] = bounds
  const pos = mesh.geometry.getAttribute('position')
  const uv = mesh.geometry.getAttribute('uv')
  for (let i = 0; i < pos.count; i++) {
    const x = Math.max(x0, Math.min(x1, pos.getX(i)))
    const y = Math.max(y0, Math.min(y1, -pos.getZ(i)))
    pos.setX(i, x)
    pos.setZ(i, -y)
    uv.setXY(i, (x - grid.x0) / w, (y - grid.y0) / h)
  }
  pos.needsUpdate = true
  uv.needsUpdate = true
  mesh.geometry.computeBoundingSphere()
}

/** The copy column's share of the screen the shots were framed for (2276 px wide, the copy's right edge at 964 px):
 *  where the copy takes more, the camera shifts right and steps back in proportion. */
const FRAMED_COPY = 0.4236

/** A room's name as the drawing writes it, in sentence case. */
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()

/** The Parse step's results named on the plan, as v1's workbench lists them (web/src/parsed.ts): a room, a door, a
 *  window and the entrance, each with its kind, its title and v1's rows, read from the plan here. */
function parseCards(clinic: Clinic, name: (n: Clinic['graph']['nodes'][number]) => string) {
  const g = clinic.graph
  const plan = clinic.plan
  const doorsOf = (i: number) => g.links.filter((lk) => !lk.open && (lk.a === i || lk.b === i)).length
  const cards: { kind: string; ink: string; title: string; rows: string; at: Pt }[] = []
  const room = g.nodes.findIndex((n) => n.name === 'WAITING / ACTIVITY AREA')
  if (room >= 0) {
    const n = g.nodes[room]
    cards.push({ kind: 'Room', ink: 'violet', title: name(n), rows: `${n.type} · ${Math.round(n.area)} m² · ${doorsOf(room)} doors`, at: [n.x, n.y] })
  }
  // a door off the north corridor into an exam room
  const doorAt: Pt = [-30.8, 40.3]
  let door: (typeof g.links)[number] | null = null
  for (const lk of g.links) {
    if (lk.open || lk.b < 0) continue
    const names = [g.nodes[lk.a].name, g.nodes[lk.b].name]
    if (!names.includes('INTERACTION STATION')) continue
    if (!door || Math.hypot(lk.x - doorAt[0], lk.y - doorAt[1]) < Math.hypot(door.x - doorAt[0], door.y - doorAt[1])) door = lk
  }
  if (door) {
    const d = plan.doors.reduce((best, o) => {
      const c = o.poly[0][0]
      const b = best.poly[0][0]
      return Math.hypot(c[0] - door!.x, c[1] - door!.y) < Math.hypot(b[0] - door!.x, b[1] - door!.y) ? o : best
    })
    const width = d.width ? `${d.width.toFixed(2)} m wide · ` : ''
    cards.push({
      kind: 'Door',
      ink: 'marigold',
      title: `${name(g.nodes[door.a])} ↔ ${name(g.nodes[door.b])}`,
      rows: `${width}walkable`,
      at: [door.x, door.y],
    })
  }
  // a window of the pharmacy
  const pharmacy = g.nodes.find((n) => n.name === 'PHARM. DISP.')
  if (pharmacy && plan.windows.length) {
    const mid = (w: (typeof plan.windows)[number]) => {
      const r = w.poly[0]
      return r.slice(0, -1).reduce((a, p) => [a[0] + p[0] / (r.length - 1), a[1] + p[1] / (r.length - 1)], [0, 0])
    }
    const w = plan.windows.reduce((best, o) => {
      const [x, y] = mid(o)
      const [bx, by] = mid(best)
      return Math.hypot(x - pharmacy.x, y - pharmacy.y) < Math.hypot(bx - pharmacy.x, by - pharmacy.y) ? o : best
    })
    const [x, y] = mid(w)
    const r = w.poly[0]
    let long = 0
    for (let k = 0; k < r.length - 1; k++) long = Math.max(long, Math.hypot(r[k + 1][0] - r[k][0], r[k + 1][1] - r[k][1]))
    cards.push({ kind: 'Window', ink: 'cobalt', title: `${name(pharmacy)} window`, rows: `${long.toFixed(2)} m wide · faces outside`, at: [x, y] })
  }
  const main = g.entrances.find((e) => e.main)
  if (main) {
    const into = g.links.find((lk) => lk.b < 0 && Math.hypot(lk.x - main.x, lk.y - main.y) < 0.5)
    cards.push({
      kind: 'Entrance',
      ink: 'signal',
      title: into ? `Into ${name(g.nodes[into.a])}` : 'Entrance',
      rows: 'opens onto undrawn ground',
      at: [main.x, main.y],
    })
  }
  return cards
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 900)
  private readonly overlay: HTMLElement
  private readonly plan: PlanModel
  private readonly field: ReturnType<typeof buildField>
  private readonly layers: { path: ReturnType<typeof buildField>; view: ReturnType<typeof buildField> }
  private readonly graph: { group: THREE.Group; u: GraphUniforms }
  private readonly flows: { mesh: THREE.Mesh; u: FlowUniforms }
  private readonly key: THREE.DirectionalLight
  private readonly hemi: THREE.HemisphereLight
  private readonly rim: THREE.DirectionalLight
  private readonly ground: THREE.Mesh
  private readonly crowd: Crowd
  private readonly cutCrowd: Crowd
  private readonly cast: Cast
  private readonly sim: WalkerSim
  private readonly walkOn: boolean[]
  private readonly walkers: Actor[] = []
  private readonly placed: Actor[] = []
  private readonly patients: Actor[] = []
  private readonly clinicians: Actor[] = []
  private readonly sitters: Actor[] = []
  private readonly cutouts: Actor[] = []
  private readonly nurse: Actor
  private readonly patient: Actor
  private readonly visitor: Actor
  private readonly fov: { desk: THREE.Group; counter: THREE.Group; uDesk: FovUniforms; uCounter: FovUniforms }
  private readonly routes: { mesh: THREE.Mesh; u: RouteUniforms }
  private readonly sprites: THREE.Mesh[] = []
  private readonly tags: Tag[] = []
  private readonly v = new THREE.Vector3()
  private readonly target = new THREE.Vector3()
  private width = 1
  private height = 1
  private time = 0
  private pixelRatio: number
  /** how far `adapt` has lowered the pixel ratio below the page's (held as the page is zoomed) */
  private pixelDrop = 0
  private slow = 0
  private readonly env: Environment
  reducedMotion = false

  /** The stage built a step at a time, once the page's builds before it are done (three/build.ts): its renderer, its
   *  light, its figures' bodies (`bodiesReady`), the rest, then its shaders compiled and its textures sent, so no one
   *  frame holds the page for long. */
  static create(
    canvas: HTMLCanvasElement,
    overlay: HTMLElement,
    clinic: Clinic,
    fields: { field: THREE.Texture; path: THREE.Texture; view: THREE.Texture },
    renderTex: THREE.Texture[],
    { alpha = false, opening = false }: { alpha?: boolean; opening?: boolean } = {},
  ): Promise<Stage> {
    return queued(async () => {
      const prebuilt = await prebuild(canvas, { alpha })
      // its figures' bodies, built in a worker while the renderer and its light were made
      await bodiesReady([CROWD_DETAIL])
      await breath()
      const stage = new Stage(canvas, overlay, clinic, fields, renderTex, { alpha, opening, prebuilt })
      await warm(stage.renderer, stage.scene, stage.camera, [fields.field, fields.path, fields.view, ...renderTex])
      return stage
    }, canvas)
  }

  constructor(
    canvas: HTMLCanvasElement,
    overlay: HTMLElement,
    clinic: Clinic,
    fields: { field: THREE.Texture; path: THREE.Texture; view: THREE.Texture },
    renderTex: THREE.Texture[],
    /** `alpha`: a canvas that can be cleared see-through, so other scenes drawn with this renderer can show what lies
     *  under it (the opening's loft section). The clinic clears to its opaque background either way. `opening`: the
     *  opening's stage, whose cast is balanced across its first shot (cast.ts `openingCast`; the story's keeps v1's
     *  placements as they are). `prebuilt`: its renderer and light made ahead, a step each (`create`). */
    { alpha = false, opening = false, prebuilt }: { alpha?: boolean; opening?: boolean; prebuilt?: Prebuilt } = {},
  ) {
    this.overlay = overlay
    const r = prebuilt?.renderer ?? new THREE.WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: 'high-performance' })
    this.pixelRatio = this.ratioNow()
    r.setPixelRatio(this.pixelRatio)
    r.outputColorSpace = THREE.SRGBColorSpace
    r.toneMapping = THREE.NeutralToneMapping
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    this.renderer = r
    this.scene.background = LIGHT.bg.clone()

    // light
    this.env = prebuilt?.env ?? roomEnvironment(r)
    this.scene.environment = this.env.texture
    this.scene.environmentIntensity = 0.42
    this.hemi = new THREE.HemisphereLight(0xffffff, '#e7e3da', 0.55)
    this.scene.add(this.hemi)
    this.key = new THREE.DirectionalLight(0xfff4e8, 2.7)
    this.key.castShadow = true
    this.key.shadow.mapSize.set(2048, 2048)
    this.key.shadow.bias = -0.0005
    this.key.shadow.normalBias = 0.03
    this.key.shadow.radius = 5
    this.key.shadow.blurSamples = 12
    this.scene.add(this.key, this.key.target)
    this.rim = new THREE.DirectionalLight(0xdfe6ff, 0.5)
    this.scene.add(this.rim)

    // the plan, its rooms tinted a door at a time out from the main entrance, on a ground that shows only shadows
    const g = clinic.graph
    const sweep = g.nodes.map((n) => (n.depth < 0 ? 1 : ((n.depth - 1) / Math.max(1, g.max_depth)) * 0.92))
    this.plan = buildPlan(clinic.plan, clinic.change, clinic.revised, sweep, kindTint, new THREE.Color(PALETTE.cobaltLight))
    // the opening's drawing: its walls and its people, no furniture (`upright`); the story's keeps it, for the poses
    // its Pose chapter names and the counter its revision puts in
    if (opening)
      for (const m of [this.plan.furniture, this.plan.oldDesk, this.plan.newDesk]) {
        this.plan.group.remove(m)
        m.geometry.dispose()
      }
    this.scene.add(this.plan.group)
    const [bx0, by0, bx1, by1] = clinic.plan.bounds
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.ShadowMaterial({ opacity: 0.12, color: 0x2a2620 }))
    this.ground.rotation.x = -Math.PI / 2
    this.ground.position.set((bx0 + bx1) / 2, -0.2, -(by0 + by1) / 2)
    this.ground.receiveShadow = true
    this.scene.add(this.ground)
    this.field = buildField(clinic.field, fields.field)
    this.scene.add(this.field.mesh)
    // the two layers it is the mean of (Populate): Path Activity in its trips' jade, under them; Exterior Visibility
    // in the drawing's cobalt
    this.layers = {
      path: buildField(clinic.field, fields.path, PALETTE.jadeDeep),
      view: buildField(clinic.field, fields.view, PALETTE.cobalt),
    }
    this.scene.add(this.layers.path.mesh, this.layers.view.mesh)
    // v1's layers cover the floor of the whole model, outside spaces too (data.ts OUTSIDE): drawn inside the plan only
    for (const m of [this.field.mesh, this.layers.path.mesh, this.layers.view.mesh]) cropToPlan(m, clinic.field, clinic.plan.bounds)

    // the plan as read (Read), and its circulation (Populate)
    const graph = buildGraph(g, kindColor, new THREE.Color(PALETTE.cobalt), new THREE.Color(PALETTE.card))
    this.graph = graph
    this.scene.add(graph.group)
    this.flows = buildFlows(clinic.trips, new THREE.Color(PALETTE.jade), new THREE.Color(PALETTE.jadeDeep))
    this.scene.add(this.flows.mesh)

    // the nurse's sight, from the front desk and from the counter the revision puts in the opening
    const ex = clinic.example
    const deskEye: Pt = [ex.nurse.desk[0], ex.nurse.desk[1]]
    const counterEye: Pt = [ex.nurse.counter[0], ex.nurse.counter[1]]
    const fd = fovGroup(ex.views.desk, deskEye)
    const fc = fovGroup(ex.views.counter, counterEye)
    this.scene.add(fd.group, fc.group)
    this.fov = { desk: fd.group, counter: fc.group, uDesk: fd.u, uCounter: fc.u }

    // the patient's routes, marked where each field takes them in
    const deskSeen = multi(ex.views.desk.outline)
    const counterSeen = multi(ex.views.counter.outline)
    const geoms = ex.walks.desk.routes
      .filter((rt) => rt.line && rt.line.length > 1)
      .map((rt) => ribbon(rt.line!, ROUTE_W, (x, y) => pointInMulti(x, y, deskSeen), (x, y) => pointInMulti(x, y, counterSeen)))
    this.routes = routeMesh(geoms)
    this.scene.add(this.routes.mesh)

    // people
    this.cast = opening ? openingCast(clinic, buildCast(clinic), OPEN_FIRST) : buildCast(clinic)
    const c = this.cast
    const cap = c.placed.length + c.walkers.length + c.patients.length + c.clinicians.length + c.sitters.length + 3
    this.crowd = new Crowd(cap, { detail: CROWD_DETAIL })
    // the story's Place chapter takes the figures' shadows away in the air (rain.ts `shadowAt`): their shadow pass made
    // now, so `warm` compiles it with the rest and the drop's first frame does not (it held two frames, 79 and 54 ms)
    if (!opening) this.crowd.prepareShade()
    this.scene.add(this.crowd.group)
    const add = (type: BodyType): Actor => ({ f: this.crowd.add(type), shown: 0 })
    this.sim = new WalkerSim(c.walkers)
    this.walkOn = c.walkers.map(() => false)
    c.walkers.forEach((w, i) => {
      const a = add(w.type)
      a.f.setPose('walk', 0)
      a.f.pace = w.speed / 1.25
      a.f.speed = w.speed
      a.f.phase = i * 0.37
      const at = this.sim.at[i]
      a.f.pos.set(at.x, 0, -at.y)
      a.f.heading = rotOf(at.h)
      this.walkers.push(a)
    })
    for (const p of c.placed) {
      const a = add(p.type)
      a.f.pos.set(p.x, 0, -p.y)
      a.f.heading = p.context === 'lie' && p.hx !== undefined ? lieHeading(p.hx, p.hy!) : rotOf(p.h)
      // each arrives in the pose its surroundings suggest (on a bench or an exam table, standing, it would stand in
      // the furniture); in the opening, which draws none, on its feet
      a.f.setPose(opening ? upright(p.context, p.type) : p.context, 0)
      this.placed.push(a)
    }
    c.patients.forEach((p, i) => {
      const type: BodyType = i % 3 === 1 ? 'adult' : 'elderly'
      const a = add(type)
      a.f.setPose(opening ? upright('lie', type) : 'lie', 0)
      a.f.pos.set(p.x, 0, -p.y)
      a.f.heading = lieHeading(p.hx, p.hy)
      this.patients.push(a)
    })
    for (const p of c.clinicians) {
      const a = add(p.type)
      a.f.setPose(p.pose, 0)
      a.f.pos.set(p.x, 0, -p.y)
      a.f.heading = rotOf(p.h)
      this.clinicians.push(a)
    }
    for (const p of c.sitters) {
      const a = add(p.type)
      a.f.setPose(opening ? upright(p.pose, p.type) : p.pose, 0)
      a.f.pos.set(p.x, 0, -p.y)
      a.f.heading = rotOf(p.h)
      this.sitters.push(a)
    }
    this.nurse = add('adult')
    this.nurse.f.setPose(opening ? upright('desk', 'adult') : 'desk', 0)
    this.patient = add('elderly')
    this.patient.f.pos.set(c.patient[0], 0, -c.patient[1])
    const patientHeading = ex.walks.desk.walk?.samples[0]?.[2] ?? Math.PI
    this.patient.f.heading = rotOf(patientHeading)
    this.patient.f.setPose('cane', 0)
    this.visitor = add('adult')
    this.visitor.f.pos.set(c.visitor[0], 0, -c.visitor[1])
    this.visitor.f.heading = rotOf(Math.atan2(c.patient[1] - c.visitor[1], c.patient[0] - c.visitor[0]))
    this.visitor.f.setPose('talk', 0)

    // each body's place in a wave out from WAVE_FROM, 0..1 (with a little scatter, so neighbours do not land at once)
    const rw = rng(29)
    const outOf = (pts: { x: number; y: number }[]) => pts.map((p) => Math.hypot(p.x - WAVE_FROM[0], p.y - WAVE_FROM[1]))
    const raw = {
      placed: outOf(c.placed),
      walkers: outOf(this.sim.at),
      patients: outOf(c.patients),
      clinicians: outOf(c.clinicians),
      sitters: outOf(c.sitters),
      example: outOf([
        { x: ex.nurse.desk[0], y: ex.nurse.desk[1] },
        { x: c.patient[0], y: c.patient[1] },
        { x: c.visitor[0], y: c.visitor[1] },
      ]),
    }
    const far = Math.max(1, ...Object.values(raw).flat())
    const norm = (d: number[]) => d.map((v) => Math.min(1, (v / far) * 0.94 + rw() * 0.06))
    this.radialOrder = {
      placed: norm(raw.placed),
      walkers: norm(raw.walkers),
      patients: norm(raw.patients),
      clinicians: norm(raw.clinicians),
      sitters: norm(raw.sitters),
      example: norm(raw.example),
    }

    // generic cut-outs: one body, one pose, one grey, flat, and matte (not the figures' glaze)
    this.cutCrowd = new Crowd(c.cutouts.length, { detail: CROWD_DETAIL, finish: 'porcelain' })
    this.scene.add(this.cutCrowd.group)
    for (const p of c.cutouts) {
      const f = this.cutCrowd.add('adult')
      f.pos.set(p.x, 0, -p.y)
      f.appear = 0
      f.flat = 1
      f.color.copy(COLOR.generic)
      f.visorColor.copy(COLOR.generic)
      this.cutouts.push({ f, shown: 0 })
    }

    // the renders, laid on the floor as plan entourage around the render shot's target
    RENDERS.forEach((rd, i) => {
      const s = c.renders[i]
      if (!s) return
      const geom = new THREE.PlaneGeometry(rd.half * 2, rd.half * 2)
      geom.rotateX(-Math.PI / 2)
      const tex = renderTex[i]
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      const m = new THREE.Mesh(
        geom,
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
      )
      m.position.set(s[0], 0.03, -s[1])
      // the image's top is the figure's front
      m.rotation.y = s[2]
      m.renderOrder = 6
      m.visible = false
      this.sprites.push(m)
      this.scene.add(m)
    })

    // v1's Parse results, named where they are found
    const cardName = (n: Clinic['graph']['nodes'][number]) => ROOM_NAMES.get(n.name) ?? sentence(n.name)
    for (const card of parseCards(clinic, cardName)) {
      const el = this.addTag('', `tag tag--card tag--${card.ink}`, new THREE.Vector3(card.at[0], 0.3, -card.at[1]), (s) => s.parse)
      // a narrow screen has room for one card beside the plan: the room's
      el.wideOnly = card.kind !== 'Room'
      el.card = true
      const kind = document.createElement('span')
      kind.className = 'tag__kind'
      kind.textContent = card.kind
      const title = document.createElement('span')
      title.className = 'tag__title'
      title.textContent = card.title
      const rows = document.createElement('span')
      rows.className = 'tag__rows'
      rows.textContent = card.rows
      el.el.append(kind, title, rows)
    }
    const nurseTag = this.addTag('Nurse · eye 1.56 m', 'tag tag--accent', new THREE.Vector3(), (s) => s.tags)
    this.nurseTag = nurseTag
    this.addTag('Patient', 'tag', new THREE.Vector3(c.patient[0], 2.0, -c.patient[1]), (s) => s.tags)
    for (const goal of ex.goals) this.addTag(goal.name, 'tag tag--goal', new THREE.Vector3(goal.x, 0.6, -goal.y), (s) => s.tags * s.routes)
    // the Pose chapter names what set each pose, for figures in its shot: a counter, a bench, an exam table, a corridor
    const near = <T extends { x: number; y: number }>(list: T[], at: { x: number; y: number }, r: number) => {
      let best: T | null = null
      let bd = r
      for (const p of list) {
        const d = Math.hypot(p.x - at.x, p.y - at.y)
        if (d < bd) [best, bd] = [p, d]
      }
      return best
    }
    const poseTag = (text: string, p: { x: number; y: number } | null, h: number) =>
      p && this.addTag(text, 'tag tag--pose', new THREE.Vector3(p.x, h, -p.y), (s) => s.poseTags)
    poseTag('Counter · leaning', near(c.placed.filter((p) => p.context === 'desk'), POSE_A, 8), 2.05)
    poseTag(
      'Bench · seated',
      near([...c.placed.filter((p) => p.context === 'sitRead' || p.context === 'sit'), ...c.sitters], POSE_B, 8),
      1.55,
    )
    poseTag('Exam table · lying', near([...c.patients, ...c.placed.filter((p) => p.context === 'lie')], POSE_A, 8), 1.35)
    this.walkTag = this.addTag('Corridor · walking', 'tag tag--pose', new THREE.Vector3(), (s) => (this.walkTagOn ? s.poseTags : 0))
    this.spaces = clinic.plan.spaces
    this.deskEye = deskEye
    this.counterEye = counterEye
    this.nurseHeadings = [rotOf(ex.nurse.desk[2]), rotOf(ex.nurse.counter[2])]
    this.nurse.f.pos.set(deskEye[0], 0, -deskEye[1])
    this.nurse.f.heading = this.nurseHeadings[0]

    // every arrival marked on the floor (the opening, seen from far above)
    this.marks = arrivalMarks(
      [...this.walkers, ...this.placed, ...this.patients, ...this.clinicians, ...this.sitters, this.nurse, this.patient, this.visitor],
      new THREE.Color(PALETTE.marigold),
      new THREE.Color(PALETTE.marigoldDeep),
    )
    this.scene.add(this.marks.mesh)

    // the Place chapter's drop: Populate's figures, each let go at its moment in one cascade (the field's value at its
    // spot, the likeliest first), falling large in its arms-up pose, flailing, and landing in its own, its mark on the
    // spot under it
    const rainMarks = arrivalMarks(this.placed, new THREE.Color(PALETTE.marigold), new THREE.Color(PALETTE.marigoldDeep), RAIN_MARK)
    this.placed.forEach((a, j) => rainMarks.at.setXY(j, a.f.pos.x, a.f.pos.z))
    this.scene.add(rainMarks.mesh)
    const at = releaseTimes(c.placed.map((p) => p.value))
    this.rain = {
      at,
      rank: releaseRanks(at),
      cascade: cascadeStart(),
      u: new Float32Array(this.placed.length),
      gone: new Float32Array(this.placed.length),
      own: this.placed.map((a) => a.f.poseName),
      ownQ: this.placed.map((a) => evalPose(POSES[a.f.poseName as keyof typeof POSES], a.f.rig)),
      fallQ: this.placed.map((a) => evalPose(fallSpec(a.f.poseName), a.f.rig)),
      flailQ: this.placed.map((a) => flailSpecs(a.f.poseName).map((s) => evalPose(s, a.f.rig)) as [PoseQ, PoseQ]),
      airQ: blankPose(),
      style: this.placed.map((_, i) => dropStyle(i)),
      feet: this.placed.map((a) => onFeet(a.f.poseName)),
      heading: this.placed.map((a) => a.f.heading),
      held: this.placed.map(() => false),
      drawn: new Float32Array(this.placed.length),
      drawnGone: new Float32Array(this.placed.length),
      drop: dropAt(0),
      marks: rainMarks,
      primed: false,
    }

    this.crowd.sync(true)
    this.cutCrowd.sync(true)
  }

  /** the Place chapter's drop: the cascade's state (its one clock, and whether the figures are going: rain.ts), and
   *  figure by figure in the cast's order (`placed`): each one's moment on it and its place in its order, its drop's
   *  clock, how far it has gone, its own pose, the arms-up one it falls in and the two it flails between, its style,
   *  whether it lands on its feet, its heading, and whether the drop has it (rather than the story's own arrivals) */
  private readonly rain: {
    at: number[]
    rank: number[]
    cascade: Cascade
    u: Float32Array
    /** 0..1 (rain.ts `leaveShare`): how far each has gone, the reader having left the chapter */
    gone: Float32Array
    own: PoseName[]
    ownQ: PoseQ[]
    fallQ: PoseQ[]
    flailQ: [PoseQ, PoseQ][]
    /** the pose in the air, before the arms come down (each frame's, for one figure at a time) */
    airQ: PoseQ
    style: DropStyle[]
    feet: boolean[]
    heading: number[]
    held: boolean[]
    /** each clock and how far it had gone as last drawn: a figure whose clock stands still is not drawn again */
    drawn: Float32Array
    drawnGone: Float32Array
    /** each figure's drop, written in turn (rain.ts `dropAt`'s `out`) */
    drop: DropAt
    marks: ReturnType<typeof arrivalMarks>
    /** false until the first frame: a page opened in the middle of the drop shows those already let go landed */
    primed: boolean
  }
  /** how many of the dropped figures stand on the floor (Story.tsx counts them) */
  landed = 0

  private readonly marks: ReturnType<typeof arrivalMarks>
  private nurseTag: Tag
  /** each body's place in a wave of arrivals out from WAVE_FROM (0..1), by kind of body in the cast's order */
  private readonly radialOrder: Record<'placed' | 'walkers' | 'patients' | 'clinicians' | 'sitters' | 'example', number[]>
  /** the Pose chapter's tag on a walker: it follows the one walking a corridor nearest the shot, and keeps to it while
   *  close */
  private walkTag: Tag
  private spaces: Clinic['plan']['spaces']
  /** px from the stage's left: the copy column's right edge (Story.tsx measures it), 0 when unknown */
  copyRight = 0
  /** a window in a panel (Plugins) rather than the story's full screen: framed by its own box, with no copy column
   *  beside it, no narrow-screen layout and no page header over it */
  panel = false
  /** px at a panel's foot kept clear for what docks there (the opening's brief box: Opening.tsx `dockPx`): the shot is
   *  framed in the area above it, in its middle, as the park's is (opening/park.ts `fitShot`). Decided 2026-12-03:
   *  until then the opening's clinic was framed in its whole box, the box under it left out, so the whole floor sat low
   *  on the screen, its foot against the brief on a wide screen and under it on a shorter one. */
  dock = 0
  /** whether the day ends and begins in the dark (Plugins' Animate window, which wraps under a night curtain); the
   *  story keeps the paper all day, as a night lasting a moment of scroll only flickered */
  nights = true
  private walkTagOn = false
  private walkTagOf = -1
  private deskEye: Pt
  private counterEye: Pt
  private nurseHeadings: [number, number]

  private addTag(text: string, cls: string, at: THREE.Vector3, vis: (s: StoryState) => number): Tag {
    const el = document.createElement('div')
    el.className = cls
    el.textContent = text
    el.style.opacity = '0'
    this.overlay.appendChild(el)
    const t = { el, at, vis, last: -1 }
    this.tags.push(t)
    return t
  }

  /** the pixel ratio to draw at: the page's as it is zoomed, held to STAGE_DPR, less what `adapt` has dropped (never
   *  below 1 for that, nor above the page's) */
  private ratioNow(): number {
    const page = pixelRatio(STAGE_DPR)
    return Math.max(Math.min(1, page), page - this.pixelDrop)
  }

  resize(w: number, h: number): void {
    this.width = w
    this.height = h
    const pr = this.ratioNow()
    if (pr !== this.pixelRatio) {
      this.pixelRatio = pr
      this.renderer.setPixelRatio(pr)
    }
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.fov.uDesk.uRes.value.set(w, h)
    this.fov.uCounter.uRes.value.set(w, h)
  }

  /** Set everything from the state and draw a frame. `frameTime` is the real time since the last frame (s). */
  frame(s: StoryState, dt: number, frameTime = dt): void {
    this.time += this.reducedMotion ? dt * 0.25 : dt
    const t = this.time
    const day = s.day >= 0 ? hourOf(s.day) : -1
    const night = day >= 0 && this.nights ? Math.max(smooth((day - 19.6) / 1.8), smooth((6.8 - day) / 1.2) * 0.6) : 0
    const dark = night * 0.92

    this.placeCamera(s)
    this.light(s, day, dark)

    // plan
    this.plan.setWallHeight(s.wallH)
    const rv = s.revise
    this.plan.removedWall.scale.y = Math.max(0.004, s.wallH * (1 - smooth(rv * 1.6)))
    this.plan.removedWall.visible = rv < 0.98
    // the furniture stands as the walls do: drawn flat in the flat drawing the story starts on, rising with the walls
    // (decided 2026-12-04: until then it stood full height out of the flat drawing's walls)
    const up = Math.min(1, s.wallH / CUT)
    this.plan.furniture.scale.y = Math.max(0.004, up)
    this.plan.oldDesk.scale.y = Math.max(0.004, up * (1 - smooth(rv * 1.6)))
    this.plan.oldDesk.visible = rv < 0.98
    this.plan.newDesk.scale.y = Math.max(0.004, up * smooth((rv - 0.35) / 0.65))
    this.plan.newDesk.visible = rv > 0.35
    this.plan.roomUniforms.uOpacity.value = s.rooms * (1 - dark)
    this.plan.roomUniforms.uSweep.value = s.sweep
    ;(this.plan.doors.material as THREE.LineBasicMaterial).opacity = s.doors * (1 - dark * 0.4)
    this.plan.doors.visible = s.doors > 0.01
    ;(this.plan.windowMarks.material as THREE.MeshBasicMaterial).opacity = s.windows
    this.plan.windowMarks.visible = s.windows > 0.01
    // on the walls' cut, over the glass, whatever height the walls stand at
    this.plan.windowMarks.position.y = Math.max(0.004, s.wallH)
    this.field.uniforms.uOpacity.value = s.field
    this.field.uniforms.uReveal.value = s.fieldReveal
    this.field.mesh.visible = s.field > 0.001
    for (const [l, k] of [
      [this.layers.path, s.pathLayer],
      [this.layers.view, s.viewLayer],
    ] as const) {
      l.uniforms.uOpacity.value = k
      l.uniforms.uReveal.value = Math.min(1, k * 1.4)
      l.mesh.visible = k > 0.001
    }

    // the plan as read, and its circulation
    const gu = this.graph.u
    gu.uGrow.value = s.graph
    gu.uOpacity.value = s.graphOn
    this.graph.group.visible = s.graphOn > 0.002
    const fu = this.flows.u
    fu.uTrips.value = s.trips
    fu.uOpacity.value = s.flows
    fu.uTime.value = t
    this.flows.mesh.visible = s.flows > 0.002

    // sight and routes
    const rvK = smooth(rv)
    this.fov.uDesk.uOpacity.value = s.fov * (1 - rvK)
    this.fov.uDesk.uReveal.value = s.fov
    this.fov.uCounter.uOpacity.value = s.fov * rvK
    this.fov.uCounter.uReveal.value = Math.min(s.fov, 0.25 + rvK)
    this.fov.desk.visible = s.fov * (1 - rvK) > 0.002
    this.fov.counter.visible = s.fov * rvK > 0.002
    const ru = this.routes.u
    ru.uDraw.value = s.routes
    ru.uSeenK.value = s.seen
    ru.uRevise.value = rvK
    ru.uOpacity.value = s.routes > 0 ? 1 : 0
    ru.uTime.value = t
    this.routes.mesh.visible = s.routes > 0.001

    this.people(s, dt, day, night)
    this.markArrivals(s.marks)

    // the renders on the floor
    this.sprites.forEach((m, i) => {
      const k = stagger(s.render, i / this.sprites.length, 0.5)
      ;(m.material as THREE.MeshBasicMaterial).opacity = k
      m.visible = k > 0.002
      m.scale.setScalar(0.85 + 0.15 * k)
    })

    this.crowd.setXray(s.xray)
    this.crowd.tick(dt)
    this.crowd.sync()
    this.cutCrowd.tick(dt)
    this.cutCrowd.sync()
    this.renderer.render(this.scene, this.camera)
    this.placeTags(s)
    this.adapt(frameTime)
  }

  /** the arrivals' marks: each where its body stands, as large as it has arrived, its ripple timed from its landing */
  private markArrivals(k: number): void {
    const m = this.marks
    m.u.uOpacity.value = k
    m.mesh.visible = k > 0.002
    m.actors.forEach((a, j) => {
      const shown = a.f.appear
      if (shown <= 0.001) m.born[j] = -1
      else if (m.born[j] < 0) m.born[j] = this.time
      if (!m.mesh.visible) return
      m.at.setXY(j, a.f.pos.x, a.f.pos.z)
      m.k.setX(j, Math.max(0, shown))
      m.age.setX(j, m.born[j] < 0 ? 99 : this.time - m.born[j])
    })
    if (!m.mesh.visible) return
    m.at.needsUpdate = true
    m.k.needsUpdate = true
    m.age.needsUpdate = true
  }

  /** The drop's clocks a frame on (rain.ts): once the scroll reaches the chapter the cascade's clock runs forward in
   *  real time, every figure let go at its own moment on it; scrolled back above the chapter, those in sight go where
   *  they are, the last let go first, each swelling and shrinking to nothing; scrolled back in, the drop starts again.
   *  A figure is the drop's from its let-go until it has gone. Outside the chapter's reach (an earlier chapter, where
   *  everyone stands placed) and on the first frame none is in the air (a page opened in the chapter shows everyone
   *  landed); asking for less motion, none ever is, and none goes but at once. */
  private rainClocks(s: StoryState, dt: number): void {
    const R = this.rain
    const C = R.cascade
    const go = s.rain > 0
    const snap = !R.primed || (s.rain <= 0 && s.placed > 0)
    R.primed = true
    // never behind the scroll: a reader faster than the clock finds every figure landed by the catch-up's end
    stepCascade(C, go, dt, snap || this.reducedMotion, C, catchUp(s.land ?? 0))
    const m = C.leave >= 0 ? inSight(C, R.at) : 0
    let landed = 0
    for (let i = 0; i < this.placed.length; i++) {
      const u = figureClock(C, R.at[i])
      R.u[i] = u
      R.gone[i] = C.leave >= 0 && u > 0 ? leaveShare(C.leave - leaveDelay(m - 1 - R.rank[i], m)) : 0
      R.held[i] = u > 0
      if (u >= DROP.fall && R.gone[i] < 1) landed++
    }
    this.landed = landed
  }

  /** The dropped figures and their marks, drawn from their clocks: falling large, arms up, flailing, stretched and
   *  turning, coming down to their own size, casting no shadow; then landing on their spots, squashed, their shadows
   *  coming in, springing back up with a hop, the arms coming down into their own poses; a ripple under each as it
   *  lands. Going, each swells and shrinks to nothing about its feet, its shadow and its mark with it. One back out of
   *  sight is the story's again, hidden, in its own pose, its shadow its own. */
  private rainFigures(): void {
    const R = this.rain
    const m = R.marks
    let shown = false
    let changed = false
    for (let i = 0; i < this.placed.length; i++) {
      const u = R.u[i]
      const gone = R.gone[i]
      if (u > 0 && gone < 1) shown = true
      if (u === R.drawn[i] && gone === R.drawnGone[i]) continue
      R.drawn[i] = u
      R.drawnGone[i] = gone
      changed = true
      const a = this.placed[i]
      const f = a.f
      const d = dropAt(u, R.feet[i] ? 1 : RAIN_SOFT, R.feet[i], R.style[i], R.drop)
      // going: scaled as a whole (its shadow with it, as crowd.ts draws it from the figure), about its feet
      const size = leaveSize(gone)
      m.k.setX(i, d.dot * size)
      m.age.setX(i, d.landed < 0 || this.reducedMotion ? 99 : d.landed)
      if (u <= 0) {
        mixPose(R.ownQ[i], R.ownQ[i], 1, f.pose)
        f.poseName = R.own[i]
        f.stretch = 1
        f.shadow = 1
        f.heading = R.heading[i]
        f.appear = 0
        f.pos.y = -0.25
        a.shown = 0
        f.dirty = true
        continue
      }
      // drawn larger than itself in the air (appear scales the whole figure, crowd.ts), its own size on the floor
      f.appear = d.appear * d.size * size
      f.pos.y = d.y
      f.stretch = d.stretch * leaveStretch(gone)
      // no shadow in the air (it would lie on the floor away from the spot), coming in as it lands
      f.shadow = d.shadow
      f.heading = R.heading[i] + d.turn
      // flailing about its arms-up pose, toward one side or the other, then the arms down into its own
      mixPose(R.fallQ[i], R.flailQ[i][d.flail >= 0 ? 0 : 1], Math.abs(d.flail), R.airQ)
      mixPose(R.airQ, R.ownQ[i], d.arms, f.pose)
      // a cane is drawn from the hand to the floor: it comes into the hand once the arm is nearly down
      f.poseName = d.arms >= 0.9 ? R.own[i] : 'armsUp'
      f.dirty = true
    }
    m.mesh.visible = shown
    m.u.uOpacity.value = shown ? 1 : 0
    if (!changed) return
    m.k.needsUpdate = true
    m.age.needsUpdate = true
  }

  private placeCamera(s: StoryState): void {
    // a panel's foot kept clear (`dock`): the picture fitted to the area above it, and stepped back to fit there
    const dock = this.panel ? Math.min(this.dock, this.height * 0.5) : 0
    const usable = Math.max(1, this.height - dock)
    const aspect = this.width / usable
    const narrow = !this.panel && this.width < 900
    // a shot with a narrow screen's own framing (the Place chapter's close-up: script.ts `placeShot`) takes it there
    const c = narrow && s.cam.narrow ? { ...s.cam, ...s.cam.narrow } : s.cam
    // a narrow screen fits less width: step back; so does a wide one whose copy column takes more of it than the
    // shots were framed for, and the picture moves right with the copy's edge
    const copy = !narrow && !this.panel && this.copyRight ? Math.min(0.7, this.copyRight / this.width) : FRAMED_COPY
    const roomier = Math.max(1, Math.pow((1 - FRAMED_COPY) / (1 - copy), 0.82))
    // the opening on a phone: stood back only as far as fills its width with the whole floor, clear of the header
    // (script.ts `fillFit`; until 2026-12-03 a phone stepped back as a wide screen does, the floor 56% of its width)
    const fit = standBack(c, aspect, usable, roomier)
    const shift = c.shift * Math.max(1, copy / FRAMED_COPY)
    const drift = this.reducedMotion ? 0 : Math.sin(this.time * 0.07) * 3
    const az = (c.az + drift * (1 - Math.min(1, c.el / 85))) * D
    const el = Math.min(90, c.el) * D
    const dist = c.dist * fit * (this.height / usable)
    this.target.set(c.x, 0, -c.y)
    this.camera.position.set(
      this.target.x + dist * Math.cos(el) * Math.sin(az),
      this.target.y + dist * Math.sin(el),
      this.target.z + dist * Math.cos(el) * Math.cos(az),
    )
    // up is the way the camera faces across the floor: the same roll as the world's up at any tilt, and still defined
    // straight down, where the plan lies square to the screen, north up
    this.camera.up.set(-Math.sin(az), 0, -Math.cos(az))
    this.camera.lookAt(this.target)
    // the near plane a quarter of the way in: the floor's thin layers (tints, fields, lines a few mm apart) keep their
    // depth order from the farthest shot, where a fixed near plane let them flicker through one another
    this.camera.near = Math.min(60, Math.max(0.5, dist * 0.25))
    const w = this.width
    const h = this.height
    // narrow: the picture sits above the copy at the foot of the screen; a dock: in the middle of the area above it
    if (narrow) this.camera.setViewOffset(w, h, 0, h * 0.2, w, h)
    else this.camera.setViewOffset(w, h, -shift * w, dock / 2 - c.lift * h, w, h)
    this.camera.updateProjectionMatrix()
  }

  private light(s: StoryState, day: number, dark: number): void {
    const bg = this.scene.background as THREE.Color
    bg.copy(LIGHT.bg).lerp(DARK.bg, dark)
    ;(this.plan.slab.material as THREE.MeshStandardMaterial).color
      .copy(LIGHT.slab)
      .lerp(LIGHT.slabRaised, clamp01(s.wallH / CUT))
      .lerp(DARK.slab, dark)
    pocheUniforms.uCap.value.copy(LIGHT.cap).lerp(DARK.cap, dark)
    pocheUniforms.uSide.value.copy(LIGHT.side).lerp(DARK.side, dark)
    ;(this.plan.furniture.material as THREE.MeshStandardMaterial).color.copy(LIGHT.furn).lerp(DARK.furn, dark)
    ;(this.plan.oldDesk.material as THREE.MeshStandardMaterial).color.copy(LIGHT.furn).lerp(DARK.furn, dark)
    ;(this.plan.newDesk.material as THREE.MeshStandardMaterial).color.copy(LIGHT.furn).lerp(DARK.furn, dark)
    ;(this.ground.material as THREE.ShadowMaterial).opacity = 0.12 * (1 - dark)

    // the sun: fixed for the story, crossing the sky through the day
    const T = this.target
    let dir = this.v.set(-0.45, 0.82, 0.36)
    let warm = 0
    let sunK = 1
    if (day >= 0) {
      const th = clamp01((day - 6) / 14.5) * Math.PI
      dir = this.v.set(Math.cos(th) * 0.8, 0.18 + Math.sin(th) * 0.85, 0.42).normalize()
      warm = 1 - Math.sin(th)
      sunK = smooth(Math.sin(th) * 3)
      // without the night the sun never quite sets: a low, warm light at the day's ends, not a grey one
      if (!this.nights) sunK = 0.5 + 0.5 * sunK
    }
    const span = Math.max(14, Math.min(64, s.cam.dist * 0.62))
    this.key.position.copy(T).addScaledVector(dir, 80)
    this.key.target.position.copy(T)
    const sc = this.key.shadow.camera
    if (sc.right !== span) {
      sc.left = -span
      sc.right = span
      sc.top = span
      sc.bottom = -span
      sc.near = 1
      sc.far = 200
      sc.updateProjectionMatrix()
    }
    this.key.color.set('#fff4e8').lerp(new THREE.Color('#ffc38a'), warm * 0.8)
    this.key.intensity = 2.7 * sunK * (1 - dark) + 0.55 * dark
    this.hemi.intensity = 0.55 * (1 - dark) + 0.22 * dark
    this.rim.position.copy(T).add(new THREE.Vector3(30, 20, -30))
    this.rim.intensity = 0.5 + 0.4 * dark
    this.scene.environmentIntensity = 0.42 * (1 - dark) + 0.14 * dark
  }

  private people(s: StoryState, dt: number, day: number, night: number): void {
    const ease = 1 - Math.exp(-dt * 7)
    const pop = s.pop > 0
    const approach = (a: Actor, target: number) => {
      if (pop) {
        // popping up: the arrival is already timed, so it is shown as it is, overshooting a little as it lands
        a.shown = target
        const k = target + (backOut(target) - target) * s.pop
        if (Math.abs(a.f.appear - k) > 1e-4) {
          a.f.appear = k
          a.f.dirty = true
        }
        return
      }
      a.shown += (target - a.shown) * ease
      if (Math.abs(target - a.shown) < 0.002) a.shown = target
      if (Math.abs(a.f.appear - a.shown) > 1e-4) {
        a.f.appear = a.shown
        a.f.dirty = true
      }
    }
    /** a body's arrival as `drive` runs 0..1: in its own order, or out from the plan's middle (`radial`); a pop takes
     *  each body a short moment, an ease a longer one (`spread`) */
    const arrive = (drive: number, order: number, out: number, spread: number) => {
      const o = order + (out - order) * s.radial
      return pop ? clamp01((drive - o * 0.86) / 0.14) : stagger(drive, o, spread)
    }
    const R = this.radialOrder
    const inDay = day >= 0
    const within = (hours: [number, number][]) => hours.some(([a, b]) => day >= a && day < b)
    const gone = s.render > 0 ? 1 - smooth(s.render * 2) : 1

    // walkers: on v1's routes, there and back, giving way to one another
    this.walkers.forEach((a, i) => {
      const w = this.cast.walkers[i]
      let k = arrive(s.walkers, (i % 7) / 7, R.walkers[i], 0.4) * s.others
      if (inDay) k = day >= w.hours[0] && day < w.hours[1] ? 1 : 0
      approach(a, k)
      this.walkOn[i] = a.shown > 0.001
    })
    this.sim.step(dt, this.walkOn)
    this.walkers.forEach((a, i) => {
      if (!this.walkOn[i]) return
      const at = this.sim.at[i]
      a.f.pos.set(at.x, a.f.pos.y, -at.y)
      a.f.heading = rotOf(at.h)
      a.f.setPose(at.moving ? 'walk' : Figure.restPose(a.f.body), 0.35)
      a.f.dirty = true
    })

    // the Pose chapter's walking tag: on the walker in a corridor nearest where the camera looks, kept while it stays
    // in the shot and in a corridor
    if (s.poseTags > 0) {
      const dist = (i: number) => {
        const p = this.walkers[i].f.pos
        return Math.hypot(p.x - s.cam.x, -p.z - s.cam.y)
      }
      const inCorridor = (i: number) => {
        const p = this.walkers[i].f.pos
        return isCorridor(spaceAt(this.spaces, p.x, -p.z))
      }
      const keep = (i: number) => dist(i) <= 9 && this.walkers[i].shown >= 0.5 && inCorridor(i)
      if (this.walkTagOf < 0 || !keep(this.walkTagOf)) {
        this.walkTagOf = -1
        let bd = 7
        this.walkers.forEach((a, i) => {
          if (a.shown > 0.5 && dist(i) < bd && inCorridor(i)) [this.walkTagOf, bd] = [i, dist(i)]
        })
      }
      this.walkTagOn = this.walkTagOf >= 0
      if (this.walkTagOn) this.walkTag.at.copy(this.walkers[this.walkTagOf].f.pos).setY(2.05)
    }

    // the placements, in the poses their surroundings suggest: they rise; they step out while the nurse looks (in the
    // Place chapter the rain has them instead)
    this.rainClocks(s, dt)
    this.placed.forEach((a, i) => {
      if (this.rain.held[i]) return
      const p = this.cast.placed[i]
      let k = arrive(s.placed, p.order, R.placed[i], 0.7) * s.others
      if (inDay) k = within(p.hours) ? 1 : 0
      approach(a, k * gone)
      // rising out of the floor (a pop lands where it stands)
      a.f.pos.y = pop ? 0 : -0.25 * (1 - a.shown)
    })
    this.rainFigures()

    // the furniture's own occupants: patients on the exam tables, a clinician beside each, people on the benches
    const occupants = (list: Actor[], items: { order: number; hours: [number, number][] }[], out: number[]) =>
      list.forEach((a, i) => {
        let k = arrive(s.beds, items[i].order, out[i], 0.6) * s.others
        if (inDay) k = within(items[i].hours) ? 1 : 0
        approach(a, k * gone)
      })
    occupants(this.patients, this.cast.patients, R.patients)
    occupants(this.clinicians, this.cast.clinicians, R.clinicians)
    occupants(this.sitters, this.cast.sitters, R.sitters)

    // the example: the nurse, the patient, the person with them
    const ex = (out: number) => (inDay ? 1 : (pop ? arrive(s.example, 0, out, 0) : s.example) * gone)
    approach(this.nurse, ex(R.example[0]))
    approach(this.patient, inDay ? 0 : ex(R.example[1]))
    approach(this.visitor, inDay ? 0 : ex(R.example[2]))
    const rv = smooth(s.revise)
    const nx = this.deskEye[0] + (this.counterEye[0] - this.deskEye[0]) * rv
    const ny = this.deskEye[1] + (this.counterEye[1] - this.deskEye[1]) * rv
    // she steps back from the desk while the wall comes out, then up to the counter in the opening
    const back = Math.sin(Math.PI * clamp01(s.revise)) * 0.6
    const hd = this.nurseHeadings[0] + (this.nurseHeadings[1] - this.nurseHeadings[0]) * rv
    this.nurse.f.pos.set(nx - Math.cos(hd - Math.PI / 2) * back, 0, -(ny - Math.sin(hd - Math.PI / 2) * back))
    this.nurse.f.heading = hd
    this.nurse.f.dirty = true
    this.nurseTag.at.set(nx, 2.45, -ny)
    const glow = inDay ? night : s.glow
    if (Math.abs(this.nurse.f.glow - glow) > 1e-3) {
      this.nurse.f.glow = glow
      this.nurse.f.dirty = true
    }

    // cut-outs: dropped in flat and grey, each turned to the camera as a cut-out is, then gone
    const face = s.cam.az * D
    this.cutouts.forEach((a, i) => {
      const k = stagger(s.cut, i / this.cutouts.length, 0.6) * (1 - stagger(s.cutGone, (i * 0.37) % 1, 0.5))
      approach(a, k)
      if (Math.abs(a.f.heading - face) > 1e-4) {
        a.f.heading = face
        a.f.dirty = true
      }
    })
  }

  private placeTags(s: StoryState): void {
    const w = this.width
    const h = this.height
    const narrow = w < 900
    for (const tag of this.tags) {
      const k = tag.wideOnly && narrow ? 0 : tag.vis(s)
      if (k < 0.01) {
        if (tag.last !== 0) {
          tag.el.style.opacity = '0'
          tag.el.style.visibility = 'hidden'
          tag.last = 0
        }
        continue
      }
      this.v.copy(tag.at).project(this.camera)
      if (this.v.z > 1) continue
      const x = (this.v.x * 0.5 + 0.5) * w
      const y = (-this.v.y * 0.5 + 0.5) * h
      // beside the copy (wide layouts), a tag under the copy column or left of it fades out; so does one rising under
      // the page's header (its foot within HEADER px of the top)
      const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
      const beside = !narrow && this.copyRight > 0
      // a card fades only once the spot it names (its dot) goes under the copy; its body is kept clear of it below
      let o = !beside ? k : k * clamp01(tag.card ? (x - this.copyRight) / 24 : (x - this.copyRight - 12) / 48)
      o *= clamp01((y - (this.panel ? 0 : HEADER) - 16) / 32)
      // every tag is kept whole on the screen, a card between the copy (or the screen's edge) and the screen's other
      // edge, its dot moving along it to stay on its spot
      let cx = x
      tag.w ||= tag.el.offsetWidth
      const half = tag.w / 2
      const lo = (tag.card && beside ? this.copyRight : 0) + 8 + half
      const hi = w - 8 - half
      if (lo < hi) cx = Math.min(hi, Math.max(lo, x))
      if (tag.card) {
        const dx = Math.max(14 - half, Math.min(half - 14, x - cx))
        cx = x - dx
        tag.el.style.setProperty('--dx', `${dx.toFixed(1)}px`)
      }
      tag.el.style.visibility = o < 0.01 ? 'hidden' : 'visible'
      tag.el.style.opacity = o.toFixed(3)
      tag.el.style.transform = `translate3d(${cx.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%)`
      tag.last = k
    }
  }

  /** Drop the pixel ratio if frames run long, so the story stays smooth on a weak GPU. A frame longer than a
   *  quarter second is the browser throttling an idle page, not the GPU, and is not counted. */
  private adapt(dt: number): void {
    if (dt > 0.25) return
    this.slow = dt > 0.024 ? this.slow + dt : Math.max(0, this.slow - dt * 0.5)
    if (this.slow > 1.5 && this.pixelRatio > 1) {
      this.pixelDrop += 0.25
      this.pixelRatio = this.ratioNow()
      this.renderer.setPixelRatio(this.pixelRatio)
      this.renderer.setSize(this.width, this.height, false)
      this.slow = 0
    }
  }

  dispose(): void {
    for (const t of this.tags) t.el.remove()
    this.crowd.dispose()
    this.cutCrowd.dispose()
    this.env.dispose()
    this.renderer.dispose()
  }
}

// ---------------------------------------------------------------------------------------------------------------

export interface FovUniforms {
  uOpacity: { value: number }
  uReveal: { value: number }
  uEye: { value: THREE.Vector2 }
  uMaxR: { value: number }
  uColor: { value: THREE.Color }
  /** px: the stage's size, for lines a fixed width on the screen */
  uRes: { value: THREE.Vector2 }
}

/** v1's colours for what a figure sees (web/src/index.css .fov-*): the floor seen, filled flat; the part both eyes
 *  see, over it; the field's edge and the line of sight */
const FOV_FILL = 0.1
const FOV_BINO = 0.16
const FOV_LINE = 0.7
/** px: the edge's width, and the line of sight's; m: the line of sight's dash, on and off */
const FOV_EDGE_W = 1.25
const FOV_DASH: [number, number] = [0.32, 0.22]

const FLOOR_VERT = /* glsl */ `
  varying vec2 vP;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = vec2(w.x, -w.z);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`

/** the reveal: everything within the front that runs out from the eye as the field arrives */
const REVEAL = /* glsl */ `
  uniform float uOpacity;
  uniform float uReveal;
  uniform vec2 uEye;
  uniform float uMaxR;
  uniform vec3 uColor;
  float revealed(vec2 p) {
    float r = uReveal * uMaxR * 1.04;
    return 1.0 - smoothstep(r - 0.5, r, distance(p, uEye));
  }`

/** A figure's field of view as v1 draws it (web/src/components/PeopleLayer.tsx): the floor it sees as a flat fill in
 *  its colour, the part both eyes see a little stronger over it, the field's edge as a thin line, and a dashed line
 *  out along its line of sight to where it ends. No glow and no falloff: the walls, drawn over it, cut it off. Here it
 *  is revealed outward from the eye as it arrives. (Also the Plugins section's Perceive window's: perceive/scene.ts.) */
export function fovGroup(view: View, eye: Pt): { group: THREE.Group; u: FovUniforms } {
  const polys = multi(view.outline)
  let maxR = 1
  for (const p of polys) for (const [x, y] of p[0]) maxR = Math.max(maxR, Math.hypot(x - eye[0], y - eye[1]))
  const u: FovUniforms = {
    uOpacity: { value: 0 },
    uReveal: { value: 0 },
    uEye: { value: new THREE.Vector2(eye[0], eye[1]) },
    uMaxR: { value: maxR },
    uColor: { value: COLOR.accent.clone() },
    uRes: { value: new THREE.Vector2(1, 1) },
  }
  const uniforms = u as unknown as Record<string, THREE.IUniform>
  const group = new THREE.Group()

  // the fills: the field, then the part both eyes see over it
  const fill = (mp: Polygon[], alpha: number, y: number, order: number) => {
    if (!mp.length) return
    const geom = mergeGeometries(
      mp.map((p) => {
        const g = new THREE.ShapeGeometry(shapeOf(p), 4)
        g.rotateX(-Math.PI / 2)
        g.translate(0, y, 0)
        return g
      }),
    )
    const mesh = new THREE.Mesh(
      geom,
      new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        vertexShader: FLOOR_VERT,
        fragmentShader: /* glsl */ `
          ${REVEAL}
          varying vec2 vP;
          void main() {
            float a = uOpacity * ${alpha.toFixed(3)} * revealed(vP);
            if (a < 0.002) discard;
            gl_FragColor = vec4(uColor, a);
            #include <colorspace_fragment>
          }`,
      }),
    )
    mesh.renderOrder = order
    group.add(mesh)
  }
  fill(polys, FOV_FILL, 0.03, 4)
  fill(multi(view.binocular), FOV_BINO, 0.032, 4)

  // the field's edge, every ring of it (its holes too), and the line of sight to where it ends
  const edges: [Pt, Pt][] = []
  for (const p of polys) for (const ring of p) for (let i = 0; i < ring.length - 1; i++) edges.push([ring[i], ring[i + 1]])
  group.add(screenLines(edges, 0.036, FOV_EDGE_W, null, uniforms))
  group.add(screenLines([[eye, [view.gaze[0], view.gaze[1]]]], 0.036, FOV_EDGE_W, FOV_DASH, uniforms))
  group.visible = false
  return { group, u }
}

/** Lines on the floor (plan segments at height y) a fixed `width` px wide on the screen, as v1 draws its strokes
 *  (non-scaling), in the field's colour at FOV_LINE, revealed with it; dashed (m on, m off) when `dash` is given. */
export function screenLines(segs: [Pt, Pt][], y: number, width: number, dash: [number, number] | null, uniforms: Record<string, THREE.IUniform>) {
  const pos: number[] = []
  const other: number[] = []
  const side: number[] = []
  const along: number[] = []
  const idx: number[] = []
  let s0 = 0
  for (const [a, b] of segs) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1])
    const o = pos.length / 3
    // each end knows the other: the shader turns the segment's direction on the screen into its sides
    for (const [p, q, sd, s] of [
      [a, b, 1, s0],
      [a, b, -1, s0],
      [b, a, -1, s0 + L],
      [b, a, 1, s0 + L],
    ] as const) {
      pos.push(p[0], y, -p[1])
      other.push(q[0], y, -q[1])
      side.push(sd)
      along.push(s)
    }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2)
    s0 += L
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aOther', new THREE.Float32BufferAttribute(other, 3))
  g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1))
  g.setAttribute('aS', new THREE.Float32BufferAttribute(along, 1))
  g.setIndex(idx)
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aOther;
      attribute float aSide;
      attribute float aS;
      uniform vec2 uRes;
      varying vec2 vP;
      varying float vS;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = vec2(w.x, -w.z);
        vS = aS;
        vec4 a = projectionMatrix * viewMatrix * w;
        vec4 b = projectionMatrix * viewMatrix * modelMatrix * vec4(aOther, 1.0);
        vec2 d = (b.xy / b.w - a.xy / a.w) * uRes;
        d = length(d) > 1e-5 ? normalize(d) : vec2(1.0, 0.0);
        a.xy += vec2(-d.y, d.x) * aSide * ${(width / 2).toFixed(3)} / (uRes * 0.5) * a.w;
        gl_Position = a;
      }`,
    fragmentShader: /* glsl */ `
      ${REVEAL}
      varying vec2 vP;
      varying float vS;
      void main() {
        ${dash ? `if (mod(vS, ${(dash[0] + dash[1]).toFixed(3)}) > ${dash[0].toFixed(3)}) discard;` : ''}
        float a = uOpacity * ${FOV_LINE.toFixed(3)} * revealed(vP);
        if (a < 0.002) discard;
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(g, mat)
  mesh.renderOrder = 5
  mesh.frustumCulled = false
  return mesh
}

/** m: a route's width (its dots' size), and the spacing of its dots */
const ROUTE_W = 0.2
const ROUTE_GAP = 0.5

interface RouteUniforms {
  uDraw: { value: number }
  uSeenK: { value: number }
  uRevise: { value: number }
  uOpacity: { value: number }
  uTime: { value: number }
  uBase: { value: THREE.Color }
  uAccent: { value: THREE.Color }
}

function routeMesh(geoms: THREE.BufferGeometry[]): { mesh: THREE.Mesh; u: RouteUniforms } {
  const u: RouteUniforms = {
    uDraw: { value: 0 },
    uSeenK: { value: 0 },
    uRevise: { value: 0 },
    uOpacity: { value: 0 },
    uTime: { value: 0 },
    // v1's routes (web/src/index.css): round dots in a dark grey
    uBase: { value: new THREE.Color('#5d5f63') },
    uAccent: { value: COLOR.accent.clone() },
  }
  const mat = new THREE.ShaderMaterial({
    uniforms: u as unknown as Record<string, THREE.IUniform>,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aS;
      attribute float aX;
      attribute float aSeen;
      attribute float aSeen2;
      attribute float aLen;
      varying float vS;
      varying float vX;
      varying float vSeen;
      varying float vSeen2;
      varying float vLen;
      void main() {
        vS = aS; vX = aX; vSeen = aSeen; vSeen2 = aSeen2; vLen = aLen;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDraw;
      uniform float uSeenK;
      uniform float uRevise;
      uniform float uOpacity;
      uniform float uTime;
      uniform vec3 uBase;
      uniform vec3 uAccent;
      varying float vS;
      varying float vX;
      varying float vSeen;
      varying float vSeen2;
      varying float vLen;
      void main() {
        if (vS > uDraw) discard;
        float seen = mix(vSeen, vSeen2, uRevise) * uSeenK;
        // a dot every ${ROUTE_GAP} m, walking slowly on; where the nurse sees the route, a solid line
        float along = (fract(vS * vLen / ${ROUTE_GAP.toFixed(2)} - uTime * 0.5) - 0.5) * ${ROUTE_GAP.toFixed(2)};
        float r = length(vec2(along, vX * ${(ROUTE_W / 2).toFixed(3)}));
        float spot = 1.0 - smoothstep(${(ROUTE_W / 2 - 0.025).toFixed(3)}, ${(ROUTE_W / 2).toFixed(3)}, r);
        // the seen line a little narrower than the dots
        float solid = 1.0 - smoothstep(0.52, 0.68, abs(vX));
        vec3 col = mix(uBase, uAccent, seen);
        float a = uOpacity * mix(0.85 * spot, solid, seen);
        if (a < 0.01) discard;
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  })
  const merged = geoms.length > 1 ? mergeRibbons(geoms) : geoms[0]
  const mesh = new THREE.Mesh(merged, mat)
  mesh.renderOrder = 5
  mesh.visible = false
  return { mesh, u }
}

/** m: an arrival's dot under its body; how far its ripple runs */
const MARK_DOT_M = 0.5
const MARK_RIPPLE_M = 1.9
/** s: how long a ripple runs */
const MARK_RIPPLE_S = 0.8
/** the Place chapter's marks, against the opening's (its floor is seen tilted, so a little larger) */
const RAIN_MARK = 1.1
/** how much of a standing figure's stretch and squash a seated or lying one takes, landing on its seat or table */
const RAIN_SOFT = 0.4

/** A mark on the floor for each body: a dot in people's marigold that pops with it, and a ripple out from it as it
 *  lands. One instance each, placed every frame where its body stands (walkers move). `size` scales the dot and the
 *  ripple, for a drawing seen from farther away (the opening's park). */
export function arrivalMarks<A extends { f: Figure }>(actors: A[], ink: THREE.Color, deep: THREE.Color, size = 1) {
  const MARK_DOT = MARK_DOT_M * size
  const MARK_RIPPLE = MARK_RIPPLE_M * size
  const n = actors.length
  const base = new THREE.PlaneGeometry(2, 2)
  base.rotateX(-Math.PI / 2)
  const geom = new THREE.InstancedBufferGeometry()
  geom.index = base.index
  geom.setAttribute('position', base.getAttribute('position'))
  const at = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2)
  const k = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)
  const age = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(99), 1)
  for (const a of [at, k, age]) a.setUsage(THREE.DynamicDrawUsage)
  geom.setAttribute('aAt', at)
  geom.setAttribute('aK', k)
  geom.setAttribute('aAge', age)
  geom.instanceCount = n
  const u = { uOpacity: { value: 0 }, uInk: { value: ink }, uDeep: { value: deep } }
  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec2 aAt;
      attribute float aK;
      attribute float aAge;
      varying vec2 vP;
      varying float vK;
      varying float vAge;
      void main() {
        vP = position.xz * ${MARK_RIPPLE.toFixed(2)};
        vK = aK;
        vAge = aAge;
        vec3 w = vec3(aAt.x + vP.x, 0.025, aAt.y + vP.y);
        // nothing to draw: folded to a point
        if (aK <= 0.0 && aAge > ${MARK_RIPPLE_S.toFixed(2)}) w = vec3(aAt.x, 0.025, aAt.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uInk;
      uniform vec3 uDeep;
      varying vec2 vP;
      varying float vK;
      varying float vAge;
      void main() {
        float d = length(vP);
        float aa = fwidth(d);
        float r = ${MARK_DOT.toFixed(2)} * vK;
        float disc = 1.0 - smoothstep(r - aa, r + aa, d);
        float t = clamp(vAge / ${MARK_RIPPLE_S.toFixed(2)}, 0.0, 1.0);
        float rr = mix(${MARK_DOT.toFixed(2)}, ${MARK_RIPPLE.toFixed(2)}, 1.0 - pow(1.0 - t, 3.0));
        float w = max(aa * 0.9, 0.035);
        float ring = (1.0 - smoothstep(w, w + aa, abs(d - rr))) * (1.0 - t) * (1.0 - t);
        float a = uOpacity * max(disc * 0.92, ring * 0.6);
        if (a < 0.003) discard;
        gl_FragColor = vec4(mix(uInk, uDeep, (1.0 - disc) * 0.35), a);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geom, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  mesh.visible = false
  return { mesh, u, at, k, age, born: new Float32Array(n).fill(-1), actors }
}

function mergeRibbons(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const attrs = ['position', 'aS', 'aX', 'aSeen', 'aSeen2', 'aLen']
  const out = new THREE.BufferGeometry()
  const idx: number[] = []
  let offset = 0
  const data: Record<string, number[]> = Object.fromEntries(attrs.map((a) => [a, []]))
  for (const g of geoms) {
    for (const a of attrs) data[a].push(...(g.getAttribute(a).array as Float32Array))
    const gi = g.getIndex()!
    for (let i = 0; i < gi.count; i++) idx.push(gi.getX(i) + offset)
    offset += g.getAttribute('position').count
  }
  out.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3))
  for (const a of attrs.slice(1)) out.setAttribute(a, new THREE.Float32BufferAttribute(data[a], 1))
  out.setIndex(idx)
  return out
}

export { CUT }

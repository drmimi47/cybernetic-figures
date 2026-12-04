import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { rng, type Polygon, type Pt } from '../data'
import { PALETTE } from '../palette'
import { COLOR } from '../three/materials'
import { compileShadows } from '../three/build'
import { Crowd, CROWD_DETAIL, type Figure } from '../three/crowd'
import { evalPose, type PoseName } from '../three/poses'
import { extrude, shapeOf } from '../story/plan3d'
import { TIMING } from '../story/script'
import { arrivalMarks, backOut } from '../story/stage'
import { PARK_SHARED, type ParkData } from './data'

/** The opening's second drawing: M-A, the Bend, a riverfront's master plan (scripts/park.py, a drawn proposal), drawn
 *  as the site draws a plan (a white model on the paper cut by the river, its lawns, sand and marsh in tints, the
 *  buildings as flat poché, the bridges standing over the water with their railings, benches and tables on it, trees
 *  as their canopies' rings; no text), and the figures v1's Populate placed on it: the riverfront's, and the road
 *  bridge's deck populated again on its own. Those the camera comes close to (everyone on the bridge, and those on the
 *  seating steps, the square and the meadows, which it came close to before) are posed by hand (scripts/park_cast.py),
 *  the rest by their area's rule; the anglers' rods, a camera and a bike are drawn from their hands. The camera flies
 *  it as a drone would (`DRONE`): low and tilted up the road bridge, its people popping up ahead of it as it comes to
 *  them, then climbing and turning to straight down, where the drawing becomes the plan (its marks come in), and up to
 *  the whole riverfront, its people popping up as the view widens over them (`arrivalOf`; decided 2026-12-04; until
 *  then it opened straight down on the seating steps, the wave out from them, pulled up to the whole riverfront tilted
 *  and came down low over the bridge at the end). Drawn with the opening's own renderer, built only when the opening
 *  first needs it. */

const D = Math.PI / 180
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
const span = (k: number, [a, b]: readonly [number, number]) => clamp01((k - a) / (b - a))

/** A view of the park: the plan point looked at, the plan rectangle to fit (m, across and up the screen), the
 *  azimuth (degrees, 0 from the south) and the elevation (90 straight down), and how far it is the plan's view
 *  rather than the drone's (`plan`, 0..1; `fitShot`) */
export interface ParkShot {
  x: number
  y: number
  w: number
  h: number
  az: number
  el: number
  plan: number
}

export interface ParkState {
  cam: ParkShot
  /** the park's progress: each figure arrives at its own (`arrivalOf`) */
  at: number
  /** arriving, they pop up (1) */
  pop: number
  /** the arrivals' marks on the ground, the plan's: shown once the camera is straight down */
  marks: number
}

/** A value through keys [t, v]: a monotone cubic between them (Fritsch and Butland's slopes), so it never overshoots a
 *  key, is flat at the first and last (it eases in and out) and wherever it turns; held beyond the ends. Pure. */
export function monotone(keys: readonly (readonly [number, number])[]): (t: number) => number {
  const n = keys.length
  const sec = keys.slice(1).map(([t, v], i) => (v - keys[i][1]) / (t - keys[i][0]))
  const slope = keys.map((_, i) => {
    if (i === 0 || i === n - 1 || sec[i - 1] * sec[i] <= 0) return 0
    const h0 = keys[i][0] - keys[i - 1][0]
    const h1 = keys[i + 1][0] - keys[i][0]
    const a = 2 * h1 + h0
    const b = h1 + 2 * h0
    return (a + b) / (a / sec[i - 1] + b / sec[i])
  })
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1]
    if (t >= keys[n - 1][0]) return keys[n - 1][1]
    let i = 0
    while (t > keys[i + 1][0]) i++
    const h = keys[i + 1][0] - keys[i][0]
    const s = (t - keys[i][0]) / h
    const s2 = s * s
    const s3 = s2 * s
    return (2 * s3 - 3 * s2 + 1) * keys[i][1] + (s3 - 2 * s2 + s) * h * slope[i] + (3 * s2 - 2 * s3) * keys[i + 1][1] + (s3 - s2) * h * slope[i + 1]
  }
}

/** shares of the park's intro: the drone sets off as the button is pressed (`TIMING.park.open.pull`), and is straight
 *  down from `DOWN` on, where the drawing is the plan */
const GO = TIMING.park.open.pull[0]
export const DOWN = 0.8
/** the riverfront's rectangle, as its plan is fitted at the end: the whole sheet (park.json's extent, 760 x 480 m),
 *  so that everyone on it is on screen, on any screen */
const SHEET = { x: 380, y: 240, w: 760, h: 480 }
/** The camera's move, as a drone flies it: keys at shares of the park's intro, each channel eased through them on its
 *  own (`monotone`; the size in its ratio, so the climb feels even near and far). Held on the first while the brief
 *  is typed. Plan m (the road bridge's deck runs from x 121, y 122 to x 129, y 222, a little east of north). Decided
 *  2026-12-04, after the author asked for a drone's fly-through ending on the plan. */
export const DRONE: readonly (readonly [number, ParkShot])[] = [
  // low over the road bridge's south end from the south-west, tilted, looking up its empty deck to the far bank
  [GO, { x: 121.7, y: 119, w: 62, h: 39, az: -14, el: 24, plan: 0 }],
  // up the deck, low, past the couple, the child pointing at a float and the two anglers
  [0.5, { x: 123.6, y: 149, w: 64, h: 41, az: -13, el: 25, plan: 0 }],
  [0.61, { x: 126.5, y: 176, w: 72, h: 46, az: -10, el: 32, plan: 0 }],
  // climbing over its north half (the photographers, the cyclist) and turning down
  [0.71, { x: 129.5, y: 204, w: 130, h: 83, az: -4, el: 62, plan: 0 }],
  // straight down, high over the bridge's north end; a phone has begun to turn to the plan's quarter (`fitShot`)
  [DOWN, { x: 131, y: 214, w: 220, h: 140, az: 0, el: 90, plan: 0.2 }],
  // the whole riverfront, a plan, held as the last arrive
  [0.95, { ...SHEET, az: 0, el: 90, plan: 1 }],
  [1, { ...SHEET, az: 0, el: 90, plan: 1 }],
]
const channel = (k: keyof ParkShot, f: (v: number) => number = (v) => v) => monotone(DRONE.map(([t, s]) => [t, f(s[k])]))
const CAM = {
  x: channel('x'),
  y: channel('y'),
  w: channel('w', Math.log),
  h: channel('h', Math.log),
  az: channel('az'),
  el: channel('el'),
  plan: channel('plan'),
}

/** The drone's shot at the park's progress `intro`. Pure. */
export function droneAt(intro: number): ParkShot {
  return {
    x: CAM.x(intro),
    y: CAM.y(intro),
    w: Math.exp(CAM.w(intro)),
    h: Math.exp(CAM.h(intro)),
    az: CAM.az(intro),
    el: Math.min(90, CAM.el(intro)),
    plan: clamp01(CAM.plan(intro)),
  }
}

/** m: how far from the middle of the view (the point looked at) a figure arrives, through the move: none before the
 *  button is let go, then a little ahead of the drone on the deck, wider as it climbs, and, straight down, out with
 *  the view as it widens, inside its edges until the whole riverfront is in view, so that nearly everyone pops up
 *  where they are seen (about 2% off a desktop's screen, 5% off a phone's), out to its farthest corner */
const REACH = monotone([
  [TIMING.park.open.away[0], 0],
  [TIMING.park.open.away[0] + 0.04, 12],
  [0.5, 22],
  [0.61, 32],
  [0.71, 50],
  [DOWN, 80],
  [0.87, 150],
  [0.94, 460],
])
/** share of the intro a figure takes to pop up, and how far its start is scattered (`ParkScene`) */
export const POP = 0.045
export const SCATTER = 0.012
/** m: the view's width the arrivals' marks are drawn at their own size in (wider, they grow: `ParkScene.scaleMarks`) */
const MARK_W = 64
/** the progress steps the move is searched in for each figure's arrival */
const ARRIVE_STEP = 0.001

/** When a figure at plan (x, y) starts to arrive: the first moment the middle of the drone's view comes within its
 *  reach (`REACH`), so the figures pop up as the camera comes to them; 1 if it never does. Pure. */
export function arrivalOf(x: number, y: number): number {
  for (let t = TIMING.park.open.away[0]; t <= 1 + 1e-9; t += ARRIVE_STEP) {
    const r = REACH(t)
    if (r > 0 && Math.hypot(CAM.x(t) - x, CAM.y(t) - y) <= r) return t
  }
  return 1
}

/** The park's state at its progress `intro` (0..1). Pure. */
export function parkAt(intro: number): ParkState {
  return {
    cam: droneAt(intro),
    at: intro,
    pop: intro < 1 ? 1 : 0,
    marks: smooth(span(intro, [DOWN, DOWN + 0.05])),
  }
}

/** a screen narrower than this (its width over its height above the brief's box) sees the drone's flight as one this
 *  wide would, cropped at its sides: a phone stands back only so far, and the drone still flies low */
export const FLY_ASPECT = 1.3

/** Fit `cam` to the shot on a w x h canvas with `dock` px kept clear at its foot (for the brief's box). The plan
 *  (`plan` 1) is fitted whole, and a screen taller than wide sees it turned a quarter, its long side up the screen;
 *  the drone (`plan` 0) faces the way it flies, its width `w` across the screen (`FLY_ASPECT`). Between, the distance
 *  is mixed in its ratio and the turn eased in. Pure but for the camera it moves. */
export function fitShot(cam: THREE.PerspectiveCamera, c: ParkShot, w: number, h: number, dock = 0, target = new THREE.Vector3()): number {
  const tall = w / h < 0.85
  const az = (c.az + (tall ? 90 * c.plan : 0)) * D
  const el = c.el * D
  const across = tall ? c.h : c.w
  const up = (tall ? c.w : c.h) * Math.sin(el) + (1 - Math.sin(el)) * 4
  const t = Math.tan((cam.fov / 2) * D)
  const usable = Math.max(1, h - dock)
  const aspect = w / usable
  const whole = Math.max(across / 2 / (t * aspect), up / 2 / t)
  const flying = c.w / 2 / (t * Math.max(aspect, FLY_ASPECT))
  const dist = flying * Math.pow(whole / flying, c.plan) * (h / usable)
  target.set(c.x, 0, -c.y)
  cam.aspect = w / h
  cam.position.set(target.x + dist * Math.cos(el) * Math.sin(az), dist * Math.sin(el), target.z + dist * Math.cos(el) * Math.cos(az))
  cam.up.set(-Math.sin(az), 0, -Math.cos(az))
  cam.lookAt(target)
  cam.near = Math.max(0.5, dist * 0.2)
  cam.far = dist * 3 + 200
  cam.setViewOffset(w, h, 0, dock / 2, w, h)
  cam.updateProjectionMatrix()
  return dist
}

/** flat shapes on the ground at height `y` */
function flat(polys: Polygon[], y: number): THREE.BufferGeometry {
  const gs = polys.map((p) => {
    const g = new THREE.ShapeGeometry(shapeOf(p), 3)
    g.rotateX(-Math.PI / 2)
    g.translate(0, y, 0)
    return g
  })
  return mergeGeometries(gs)
}

/** the polygons' outlines as line segments at height `y` */
function outline(polys: Polygon[], y: number, out: number[]): void {
  for (const p of polys) for (const r of p) polyline(r, y, out)
}

function polyline(line: Pt[], y: number, out: number[]): void {
  for (let i = 0; i < line.length - 1; i++) out.push(line[i][0], y, -line[i][1], line[i + 1][0], y, -line[i + 1][1])
}

/** a polyline broken into dashes `on` m long, `off` m apart */
function dashes(line: Pt[], y: number, on: number, off: number, out: number[]): void {
  let s = 0
  for (let i = 0; i < line.length - 1; i++) {
    const [x0, y0] = line[i]
    const [x1, y1] = line[i + 1]
    const L = Math.hypot(x1 - x0, y1 - y0)
    let t = 0
    while (t < L) {
      const phase = s % (on + off)
      const run = phase < on ? Math.min(on - phase, L - t) : Math.min(on + off - phase, L - t)
      if (phase < on) {
        const a = t / L
        const b = (t + run) / L
        out.push(x0 + (x1 - x0) * a, y, -(y0 + (y1 - y0) * a), x0 + (x1 - x0) * b, y, -(y0 + (y1 - y0) * b))
      }
      t += run
      s += run
    }
  }
}

function segments(pos: number[], mat: THREE.Material): THREE.LineSegments {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  return new THREE.LineSegments(g, mat)
}

const inkLines = (opacity: number) =>
  new THREE.LineBasicMaterial({ color: COLOR.ink, transparent: true, opacity, depthWrite: false })

interface Arrival {
  f: Figure
  /** the park's progress at which it starts to pop up (`arrivalOf`) */
  at: number
}

/** a prop a figure holds: its segments in the figure's frame, and where they sit in the props' buffer */
interface Held {
  f: Figure
  local: number[]
  at: number
  shown: number
}

// the evening sun, low in the west-south-west: its direction from the ground (world: x east, y up, z south)
const SUN = new THREE.Vector3(-Math.cos(30 * D) * Math.cos(22 * D), Math.sin(30 * D), Math.cos(30 * D) * Math.sin(22 * D))
const SHADOW_MAP = 2048
/** the detail the figures only ever seen far off are built at (CROWD_DETAIL's ~15k triangles a figure are lost on them) */
const FAR_DETAIL = 0.14
/** the detail levels its figures are built at, for its builder to wait on (crowd.ts `bodiesReady`) */
export const PARK_DETAILS = [CROWD_DETAIL, FAR_DETAIL]

export class ParkScene {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(20, 1, 1, 2500)
  private readonly renderer: THREE.WebGLRenderer
  /** the figures posed by hand, those the camera comes close to, built as a crowd seen from afar; the rest, only ever
   *  far from it, coarser and casting no shadow */
  private readonly crowds: Crowd[]
  private readonly arrivals: Arrival[] = []
  private readonly marks: ReturnType<typeof arrivalMarks<Arrival>>
  private readonly markScale = { value: 1 }
  private readonly held: Held[] = []
  private readonly props: THREE.LineSegments
  private readonly key: THREE.DirectionalLight
  private readonly target = new THREE.Vector3()
  private width = 1
  private height = 1
  private dock = 0
  private time = 0

  constructor(renderer: THREE.WebGLRenderer, data: ParkData, env: THREE.Texture | null) {
    this.renderer = renderer
    const sc = this.scene
    sc.background = new THREE.Color(PALETTE.paper)
    sc.environment = env
    sc.environmentIntensity = 0.42
    sc.add(new THREE.HemisphereLight(0xffffff, '#e7e3da', 0.6))
    // the evening sun; its shadows follow the camera, as wide as what it sees (`frame`)
    const key = new THREE.DirectionalLight(0xfff1e0, 2.6)
    key.castShadow = true
    key.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP)
    key.shadow.bias = -0.0004
    key.shadow.normalBias = 0.02
    key.shadow.radius = 3
    sc.add(key, key.target)
    this.key = key
    const rim = new THREE.DirectionalLight(0xdfe6ff, 0.5)
    rim.position.set(80, 80, -60)
    sc.add(rim)

    this.buildPlan(data)

    // the figures: where v1 placed them, each as it was posed
    const figs = data.figures
    const near = figs.filter((p) => p.by === 'hand').length
    this.crowds = [new Crowd(near, { detail: CROWD_DETAIL }), new Crowd(figs.length - near, { detail: FAR_DETAIL })]
    for (const c of this.crowds) sc.add(c.group)
    this.crowds[1].group.traverse((o) => (o.castShadow = false))
    // a figure's arrival a moment either side of when the drone comes to it, so those side by side do not pop as one
    const scatter = rng(29)
    const props: number[] = []
    // a crowd draws a wheelchair and a cane for each place it has (crowd.ts), shown or not: here only the first places
    // can show one, the wheelchair users' and the elderly's, added first
    const aided = (p: ParkData['figures'][number]) => p.body === 'wheelchair' || p.body === 'elderly'
    const order = [...figs.filter(aided), ...figs.filter((p) => !aided(p))]
    for (const [k, c] of this.crowds.entries()) {
      const n = figs.filter((p) => (p.by === 'hand') === (k === 0) && aided(p)).length
      c.group.traverse((o) => {
        if (o instanceof THREE.InstancedMesh && !o.name) o.count = n
      })
    }
    for (const p of order) {
      const f = this.crowds[p.by === 'hand' ? 0 : 1].add(p.body)
      f.pos.set(p.x, 0, -p.y)
      f.heading = (p.h + 90) * D
      if (p.pose === 'walk') {
        // held mid-stride
        f.phase = p.phase ?? 0
        f.setPose('walk', 0)
        f.tick(0)
      } else if ((PARK_SHARED as readonly string[]).includes(p.pose)) {
        f.setPose(p.pose as PoseName, 0)
      } else {
        const spec = data.poses[p.pose]?.[p.body]
        if (!spec) throw new Error(`park.json: no ${p.pose} for a ${p.body}`)
        f.setPose('stand', 0)
        evalPose(spec, f.rig, f.pose)
      }
      f.appear = 0
      f.dirty = true
      this.arrivals.push({ f, at: Math.min(1 - POP, arrivalOf(p.x, p.y) + scatter() * SCATTER) })
      const local = data.props[p.pose]?.[p.body]
      if (local) {
        this.held.push({ f, local, at: props.length, shown: -1 })
        for (let i = 0; i < local.length; i++) props.push(0)
      }
    }
    this.props = segments(props, inkLines(0.85))
    this.props.frustumCulled = false
    sc.add(this.props)
    this.marks = arrivalMarks(this.arrivals, new THREE.Color(PALETTE.marigold), new THREE.Color(PALETTE.marigoldDeep), 1.8)
    this.scaleMarks()
    sc.add(this.marks.mesh)
    for (const c of this.crowds) c.sync(true)
  }

  /** The arrivals' marks are sized in metres for a building's plan; over a riverfront 760 m wide they grow with the
   *  view (`frame`), so they read the same on screen near and far. */
  private scaleMarks(): void {
    const mat = this.marks.mesh.material as THREE.ShaderMaterial
    const at = 'vec3 w = vec3(aAt.x + vP.x, 0.025, aAt.y + vP.y);'
    if (!mat.vertexShader.includes(at)) return
    mat.uniforms.uScale = this.markScale
    mat.vertexShader = 'uniform float uScale;\n' + mat.vertexShader.replace(at, 'vec3 w = vec3(aAt.x + vP.x * uScale, 0.025, aAt.y + vP.y * uScale);')
    mat.needsUpdate = true
  }

  private buildPlan(data: ParkData): void {
    const d = data.drawing
    const sc = this.scene
    const std = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0 })
    const add = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true) => {
      const mesh = new THREE.Mesh(g, m)
      mesh.receiveShadow = shadow
      sc.add(mesh)
      return mesh
    }
    // the land, a white model on the paper, the river cut down into it; what stands over the water, with a depth
    add(flat(d.water, d.waterY), std('#dde4e6'))
    add(mergeGeometries(d.ground.map((g) => extrude(g, d.waterY, 0))), std('#fbfaf6'))
    const decks = add(mergeGeometries(d.structures.map((g) => extrude(g, -0.45, 0))), std('#fbfaf6'))
    decks.castShadow = true
    // the streets and their crossings
    add(flat(d.streets, 0.004), std('#e8e5de'))
    const stripes: Polygon[] = []
    d.crosswalks.forEach((c, i) => {
      const a = d.crossdirs[i] * D
      const [ux, uy] = [Math.cos(a), Math.sin(a)]
      const [nx, ny] = [-uy, ux]
      const r = c[0]
      const cx = r.reduce((s, p) => s + p[0], 0) / r.length
      const cy = r.reduce((s, p) => s + p[1], 0) / r.length
      const across = Math.max(...r.map(([x, y]) => Math.abs((x - cx) * nx + (y - cy) * ny)))
      const along = Math.max(...r.map(([x, y]) => Math.abs((x - cx) * ux + (y - cy) * uy)))
      // bars along the traffic, one every metre across it
      for (let k = -across + 0.4; k < across - 0.3; k += 1) {
        const bx = cx + nx * (k + 0.25)
        const by = cy + ny * (k + 0.25)
        const q = (s: number, t: number): Pt => [bx + ux * along * s + nx * 0.25 * t, by + uy * along * s + ny * 0.25 * t]
        stripes.push([[q(-1, -1), q(1, -1), q(1, 1), q(-1, 1), q(-1, -1)]])
      }
    })
    add(flat(stripes, 0.006), std('#fbfaf6'))
    // soft ground and hard
    add(flat(d.yards, 0.006), std('#f1efe9'))
    add(flat(d.lawns, 0.01), std('#e7e9dd'))
    add(flat(d.marsh, 0.01), std('#e3e5da'))
    add(flat(d.beds, 0.014), std('#d8d6c9'))
    add(flat(d.sand, 0.01), std('#f0ebdf'))
    add(flat(d.playground, 0.014), std('#efe9dc'))
    add(flat(d.paving, 0.006), std('#f4f2ec'))
    add(flat(d.decks, 0.008), std('#f3efe6'))
    add(flat(d.pool, 0.012), std('#d6e1e4'))
    // the buildings, flat poché: the riverfront's in ink, the city's beyond in a grey
    add(mergeGeometries(d.buildings.map((b) => extrude(b, 0, 0.06))), new THREE.MeshBasicMaterial({ color: COLOR.ink }), false)
    add(flat(d.context, 0.02), new THREE.MeshBasicMaterial({ color: '#d4d0c7' }), false)
    // benches, tables, play things
    const things = [
      ...d.benches.map((p) => extrude(p, 0, 0.45, 0.02)),
      ...d.play.map((p) => extrude(p, 0, 0.9, 0.04)),
      ...d.tables.map(([x, y, r]) => {
        const g = new THREE.CylinderGeometry(r, r, 0.75, 16)
        g.translate(x, 0.375, -y)
        return g.toNonIndexed()
      }),
    ].map((g) => (g.index ? g.toNonIndexed() : g))
    for (const g of things) {
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k)
    }
    const furniture = add(mergeGeometries(things), std('#ebe7df'))
    furniture.castShadow = true
    // the drawing's lines: edges, the steps' treads, the decks' planks, the streets' centre lines
    const edges: number[] = []
    outline(d.ground, 0.02, edges)
    outline(d.structures, 0.02, edges)
    outline(d.streets, 0.016, edges)
    outline(d.lawns, 0.02, edges)
    outline(d.marsh, 0.02, edges)
    outline(d.beds, 0.022, edges)
    outline(d.sand, 0.02, edges)
    outline(d.paths, 0.02, edges)
    outline(d.paving, 0.02, edges)
    outline(d.playground, 0.022, edges)
    outline(d.decks, 0.02, edges)
    outline(d.pool, 0.022, edges)
    outline(d.yards, 0.02, edges)
    outline(d.context, 0.024, edges)
    for (const s of d.steps) polyline(s, 0.02, edges)
    sc.add(segments(edges, inkLines(0.3)))
    const fine: number[] = []
    for (const s of d.planks) polyline(s, 0.02, fine)
    for (const c of d.centre) dashes(c, 0.012, 3, 3, fine)
    sc.add(segments(fine, inkLines(0.16)))
    // the railings: a top rail and a mid rail, a post every 1.5 m
    const rails: number[] = []
    for (const r of d.rails) {
      polyline(r, d.railH, rails)
      polyline(r, d.railH * 0.5, rails)
      let s = 0
      for (let i = 0; i < r.length - 1; i++) {
        const L = Math.hypot(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1])
        for (; s < L; s += 1.5) {
          const x = r[i][0] + ((r[i + 1][0] - r[i][0]) * s) / L
          const y = r[i][1] + ((r[i + 1][1] - r[i][1]) * s) / L
          rails.push(x, 0, -y, x, d.railH, -y)
        }
        s -= L
      }
    }
    sc.add(segments(rails, inkLines(0.7)))
    // the trees' canopies
    const crowns: number[] = []
    const discs: THREE.BufferGeometry[] = []
    for (const [x, y, r] of d.trees) {
      const n = 24
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        const b = ((i + 1) / n) * Math.PI * 2
        crowns.push(x + r * Math.cos(a), 0.05, -(y + r * Math.sin(a)), x + r * Math.cos(b), 0.05, -(y + r * Math.sin(b)))
      }
      const g = new THREE.CircleGeometry(r, n)
      g.rotateX(-Math.PI / 2)
      g.translate(x, 0.04, -y)
      discs.push(g)
    }
    sc.add(segments(crowns, inkLines(0.42)))
    const canopy = new THREE.Mesh(
      mergeGeometries(discs),
      new THREE.MeshBasicMaterial({ color: COLOR.ink, transparent: true, opacity: 0.045, depthWrite: false }),
    )
    canopy.renderOrder = 2
    sc.add(canopy)
  }

  /** `dock`: px at the foot of the box kept clear for the brief's box */
  resize(w: number, h: number, dock = 0): void {
    this.width = Math.max(1, w)
    this.height = Math.max(1, h)
    this.dock = dock
    this.camera.aspect = this.width / this.height
  }

  /** Draw the park as `s` has it, `dt` s on. */
  frame(s: ParkState, dt: number): void {
    this.time += dt
    fitShot(this.camera, s.cam, this.width, this.height, this.dock, this.target)
    this.followSun(s.cam)
    for (const a of this.arrivals) {
      const k = clamp01((s.at - a.at) / POP)
      const shown = k + (backOut(k) - k) * s.pop
      if (Math.abs(a.f.appear - shown) > 1e-4) {
        a.f.appear = shown
        a.f.dirty = true
      }
    }
    this.holdProps()
    this.markScale.value = Math.pow(Math.max(1, s.cam.w / MARK_W), 0.55)
    this.markArrivals(s.marks)
    for (const c of this.crowds) c.sync()
    this.renderer.render(this.scene, this.camera)
  }

  /** the sun's shadows over what the camera sees: a box as wide as the view, its texels kept still as it moves */
  private followSun(c: ParkShot): void {
    const half = Math.max(c.w, c.h) * 0.72 + 8
    const texel = (2 * half) / SHADOW_MAP
    const x = Math.round(c.x / texel) * texel
    const z = Math.round(-c.y / texel) * texel
    const sh = this.key.shadow.camera
    sh.left = -half
    sh.right = half
    sh.top = half
    sh.bottom = -half
    sh.near = 1
    sh.far = half * 4 + 200
    sh.updateProjectionMatrix()
    this.key.target.position.set(x, 0, z)
    this.key.position.set(x, 0, z).addScaledVector(SUN, half * 2 + 100)
    this.key.target.updateMatrixWorld()
  }

  /** the rods, the camera and the bike, where their figures stand, as large as they have arrived */
  private holdProps(): void {
    const pos = this.props.geometry.getAttribute('position') as THREE.BufferAttribute
    let any = false
    for (const h of this.held) {
      const a = Math.max(0, h.f.appear)
      if (Math.abs(a - h.shown) < 1e-4) continue
      h.shown = a
      any = true
      const c = Math.cos(h.f.heading)
      const s = Math.sin(h.f.heading)
      const { x: px, z: pz } = h.f.pos
      for (let i = 0; i < h.local.length; i += 3) {
        const [x, y, z] = [h.local[i] * a, h.local[i + 1] * a, h.local[i + 2] * a]
        pos.setXYZ((h.at + i) / 3, px + x * c + z * s, y, pz - x * s + z * c)
      }
    }
    if (any) pos.needsUpdate = true
  }

  /** as the clinic's stage marks its arrivals: a dot under each body as large as it has arrived, a ripple as it lands */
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

  /** Compile its shaders ahead of its first frame (the sun's shadow pass compiles on that frame, under the veil the
   *  drawing fades in from) */
  compile(): Promise<unknown> {
    fitShot(this.camera, parkAt(0).cam, this.width, this.height, this.dock, this.target)
    // the near figures' shadows too, which the first frame would otherwise make
    return Promise.all([this.renderer.compileAsync(this.scene, this.camera), compileShadows(this.renderer, this.scene, this.camera, this.scene)])
  }

  dispose(): void {
    for (const c of this.crowds) c.dispose()
    const groups = this.crowds.map((c) => c.group)
    this.scene.traverse((o) => {
      if (groups.includes(o as THREE.Group) || (o.parent && groups.includes(o.parent as THREE.Group))) return
      const m = o as THREE.Mesh
      if (m.geometry) m.geometry.dispose()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
      else mat?.dispose()
    })
  }
}

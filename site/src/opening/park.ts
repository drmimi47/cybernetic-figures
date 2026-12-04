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
 *  bridge's deck populated again on its own. Those the camera's start and end frames see, and everyone on the bridge,
 *  are posed by hand (scripts/park_cast.py), the rest by their area's rule; the anglers' rods, a camera and a bike are
 *  drawn from their hands. They pop up in a wave out from the seating steps as the camera pulls up from them to the
 *  whole riverfront, holds on it, then comes down along the road bridge. Drawn with the opening's own renderer, built
 *  only when the opening first needs it. */

const D = Math.PI / 180
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
const span = (k: number, [a, b]: readonly [number, number]) => clamp01((k - a) / (b - a))

/** A view of the park: the plan point looked at, the plan rectangle to fit (m, across and up the screen), the
 *  azimuth (degrees, 0 from the south) and the elevation (90 straight down) */
export interface ParkShot {
  x: number
  y: number
  w: number
  h: number
  az: number
  el: number
}

export interface ParkState {
  cam: ParkShot
  /** the figures' arrival, 0..1 */
  wave: number
  /** arriving, they pop up (1) */
  pop: number
  /** the arrivals' marks on the ground */
  marks: number
}

/** plan m: the seating steps, where the wave starts and the camera with it */
const START: Pt = [478, 384]
const NEAR: ParkShot = { x: 478, y: 386, w: 64, h: 40, az: 0, el: 90 }
const FULL: ParkShot = { x: 380, y: 240, w: 740, h: 470, az: 0, el: 60 }
// low over the road bridge from the south: two anglers, a child pointing at a float, a couple, the river either side
const CLOSE: ParkShot = { x: 123, y: 152, w: 30, h: 36, az: -8, el: 24 }
/** the frames the camera starts and ends on: every figure they see is posed by hand (tests/drawings.test.ts) */
export const PARK_FRAMES = { start: NEAR, end: CLOSE } as const
/** shares of the park's intro: the camera reaches the whole riverfront, holds on it, then starts down to the bridge */
const PULLED = 0.56
const PUSH = 0.7

/** a shot between two, `k` of the way: sizes eased in their ratio (the move feels even near and far), the point looked
 *  at moving as the size does, so what the smaller shot frames stays on screen all the way */
function mixShot(a: ParkShot, b: ParkShot, k: number): ParkShot {
  const m = (p: number, q: number) => p + (q - p) * k
  const r = (p: number, q: number) => p * Math.pow(q / p, k)
  const w = r(a.w, b.w)
  const c = Math.abs(b.w - a.w) < 1e-6 ? k : (w - a.w) / (b.w - a.w)
  return { x: a.x + (b.x - a.x) * c, y: a.y + (b.y - a.y) * c, w, h: r(a.h, b.h), az: m(a.az, b.az), el: m(a.el, b.el) }
}

/** The park's state at its progress `intro` (0..1). Pure. */
export function parkAt(intro: number): ParkState {
  const open = TIMING.park.open
  const pull = smooth(span(intro, [open.pull[0], PULLED]))
  const push = smooth(span(intro, [PUSH, open.pull[1]]))
  return {
    cam: mixShot(mixShot(NEAR, FULL, pull), CLOSE, push),
    wave: span(intro, open.wave),
    pop: intro < 1 ? 1 : 0,
    marks: 1 - push,
  }
}

/** Fit `cam` to the shot on a w x h canvas with `dock` px kept clear at its foot (for the brief's box). Pure but for
 *  the camera it moves. */
export function fitShot(cam: THREE.PerspectiveCamera, c: ParkShot, w: number, h: number, dock = 0, target = new THREE.Vector3()): number {
  // a screen taller than wide sees the park turned a quarter, its long side up the screen
  const tall = w / h < 0.85
  const az = (c.az + (tall ? 90 : 0)) * D
  const el = c.el * D
  const across = tall ? c.h : c.w
  const up = (tall ? c.w : c.h) * Math.sin(el) + (1 - Math.sin(el)) * 4
  const t = Math.tan((cam.fov / 2) * D)
  const usable = Math.max(1, h - dock)
  const dist = Math.max(across / 2 / (t * (w / usable)), up / 2 / t) * (h / usable)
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
  /** its place in the wave, 0..1 */
  order: number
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
  /** the figures the camera's start and end frames see (posed by hand), built as a crowd seen from afar; the rest,
   *  only ever far from it, coarser and casting no shadow */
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
    const far = Math.max(1, ...figs.map((p) => Math.hypot(p.x - START[0], p.y - START[1])))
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
      this.arrivals.push({ f, order: Math.min(1, (Math.hypot(p.x - START[0], p.y - START[1]) / far) * 0.94 + scatter() * 0.06) })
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
      const k = clamp01((s.wave - a.order * 0.86) / 0.14)
      const shown = k + (backOut(k) - k) * s.pop
      if (Math.abs(a.f.appear - shown) > 1e-4) {
        a.f.appear = shown
        a.f.dirty = true
      }
    }
    this.holdProps()
    this.markScale.value = Math.pow(Math.max(1, s.cam.w / NEAR.w), 0.55)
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

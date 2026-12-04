import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { PALETTE } from '../palette'
import { BODIES } from '../three/body'
import { breath, queued, warm } from '../three/build'
import type { BodyStyle } from '../three/bodyStyle'
import { bodiesReady } from '../three/crowd'
import { kitAt, placePart, type Attach } from '../three/kit'
import { COLOR, materials } from '../three/materials'
import { applyPose, blankPose, evalPose } from '../three/poses'
import { Rig, type Joint } from '../three/rig'
import { makeRenderer, shadowFloor, studioLight } from '../three/studio'
import { Gumball } from './gumball'
import { JointsOverlay, dotOf } from './joints'
import { BLOCKS, gumballAt, solvedAt, viewAt, type Block, type Ring } from './moves'

/** The Pose window's picture: one mannequin, an adult, in a high-gloss white glaze (this window's own: every other
 *  figure on the site keeps the shared porcelain), on a plain floor with two plaster plinth blocks it sits and steps
 *  on, in the studio light the site's close-ups share (three/studio.ts) with the room's reflections turned up for
 *  crisp highlights, and soft contact shadows. Under it, concentric rings and spokes on the floor, as a posing stage
 *  draws them. Over it, its skeleton and a dot on every joint (joints.ts), and v1's gumball (gumball.ts) going from
 *  joint to joint as moves.ts plays it. As v1 shows the part selected, the part the gumball is on, and the parts it
 *  carries, take a little of v1's accent (web/src/mannequin/poser.ts TINT). The figure is drawn part by part, each with
 *  its own glaze, so one limb can take the tint. The skeleton is drawn after the figure, hidden only by the blocks;
 *  the gumball last, in a scene of its own. A frame is drawn only when the time shown or the size changed. */

/** degrees: the lens, v1's viewer's (web/src/mannequin/stage.ts FOV) */
const FOV = 20
/** v1's accent, the selected part's tint (poser.ts TINT), and how far a part goes toward it: v1's 0.55 halved, so the
 *  glaze stays white and the dots and the gumball say which joint is posed */
const TINT = new THREE.Color(0x1971c2)
const SHADE = 0.28
/** the gumball's radius on screen as a share of the picture's height (v1's 64 px in a viewer about 480 px high), kept
 *  within a few px of v1's either way */
const RADIUS_SHARE = 64 / 480
const RADIUS_PX: [number, number] = [46, 84]
/** m: the point looked at (between the seat block, where the figure stands and the step), and how much the picture
 *  takes in above and below it */
const LOOK_AT = new THREE.Vector3(0.05, 0.86, 0.28)
const HALF_H = 1.12
/** the rings a joint's limits hold still: a knee or an elbow bends about x only (poses.ts LIMITS) */
const LOCKED: Partial<Record<Joint, Ring[]>> = {
  kneeL: ['y', 'z'],
  kneeR: ['y', 'z'],
  elbowL: ['y', 'z'],
  elbowR: ['y', 'z'],
}
/** the floor's rings and spokes: their middle (where the figure stands), radii (m) and how many spokes */
const RINGS_AT = new THREE.Vector3(0, 0.0015, 0.2)
const RINGS = [0.4, 0.8, 1.2, 1.6, 2.0, 2.4]
const SPOKES = 16

interface Part {
  mesh: THREE.Mesh
  at: Attach
  /** the glaze, so it can take the tint (the visor keeps its glass) */
  glaze: THREE.MeshPhysicalMaterial | null
}

/** This window's glaze: the shared porcelain (three/materials.ts) made glossier, a clear coat with crisp highlights. */
const GLAZE = new THREE.Color('#efece6')
function glossy(): THREE.MeshPhysicalMaterial {
  const m = materials().porcelain.clone()
  m.transparent = false
  m.color.copy(GLAZE)
  m.roughness = 0.16
  m.clearcoat = 1
  m.clearcoatRoughness = 0.03
  m.sheen = 0.1
  m.specularIntensity = 1
  return m
}

/** This window's room, as the glaze reflects it: a grey studio with three softboxes (a long one overhead, a tall strip
 *  on the camera's side, a narrow one behind on the other), so the glaze shows the crisp streaks of a glazed piece
 *  under studio light rather than the even sheen of the room the other close-ups share (RoomEnvironment). */
function softboxes(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const room = new THREE.Scene()
  const dispose: { dispose(): void }[] = []
  const add = (geom: THREE.BufferGeometry, k: number, side: THREE.Side, at: [number, number, number], look = true) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(k), side })
    const mesh = new THREE.Mesh(geom, mat)
    mesh.position.set(...at)
    if (look) mesh.lookAt(0, 0, 0)
    room.add(mesh)
    dispose.push(geom, mat)
  }
  add(new THREE.BoxGeometry(12, 8, 12), 0.16, THREE.BackSide, [0, 2.5, 0], false)
  add(new THREE.PlaneGeometry(3.2, 0.9), 7, THREE.DoubleSide, [0.3, 5, 0.6])
  add(new THREE.PlaneGeometry(0.8, 3.4), 9, THREE.DoubleSide, [-3.6, 1.2, 3.4])
  add(new THREE.PlaneGeometry(0.45, 2.8), 6, THREE.DoubleSide, [3.6, 1.6, -3.2])
  const pmrem = new THREE.PMREMGenerator(renderer)
  const rt = pmrem.fromScene(room, 0.008)
  pmrem.dispose()
  for (const d of dispose) d.dispose()
  return rt
}

/** The floor's rings and spokes, fading out with distance into the paper. */
function floorRings(): LineSegments2 {
  const pos: number[] = []
  const col: number[] = []
  const ink = new THREE.Color(PALETTE.ink)
  const paper = new THREE.Color(PALETTE.paper)
  const c = new THREE.Color()
  const outer = RINGS[RINGS.length - 1]
  const tone = (r: number) => c.copy(ink).lerp(paper, 0.72 + 0.26 * (r / outer))
  const add = (r0: number, a0: number, r1: number, a1: number) => {
    pos.push(Math.sin(a0) * r0, 0, Math.cos(a0) * r0, Math.sin(a1) * r1, 0, Math.cos(a1) * r1)
    tone(r0).toArray(col, col.length)
    tone(r1).toArray(col, col.length)
  }
  for (const r of RINGS) {
    const n = Math.round(48 + r * 40)
    for (let i = 0; i < n; i++) add(r, (i / n) * Math.PI * 2, r, ((i + 1) / n) * Math.PI * 2)
  }
  for (let i = 0; i < SPOKES; i++) {
    const a = (i / SPOKES) * Math.PI * 2
    const steps = 8
    for (let k = 0; k < steps; k++) add(RINGS[0] + ((outer - RINGS[0]) * k) / steps, a, RINGS[0] + ((outer - RINGS[0]) * (k + 1)) / steps, a)
  }
  const g = new LineSegmentsGeometry()
  g.setPositions(pos)
  g.setColors(col)
  const m = new LineMaterial({ vertexColors: true, linewidth: 1, worldUnits: false })
  m.toneMapped = false
  const lines = new LineSegments2(g, m)
  lines.position.copy(RINGS_AT)
  return lines
}

const blockGeometry = (b: Block) => new RoundedBoxGeometry(b.x[1] - b.x[0], b.top, b.z[1] - b.z[0], 3, 0.008)

export class PoseScene {
  readonly renderer: THREE.WebGLRenderer
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60)
  private readonly scene = new THREE.Scene()
  /** the blocks again, in depth only: what hides the skeleton */
  private readonly blockDepth = new THREE.Scene()
  private readonly overlay = new THREE.Scene()
  private readonly light: ReturnType<typeof studioLight>
  private readonly env: THREE.WebGLRenderTarget
  private readonly floor: THREE.Mesh
  private readonly rings: LineSegments2
  private readonly blocks: THREE.Mesh[] = []
  private readonly blockMat: THREE.MeshStandardMaterial
  private readonly depthMat = new THREE.MeshBasicMaterial({ colorWrite: false })
  private readonly rig = new Rig(BODIES.adult)
  private readonly pose = blankPose()
  private readonly parts: Part[] = []
  /** the body style its parts are of (three/kit.ts) */
  private readonly style: BodyStyle
  private readonly figure = new THREE.Group()
  private readonly joints: JointsOverlay
  private readonly gumball = new Gumball()
  private width = 1
  private height = 1
  private drawn = ''
  private readonly v = new THREE.Vector3()
  private readonly v2 = new THREE.Vector3()
  private readonly q = new THREE.Quaternion()
  private readonly q2 = new THREE.Quaternion()
  private readonly color = new THREE.Color()

  /** The scene built a step at a time, once the page's builds before it are done (three/build.ts): its renderer, its
   *  softboxes, the rest, then its shaders compiled. */
  static create(canvas: HTMLCanvasElement): Promise<PoseScene> {
    return queued(async () => {
      await breath()
      const renderer = makeRenderer(canvas)
      await breath()
      const env = softboxes(renderer)
      await bodiesReady([1])
      await breath()
      const scene = new PoseScene(canvas, { renderer, env })
      await warm(renderer, scene.scene, scene.camera)
      await renderer.compileAsync(scene.overlay, scene.camera)
      return scene
    })
  }

  /** `prebuilt`: its renderer and its softboxes made ahead, a step each (`create`) */
  constructor(canvas: HTMLCanvasElement, prebuilt?: { renderer: THREE.WebGLRenderer; env: THREE.WebGLRenderTarget }) {
    const r = prebuilt?.renderer ?? makeRenderer(canvas)
    this.renderer = r
    this.scene.background = new THREE.Color(PALETTE.paper)
    // the glaze reflects a studio of softboxes, not the shared room: its highlights crisp, as on a glazed piece (the
    // studio's lights without its room, which would only be thrown away)
    this.env = prebuilt?.env ?? softboxes(r)
    this.light = studioLight(this.scene, r, 2.6, { texture: this.env.texture, dispose: () => undefined })
    this.scene.environment = this.env.texture
    this.scene.environmentIntensity = 1
    this.light.hemi.intensity = 0.45
    // the key high and a little to the camera's side: soft shadows under the figure and round the blocks' feet
    this.light.key.position.set(-2.6, 8, 4.5)
    this.light.key.target.position.set(0, 0, 0.3)
    this.light.key.shadow.radius = 8
    this.floor = shadowFloor(16, 0.24)
    this.scene.add(this.floor)
    this.rings = floorRings()
    this.scene.add(this.rings)

    // the plinth blocks: plain plaster, a little off the paper
    this.blockMat = new THREE.MeshStandardMaterial({ color: '#eeebe5', roughness: 0.92, metalness: 0 })
    // lit by the softbox room a little more than the glaze is, so they stay pale plaster
    this.blockMat.envMap = this.env.texture
    this.blockMat.envMapIntensity = 2.2
    for (const b of BLOCKS) {
      const g = blockGeometry(b)
      const mesh = new THREE.Mesh(g, this.blockMat)
      mesh.position.set((b.x[0] + b.x[1]) / 2, b.top / 2, (b.z[0] + b.z[1]) / 2)
      mesh.castShadow = true
      mesh.receiveShadow = true
      this.scene.add(mesh)
      this.blocks.push(mesh)
      const depth = new THREE.Mesh(g, this.depthMat)
      depth.position.copy(mesh.position)
      this.blockDepth.add(depth)
    }

    const kit = kitAt(1)
    this.style = kit.style
    const mat = materials()
    const visor = mat.visor.clone()
    visor.color.copy(COLOR.visor)
    for (const at of kit.attach) {
      // the visor's glow is for a figure perceiving; this one is posed
      if (at.part === 'glow') continue
      const glaze = at.part === 'visor' ? null : glossy()
      const mesh = new THREE.Mesh(kit.parts[at.part], glaze ?? visor)
      mesh.matrixAutoUpdate = false
      mesh.castShadow = at.part !== 'visor'
      mesh.receiveShadow = true
      this.figure.add(mesh)
      this.parts.push({ mesh, at, glaze })
    }
    if (!this.parts.some((p) => p.glaze === null)) visor.dispose()
    this.scene.add(this.figure)
    this.joints = new JointsOverlay(this.rig)
    this.overlay.add(this.gumball.root)
  }

  resize(w: number, h: number): void {
    if (!w || !h) return
    this.width = w
    this.height = h
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.gumball.setLine(this.radiusPx())
    this.drawn = ''
  }

  private radiusPx(): number {
    return Math.max(RADIUS_PX[0], Math.min(RADIUS_PX[1], this.height * RADIUS_SHARE))
  }

  /** The joints under `j` (itself too): the parts a gumball on it carries. */
  private under(j: Joint): Set<Joint> {
    const out = new Set<Joint>()
    this.rig.j[j].traverse((o) => out.add(o.name as Joint))
    return out
  }

  /** Draw the loop at `t` s. */
  frame(t: number): void {
    const key = `${t.toFixed(4)} ${this.width} ${this.height}`
    if (key === this.drawn) return
    this.drawn = key

    // the figure, its legs solved to where its feet stand
    const rig = this.rig
    const solved = solvedAt(t, rig)
    rig.j.root.position.set(0, 0, solved.z)
    applyPose(rig, evalPose(solved.spec, rig, this.pose))
    rig.update()
    const g = gumballAt(t)
    const on = this.under(g.joint)
    const off = g.glide < 1 ? this.under(g.from) : null
    for (const p of this.parts) {
      placePart(this.style, rig, p.at, p.mesh.matrix)
      p.mesh.matrixWorldNeedsUpdate = true
      if (!p.glaze) continue
      // the tint moves with the gumball from the parts it leaves to those it comes to
      const j = p.at.joint
      const k = g.shown * Math.max(on.has(j) ? g.glide : 0, off?.has(j) ? 1 - g.glide : 0)
      p.glaze.color.copy(GLAZE).lerp(this.color.copy(TINT), SHADE * k)
    }
    // the skeleton, the dot of the joint being posed the stronger
    const lit = dotOf(g.joint)
    const was = dotOf(g.from)
    this.joints.update(rig, (j) => g.shown * (j === lit ? g.glide : 0) + g.shown * (j === was && j !== lit ? 1 - g.glide : 0))

    // the camera drifting round the figure
    const view = viewAt(t)
    const az = THREE.MathUtils.degToRad(view.az)
    const el = THREE.MathUtils.degToRad(view.el)
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    const dist = HALF_H / tan
    const cam = this.camera
    cam.position.set(
      LOOK_AT.x + dist * Math.cos(el) * Math.sin(az),
      LOOK_AT.y + dist * Math.sin(el),
      LOOK_AT.z + dist * Math.cos(el) * Math.cos(az),
    )
    cam.lookAt(LOOK_AT)
    cam.updateMatrixWorld()

    // the gumball on its joint, gliding from the last one; a little smaller on the way
    const to = rig.j[g.joint]
    to.getWorldPosition(this.v)
    to.getWorldQuaternion(this.q)
    if (g.glide < 1) {
      const from = rig.j[g.from]
      from.getWorldPosition(this.v2)
      from.getWorldQuaternion(this.q2)
      this.v.lerpVectors(this.v2, this.v, g.glide)
      this.q.slerpQuaternions(this.q2, this.q, g.glide)
    }
    const d = cam.position.distanceTo(this.v)
    const hop = 1 - 0.12 * Math.sin(Math.PI * g.glide)
    const radius = ((this.radiusPx() * 2 * d * tan) / this.height) * hop
    this.gumball.place(this.v, this.q, radius, cam, { ring: g.ring, lit: g.lit, shown: g.shown, locked: LOCKED[g.joint] ?? [] })

    const r = this.renderer
    r.autoClear = true
    r.render(this.scene, cam)
    r.autoClear = false
    // the skeleton through the figure, behind the blocks
    r.clearDepth()
    r.render(this.blockDepth, cam)
    r.render(this.joints.scene, cam)
    if (this.gumball.root.visible) {
      r.clearDepth()
      r.render(this.overlay, cam)
    }
    r.autoClear = true
  }

  dispose(): void {
    this.gumball.dispose()
    this.joints.dispose()
    this.light.dispose()
    this.env.dispose()
    this.floor.geometry.dispose()
    ;(this.floor.material as THREE.Material).dispose()
    this.rings.geometry.dispose()
    ;(this.rings.material as THREE.Material).dispose()
    for (const b of this.blocks) b.geometry.dispose()
    this.blockMat.dispose()
    this.depthMat.dispose()
    // the part shapes are shared (kit.ts kitAt) and kept; the glazes are this figure's own
    const seen = new Set<THREE.Material>()
    for (const p of this.parts) {
      const m = p.mesh.material as THREE.Material
      if (!seen.has(m)) {
        seen.add(m)
        m.dispose()
      }
    }
  }
}

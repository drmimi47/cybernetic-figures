import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Clinic, Pt } from '../data'
import { PALETTE } from '../palette'
import { buildPlan, CUT, pocheUniforms, shapeOf, type PlanModel } from '../story/plan3d'
import { fovGroup, screenLines, type FovUniforms } from '../story/stage'
import { breath, prebuild, queued, warm, type Prebuilt } from '../three/build'
import { bodiesReady, Crowd, CROWD_DETAIL, type Figure } from '../three/crowd'
import { COLOR } from '../three/materials'
import { studioLight } from '../three/studio'
import { pixelRatio, syncPixelRatio } from '../zoom'
import { VIEW, type Marks, type MeasureName, type Perceptants } from './perceptants'

/** The Perceive window's picture: one part of the clinic as an axonometric drawing (an orthographic camera, the walls
 *  standing at the plan's cut), the perceptants in it as the story's porcelain mannequins, and the field of view of
 *  the one chosen, drawn as v1 draws it and as the story draws the nurse's (stage.ts `fovGroup`: a flat fill, the part
 *  both eyes see over it, a thin edge and a dashed line of sight, the walls over it). The others recede a little. A
 *  remark pointed at in the log draws what its number counts over the field (`Marks`). Its own small scene, built from
 *  the story's builders, so the story's stage is left as it is. */

const D = Math.PI / 180
const rotOf = (planHeading: number) => planHeading + Math.PI / 2
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}

/** m: how high the picture's box reaches, for the heads and their marks */
const TOP = 2.3
/** the most device px a CSS px it draws at, following the page's zoom up to this (../zoom.ts) */
const PERCEIVE_DPR = 1.75
/** m: a mark's height over the eyes (the "!" over each head) */
export const PIN_ABOVE = 0.42
/** s: a field of view opening out from the eye; a remark's marks fading in */
const REVEAL_S = 0.7
const MARK_S = 0.22
/** px: the width of a remark's lines */
const MARK_W = 2.6
/** the figures not chosen: how far they recede toward the paper */
const RECEDE = 0.55

const LIGHT = { cap: new THREE.Color(PALETTE.ink), side: new THREE.Color('#fbfaf7') }

interface MarkSet {
  group: THREE.Group
  /** materials whose opacity follows the fade, each with its full opacity */
  fills: { m: THREE.MeshBasicMaterial; a: number }[]
  /** the lines' shared opacity */
  u: { value: number }
}

export class PerceiveScene {
  readonly renderer: THREE.WebGLRenderer
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 300)
  private readonly scene = new THREE.Scene()
  private readonly plan: PlanModel
  private readonly crowd: Crowd
  private readonly figs: Figure[]
  private readonly fovs: { group: THREE.Group; u: FovUniforms }[]
  private readonly light: ReturnType<typeof studioLight>
  private readonly target = new THREE.Vector3()
  private readonly res = new THREE.Vector2(1, 1)
  private readonly v = new THREE.Vector3()
  private readonly marks = new Map<string, MarkSet>()
  private readonly recede: number[]
  private readonly faded = new THREE.Color('#f7f5f0')
  private readonly fadedVisor = new THREE.Color('#bdb9b0')
  private width = 1
  private height = 1
  private shown = -1
  private reveal = 1
  private markKey: string | null = null
  private markK = 0

  /** The scene built a step at a time, once the page's builds before it are done (three/build.ts): its renderer, its
   *  light, the rest, then its shaders compiled. */
  static create(canvas: HTMLCanvasElement, clinic: Clinic, data: Perceptants): Promise<PerceiveScene> {
    return queued(async () => {
      const prebuilt = await prebuild(canvas)
      await bodiesReady([CROWD_DETAIL])
      await breath()
      const scene = new PerceiveScene(canvas, clinic, data, prebuilt)
      await warm(scene.renderer, scene.scene, scene.camera)
      return scene
    }, canvas)
  }

  constructor(
    canvas: HTMLCanvasElement,
    clinic: Clinic,
    private readonly data: Perceptants,
    /** its renderer and light made ahead, a step each (`create`) */
    prebuilt?: Prebuilt,
  ) {
    const r = prebuilt?.renderer ?? new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    r.setPixelRatio(pixelRatio(PERCEIVE_DPR))
    r.outputColorSpace = THREE.SRGBColorSpace
    r.toneMapping = THREE.NeutralToneMapping
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    this.renderer = r
    this.scene.background = new THREE.Color(PALETTE.paper)

    const [x0, y0, x1, y1] = data.frame
    this.target.set((x0 + x1) / 2, 0, -(y0 + y1) / 2)

    // light: the studio's, its key light over this part of the plan, its shadows covering the picture
    this.light = studioLight(this.scene, r, Math.hypot(x1 - x0, y1 - y0) * 0.62, prebuilt?.env)
    const key = this.light.key
    key.position.copy(this.target).addScaledVector(new THREE.Vector3(-0.45, 0.82, 0.36).normalize(), 40)
    key.target.position.copy(this.target)
    key.shadow.camera.far = 90
    key.shadow.camera.updateProjectionMatrix()
    this.light.rim.position.copy(this.target).add(new THREE.Vector3(30, 20, -30))

    // the clinic as drawn before the revision: the walls up to the plan's cut, the front desk at the desk, no tints
    const g = clinic.graph
    this.plan = buildPlan(clinic.plan, clinic.change, clinic.revised, g.nodes.map(() => 0), () => new THREE.Color(PALETTE.paper2), COLOR.cobaltLight)
    this.plan.setWallHeight(CUT)
    this.plan.removedWall.scale.y = CUT
    this.plan.newDesk.visible = false
    this.plan.rooms.visible = false
    this.plan.windowMarks.visible = false
    this.scene.add(this.plan.group)

    // the perceptants, each in its pose
    this.crowd = new Crowd(data.perceptants.length, { detail: CROWD_DETAIL })
    this.scene.add(this.crowd.group)
    this.figs = data.perceptants.map((p) => {
      const f = this.crowd.add(p.type)
      f.setPose(p.pose, 0)
      f.pos.set(p.x, 0, -p.y)
      f.heading = rotOf(p.h)
      return f
    })
    this.recede = this.figs.map(() => 0)

    // each one's field of view, from its eyes
    this.fovs = data.perceptants.map((p) => {
      const fov = fovGroup(p.view, [p.eye[0], p.eye[1]])
      this.scene.add(fov.group)
      return fov
    })
    this.crowd.sync(true)
  }

  resize(w: number, h: number): void {
    if (!w || !h) return
    this.width = w
    this.height = h
    syncPixelRatio(this.renderer, PERCEIVE_DPR)
    this.renderer.setSize(w, h, false)
    this.res.set(w, h)
    for (const f of this.fovs) f.u.uRes.value.set(w, h)
    this.fit()
  }

  /** The camera over the frame: looking from VIEW (perceptants.ts), the frame's floor and everything on it up to TOP inside the
   *  picture, with a small margin. */
  private fit(): void {
    const cam = this.camera
    const az = VIEW.az * D
    const el = VIEW.el * D
    cam.position.set(
      this.target.x + 80 * Math.cos(el) * Math.sin(az),
      80 * Math.sin(el),
      this.target.z + 80 * Math.cos(el) * Math.cos(az),
    )
    cam.up.set(0, 1, 0)
    cam.lookAt(this.target)
    cam.updateMatrixWorld()
    const [x0, y0, x1, y1] = this.data.frame
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const x of [x0, x1])
      for (const y of [y0, y1])
        for (const h of [0, TOP]) {
          this.v.set(x, h, -y).applyMatrix4(cam.matrixWorldInverse)
          minX = Math.min(minX, this.v.x)
          maxX = Math.max(maxX, this.v.x)
          minY = Math.min(minY, this.v.y)
          maxY = Math.max(maxY, this.v.y)
        }
    const aspect = this.width / this.height
    let hw = ((maxX - minX) / 2) * 1.02
    let hh = ((maxY - minY) / 2) * 1.02
    if (hw / hh < aspect) hw = hh * aspect
    else hh = hw / aspect
    const mx = (minX + maxX) / 2
    const my = (minY + maxY) / 2
    cam.left = mx - hw
    cam.right = mx + hw
    cam.top = my + hh
    cam.bottom = my - hh
    cam.updateProjectionMatrix()
  }

  /** Draw a frame: perceptant `at`'s field of view (opening out from its eye when it is newly chosen), the marks of its
   *  remark on `measure` (null: none), the others receded. */
  frame(dt: number, at: number, measure: MeasureName | null, still = false): void {
    // the walls' poché in the paper's colours (the story's stage sets the same uniforms for its own light)
    pocheUniforms.uCap.value.copy(LIGHT.cap)
    pocheUniforms.uSide.value.copy(LIGHT.side)

    if (at !== this.shown) {
      this.shown = at
      this.reveal = still ? 1 : 0
    }
    this.reveal = Math.min(1, this.reveal + dt / REVEAL_S)
    const key = measure && at >= 0 ? `${at}:${measure}` : null
    if (key !== this.markKey) {
      this.markKey = key
      this.markK = still ? 1 : 0
    }
    this.markK = Math.min(1, this.markK + dt / MARK_S)
    const marking = key ? this.markSet(at, measure!) : null

    this.fovs.forEach((f, i) => {
      const on = i === at
      f.group.visible = on
      if (!on) return
      f.u.uReveal.value = smooth(this.reveal)
      // under a remark's marks the field steps back, so what the number counts reads over it
      f.u.uOpacity.value = 1 - 0.45 * (marking ? smooth(this.markK) : 0)
    })
    for (const [k, m] of this.marks) {
      const on = k === key
      m.group.visible = on
      if (!on) continue
      const a = smooth(this.markK)
      for (const f of m.fills) f.m.opacity = f.a * a
      m.u.value = 1.4 * a
    }

    const ease = still ? 1 : 1 - Math.exp(-dt * 6)
    this.figs.forEach((f, i) => {
      const target = at >= 0 && i !== at ? 1 : 0
      const k = this.recede[i] + (target - this.recede[i]) * ease
      const next = Math.abs(k - target) < 0.003 ? target : k
      const glow = i === at ? 1 : 0
      if (next !== this.recede[i] || f.glow !== glow) {
        this.recede[i] = next
        f.color.copy(COLOR.porcelain).lerp(this.faded, next * RECEDE)
        f.visorColor.copy(COLOR.visor).lerp(this.fadedVisor, next * RECEDE)
        f.glow = glow
        f.dirty = true
      }
    })
    this.crowd.tick(dt)
    this.crowd.sync()
    this.renderer.render(this.scene, this.camera)
  }

  /** Where each perceptant's "!" goes, over its head: px in the canvas's box. */
  pins(out: { x: number; y: number }[]): void {
    this.figs.forEach((f, i) => {
      f.rig.eyeWorld(this.v)
      this.v.y += PIN_ABOVE
      this.v.project(this.camera)
      out[i] ??= { x: 0, y: 0 }
      out[i].x = (this.v.x * 0.5 + 0.5) * this.width
      out[i].y = (-this.v.y * 0.5 + 0.5) * this.height
    })
  }

  /** a perceptant's marks for one measure, built the first time they are asked for */
  private markSet(at: number, measure: MeasureName): MarkSet | null {
    const key = `${at}:${measure}`
    const known = this.marks.get(key)
    if (known) return known
    const rm = this.data.perceptants[at]?.remarks.find((r) => r.measure === measure)
    if (!rm) return null
    const set = buildMarks(rm.marks, this.res)
    this.marks.set(key, set)
    this.scene.add(set.group)
    return set
  }

  dispose(): void {
    this.crowd.dispose()
    this.light.dispose()
    const free = (o: THREE.Object3D) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
        o.geometry.dispose()
        ;(o.material as THREE.Material).dispose()
      }
    }
    this.plan.group.traverse(free)
    for (const f of this.fovs) f.group.traverse(free)
    for (const m of this.marks.values()) m.group.traverse(free)
  }
}

/** A remark's marks: its areas filled a little stronger than the field, its lines and circles a few px wide, its points
 *  as dots, all in sight's deep shade and over the field, under the walls. */
function buildMarks(marks: Marks, res: THREE.Vector2): MarkSet {
  const group = new THREE.Group()
  const fills: MarkSet['fills'] = []
  const ink = new THREE.Color(PALETTE.signalDeep)
  const u = { value: 0 }
  const uniforms = {
    uOpacity: u,
    uReveal: { value: 1 },
    uEye: { value: new THREE.Vector2() },
    uMaxR: { value: 1e5 },
    uColor: { value: ink },
    uRes: { value: res },
  } as unknown as Record<string, THREE.IUniform>
  const fill = (geoms: THREE.BufferGeometry[], alpha: number, order: number) => {
    if (!geoms.length) return
    const m = new THREE.MeshBasicMaterial({ color: ink, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
    const mesh = new THREE.Mesh(mergeGeometries(geoms), m)
    mesh.renderOrder = order
    group.add(mesh)
    fills.push({ m, a: alpha })
  }
  const polys = (marks.polys ?? []).map((p) => {
    const g = new THREE.ShapeGeometry(shapeOf(p), 4)
    g.rotateX(-Math.PI / 2)
    g.translate(0, 0.04, 0)
    return g
  })
  fill(polys, 0.26, 6)
  const segs: [Pt, Pt][] = []
  for (const line of marks.lines ?? []) for (let i = 0; i < line.length - 1; i++) segs.push([line[i], line[i + 1]])
  // the areas' edges too, so a thin wedge still reads
  for (const p of marks.polys ?? []) for (const ring of p) for (let i = 0; i < ring.length; i++) segs.push([ring[i], ring[(i + 1) % ring.length]])
  if (segs.length) group.add(screenLines(segs, 0.045, MARK_W, null, uniforms))
  const rings: [Pt, Pt][] = []
  for (const [cx, cy, r] of marks.circles ?? []) {
    const n = 96
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const b = ((i + 1) / n) * Math.PI * 2
      rings.push([
        [cx + r * Math.cos(a), cy + r * Math.sin(a)],
        [cx + r * Math.cos(b), cy + r * Math.sin(b)],
      ])
    }
  }
  if (rings.length) group.add(screenLines(rings, 0.045, MARK_W * 0.7, [0.18, 0.12], uniforms))
  const dots = (marks.points ?? []).map(([x, y]) => {
    const g = new THREE.CircleGeometry(0.14, 24)
    g.rotateX(-Math.PI / 2)
    g.translate(x, 0.05, -y)
    return g
  })
  fill(dots, 1, 8)
  for (const o of group.children) o.renderOrder = Math.max(o.renderOrder, 6)
  group.visible = false
  return { group, fills, u }
}

import * as THREE from 'three'
import type { Clinic } from '../data'
import { PALETTE } from '../palette'
import { buildPlan, CUT, pocheUniforms, type PlanModel } from '../story/plan3d'
import { breath, prebuild, queued, warm, type Prebuilt } from '../three/build'
import { bodiesReady, Crowd, CROWD_DETAIL, type Figure } from '../three/crowd'
import { COLOR } from '../three/materials'
import { setDrawnAt, SightSet, sightShared, type SightShared } from '../three/sightlines'
import { studioLight } from '../three/studio'
import { pixelRatio, syncPixelRatio } from '../zoom'
import { SIGHT_VIEW, type Perceptants } from './perceptants'

/** The Perceive window's picture: the east of the clinic's Central Waiting as an axonometric drawing (an orthographic
 *  camera, the walls standing at the plan's cut), the perceptants in it as the story's porcelain mannequins, and each
 *  one's sightlines (three/sightlines.ts): thick lines from its face to what it takes in of the plan, a door, a bench,
 *  a wall, another's face, each ending in a marker (until 2026-12-08 the floor it sees, filled in as a cone). The one
 *  chosen draws its lines on, line by line; the others keep theirs faint and recede a little. Its own small scene,
 *  built from the story's builders, so the story's stage is left as it is. */

const D = Math.PI / 180
const rotOf = (planHeading: number) => planHeading + Math.PI / 2

/** m: how far over the eyes the picture's box reaches (the number over each head), and the margin round what it fits */
const OVER_EYES = 0.75
const FIT_MARGIN = 0.5
/** the most device px a CSS px it draws at, following the page's zoom up to this (../zoom.ts) */
const PERCEIVE_DPR = 1.75
/** m: a mark's height over the eyes (the number over each head) */
export const PIN_ABOVE = 0.42
/** the figures not chosen: how far they recede toward the paper */
const RECEDE = 0.55
/** the sightlines' strength: the one chosen, one pointed at, and everyone else's */
export const LINES_ON = 1
export const LINES_HOVER = 0.55
export const LINES_REST = 0.12
/** px: the sightlines' width, the chosen one's and the others' */
const WIDTH_ON = 4
const WIDTH_REST = 1.4
/** px the frame keeps from the picture's edges (and from the feed, where the feed lies over it) */
const MARGIN = 14

// the walls' poché as the story draws it on the paper: an ink cap, grey sides (three/materials.ts COLOR.wall)
const LIGHT = { cap: new THREE.Color(PALETTE.ink), side: COLOR.wall.clone() }

export class PerceiveScene {
  readonly renderer: THREE.WebGLRenderer
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 300)
  private readonly scene = new THREE.Scene()
  private readonly plan: PlanModel
  private readonly crowd: Crowd
  private readonly figs: Figure[]
  private readonly sets: SightSet[]
  private readonly shared: SightShared
  /** s each set has been drawing, and its strength now */
  private readonly drawT: number[]
  private readonly strength: number[]
  private readonly light: ReturnType<typeof studioLight>
  private readonly target = new THREE.Vector3()
  private readonly v = new THREE.Vector3()
  private readonly recede: number[]
  /** what the camera fits (world): each body from its feet to its number, and where each sightline lands */
  private readonly fitPts: THREE.Vector3[] = []
  private readonly faded = new THREE.Color('#f7f5f0')
  private readonly fadedVisor = new THREE.Color('#bdb9b0')
  private width = 1
  private height = 1
  /** px of the picture's right side the feed lies over (the frame is fitted beside it) */
  private cover = 0
  private shown = -1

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
    data: Perceptants,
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
    // the floor of a plan whose walls stand, as the story draws it (three/materials.ts COLOR.floorRaised)
    ;(this.plan.slab.material as THREE.MeshStandardMaterial).color.copy(COLOR.floorRaised)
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

    // each one's sightlines, from its eyes, in sight's deep ink on a paper halo
    this.shared = sightShared(new THREE.Color(PALETTE.signalDeep), new THREE.Color(PALETTE.paper))
    this.sets = data.perceptants.map((p) => {
      const set = new SightSet(
        p.sights.map((s) => ({ from: p.eye, to: s.at })),
        this.shared,
      )
      this.scene.add(set.group)
      return set
    })
    for (const p of data.perceptants) {
      this.fitPts.push(new THREE.Vector3(p.x, 0, -p.y), new THREE.Vector3(p.eye[0], p.eye[2] + OVER_EYES, -p.eye[1]))
      for (const s of p.sights) this.fitPts.push(new THREE.Vector3(s.at[0], s.at[2], -s.at[1]), new THREE.Vector3(s.at[0], 0, -s.at[1]))
    }
    this.drawT = this.sets.map((s) => setDrawnAt(s.count) + 1)
    this.strength = this.sets.map(() => LINES_REST)
    this.crowd.sync(true)
  }

  /** The picture's size in CSS px, and how much of its right side the feed lies over */
  resize(w: number, h: number, cover = 0): void {
    if (!w || !h) return
    this.width = w
    this.height = h
    this.cover = Math.max(0, Math.min(cover, w * 0.5))
    syncPixelRatio(this.renderer, PERCEIVE_DPR)
    this.renderer.setSize(w, h, false)
    this.shared.uRes.value.set(w, h)
    this.shared.uDpr.value = this.renderer.getPixelRatio()
    this.fit()
  }

  /** The camera over the people and what they see: looking from SIGHT_VIEW (perceptants.ts), every body from its feet
   *  to its number and every sightline's end (and the floor under it), with FIT_MARGIN m round them, inside the part of
   *  the picture the feed leaves free, with a margin of px; the drawing runs on under the feed. */
  private fit(): void {
    const cam = this.camera
    const az = SIGHT_VIEW.az * D
    const el = SIGHT_VIEW.el * D
    cam.position.set(
      this.target.x + 80 * Math.cos(el) * Math.sin(az),
      80 * Math.sin(el),
      this.target.z + 80 * Math.cos(el) * Math.cos(az),
    )
    cam.up.set(0, 1, 0)
    cam.lookAt(this.target)
    cam.updateMatrixWorld()
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const q of this.fitPts) {
      this.v.copy(q).applyMatrix4(cam.matrixWorldInverse)
      minX = Math.min(minX, this.v.x - FIT_MARGIN)
      maxX = Math.max(maxX, this.v.x + FIT_MARGIN)
      minY = Math.min(minY, this.v.y - FIT_MARGIN)
      maxY = Math.max(maxY, this.v.y + FIT_MARGIN)
    }
    // the free part: the picture less the feed and the margins (px)
    const freeW = Math.max(1, this.width - this.cover - 2 * MARGIN)
    const freeH = Math.max(1, this.height - 2 * MARGIN)
    // m a px, so the frame fits the free part both ways
    const k = Math.max((maxX - minX) / freeW, (maxY - minY) / freeH)
    const hw = (this.width / 2) * k
    const hh = (this.height / 2) * k
    // the frame's middle at the free part's middle
    const mx = (minX + maxX) / 2 + (this.cover / 2) * k
    const my = (minY + maxY) / 2
    cam.left = mx - hw
    cam.right = mx + hw
    cam.top = my + hh
    cam.bottom = my - hh
    cam.updateProjectionMatrix()
  }

  /** Draw a frame: perceptant `at`'s sightlines drawn on (from the face, line by line, when it is newly chosen), the one
   *  pointed at (`hover`, null: none) a little stronger, everyone else's faint, the others receded. `still`: no motion
   *  (drawn whole). */
  frame(dt: number, at: number, hover: number | null = null, still = false): void {
    // the walls' poché in the paper's colours (the story's stage sets the same uniforms for its own light)
    pocheUniforms.uCap.value.copy(LIGHT.cap)
    pocheUniforms.uSide.value.copy(LIGHT.side)

    if (at !== this.shown) {
      this.shown = at
      if (at >= 0) this.drawT[at] = still ? setDrawnAt(this.sets[at].count) + 1 : 0
    }
    const ease = still ? 1 : 1 - Math.exp(-dt * 6)
    this.sets.forEach((s, i) => {
      // the one chosen draws on; the others' are there already, faint (and the pulse runs on in all of them)
      this.drawT[i] += still ? 0 : dt
      if (i !== at && this.drawT[i] < setDrawnAt(s.count)) this.drawT[i] = setDrawnAt(s.count)
      const goal = i === at ? LINES_ON : i === hover ? LINES_HOVER : LINES_REST
      this.strength[i] += (goal - this.strength[i]) * ease
      s.set(this.drawT[i], this.strength[i])
      s.width = i === at ? WIDTH_ON : WIDTH_REST + (WIDTH_ON - WIDTH_REST) * (i === hover ? 0.5 : 0)
    })

    this.figs.forEach((f, i) => {
      const target = at >= 0 && i !== at && i !== hover ? 1 : 0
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

  /** Where each perceptant's number goes, over its head: px in the canvas's box. */
  pins(out: { x: number; y: number }[]): void {
    this.figs.forEach((f, i) => {
      f.rig.eyeWorld(this.v)
      this.v.y += PIN_ABOVE
      this.project(this.v, (out[i] ??= { x: 0, y: 0 }))
    })
  }

  /** Where the chosen one's sightlines land (px in the canvas's box), and 0..1 how far each has drawn: for a tag over
   *  each marker. */
  ends(at: number, out: { x: number; y: number; k: number }[]): number {
    const set = this.sets[at]
    if (!set) return 0
    set.ends.forEach((e, i) => {
      const o = (out[i] ??= { x: 0, y: 0, k: 0 })
      this.project(this.v.copy(e), o)
      o.k = Math.max(0, Math.min(1, (this.drawT[at] - setDrawnAt(i + 1)) / 0.3))
    })
    return set.count
  }

  private project(p: THREE.Vector3, o: { x: number; y: number }): void {
    p.project(this.camera)
    o.x = (p.x * 0.5 + 0.5) * this.width
    o.y = (-p.y * 0.5 + 0.5) * this.height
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
    for (const s of this.sets) s.dispose()
  }
}

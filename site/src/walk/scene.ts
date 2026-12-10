import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { GHOST_ALPHA } from '../compose/scene'
import type { Clinic } from '../data'
import { PALETTE } from '../palette'
import { VIEW } from '../perceive/perceptants'
import { buildPlan, CUT, pocheUniforms, type PlanModel } from '../story/plan3d'
import { breath, prebuild, queued, warm, type Prebuilt } from '../three/build'
import { bodiesReady, Crowd, CROWD_DETAIL, type Figure } from '../three/crowd'
import { COLOR } from '../three/materials'
import { studioLight } from '../three/studio'
import { pixelRatio, syncPixelRatio } from '../zoom'
import type { WalkData } from './data'
import { Gumball, token } from './gumball'
import {
  bareFigure,
  blankOverlay,
  eyeRect,
  figureHeading,
  overlayAt,
  poseFigure,
  PRINT_IN,
  PRINT_LAND,
  stillAt,
  Walker,
  type FigureState,
  type Overlay,
} from './motion'

/** The walk-through section's picture: Central Waiting as the Perceive window draws it (an axonometric: an
 *  orthographic camera from VIEW, the walls standing to the plan's cut, the furniture in place), the older person
 *  walking it without a cane, Rhino's Gumball at its feet with the faint figure it carries, its prints on the floor,
 *  the ghosts it leaves, and the view from its eyes at the first stop, opened over the drawing in the same canvas.
 *  Its own small scene, built from the story's builders.
 *
 *  - The gumball (gumball.ts) is drawn over everything, kept about GUM_PX on the screen as Rhino keeps it.
 *  - The prints are one mesh, each print's own times (drawn in, landed on) in its vertices, so a frame sets one uniform.
 *    A print is a fill only, faint when laid, stronger as its foot lands, settling after.
 *  - The ghosts are Compose's (GHOST_ALPHA), drawn here in the scene rather than laid on a plate: each body's depth is
 *    drawn first and its colour only where it is nearest, so a ghost is one faint surface, hidden by the walls in front
 *    of it as the live figure is. The live figure and the gumball's preview are drawn the same way, so each can fade.
 *  - The view from its eyes is a plain camera at its eyes (v1's viewer there, export_walk.py), the walls drawn to a
 *    room's height and in its own tones (walls, furniture and floor apart: the `--walk-eye-*` tokens), drawn into a
 *    target the size of its box in device px when it opens and again as it is turned (the look round), and laid into
 *    the canvas over a scrim of the paper with its corners rounded, grown from the figure; the frame, caption and the
 *    look round's hints lie over it in the page (WalkThrough.tsx).
 *  Colours from the `--walk-*` tokens (styles/tokens.css), read once as it is built. */

/** m: how high the picture's box reaches (the tags over the heads) */
const TOP = 2.3
/** the most device px a CSS px it draws at, following the page's zoom up to this (../zoom.ts) */
const WALK_DPR = 1.75
/** m: the walls' height in the view from the eyes (a room's, not the plan's cut) */
const ROOM_H = 2.7
/** deg: the view from the eyes, up and down, and the most it spans across (a plain camera: no field of view of v1's
 *  is drawn over it) */
const EYE_FOV = 56
const EYE_ACROSS = 80
/** how much the paper's scrim hides the drawing round the open view from the eyes */
const EYE_SCRIM = 0.72
/** m: the height on the figure the view from its eyes grows from */
const EYE_FROM_H = 1.1
/** px: an arrow of the gumball on the screen (Rhino keeps its gumball one size on the screen): a share of the
 *  picture's width, held between these px (so it is smaller on a phone), and these m */
const GUM_SHARE = 0.125
const GUM_PX: [number, number] = [72, 150]
const GUM_M: [number, number] = [0.45, 2.2]
/** m: the gumball over the floor */
const GUM_Y = 0.02
/** m: a print's sole, against the rig's own (its width a share of its length) */
const PRINT_W = 0.42
/** m: over the floor */
const PRINT_Y = 0.006
/** a print's strength: laid, landed on, and settled after */
const PRINT_A = [0.16, 0.62, 0.42]
/** m: the margin round the ways and the start in the picture, across (plan x) and up and down it (plan y) */
const TIGHT = [1.4, 0.8]

// the walls' poché as the story draws it on the paper: an ink cap, grey sides (three/materials.ts COLOR.wall)
const LIGHT = { cap: new THREE.Color(PALETTE.ink), side: COLOR.wall.clone() }

/** A crowd drawn so it can fade: each part's depth first, then its colour only where it is nearest (a faint body reads
 *  as one surface, not its parts through each other). Returns the setter of its strength. */
function fadeable(crowd: Crowd, shadows: boolean): (alpha: number) => void {
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false })
  const mats = new Map<THREE.Material, THREE.Material>()
  const meshes = crowd.group.children.filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh)
  for (const mesh of meshes) {
    if (mesh.name === 'glow' || mesh.name === 'visor') {
      mesh.visible = false
      continue
    }
    const own = mesh.material as THREE.Material
    // the body's material is the crowd's own; the props' are shared by every crowd, so they are copied
    let mat = mats.get(own)
    if (!mat) {
      mat = mesh.name ? own : own.clone()
      mat.transparent = true
      mats.set(own, mat)
    }
    mesh.material = mat
    if (!shadows) mesh.castShadow = false
    const pre = new THREE.InstancedMesh(mesh.geometry, depth, mesh.count)
    pre.instanceMatrix = mesh.instanceMatrix
    pre.frustumCulled = false
    pre.castShadow = false
    pre.receiveShadow = false
    crowd.group.add(pre)
  }
  let last = -1
  return (alpha: number) => {
    if (alpha === last) return
    last = alpha
    for (const m of mats.values()) m.opacity = alpha
    crowd.group.visible = alpha > 0.002
  }
}

/** The prints as one mesh: each a sole's fill, with its times in its vertices. */
function printsMesh(walker: Walker): { mesh: THREE.Mesh; u: { uTime: { value: number } } } {
  const { sole } = walker.rig
  const len = sole.toe - sole.heel
  const geoms: THREE.BufferGeometry[] = []
  const N = 28
  for (const p of walker.prints) {
    const along = [Math.sin(p.yaw), Math.cos(p.yaw)]
    const across = [Math.cos(p.yaw), -Math.sin(p.yaw)]
    // a sole: an egg, broader at the ball than at the heel
    const at = (k: number): [number, number] => {
      const a = (k / N) * Math.PI * 2
      const b = (len / 2) * Math.cos(a)
      const w = ((len * PRINT_W) / 2) * Math.sin(a) * (0.84 + 0.16 * Math.cos(a))
      return [p.x + along[0] * b + across[0] * w, p.z + along[1] * b + across[1] * w]
    }
    const pos: number[] = []
    // the fill: a fan from the middle
    for (let k = 0; k < N; k++) {
      const [x0, z0] = at(k)
      const [x1, z1] = at(k + 1)
      pos.push(p.x, PRINT_Y, p.z, x1, PRINT_Y, z1, x0, PRINT_Y, z0)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    const n = pos.length / 3
    g.setAttribute('aShow', new THREE.BufferAttribute(new Float32Array(n).fill(p.showAt), 1))
    g.setAttribute('aLand', new THREE.BufferAttribute(new Float32Array(n).fill(p.landAt), 1))
    geoms.push(g)
  }
  const u = { uTime: { value: 0 } }
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...u,
      uFill: { value: token('--walk-print', '#6f6a61') },
      uIn: { value: PRINT_IN },
      uLand: { value: PRINT_LAND },
      uA: { value: new THREE.Vector3(...PRINT_A) },
    },
    vertexShader: /* glsl */ `
      attribute float aShow;
      attribute float aLand;
      uniform float uTime;
      uniform float uIn;
      uniform float uLand;
      uniform vec3 uA;
      varying float vA;
      void main() {
        float drawn = smoothstep(aShow, aShow + uIn, uTime);
        float landed = smoothstep(aLand, aLand + uLand, uTime);
        float settled = smoothstep(aLand + uLand, aLand + uLand + 0.6, uTime);
        // faint as it is laid, strong as the foot lands on it, settling after
        vA = drawn * mix(mix(uA.x, uA.y, landed), uA.z, settled);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uFill;
      varying float vA;
      void main() {
        if (vA < 0.003) discard;
        gl_FragColor = vec4(uFill, vA);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(mergeGeometries(geoms), mat)
  for (const g of geoms) g.dispose()
  mesh.renderOrder = 2
  mesh.frustumCulled = false
  return { mesh, u }
}

/** A box on the canvas, CSS px from its top left */
interface Box {
  x: number
  y: number
  w: number
  h: number
}

export class WalkScene {
  readonly renderer: THREE.WebGLRenderer
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 300)
  readonly walker: Walker
  readonly overlay: Overlay
  /** the view from the eyes' box now, and open (CSS px in the canvas; the page lays its frame there) */
  readonly eyeBox: Box = { x: 0, y: 0, w: 0, h: 0 }
  readonly eyeRest: Box = { x: 0, y: 0, w: 0, h: 0 }
  private readonly scene = new THREE.Scene()
  private readonly plan: PlanModel
  private readonly live: Crowd
  private readonly fig: Figure
  private readonly liveAlpha: (a: number) => void
  private readonly ghosts: Crowd
  private readonly ghostFigs: Figure[]
  private readonly preview: Crowd
  private readonly previewFig: Figure
  private readonly previewAlpha: (a: number) => void
  private readonly gumball = new Gumball()
  private readonly prints: { mesh: THREE.Mesh; u: { uTime: { value: number } } }
  private readonly light: ReturnType<typeof studioLight>
  private readonly target = new THREE.Vector3()
  private readonly v = new THREE.Vector3()
  private readonly at = { x: 0, y: 0 }
  private readonly state: FigureState = { x: 0, z: 0, heading: 0, spec: {}, walking: false, phase: 0, alpha: 1 }
  /** m: an arrow of the gumball, as the screen is now */
  private gumSize = 0.8
  // the view from its eyes
  private readonly eyeCam = new THREE.PerspectiveCamera(EYE_FOV, 4 / 3, 0.05, 80)
  private readonly eyeBase = { yaw: 0, pitch: 0 }
  private readonly eyeTone: { wall: THREE.Color; furniture: THREE.Color; floor: THREE.Color; sky: THREE.Color }
  private readonly tone = { furniture: new THREE.Color(), floor: new THREE.Color(), sky: new THREE.Color() }
  private readonly flat = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1)
  private readonly insetScene = new THREE.Scene()
  private readonly insetMat: THREE.MeshBasicMaterial
  private readonly insetQuad: THREE.Mesh
  private readonly scrimMat: THREE.MeshBasicMaterial
  private readonly scrim: THREE.Mesh
  private readonly insetU = { uSize: { value: new THREE.Vector2(1, 1) }, uRadius: { value: 14 }, uFade: { value: 1 } }
  private rt: THREE.WebGLRenderTarget | null = null
  /** px: the view's corners */
  private radius = 14
  /** what the target was last drawn for: its size (device px) and the camera's turn; NaN to draw it again */
  private readonly drawn = { pw: 0, ph: 0, yaw: NaN, pitch: NaN }
  private width = 1
  private height = 1
  private ghostShown: boolean[] = []

  /** The scene built a step at a time, once the page's builds before it are done (three/build.ts). */
  static create(canvas: HTMLCanvasElement, clinic: Clinic, data: WalkData): Promise<WalkScene> {
    return queued(async () => {
      const prebuilt = await prebuild(canvas)
      await bodiesReady([CROWD_DETAIL])
      await breath()
      const scene = new WalkScene(canvas, clinic, data, prebuilt)
      await breath()
      await warm(scene.renderer, scene.scene, scene.camera)
      return scene
    }, canvas)
  }

  constructor(
    canvas: HTMLCanvasElement,
    clinic: Clinic,
    private readonly data: WalkData,
    prebuilt?: Prebuilt,
  ) {
    const r = prebuilt?.renderer ?? new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    r.setPixelRatio(pixelRatio(WALK_DPR))
    r.outputColorSpace = THREE.SRGBColorSpace
    r.toneMapping = THREE.NeutralToneMapping
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    this.renderer = r
    this.scene.background = new THREE.Color(PALETTE.paper)
    this.walker = new Walker(data)
    this.overlay = blankOverlay(data.stops.length)

    const [x0, y0, x1, y1] = data.frame
    this.target.set((x0 + x1) / 2, 0, -(y0 + y1) / 2)
    this.light = studioLight(this.scene, r, Math.hypot(x1 - x0, y1 - y0) * 0.62, prebuilt?.env)
    const key = this.light.key
    key.position.copy(this.target).addScaledVector(new THREE.Vector3(-0.45, 0.82, 0.36).normalize(), 40)
    key.target.position.copy(this.target)
    key.shadow.camera.far = 90
    key.shadow.camera.updateProjectionMatrix()
    this.light.rim.position.copy(this.target).add(new THREE.Vector3(30, 20, -30))

    // the clinic as the Perceive window draws it: the walls to the plan's cut, the front desk where it was, the
    // furniture in place, no tints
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

    // the prints, under the figures
    this.prints = printsMesh(this.walker)
    this.scene.add(this.prints.mesh)

    // the figure, and its ghosts (one at each stop, standing as it stood there), none with a cane
    this.live = new Crowd(1, { detail: CROWD_DETAIL })
    this.fig = bareFigure(this.live.add(data.body.type))
    this.liveAlpha = fadeable(this.live, true)
    this.scene.add(this.live.group)
    this.ghosts = new Crowd(data.stops.length, { detail: CROWD_DETAIL })
    this.ghostFigs = data.stops.map((s) => {
      const f = bareFigure(this.ghosts.add(data.body.type))
      f.pos.set(s.x, 0, -s.y)
      f.heading = figureHeading(s.h)
      f.appear = 0
      return f
    })
    this.ghostShown = data.stops.map(() => false)
    fadeable(this.ghosts, false)(GHOST_ALPHA)
    this.scene.add(this.ghosts.group)
    this.ghosts.sync(true)
    // the faint figure the gumball carries
    this.preview = new Crowd(1, { detail: CROWD_DETAIL })
    this.previewFig = bareFigure(this.preview.add(data.body.type))
    this.previewAlpha = fadeable(this.preview, false)
    this.previewAlpha(0)
    this.scene.add(this.preview.group)
    this.preview.sync(true)
    this.scene.add(this.gumball.group)
    this.place(0)
    this.live.sync(true)

    // the view from the eyes, laid over a scrim of the paper with its corners rounded
    this.scrimMat = new THREE.MeshBasicMaterial({
      color: token('--walk-eye-scrim', '#f3f1ec'),
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
    this.scrim = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.scrimMat)
    this.scrim.renderOrder = 0
    this.insetScene.add(this.scrim)
    this.insetMat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false })
    this.insetMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.insetU)
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec2 uSize;\nuniform float uRadius;\nuniform float uFade;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec2 q = abs((vMapUv - 0.5) * uSize) - (0.5 * uSize - uRadius);
          float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
          diffuseColor.a *= (1.0 - smoothstep(-0.75, 0.75, d)) * uFade;`,
        )
    }
    this.insetQuad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.insetMat)
    this.insetQuad.renderOrder = 1
    this.insetScene.add(this.insetQuad)
    this.eyeTone = {
      wall: token('--walk-eye-wall', '#9c978f'),
      furniture: token('--walk-eye-furniture', '#6f6a62'),
      floor: token('--walk-eye-floor', '#e2ded6'),
      sky: token('--walk-eye-sky', '#f2f0eb'),
    }
    // its camera at the first stop's eyes, v1's viewer there; turned from the way it looks (no roll: v1's head is
    // level across)
    const s0 = data.stops[0]
    this.eyeCam.position.set(s0.eye[0], s0.eye[2], -s0.eye[1])
    const f = this.v.set(s0.forward[0], s0.forward[2], -s0.forward[1]).normalize()
    this.eyeBase.yaw = Math.atan2(-f.x, -f.z)
    this.eyeBase.pitch = Math.asin(f.y)
    this.eyeCam.rotation.order = 'YXZ'
  }

  resize(w: number, h: number): void {
    if (!w || !h) return
    this.width = w
    this.height = h
    syncPixelRatio(this.renderer, WALK_DPR)
    this.renderer.setSize(w, h, false)
    this.fit()
    eyeRect(w, h, 1, this.at, this.eyeRest)
    this.drawn.yaw = NaN
  }

  /** px: the view from the eyes' corners, as the page draws its frame */
  setEyeRadius(r: number): void {
    this.radius = r
  }

  /** The part of the plan in the picture: round the ways and the start, a margin about them (the Perceive window's
   *  frame, data.frame, holds them with a room's width to spare, and the figure was lost in it). */
  private frameNow(): [number, number, number, number] {
    const xs: number[] = [this.data.start.x]
    const ys: number[] = [this.data.start.y]
    for (const s of this.data.stops)
      for (const [x, y] of s.route.line) {
        xs.push(x)
        ys.push(y)
      }
    // on a narrow window, less to the sides, so the figures are not lost in it
    const mx = this.width / this.height < 1.2 ? TIGHT[0] * 0.45 : TIGHT[0]
    return [Math.min(...xs) - mx, Math.min(...ys) - TIGHT[1], Math.max(...xs) + mx, Math.max(...ys) + TIGHT[1]]
  }

  /** The camera over the frame, from the Perceive window's VIEW, the frame's floor and everything on it up to TOP in
   *  the picture with a small margin; the gumball sized to GUM_PX on the screen. */
  private fit(): void {
    const cam = this.camera
    const [x0, y0, x1, y1] = this.frameNow()
    const target = this.v.set((x0 + x1) / 2, 0, -(y0 + y1) / 2)
    const az = (VIEW.az * Math.PI) / 180
    const el = (VIEW.el * Math.PI) / 180
    cam.position.set(target.x + 80 * Math.cos(el) * Math.sin(az), 80 * Math.sin(el), target.z + 80 * Math.cos(el) * Math.cos(az))
    cam.up.set(0, 1, 0)
    cam.lookAt(target)
    cam.updateMatrixWorld()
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
    const px = Math.min(GUM_PX[1], Math.max(GUM_PX[0], GUM_SHARE * this.width))
    this.gumSize = Math.min(GUM_M[1], Math.max(GUM_M[0], (px * (2 * hw)) / this.width))
  }

  /** The figure, its preview and the ghosts as they are `u` s into the loop. */
  private place(u: number): void {
    const st = this.walker.at(u, this.state)
    poseFigure(this.fig, st)
    this.liveAlpha(st.alpha)
  }

  /** Draw the loop at `t` s (or its still, for less motion); fills `overlay` for the page's marks. */
  frame(t: number, still = false): Overlay {
    pocheUniforms.uCap.value.copy(LIGHT.cap)
    pocheUniforms.uSide.value.copy(LIGHT.side)
    const tl = this.walker.tl
    const u = still ? stillAt(tl) : t - Math.floor(t / tl.period) * tl.period
    this.place(u)
    const o = overlayAt(this.data, tl, u, this.overlay)
    let changed = false
    o.ghosts.forEach((on, k) => {
      if (on === this.ghostShown[k]) return
      this.ghostShown[k] = on
      this.ghostFigs[k].appear = on ? 1 : 0
      this.ghostFigs[k].dirty = true
      changed = true
    })
    if (changed) this.ghosts.sync()
    this.live.sync()
    // the gumball, and the figure it carries
    const gum = o.gum
    this.gumball.set(gum.x, gum.y, GUM_Y, this.gumSize, gum.yaw, gum.rot, gum.a, gum.hot, gum.lit)
    const p = o.preview
    this.previewAlpha(p.a)
    if (p.a > 0.002) {
      const pf = this.previewFig
      const h = figureHeading(p.h)
      if (pf.pos.x !== p.x || pf.pos.z !== -p.y || pf.heading !== h) {
        pf.pos.set(p.x, 0, -p.y)
        pf.heading = h
        pf.dirty = true
        this.preview.sync()
      }
    }
    this.prints.u.uTime.value = u
    const r = this.renderer
    r.setRenderTarget(null)
    r.render(this.scene, this.camera)
    // the view from the eyes, grown from the figure at the first stop
    const s0 = this.data.stops[0]
    this.project(s0.x, s0.y, EYE_FROM_H, this.at)
    eyeRect(this.width, this.height, o.eye.open, this.at, this.eyeBox)
    if (o.eye.open > 0.001 && this.eyeRest.w > 0) this.drawEye(o)
    return o
  }

  /** The view from the eyes, drawn into its target (the open box's size in device px) when it opens and again as it
   *  is turned, laid into the canvas over the scrim at its box now. */
  private drawEye(o: Overlay): void {
    const r = this.renderer
    const dpr = r.getPixelRatio()
    const rest = this.eyeRest
    const pw = Math.max(1, Math.round(rest.w * dpr))
    const ph = Math.max(1, Math.round(rest.h * dpr))
    const { yaw, pitch } = o.eye
    const d = this.drawn
    if (d.pw !== pw || d.ph !== ph || d.yaw !== yaw || d.pitch !== pitch) {
      if (!this.rt || this.rt.width !== pw || this.rt.height !== ph) {
        this.rt?.dispose()
        this.rt = new THREE.WebGLRenderTarget(pw, ph, { samples: 4, type: THREE.HalfFloatType })
        this.insetMat.map = this.rt.texture
        this.insetMat.needsUpdate = true
      }
      const aspect = rest.w / rest.h
      const cam = this.eyeCam
      cam.aspect = aspect
      // up and down EYE_FOV, but no wider across than EYE_ACROSS
      const across = Math.tan((EYE_ACROSS * Math.PI) / 360) / aspect
      cam.fov = Math.min(EYE_FOV, (Math.atan(across) * 360) / Math.PI)
      cam.updateProjectionMatrix()
      cam.rotation.set(this.eyeBase.pitch + (pitch * Math.PI) / 180, this.eyeBase.yaw + (yaw * Math.PI) / 180, 0)
      cam.updateMatrixWorld()
      // the room's walls in its own tones, no figure in front of its own eyes, no gumball
      this.plan.setWallHeight(ROOM_H)
      this.plan.removedWall.scale.y = ROOM_H
      pocheUniforms.uCap.value.copy(this.eyeTone.wall)
      pocheUniforms.uSide.value.copy(this.eyeTone.wall)
      const furn = this.plan.furniture.material as THREE.MeshStandardMaterial
      const slab = this.plan.slab.material as THREE.MeshStandardMaterial
      const bg = this.scene.background as THREE.Color
      this.tone.furniture.copy(furn.color)
      this.tone.floor.copy(slab.color)
      this.tone.sky.copy(bg)
      furn.color.copy(this.eyeTone.furniture)
      slab.color.copy(this.eyeTone.floor)
      bg.copy(this.eyeTone.sky)
      const shown = [this.live.group.visible, this.preview.group.visible, this.gumball.group.visible]
      this.live.group.visible = false
      this.preview.group.visible = false
      this.gumball.group.visible = false
      r.setRenderTarget(this.rt)
      r.render(this.scene, cam)
      r.setRenderTarget(null)
      ;[this.live.group.visible, this.preview.group.visible, this.gumball.group.visible] = shown
      furn.color.copy(this.tone.furniture)
      slab.color.copy(this.tone.floor)
      bg.copy(this.tone.sky)
      pocheUniforms.uCap.value.copy(LIGHT.cap)
      pocheUniforms.uSide.value.copy(LIGHT.side)
      this.plan.setWallHeight(CUT)
      this.plan.removedWall.scale.y = CUT
      d.pw = pw
      d.ph = ph
      d.yaw = yaw
      d.pitch = pitch
    }
    // laid into the canvas: the flat camera in CSS px, y up from the canvas's foot
    const { x, y, w, h } = this.eyeBox
    this.flat.left = 0
    this.flat.right = this.width
    this.flat.top = this.height
    this.flat.bottom = 0
    this.flat.updateProjectionMatrix()
    this.scrim.scale.set(this.width, this.height, 1)
    this.scrim.position.set(this.width / 2, this.height / 2, 0)
    this.scrimMat.opacity = EYE_SCRIM * o.eye.open
    this.insetQuad.scale.set(w, h, 1)
    this.insetQuad.position.set(x + w / 2, this.height - (y + h / 2), 0)
    this.insetU.uSize.value.set(w, h)
    this.insetU.uRadius.value = this.radius * (w / rest.w)
    this.insetU.uFade.value = Math.min(1, o.eye.open * 2.5)
    const auto = r.autoClear
    r.autoClear = false
    r.render(this.insetScene, this.flat)
    r.autoClear = auto
  }

  /** Where the drawn cursor's tip is on the canvas (CSS px from its top left), into `out`. */
  cursorAt(o: Overlay, out: { x: number; y: number }): { x: number; y: number } {
    const c = o.cursor
    if (c.eye) {
      const b = this.eyeBox
      out.x = b.x + b.w * (0.5 + c.x)
      out.y = b.y + b.h * (0.5 + c.y)
      return out
    }
    return this.project(o.gum.x + c.x * this.gumSize, o.gum.y + c.y * this.gumSize, GUM_Y, out)
  }

  /** A point of the plan (x, y, `h` m up) on the canvas, CSS px from its top left, into `out`. */
  project(x: number, y: number, h: number, out: { x: number; y: number }): { x: number; y: number } {
    this.v.set(x, h, -y).project(this.camera)
    out.x = (this.v.x * 0.5 + 0.5) * this.width
    out.y = (-this.v.y * 0.5 + 0.5) * this.height
    return out
  }

  dispose(): void {
    this.live.dispose()
    this.ghosts.dispose()
    this.preview.dispose()
    this.gumball.dispose()
    this.light.dispose()
    this.rt?.dispose()
    this.insetMat.dispose()
    this.insetQuad.geometry.dispose()
    this.scrimMat.dispose()
    this.scrim.geometry.dispose()
    this.prints.mesh.geometry.dispose()
    ;(this.prints.mesh.material as THREE.Material).dispose()
    const free = (o: THREE.Object3D) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
        o.geometry.dispose()
        ;(o.material as THREE.Material).dispose()
      }
    }
    this.plan.group.traverse(free)
  }
}

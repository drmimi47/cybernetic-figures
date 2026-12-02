import * as THREE from 'three'
import type { BodyType } from '../three/body'
import { COLOR } from '../three/materials'
import type { PoseName } from '../three/poses'
import { backgroundFor, type Engine, type View } from './engine'
import { kit, type Kit, type LookId } from './looks'
import { Mannequin } from './mannequin'

/** One look's scene for the page's settings: lights for the look, a floor, the figures and an orbiting camera. */

export type PoseKey = 'stand' | 'walk' | 'talk' | 'phone' | 'sit' | 'reach'

export interface Settings {
  pose: PoseKey
  bodies: 'one' | 'five'
  /** the whole body, waist up, or the story's plan camera */
  view: 'close' | 'detail' | 'plan'
  sight: boolean
  night: boolean
}

export const PAPER = '#f3f1ec'
export const NIGHT = '#0e0f12'

/** the pointer on the page (client px), and when it last moved (s) */
export const pointer = { x: 0, y: 0, at: -10 }
window.addEventListener(
  'pointermove',
  (e) => {
    pointer.x = e.clientX
    pointer.y = e.clientY
    pointer.at = performance.now() / 1000
  },
  { passive: true },
)

interface Placed {
  type: BodyType
  x: number
  z: number
  heading: number
  /** a fixed pose (the plan's vignette), else the page's */
  pose?: PoseName
}

// the closing group of the site (sections/Closing.tsx), in a row
const ROW: Placed[] = [
  { type: 'elderly', x: -2.3, z: 0, heading: 0.22 },
  { type: 'child', x: -1.2, z: 0, heading: 0.1 },
  { type: 'adult', x: -0.15, z: 0, heading: -0.05 },
  { type: 'wheelchair', x: 1.05, z: 0, heading: -0.18 },
  { type: 'teen', x: 2.25, z: 0, heading: -0.3 },
]

// a lobby corner seen as the story sees it, the adult taking the page's pose
const VIGNETTE: Placed[] = [
  { type: 'adult', x: 0.3, z: 0.2, heading: -0.5 },
  { type: 'elderly', x: -1.7, z: 1.0, heading: 0.7, pose: 'cane' },
  { type: 'child', x: -0.9, z: -0.6, heading: 1.1, pose: 'play' },
  { type: 'teen', x: 1.9, z: 1.1, heading: -2.3, pose: 'phone' },
  { type: 'wheelchair', x: 1.5, z: -1.0, heading: 2.6 },
]

function poseFor(type: BodyType, p: PoseKey): PoseName {
  if (type === 'wheelchair') return 'wheel'
  if (type === 'elderly' && p === 'stand') return 'cane'
  // the site's rule: children never hold a phone or a chart
  if (type === 'child' && p === 'phone') return 'talk'
  return p
}

export function lights(scene: THREE.Scene, k: Kit, env: THREE.Texture, at: THREE.Vector3, extent: number) {
  const key = new THREE.DirectionalLight(0xffffff, 1)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  const c = key.shadow.camera
  c.left = c.bottom = -extent
  c.right = c.top = extent
  c.near = 0.5
  c.far = 60
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.02
  key.target.position.copy(at)
  scene.add(key, key.target)
  if (k.light === 'site') {
    // three/studio.ts, as the site lights its figures
    scene.environment = env
    scene.environmentIntensity = 0.42
    scene.add(new THREE.HemisphereLight(0xffffff, COLOR.paperDeep, 0.55))
    key.color.set(0xfff4e8)
    key.intensity = 2.7
    key.position.set(at.x - 6, 12, at.z + 7)
    const rim = new THREE.DirectionalLight(0xdfe6ff, 0.6)
    rim.position.set(at.x + 8, 6, at.z - 9)
    scene.add(rim)
  } else if (k.light === 'soft') {
    // environment-led: the room's light wraps the body, a key from high left for form, AO for contact
    scene.environment = env
    scene.environmentIntensity = 0.5
    scene.add(new THREE.HemisphereLight(0xffffff, COLOR.paperDeep, 0.2))
    key.color.set(0xfff3e6)
    key.intensity = 2.3
    key.position.set(at.x - 5, 9, at.z + 5)
    const rim = new THREE.DirectionalLight(0xe4e9ff, 0.7)
    rim.position.set(at.x + 7, 5, at.z - 8)
    scene.add(rim)
  } else {
    // flat: sky light, and one key for the drawn looks' tone step
    scene.add(new THREE.HemisphereLight(0xffffff, new THREE.Color('#e6e1d7'), 0.85))
    key.intensity = 2.3
    key.position.set(at.x - 4, 9, at.z + 8)
  }
}

/** A wall cut by the plan: ink on its cut top, white on its sides (as the story's poché). */
function wall(x0: number, z0: number, x1: number, z1: number, h: number, cap: THREE.Material, side: THREE.Material) {
  const len = Math.hypot(x1 - x0, z1 - z0)
  const g = new THREE.BoxGeometry(len + 0.2, h, 0.2)
  const m = new THREE.Mesh(g, [side, side, cap, side, side, side])
  m.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2)
  m.rotation.y = -Math.atan2(z1 - z0, x1 - x0)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

export class Stage {
  readonly view: View
  look: LookId
  s: Settings
  private engine: Engine
  private figs: Mannequin[] = []
  private placed: Placed[] = []
  private camera = new THREE.PerspectiveCamera(22, 1, 0.1, 100)
  private target = new THREE.Vector3()
  private orbit = { az: 0, el: 0, dist: 5 }
  /** the reader's drag, added to the orbit */
  private drag = { az: 0, el: 0 }
  private looks: { yaw: number; pitch: number; glow: number }[] = []
  /** look at the pointer (the strip) instead of looking about */
  follow: boolean
  private bounds = { x0: 0, x1: 0, tall: 1.7, eye: 1.6 }
  private floor: THREE.Mesh | null = null

  constructor(engine: Engine, canvas: HTMLCanvasElement, look: LookId, s: Settings, opts: { follow?: boolean; drag?: boolean } = {}) {
    this.engine = engine
    this.look = look
    this.s = { ...s }
    this.follow = opts.follow ?? false
    this.view = engine.add(canvas, new THREE.Scene(), this.camera, {
      update: (dt, t) => this.update(dt, t),
      resize: (w, h) => this.frame(w, h),
      // the floor takes no occlusion: seen at a grazing angle it haloes behind the legs; its shadow grounds them
      beforeAO: () => this.floor && (this.floor.visible = false),
      afterAO: () => this.floor && (this.floor.visible = true),
    })
    this.build()
    if (opts.drag) this.dragOn(canvas)
  }

  set(look: LookId, s: Settings) {
    const same = look === this.look && JSON.stringify(s) === JSON.stringify(this.s)
    if (same) return
    const rebuild = look !== this.look || s.bodies !== this.s.bodies || s.view !== this.s.view || s.night !== this.s.night
    const poseChanged = s.pose !== this.s.pose
    this.look = look
    this.s = { ...s }
    if (rebuild) this.build()
    else if (poseChanged) this.pose(0.5)
    this.view.dirty = true
  }

  private build() {
    const plan = this.s.view === 'plan'
    // the plan view is the story's scale: the figures at the detail a crowd would use
    const k = kit(this.look, this.s.night, plan)
    const scene = new THREE.Scene()
    scene.background = backgroundFor(this.s.night ? NIGHT : PAPER)
    this.placed = this.s.bodies === 'one' ? [{ type: 'adult', x: 0, z: 0, heading: plan ? -0.5 : 0 }] : plan ? VIGNETTE : ROW
    const at = new THREE.Vector3()
    lights(scene, k, this.engine.env, at, this.s.bodies === 'one' ? 2.6 : 4.5)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: k.shadow.opacity, color: k.shadow.color }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    scene.add(floor)
    this.floor = floor
    if (plan) {
      const ink = new THREE.MeshBasicMaterial({ color: this.s.night ? '#efede7' : COLOR.ink })
      const side = new THREE.MeshStandardMaterial({ color: this.s.night ? '#26272c' : '#fbfaf7', roughness: 0.9 })
      const h = 1.05
      const back = this.s.bodies === 'one' ? -1.3 : -2.0
      const left = this.s.bodies === 'one' ? -1.6 : -3.0
      scene.add(wall(left, back, -left, back, h, ink, side))
      scene.add(wall(left, back, left, 1.4, h, ink, side))
    }
    for (const f of this.figs) f.dispose()
    this.figs = this.placed.map((p) => {
      const m = new Mannequin(k, p.type)
      m.fig.pos.set(p.x, 0, p.z)
      m.fig.heading = p.heading
      scene.add(m.group)
      return m
    })
    this.looks = this.figs.map(() => ({ yaw: 0, pitch: 0, glow: 0 }))
    this.pose(0)
    for (const m of this.figs) m.update()
    const tall = Math.max(...this.figs.map((m) => m.fig.body.stature))
    const xs = this.placed.map((p) => p.x)
    this.bounds = {
      x0: Math.min(...xs),
      x1: Math.max(...xs),
      tall,
      eye: this.figs.reduce((a, m) => a + m.fig.body.eye, 0) / this.figs.length,
    }
    this.camera = new THREE.PerspectiveCamera(plan ? 30 : 22, this.view.cssW / Math.max(1, this.view.cssH) || 1, 0.1, 100)
    this.view.set(scene, this.camera, k.ao)
    if (this.view.cssW) this.frame(this.view.cssW, this.view.cssH)
  }

  private pose(dur: number) {
    this.figs.forEach((m, i) => {
      const p = this.placed[i]
      const name = p.pose ?? poseFor(p.type, this.s.pose)
      m.fig.setPose(name, dur)
      m.seated = name === 'sit'
      if (name === 'walk') m.fig.phase = i * 0.37
    })
  }

  /** Frame the figures for a w x h view. */
  private frame(w: number, h: number) {
    const cam = this.camera
    cam.aspect = w / h
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    const { x0, x1, tall, eye } = this.bounds
    const cx = (x0 + x1) / 2
    if (this.s.view === 'plan') {
      // as the story's camera: steep, a little from the right
      const span = this.s.bodies === 'one' ? 3.0 : 6.6
      this.target.set(this.s.bodies === 'one' ? 0 : -0.1, 0.4, this.s.bodies === 'one' ? -0.1 : 0)
      this.orbit = { az: THREE.MathUtils.degToRad(-22), el: THREE.MathUtils.degToRad(54), dist: Math.max(span / (2 * tan), span / (2 * tan * cam.aspect)) * 1.05 }
    } else if (this.s.view === 'detail') {
      // waist up, where the facets, the joints and the hands show
      const span = tall * 0.66
      const dist = Math.max(span / 2 / tan, ((x1 - x0) / 2 + 0.42) / (tan * cam.aspect))
      this.target.set(cx, tall * 0.7, 0)
      this.orbit = { az: THREE.MathUtils.degToRad(this.s.bodies === 'one' ? 32 : 8), el: THREE.MathUtils.degToRad(4), dist }
    } else {
      // the whole row and its tallest body in frame, a little from below the eyes (components/LookingGroup.tsx)
      const dist = Math.max((tall * 0.58) / tan, ((x1 - x0) / 2 + tall * 0.36) / (tan * cam.aspect))
      this.target.set(cx, tall * 0.5, 0)
      const lift = eye * 0.78 - tall * 0.5
      this.orbit = { az: THREE.MathUtils.degToRad(this.s.bodies === 'one' ? 24 : 6), el: Math.asin(THREE.MathUtils.clamp(lift / dist, -0.5, 0.5)), dist }
    }
    this.place()
    cam.updateProjectionMatrix()
    // the contour look's level lines: 30 mm, doubled until they are at least 6 px apart on screen
    const ppm = h / (2 * this.orbit.dist * tan)
    let step = 0.03
    while (step * ppm < 6 && step < 0.5) step *= 2
    for (const m of this.figs) if (m.mats.step) m.mats.step.value = step
  }

  private place() {
    const { az, el, dist } = this.orbit
    const a = az + this.drag.az
    const e = THREE.MathUtils.clamp(el + this.drag.el, -0.1, 1.45)
    this.camera.position.set(this.target.x + Math.sin(a) * Math.cos(e) * dist, this.target.y + Math.sin(e) * dist, this.target.z + Math.cos(a) * Math.cos(e) * dist)
    this.camera.lookAt(this.target)
  }

  private dragOn(el: HTMLCanvasElement) {
    let down: { x: number; y: number; az: number; el: number } | null = null
    el.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY, az: this.drag.az, el: this.drag.el }
      el.setPointerCapture(e.pointerId)
      el.classList.add('is-drag')
    })
    el.addEventListener('pointermove', (e) => {
      if (!down) return
      this.drag.az = down.az - ((e.clientX - down.x) / el.clientWidth) * Math.PI * 1.4
      this.drag.el = down.el + ((e.clientY - down.y) / el.clientHeight) * 1.2
      this.view.dirty = true
    })
    const up = () => {
      down = null
      el.classList.remove('is-drag')
    }
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('dblclick', () => {
      this.drag.az = this.drag.el = 0
      this.view.dirty = true
    })
  }

  private ray = new THREE.Raycaster()
  private plane = new THREE.Plane()
  private hit = new THREE.Vector3()
  private v = new THREE.Vector3()
  private local = new THREE.Vector3()
  private ndc = new THREE.Vector2()

  update(dt: number, t: number): boolean {
    const reduced = this.engine.reduced
    const k = 1 - Math.exp(-Math.max(dt, 1 / 60) * 6)
    // the pointer, in this view's coordinates
    const rect = this.view.canvas.getBoundingClientRect()
    const active = this.follow && !reduced && t - pointer.at < 2.5
    let hit = false
    if (active) {
      this.ndc.set(((pointer.x - rect.left) / rect.width) * 2 - 1, -(((pointer.y - rect.top) / rect.height) * 2 - 1))
      this.ray.setFromCamera(this.ndc, this.camera)
      this.plane.setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(this.v).negate(), this.v.set(this.target.x, this.bounds.eye, 0.6))
      hit = this.ray.ray.intersectPlane(this.plane, this.hit) !== null
    }
    const over = this.follow && pointer.x >= rect.left && pointer.x < rect.right && pointer.y >= rect.top && pointer.y < rect.bottom
    this.figs.forEach((m, i) => {
      const f = m.fig
      const l = this.looks[i]
      let ty = 0
      let tp = 0
      if (hit) {
        this.v.set(f.pos.x, f.body.eye, f.pos.z)
        this.local.copy(this.hit).sub(this.v).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -f.heading)
        ty = Math.atan2(this.local.x, Math.max(0.05, this.local.z))
        tp = -Math.atan2(this.local.y, Math.hypot(this.local.x, this.local.z))
      } else if (!reduced && f.poseName !== 'walk') {
        const o = i * 1.7 + (this.look.length % 5)
        ty = Math.sin(t * 0.31 + o) * 0.5 + Math.sin(t * 0.83 + o * 0.6) * 0.1
        tp = Math.sin(t * 0.23 + 1 + o) * 0.1
      }
      ty = THREE.MathUtils.clamp(ty, -1.15, 1.15)
      tp = THREE.MathUtils.clamp(tp, -0.45, 0.55)
      if (reduced) {
        l.yaw = ty
        l.pitch = tp
      } else {
        l.yaw += (ty - l.yaw) * k
        l.pitch += (tp - l.pitch) * k
      }
      f.look.yaw = l.yaw
      f.look.pitch = l.pitch
      const glow = this.s.sight || over ? 1 : 0
      l.glow += (glow - l.glow) * (reduced ? 1 : 1 - Math.exp(-Math.max(dt, 1 / 60) * 5))
      f.glow = l.glow < 0.003 ? 0 : l.glow
      f.tick(dt)
      m.update()
      if (m.mats.eye) m.mats.eye.value = m.eyeY()
    })
    // a slow sway of the camera, so the light moves over the forms
    if (!reduced && this.s.view !== 'plan') this.orbit.az += Math.sin(t * 0.21) * dt * 0.05
    this.place()
    return !reduced || this.view.dirty
  }
}

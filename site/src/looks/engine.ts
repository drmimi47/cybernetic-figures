import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { OUTLINE_RES } from './looks'

/** One WebGL renderer for every view on the page: each view renders through its own composer (a scene pass,
 *  ambient occlusion when its look takes it, tone mapping) into the shared canvas, then copies its frame into its
 *  own 2D canvas. One context compiles each shader once, and the page never meets the browser's context limit. */

export interface ViewHooks {
  /** advance the scene; return false when nothing moved (the view then skips its render) */
  update(dt: number, t: number): boolean
  resize(w: number, h: number): void
  /** around the ambient occlusion pass: hide what should cast none (ghosts), and show it again */
  beforeAO?(): void
  afterAO?(): void
}

/** a pass that only runs a function */
class Hook extends Pass {
  private fn: () => void
  constructor(fn: () => void) {
    super()
    this.fn = fn
    this.needsSwap = false
  }
  render() {
    this.fn()
  }
}

export class View {
  readonly canvas: HTMLCanvasElement
  readonly ctx: CanvasRenderingContext2D
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  hooks: ViewHooks
  visible = false
  /** render on the next frame even if nothing moved */
  dirty = true
  w = 0
  h = 0
  cssW = 0
  cssH = 0
  composer: EffectComposer | null = null
  gtao: GTAOPass | null = null
  private render: RenderPass | null = null
  ao = false
  private engine: Engine

  constructor(engine: Engine, canvas: HTMLCanvasElement, scene: THREE.Scene, camera: THREE.PerspectiveCamera, hooks: ViewHooks) {
    this.engine = engine
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.scene = scene
    this.camera = camera
    this.hooks = hooks
  }

  /** Swap in a new scene and camera, with or without ambient occlusion. */
  set(scene: THREE.Scene, camera: THREE.PerspectiveCamera, ao: boolean) {
    this.scene = scene
    this.camera = camera
    this.ao = ao
    if (this.render) {
      this.render.scene = scene
      this.render.camera = camera
    }
    if (this.gtao) {
      this.gtao.scene = scene
      this.gtao.camera = camera
      this.gtao.enabled = ao
    }
    this.dirty = true
  }

  ensure() {
    const r = this.engine.renderer
    if (!this.composer) {
      const target = new THREE.WebGLRenderTarget(Math.max(1, this.w), Math.max(1, this.h), { type: THREE.HalfFloatType, samples: 4 })
      this.composer = new EffectComposer(r, target)
      this.composer.setPixelRatio(1)
      this.render = new RenderPass(this.scene, this.camera)
      this.composer.addPass(this.render)
      this.gtao = new GTAOPass(this.scene, this.camera, Math.max(1, this.w), Math.max(1, this.h))
      this.gtao.updateGtaoMaterial({ radius: 0.3, distanceExponent: 1.4, thickness: 1.2, scale: 1.9, samples: 16, distanceFallOff: 1 })
      this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 })
      this.gtao.blendIntensity = 1
      this.gtao.enabled = this.ao
      this.composer.addPass(new Hook(() => this.ao && this.hooks.beforeAO?.()))
      this.composer.addPass(this.gtao)
      this.composer.addPass(new Hook(() => this.ao && this.hooks.afterAO?.()))
      this.composer.addPass(new OutputPass())
      this.composer.setSize(Math.max(1, this.w), Math.max(1, this.h))
    }
  }

  measure(): boolean {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const cssW = this.canvas.clientWidth
    const cssH = this.canvas.clientHeight
    const w = Math.round(cssW * dpr)
    const h = Math.round(cssH * dpr)
    if (!w || !h) return false
    if (w !== this.w || h !== this.h) {
      this.w = w
      this.h = h
      this.cssW = cssW
      this.cssH = cssH
      this.canvas.width = w
      this.canvas.height = h
      this.composer?.setSize(w, h)
      this.hooks.resize(cssW, cssH)
      this.dirty = true
    }
    return true
  }

  draw() {
    const e = this.engine
    this.ensure()
    e.fit(this.w, this.h)
    const r = e.renderer
    OUTLINE_RES.value.set(this.cssW, this.cssH)
    r.setViewport(0, 0, this.w, this.h)
    this.composer!.render()
    this.ctx.drawImage(r.domElement, 0, e.h - this.h, this.w, this.h, 0, 0, this.w, this.h)
    this.dirty = false
  }
}

export class Engine {
  readonly renderer: THREE.WebGLRenderer
  readonly env: THREE.Texture
  readonly views = new Set<View>()
  w = 0
  h = 0
  readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  private io: IntersectionObserver
  private raf = 0
  private last = performance.now()

  constructor() {
    const canvas = document.createElement('canvas')
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(1)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.shadowMap.enabled = true
    // r186 folds PCFSoftShadowMap into PCFShadowMap (soft by default)
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()
    this.io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          for (const v of this.views) if (v.canvas === en.target) v.visible = en.isIntersecting
        }
      },
      { rootMargin: '120px' },
    )
    const ro = new ResizeObserver(() => {
      for (const v of this.views) v.measure()
    })
    this.ro = ro
    document.addEventListener('visibilitychange', () => (document.hidden ? this.stop() : this.start()))
  }
  private ro: ResizeObserver

  /** grow the shared canvas to hold a w x h frame */
  fit(w: number, h: number) {
    if (w <= this.w && h <= this.h) return
    this.w = Math.max(this.w, w)
    this.h = Math.max(this.h, h)
    this.renderer.setSize(this.w, this.h, false)
  }

  add(canvas: HTMLCanvasElement, scene: THREE.Scene, camera: THREE.PerspectiveCamera, hooks: ViewHooks, ao = false): View {
    const v = new View(this, canvas, scene, camera, hooks)
    v.ao = ao
    this.views.add(v)
    this.io.observe(canvas)
    this.ro.observe(canvas)
    v.measure()
    return v
  }

  start() {
    if (this.raf) return
    this.last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - this.last) / 1000)
      this.last = now
      const t = now / 1000
      for (const v of this.views) {
        if (!v.visible) continue
        if (!v.measure()) continue
        const moved = v.hooks.update(this.reduced ? 0 : dt, t)
        if (moved || v.dirty) v.draw()
      }
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  stop() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }
}

// ---- backgrounds that survive tone mapping ---------------------------------------------------------------------

/** The colour to clear to so that, once tone mapped, the background is exactly `css` (the page's paper or night):
 *  three's Khronos PBR Neutral tone map, inverted. The map subtracts one offset from every channel (quadratic in the
 *  darkest channel below 0.08, else 0.04), then above a peak of 0.76 compresses the peak and desaturates toward it. */
export function backgroundFor(css: string): THREE.Color {
  const target = new THREE.Color(css)
  const t = [target.r, target.g, target.b]
  const start = 0.8 - 0.04
  const desat = 0.15
  const d = 1 - start
  const np = Math.max(...t)
  let c: number[]
  if (np >= start) {
    // undo the desaturation and the compression; the peak channel is the compressed peak itself
    const peak = start - d + (d * d) / (1 - np)
    const g = 1 - 1 / (desat * (peak - np) + 1)
    c = t.map((v) => (((v - np * g) / (1 - g)) * peak) / np + 0.04)
  } else {
    const lo = Math.min(...t)
    // the darkest channel came out as 6.25 m^2 from m, when m < 0.08
    const m = Math.sqrt(lo / 6.25)
    const off = m < 0.08 ? m - 6.25 * m * m : 0.04
    c = t.map((v) => v + off)
  }
  return new THREE.Color(c[0], c[1], c[2])
}

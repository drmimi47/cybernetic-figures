import * as THREE from 'three'
import { prebuild, queued, type Environment } from '../three/build'
import { bodiesReady, CROWD_DETAIL } from '../three/crowd'

/** The demo window's one WebGL context: a renderer on a canvas of its own, never on the page, that draws the plan's
 *  mannequins and the Pose tab's figure into a corner of itself, each copied at once into the 2D canvas that shows it
 *  (the plan's, the Pose tab's). So the window holds one context however many views it draws, and the page's count
 *  of them stays low. The canvas only grows (a view smaller than it draws into its lower-left corner). Made once, the
 *  first time a view asks, after the page's builds before it (three/build.ts `queued`). */

export class DemoGL {
  readonly renderer: THREE.WebGLRenderer
  readonly env: Environment
  private w = 1
  private h = 1

  /** made by `demoGL` */
  constructor(renderer: THREE.WebGLRenderer, env: Environment) {
    this.renderer = renderer
    this.env = env
    renderer.setPixelRatio(1)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.setClearColor(0x000000, 0)
    renderer.autoClear = false
  }

  /** Draw `layers` (scenes, in order, each over the last; `clearDepth` between) through `camera` at `w` x `h` device
   *  px, and copy the picture into `ctx` at (`dx`, `dy`) `dw` x `dh` (its own units), at `alpha`. */
  draw(
    layers: THREE.Scene[],
    camera: THREE.Camera,
    w: number,
    h: number,
    ctx: CanvasRenderingContext2D,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    alpha = 1,
  ): void {
    w = Math.max(1, Math.round(w))
    h = Math.max(1, Math.round(h))
    const r = this.renderer
    if (w > this.w || h > this.h) {
      this.w = Math.max(this.w, w)
      this.h = Math.max(this.h, h)
      r.setSize(this.w, this.h, false)
    }
    r.setScissorTest(true)
    r.setViewport(0, 0, w, h)
    r.setScissor(0, 0, w, h)
    r.clear(true, true, true)
    layers.forEach((s, i) => {
      if (i) r.clearDepth()
      r.render(s, camera)
    })
    r.setScissorTest(false)
    const was = ctx.globalAlpha
    ctx.globalAlpha = was * alpha
    // the picture is at the canvas's lower left: its top `this.h - h` px down
    ctx.drawImage(r.domElement, 0, this.h - h, w, h, dx, dy, dw, dh)
    ctx.globalAlpha = was
  }

  dispose(): void {
    this.env.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}

let made: Promise<DemoGL> | null = null

/** The window's renderer, made the first time it is asked for. */
export function demoGL(near?: Element | null): Promise<DemoGL> {
  return (made ??= queued(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const pre = await prebuild(canvas, { alpha: true, premultipliedAlpha: true })
    await bodiesReady([CROWD_DETAIL, 1])
    return new DemoGL(pre.renderer, pre.env)
  }, near))
}

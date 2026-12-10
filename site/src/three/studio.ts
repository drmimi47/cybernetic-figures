import * as THREE from 'three'
import { roomEnvironment, type Environment } from './build'
import { COLOR } from './materials'
import { pixelRatio, syncPixelRatio, watchSize } from '../zoom'

/** A renderer, the studio light every scene shares, and a render loop that sleeps while its canvas is off screen. */

/** A fresh canvas in `host` for one mount of a 3D view. React may mount an effect twice (StrictMode, hot reload);
 *  two renderers on one canvas share its GL context and corrupt each other's state, so each mount gets its own
 *  canvas, and `release` frees its context. */
export function mountCanvas(host: HTMLElement, className: string) {
  const canvas = document.createElement('canvas')
  canvas.className = className
  canvas.setAttribute('aria-hidden', 'true')
  host.appendChild(canvas)
  return {
    canvas,
    release(renderer: THREE.WebGLRenderer) {
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}

/** the most device px a CSS px a studio renderer draws at (it follows the page's zoom up to this: ../zoom.ts) */
export const STUDIO_DPR = 2

export function makeRenderer(canvas: HTMLCanvasElement, opts: { alpha?: boolean } = {}): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: opts.alpha ?? false, powerPreference: 'high-performance' })
  r.setPixelRatio(pixelRatio(STUDIO_DPR))
  r.outputColorSpace = THREE.SRGBColorSpace
  r.toneMapping = THREE.NeutralToneMapping
  r.toneMappingExposure = 1.0
  r.shadowMap.enabled = true
  r.shadowMap.type = THREE.PCFShadowMap
  return r
}

/** Soft studio light: an environment for the ceramic's sheen, a key light that casts soft shadows, and a cool
 *  fill from the sky. `extent` (m) is the half-size the key light's shadow must cover; `env` the room prefiltered for
 *  this renderer, made here unless it was made ahead, in a step of its own (three/build.ts). */
export function studioLight(scene: THREE.Scene, renderer: THREE.WebGLRenderer, extent = 6, env: Environment = roomEnvironment(renderer)) {
  scene.environment = env.texture
  scene.environmentIntensity = 0.42
  const hemi = new THREE.HemisphereLight(0xffffff, COLOR.paperDeep, 0.55)
  scene.add(hemi)
  const key = new THREE.DirectionalLight(0xfff4e8, 2.7)
  key.position.set(-6, 12, 7)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.left = -extent
  key.shadow.camera.right = extent
  key.shadow.camera.top = extent
  key.shadow.camera.bottom = -extent
  key.shadow.camera.near = 0.5
  key.shadow.camera.far = 60
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.02
  key.shadow.radius = 6
  key.shadow.blurSamples = 16
  scene.add(key)
  scene.add(key.target)
  const rim = new THREE.DirectionalLight(0xdfe6ff, 0.6)
  rim.position.set(8, 6, -9)
  scene.add(rim)
  return { key, hemi, rim, dispose: () => env.dispose() }
}

/** A floor that shows only the shadows cast on it, over a page-coloured background. */
export function shadowFloor(size = 40, opacity = 0.16): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShadowMaterial({ opacity, color: 0x2a2620 }))
  m.rotation.x = -Math.PI / 2
  m.receiveShadow = true
  return m
}

/** Run `frame` each animation frame while `el` is on screen (and the tab visible); returns a stop function. */
export function loopWhileVisible(el: Element, frame: (dt: number, t: number) => void): () => void {
  let raf = 0
  let visible = false
  let last = performance.now()
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    frame(dt, now / 1000)
    raf = requestAnimationFrame(tick)
  }
  const start = () => {
    if (raf) return
    last = performance.now()
    raf = requestAnimationFrame(tick)
  }
  const stop = () => {
    cancelAnimationFrame(raf)
    raf = 0
  }
  const io = new IntersectionObserver(
    (entries) => {
      // the last is the latest: a jump across the page queues both its coming and its going
      visible = entries[entries.length - 1].isIntersecting
      if (visible && !document.hidden) start()
      else stop()
    },
    { rootMargin: '200px' },
  )
  io.observe(el)
  const onVis = () => (document.hidden ? stop() : visible && start())
  document.addEventListener('visibilitychange', onVis)
  return () => {
    stop()
    io.disconnect()
    document.removeEventListener('visibilitychange', onVis)
  }
}

/** the band of the screen a window counts as well in view in (its clock runs only there): 15% to 85% down */
export const VIEW_BAND = { top: 0.15, bottom: 0.85 }

/** the rootMargin that narrows the screen to `VIEW_BAND`. Pure. */
export const bandMargin = (band = VIEW_BAND) => `${-Math.round(band.top * 100)}% 0px ${-Math.round((1 - band.bottom) * 100)}% 0px`

/** Where an element stands against the screen, as a frame's loop asks it: `on`, some of it on the screen; `inView`,
 *  some of it within `VIEW_BAND`. */
export interface View {
  readonly on: boolean
  readonly inView: boolean
  stop(): void
}

/** Keep `el`'s place against the screen (`View`) by IntersectionObservers, for a loop to read each frame, instead of
 *  its box (`getBoundingClientRect`). A box read in a frame's loop makes the browser lay the page out there and then,
 *  over what the loops before it have just moved, and again before it paints: the Plugins section's windows did it
 *  eight times a frame, 1.1 ms of the frame's 5.5 on the main thread (measured 2026-12-08, the build, 1707 x 960 at
 *  1.5x). The observers say the same as the box would, a frame later at most. */
export function watchView(el: Element, band = VIEW_BAND): View {
  const view = { on: false, inView: false, stop: () => {} }
  const last = (entries: IntersectionObserverEntry[]) => entries[entries.length - 1].isIntersecting
  const onIo = new IntersectionObserver((entries) => (view.on = last(entries)))
  const bandIo = new IntersectionObserver((entries) => (view.inView = last(entries)), { rootMargin: bandMargin(band) })
  onIo.observe(el)
  bandIo.observe(el)
  view.stop = () => {
    onIo.disconnect()
    bandIo.disconnect()
  }
  return view
}

/** Keep a renderer and camera sized to their canvas's box, and drawn at the page's pixel ratio as it is zoomed. */
export function fitToBox(
  canvas: HTMLCanvasElement,
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera,
  onResize?: (w: number, h: number) => void,
): () => void {
  const resize = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    syncPixelRatio(renderer, STUDIO_DPR)
    renderer.setSize(w, h, false)
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    onResize?.(w, h)
  }
  return watchSize(canvas, resize)
}

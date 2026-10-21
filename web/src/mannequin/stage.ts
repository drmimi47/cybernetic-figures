import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import type { UserTypeId } from '../userTypes'
import type { Mannequin, Posture } from '../vendor/mannequin/index.js'
import { wheelReader } from '../wheel'
import { arcticLights } from './arctic'
import { createFigure, disposeFigure } from './figure'
import { createPoser, type Grabbed, type PoseOptions, type Poser } from './poser'

// The Seeds card's mannequin viewer (ADR 0053, 0054): one participant type's mannequin (mannequin.js) in
// its material-ID colours, always (ADR 0057, 0068), in the Arctic lighting with ambient occlusion, on no
// background: the canvas is clear, so the Seeds panel shows through it (ADR 0058; no floor or shadow). A
// drag on the figure poses the part under the cursor (poser.ts); a drag beside it turns the view about
// it; the wheel works as on the plan (wheel.ts): pinch and mouse wheel zoom at the cursor, a two-finger
// scroll pans, as does a right or middle drag beside the figure; a double-click returns to the starting
// view. The scene is drawn
// only when something changed. A posture changed by posing is reported a few times a second while the
// drag goes on, and once more when it ends, marked final (the plan redraws the seeds' figures from it,
// ADR 0055; a drag is one step of the viewer's undo history, ADR 0061).

const FOV = 20 // degrees, vertical: a longish lens, so the figure's proportions read with little perspective
const START = { azimuth: 0.22, elevation: 0.06 } // radians: from the front, a little to the figure's left and above
const ZOOM_RANGE = [0.3, 2.5] // nearest and furthest camera distance, as multiples of the starting one
const REPORT = 150 // ms between postures reported while a drag goes on
const FIGURES = 6 // mannequins (type and height) kept built, so selecting a seed again shows its figure at once

export interface Stage {
  /** Shows this type's mannequin, `height` m tall, in `pose` (null: its default posture). */
  show(type: UserTypeId, height: number, pose: Posture | null): void
  /** Puts the mannequin shown in `pose` (null: its default posture). */
  setPose(pose: Posture | null): void
  /** Returns to the starting view. */
  resetView(): void
  /** How a drag on the figure poses it. */
  pose(options: PoseOptions): void
  /** Builds this mannequin ahead, so `show` has it at once (and, the first time, compiles the shaders). */
  prepare(type: UserTypeId, height: number): void
  /** Starts drawing again once its host is back in the page (sized by it). */
  attach(): void
  /** Stops drawing while its host is out of the page; the figures and the GPU context stay. */
  detach(): void
  dispose(): void
}

/** A viewer filling `host` (sized by it); `onGrab` hears each part grabbed to pose, and whose figure;
 *  `onPose` hears the posture posing gives it, `final` once the drag that gave it has ended. */
export function createStage(
  host: HTMLElement,
  onGrab: (g: Grabbed, type: UserTypeId) => void,
  onPose: (pose: Posture, final: boolean) => void,
): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setClearColor(0x000000, 0) // the panel shows through: its own colour, whatever the tone mapping
  const pr = Math.min(window.devicePixelRatio, 2)
  renderer.setPixelRatio(pr)
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  // no floor to catch a shadow: a key from the front right above models the forms, a soft fill from the
  // left keeps that side from greying, and a light from behind rims the shoulders and head against the
  // background; the studio environment does the rest
  const freeLights = arcticLights(renderer, scene, {
    key: new THREE.Vector3(2.6, 3.4, 2.2),
    strength: 2.2,
    ambient: 0.4,
    shadow: false,
  })
  const fill = new THREE.DirectionalLight(0xffffff, 0.3)
  fill.position.set(-2.5, 1.2, 1.5)
  const rim = new THREE.DirectionalLight(0xffffff, 0.7)
  rim.position.set(-0.8, 3, -3)
  scene.add(fill, rim)

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 40)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.09
  controls.enableZoom = false // the wheel is read as on the plan (onWheel)
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN }
  controls.rotateSpeed = 0.7
  controls.minPolarAngle = 0.12
  controls.maxPolarAngle = Math.PI - 0.12

  const target = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType })
  const composer = new EffectComposer(renderer, target)
  composer.setPixelRatio(pr)
  composer.addPass(new RenderPass(scene, camera))
  const ao = new GTAOPass(scene, camera, 1, 1)
  ao.updateGtaoMaterial({ radius: 0.18, distanceExponent: 1.2, thickness: 1.5, scale: 1.2, samples: 16 })
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 })
  ao.blendIntensity = 1
  composer.addPass(ao)
  composer.addPass(new OutputPass())

  let figure: Mannequin | null = null
  let rest: Posture | null = null // the figure's default posture
  // the mannequins built, by type and height, the latest last (ADR 0074)
  const built = new Map<string, { fig: Mannequin; rest: Posture }>()
  const figureOf = (type: UserTypeId, height: number) => {
    const key = `${type}|${height}`
    let made = built.get(key)
    if (made)
      built.delete(key) // kept as the latest
    else {
      const fig = createFigure(type, true, height) // material-ID colours (ADR 0068)
      made = { fig, rest: fig.posture }
    }
    built.set(key, made)
    for (const [k, old] of built) {
      if (built.size <= FIGURES) break
      if (old.fig === figure) continue
      built.delete(k)
      disposeFigure(old.fig)
    }
    return made
  }
  let compiled = false // the shaders compiled, by a first render
  let posed = false // posed since the last report
  let dragged = false // posed in the drag going on
  let reported = 0 // when (ms)
  // the posture, if posed since the last report; `final` at a drag's end, if the drag posed at all
  const report = (final = false) => {
    if (!figure || !(posed || (final && dragged))) return
    posed = false
    if (final) dragged = false
    reported = performance.now()
    onPose(figure.posture, final)
  }
  let poser: Poser | null = null
  let options: PoseOptions = { ik: false, constraints: true, mode: 'y' } // turn (ADR 0074)
  let dirty = true
  let size = { w: 1, h: 1 }

  // the starting view: the figure in frame, looking at its middle from START
  const frame = () => {
    if (!figure) return
    const box = new THREE.Box3().setFromObject(figure)
    const h = box.max.y,
      w = box.max.x - box.min.x
    const t = Math.tan(THREE.MathUtils.degToRad(FOV) / 2)
    const dist = 1.08 * Math.max(h / 2 / t, w / 2 / (t * camera.aspect), 0.6)
    controls.target.set(0, h * 0.5, 0)
    const { azimuth: a, elevation: e } = START
    camera.position.set(
      dist * Math.cos(e) * Math.sin(a),
      h * 0.5 + dist * Math.sin(e),
      dist * Math.cos(e) * Math.cos(a),
    )
    controls.minDistance = dist * ZOOM_RANGE[0]
    controls.maxDistance = dist * ZOOM_RANGE[1]
    controls.update()
    dirty = true
  }

  // the cursor in normalised device coordinates
  const ndc = (e: PointerEvent | WheelEvent) => {
    const r = renderer.domElement.getBoundingClientRect()
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2)
  }

  // zoom by f (> 1 out) about the point under the cursor, on the plane through the target facing the camera
  const ray = new THREE.Raycaster()
  const zoomAt = (e: WheelEvent, f: number) => {
    ray.setFromCamera(ndc(e), camera)
    const facing = camera.getWorldDirection(new THREE.Vector3())
    const at = ray.ray.intersectPlane(
      new THREE.Plane().setFromNormalAndCoplanarPoint(facing, controls.target),
      new THREE.Vector3(),
    )
    if (!at) return
    const d = camera.position.distanceTo(controls.target)
    const k = THREE.MathUtils.clamp(d * f, controls.minDistance, controls.maxDistance) / d
    camera.position.sub(at).multiplyScalar(k).add(at)
    controls.target.sub(at).multiplyScalar(k).add(at)
    dirty = true
  }
  // pan by (dx, dy) screen pixels: the view moves that way, the figure the other
  const panBy = (dx: number, dy: number) => {
    const d = camera.position.distanceTo(controls.target)
    const s = (2 * d * Math.tan(THREE.MathUtils.degToRad(FOV) / 2)) / size.h // m per pixel at the target
    const move = new THREE.Vector3(dx * s, -dy * s, 0).applyQuaternion(camera.quaternion)
    camera.position.add(move)
    controls.target.add(move)
    dirty = true
  }
  const read = wheelReader()
  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const m = read(e)
    if ('zoom' in m) zoomAt(e, m.zoom)
    else panBy(m.pan[0], m.pan[1])
  }
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false })

  // a press on the figure poses it and never reaches the orbit controls (this listens on the host, in the
  // capture phase, before the canvas); a press beside it turns or pans the view
  const onMove = (e: PointerEvent) => poser?.drag(ndc(e), e.buttons)
  const onUp = () => {
    poser?.release()
    report(true)
    dirty = true
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
  }
  const onDown = (e: PointerEvent) => {
    if (!poser?.grab(ndc(e), e.buttons)) return
    e.stopPropagation()
    e.preventDefault()
    dirty = true
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }
  host.addEventListener('pointerdown', onDown, { capture: true })

  const resize = () => {
    if (!host.isConnected) return // out of the page: kept at its size until it is back
    const w = Math.max(1, host.clientWidth),
      h = Math.max(1, host.clientHeight)
    if (w === size.w && h === size.h) return
    size = { w, h }
    renderer.setSize(w, h)
    composer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    dirty = true
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  const reset = () => frame()
  renderer.domElement.addEventListener('dblclick', reset)

  const loop = () => {
    if (poser?.step()) dirty = posed = dragged = true
    if (posed && performance.now() - reported > REPORT) report()
    if (controls.update() || dirty) {
      composer.render()
      compiled = true
      dirty = false
    }
  }
  renderer.setAnimationLoop(loop)

  // the figure shown taken off the stage (kept built, in `built`)
  const clear = () => {
    poser?.dispose()
    poser = null
    if (figure) {
      scene.remove(figure)
      figure = null
    }
  }

  return {
    show(type, height, pose) {
      posed = dragged = false // a posture not reported yet was the figure shown before, not this one's
      onUp()
      clear()
      const made = figureOf(type, height)
      figure = made.fig
      rest = made.rest
      figure.posture = pose ?? rest
      scene.add(figure)
      poser = createPoser(figure, camera, (g) => onGrab(g, type))
      Object.assign(poser.options, options)
      frame()
    },
    setPose(pose) {
      if (!figure || !rest) return
      poser?.release()
      posed = dragged = false
      figure.posture = pose ?? rest
      dirty = true
    },
    resetView: frame,
    pose(o) {
      options = { ...o }
      if (poser) Object.assign(poser.options, options)
    },
    prepare(type, height) {
      const { fig } = figureOf(type, height)
      if (compiled || figure) return
      // a first render with the figure on stage compiles the shaders (and the ambient occlusion's)
      scene.add(fig)
      composer.render()
      scene.remove(fig)
      compiled = true
    },
    attach() {
      resize()
      dirty = true
      renderer.setAnimationLoop(loop)
    },
    detach() {
      renderer.setAnimationLoop(null)
      posed = dragged = false
      onUp()
    },
    dispose() {
      renderer.setAnimationLoop(null)
      posed = dragged = false
      onUp()
      clear()
      for (const { fig } of built.values()) disposeFigure(fig)
      built.clear()
      ro.disconnect()
      host.removeEventListener('pointerdown', onDown, { capture: true })
      renderer.domElement.removeEventListener('dblclick', reset)
      renderer.domElement.removeEventListener('wheel', onWheel)
      controls.dispose()
      fill.dispose()
      rim.dispose()
      ao.dispose()
      composer.dispose()
      target.dispose()
      freeLights()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}

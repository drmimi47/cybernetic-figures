import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import type { UserTypeId } from '../userTypes'
import type { Mannequin, Posture } from '../vendor/mannequin/index.js'
import { wheelZoom } from '../wheel'
import { arcticLights } from './arctic'
import { createCameraGizmo } from './cameraGizmo'
import { createFigure, disposeFigure } from './figure'
import { planView } from './planView'
import { createPoser, type Handle, type PoseOptions, type Poser, type Selected } from './poser'

// The Participant type card's mannequin viewer (ADR 0053, 0054, 0072): one participant type's mannequin
// (mannequin.js), white with its ball joints black (ADR 0081), in the Arctic lighting with ambient
// occlusion, on no background: the canvas is clear, so the panel shows through it (ADR 0058; no floor or
// shadow). Above it stands the camera that draws its plan figure, as Blender draws a camera (cameraGizmo.ts,
// ADR 0084), so the plan's view from above reads; it is shown only. A click on the figure selects the part
// under the cursor and puts a gumball on it, drawn over the figure; dragging the gumball's rings poses it
// (poser.ts, ADR 0079, 0081). Every other drag moves the view, as in most 3D viewers (ADR 0084): a left
// drag, from the figure or beside it, turns it about its middle; a right or middle drag (or Shift + left)
// pans it; the wheel, a pinch or a two-finger scroll zooms toward the middle; a double-click beside the
// figure returns to the starting view, and a click there selects nothing. The scene is drawn only when
// something changed. A posture changed by posing is reported a few times a second while the drag goes on,
// and once more when it ends, marked final (the plan redraws the seeds' figures from it, ADR 0055; a drag is
// one step of the viewer's undo history, ADR 0061).

const FOV = 20 // degrees, vertical: a longish lens, so the figure's proportions read with little perspective
// radians: from the front, to the figure's left, and above, so its camera's frame reads (ADR 0084)
const START = { azimuth: 0.35, elevation: 0.24 }
const ZOOM_RANGE = [0.35, 2] // nearest and furthest camera distance, as multiples of the starting one (ADR 0080)
const PAN_SLACK = 0.05 // the view's centre stays within the figure's box grown by this much of its height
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

/** A viewer filling `host` (sized by it); `onSelect` hears each part selected to pose (null: none), and
 *  whose figure; `onHandle` the gumball's handle under the cursor or held; `onPose` the posture posing
 *  gives it, `final` once the drag that gave it has ended. */
export function createStage(
  host: HTMLElement,
  onSelect: (s: Selected | null, type: UserTypeId) => void,
  onHandle: (h: Handle | null) => void,
  onPose: (pose: Posture, final: boolean) => void,
): Stage {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setClearColor(0x000000, 0) // the panel shows through: its own colour, whatever the tone mapping
  const pr = Math.min(window.devicePixelRatio, 2)
  renderer.setPixelRatio(pr)
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const overlay = new THREE.Scene() // the gumball, drawn over the figure after the ambient occlusion
  // the plan figure's camera, drawn after the ambient occlusion too, hidden where the figure is in front of
  // it (the figure's depth, drawn in no colour, first)
  const guides = new THREE.Scene()
  const gizmo = createCameraGizmo()
  guides.add(gizmo.object)
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false })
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
      const fig = createFigure(type, 'posing', height) // white, the joints black (ADR 0081)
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
  let options: PoseOptions = { ik: false, constraints: true }
  let dirty = true
  let size = { w: 1, h: 1 }

  // the starting view: the figure and its camera in frame, looking at their middle from START
  const frame = () => {
    if (!figure) return
    measure()
    const h = whole.max.y - whole.min.y,
      w = whole.max.x - whole.min.x,
      mid = (whole.min.y + whole.max.y) / 2
    const t = Math.tan(THREE.MathUtils.degToRad(FOV) / 2)
    const dist = 1.08 * Math.max(h / 2 / t, w / 2 / (t * camera.aspect), 0.6)
    controls.target.set(0, mid, 0)
    const { azimuth: a, elevation: e } = START
    camera.position.set(dist * Math.cos(e) * Math.sin(a), mid + dist * Math.sin(e), dist * Math.cos(e) * Math.cos(a))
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

  // a zoom by `f` (> 1 out), at once, toward or away from the point the view turns about, within the zoom
  // range: the view keeps turning about the figure (ADR 0084)
  const zoomBy = (f: number) => {
    const d = camera.position.distanceTo(controls.target)
    const k = THREE.MathUtils.clamp(d * f, controls.minDistance, controls.maxDistance) / d
    camera.position.sub(controls.target).multiplyScalar(k).add(controls.target)
    dirty = true
  }
  // the figure's camera fitted to its posture, and the view's centre kept over both (ADR 0080): a pan that
  // would take it past `bounds`, their box as last posed (`whole`), moves the camera back with it
  const whole = new THREE.Box3()
  const bounds = new THREE.Box3()
  const measure = () => {
    if (!figure) return
    whole.setFromObject(figure)
    gizmo.fit(planView(whole))
    whole.union(new THREE.Box3().setFromObject(gizmo.object))
    bounds.copy(whole).expandByScalar(PAN_SLACK * (whole.max.y - whole.min.y))
  }
  const keepOver = () => {
    if (bounds.isEmpty()) return
    const c = bounds.clampPoint(controls.target, new THREE.Vector3())
    if (c.equals(controls.target)) return
    camera.position.add(c.clone().sub(controls.target))
    controls.target.copy(c)
    dirty = true
  }
  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    zoomBy(wheelZoom(e))
  }
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false })

  // a left press on a ring poses the part, and does not reach the orbit controls (this listens on the host,
  // in the capture phase, before the canvas). Any other press moves the view, and a left click (moved under
  // 4 px) selects the part under it, keeps the part inside the gumball, or selects nothing (poser.ts). The
  // cursor stays the page's arrow throughout (ADR 0082)
  const onMove = (e: PointerEvent) => poser?.drag(ndc(e))
  const onUp = () => {
    poser?.release()
    report(true)
    measure()
    dirty = true
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
  }
  let pressedAt: { x: number; y: number } | null = null
  let onFigure = false // the last click was on the figure or its gumball: a double-click there keeps the view
  const onClickUp = (e: PointerEvent) => {
    if (pressedAt && Math.hypot(e.clientX - pressedAt.x, e.clientY - pressedAt.y) < 4) {
      onFigure = poser?.click(ndc(e)) ?? false
      dirty = true
    }
    pressedAt = null
  }
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return
    if (!poser?.grab(ndc(e))) {
      pressedAt = { x: e.clientX, y: e.clientY }
      window.addEventListener('pointerup', onClickUp, { once: true })
      return
    }
    e.stopPropagation()
    e.preventDefault()
    dirty = true
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }
  host.addEventListener('pointerdown', onDown, { capture: true })
  // with no button pressed: the ring under the cursor is drawn thicker
  let under: ReturnType<Poser['hover']> = null
  const onHover = (e: PointerEvent) => {
    if (e.buttons || !poser) return
    const h = poser.hover(ndc(e))
    if (h === under) return
    under = h
    dirty = true
  }
  host.addEventListener('pointermove', onHover)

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
  const reset = () => {
    if (!onFigure) frame()
  }
  renderer.domElement.addEventListener('dblclick', reset)

  const loop = () => {
    if (poser?.step()) dirty = posed = dragged = true
    if (posed && performance.now() - reported > REPORT) report()
    const moved = controls.update()
    keepOver()
    if (moved || dirty) {
      composer.render()
      poser?.place(size.h)
      renderer.autoClear = false
      renderer.clearDepth()
      scene.overrideMaterial = depthOnly
      renderer.render(scene, camera)
      scene.overrideMaterial = null
      renderer.render(guides, camera)
      if (poser?.gumball.visible) {
        renderer.clearDepth()
        renderer.render(overlay, camera)
      }
      renderer.autoClear = true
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
      poser = createPoser(figure, camera, (s) => onSelect(s, type), onHandle)
      Object.assign(poser.options, options)
      overlay.add(poser.gumball)
      onSelect(null, type)
      frame()
    },
    setPose(pose) {
      if (!figure || !rest) return
      poser?.release()
      posed = dragged = false
      figure.posture = pose ?? rest
      measure()
      dirty = true
    },
    resetView: frame,
    pose(o) {
      options = { ...o }
      if (poser) Object.assign(poser.options, options)
      dirty = true // the rings the body's limits hold still are faint only with the constraints on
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
      host.removeEventListener('pointermove', onHover)
      window.removeEventListener('pointerup', onClickUp)
      renderer.domElement.removeEventListener('dblclick', reset)
      renderer.domElement.removeEventListener('wheel', onWheel)
      controls.dispose()
      gizmo.dispose()
      depthOnly.dispose()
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

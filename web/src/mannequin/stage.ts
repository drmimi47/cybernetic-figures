import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import type { VisionField } from '../api'
import type { UserTypeId } from '../userTypes'
import type { Mannequin, Posture } from '../vendor/mannequin/index.js'
import { arcticLights } from './arctic'
import { createCameraGizmo } from './cameraGizmo'
import { figureCache } from './figure'
import { eyesOf } from './head'
import { createNavigation } from './navigation'
import { planView } from './planView'
import { createPoser, type Handle, type PoseOptions, type Poser, type Selected } from './poser'
import { setViewerProbe, type Point, type ViewerProbe } from './probe'
import { createViewCone } from './viewCone'

// The Participant type card's mannequin viewer (ADR 0053, 0054, 0072): one participant type's mannequin
// (mannequin.js), white with its ball joints black (ADR 0081), in the Arctic lighting with ambient
// occlusion, on no background: the canvas is clear, so the panel shows through it (ADR 0058; no floor or
// shadow). Above it stands the camera that draws its plan figure, as Blender draws a camera (cameraGizmo.ts,
// ADR 0084), so the plan's view from above reads, and from its eyes spreads its field of view (viewCone.ts,
// ADR 0086), following the head as it is posed; both are shown only. A click on the figure selects the part
// under the cursor and puts a gumball on it, drawn over the figure; dragging the gumball's rings poses it
// (poser.ts, ADR 0079, 0081). Every other drag, the wheel and the trackpad move the view, after Blender's
// viewport (navigation.ts, ADR 0085); a double-click beside the figure returns to the starting view, a click
// there selects nothing, and keys (with the viewer focused) frame and turn it as Blender's do (`onKey`). The
// scene is drawn only when something changed. A posture changed by posing is reported a few times a second
// while the drag goes on, and once more when it ends, marked final (the plan redraws the seeds' figures from
// it, ADR 0055; a drag is one step of the viewer's undo history, ADR 0061).

const FOV = 20 // degrees, vertical: a longish lens, so the figure's proportions read with little perspective
// radians: from the front, to the figure's left, and above, so its camera's frame reads (ADR 0084)
const START = { azimuth: 0.35, elevation: 0.24 }
const PAN_SLACK = 0.05 // the view's pivot stays within the figure's box grown by this much of its height
const STEP = THREE.MathUtils.degToRad(15) // an orbit by Numpad 2 / 4 / 6 / 8 (Blender's)
const KEY_ZOOM = 1.25 // a zoom by Numpad + / -
const REPORT = 150 // ms between postures reported while a drag goes on
const FIGURES = 6 // mannequins (type and height) kept built, so selecting a seed again shows its figure at once

export interface ViewerStage {
  /** Shows this type's mannequin, `height` m tall, in `pose` (null: its default posture). */
  show(type: UserTypeId, height: number, pose: Posture | null): void
  /** Puts the mannequin shown in `pose` (null: its default posture). */
  setPose(pose: Posture | null): void
  /** Returns to the starting view. */
  resetView(): void
  /** How a drag on the figure poses it. */
  pose(options: PoseOptions): void
  /** Shows or hides the plan figure's camera above the figure (ADR 0084, 0085). */
  showCamera(on: boolean): void
  /** Whether the camera is shown (kept for the page, as the stage is). */
  cameraShown(): boolean
  /** Shows or hides the figure's field of view, from its eyes (ADR 0086). */
  showView(on: boolean): void
  /** Whether the field of view is shown (kept for the page). */
  viewShown(): boolean
  /** Shows or hides the body's cylinders, that hide part of the field of view (ADR 0088). */
  showBlockers(on: boolean): void
  /** Whether they are shown (kept for the page). */
  blockersShown(): boolean
  /** The visual field the field of view is drawn with (the API's, ADR 0086). */
  vision(field: VisionField): void
  /** The field of view's colour: the participant's on the plan (CSS hsl), or null for ink (ADR 0088). */
  viewColour(css: string | null): void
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
): ViewerStage {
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
  // the field of view, drawn as the camera is: after the ambient occlusion, behind the figure where it is
  const sight = new THREE.Scene()
  const cone = createViewCone()
  sight.add(cone.object)
  // the body's cylinders, seen through the figure they stand in
  const blockers = new THREE.Scene()
  blockers.add(cone.blockers)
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
  // the mannequins built, by type and height, white with the joints black (ADR 0074, 0081); the one shown kept
  const built = figureCache('posing', FIGURES, (fig) => fig === figure)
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
  let cameraOn = false // the plan figure's camera shown above the figure (showCamera)
  let viewOn = false // the figure's field of view shown (showView)
  let blockersOn = false // the body's cylinders shown (showBlockers)
  let size = { w: 1, h: 1 }

  // the cursor in normalised device coordinates
  const ndc = (e: PointerEvent | WheelEvent) => {
    const r = renderer.domElement.getBoundingClientRect()
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2)
  }

  // the figure's camera fitted to its posture (ADR 0084); the figure and it (`whole`, as last posed) bound
  // where the view's pivot may go
  const whole = new THREE.Box3()
  const measure = () => {
    if (!figure) return
    whole.setFromObject(figure)
    gizmo.fit(planView(whole))
    if (cameraOn) whole.union(new THREE.Box3().setFromObject(gizmo.object)) // hidden, only the figure is framed
    nav.setBounds(whole.clone().expandByScalar(PAN_SLACK * (whole.max.y - whole.min.y)))
  }
  // the view (navigation.ts, ADR 0085): it zooms toward the figure's surface under the cursor, and a left
  // click (a press moved under 4 px) selects the part under it, keeps the part inside the gumball, or
  // selects nothing (poser.ts)
  const ray = new THREE.Raycaster()
  const shown = (o: THREE.Object3D | null) => {
    for (; o; o = o.parent) if (!o.visible) return false
    return true
  }
  let onFigure = false // the last click was on the figure or its gumball: a double-click there keeps the view
  const nav = createNavigation(camera, renderer.domElement, {
    pick(p) {
      if (!figure) return null
      ray.setFromCamera(p, camera)
      return ray.intersectObject(figure, true).find((h) => shown(h.object))?.point ?? null
    },
    click(p) {
      onFigure = poser?.click(p) ?? false
      dirty = true
    },
    changed() {
      dirty = true
    },
  })
  renderer.domElement.tabIndex = 0 // focusable, for the keys below
  // the starting view: the figure and its camera in frame, from START; also the zoom limits' measure
  const frame = (instant = true) => {
    if (!figure) return
    measure()
    const home = nav.framing(whole, START.azimuth, START.elevation)
    nav.setHome(home)
    nav.go(home, instant)
  }
  // the view through the plan figure's camera: straight down, the figure's front up, its square filling the
  // view (Blender's Numpad 0)
  const throughCamera = () => {
    if (!figure) return
    const box = new THREE.Box3().setFromObject(figure)
    const { half } = planView(box)
    const square = new THREE.Box3(new THREE.Vector3(-half, 0, -half), new THREE.Vector3(half, box.max.y, half))
    nav.go(nav.framing(square, Math.PI, Math.PI / 2))
  }
  // a view along an axis; asked for again once there, the opposite one (Blender's Ctrl + numpad: Ctrl + a
  // digit switches the browser's tabs)
  const along = (yaw: number, pitch: number, back: [number, number]) => {
    const g = nav.goal()
    const there = Math.abs(Math.sin((g.yaw - yaw) / 2)) < 1e-3 && Math.abs(g.pitch - pitch) < 1e-3
    nav.turn(...(there ? back : ([yaw, pitch] as [number, number])))
  }
  // keys, as in Blender's viewport, with the viewer focused (a press on it focuses it); the number row
  // stands in for the numpad, which laptops lack. Ctrl / Cmd + Z and the like stay the page's
  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.shiftKey || e.ctrlKey || e.metaKey || !figure) return
    const k = e.code.replace(/^Digit/, 'Numpad')
    const top = Math.PI / 2
    if (k === 'Home') nav.frame(whole)
    else if (k === 'KeyF' || k === 'NumpadDecimal' || k === 'Period') nav.frame(poser?.focus() ?? whole)
    else if (k === 'Numpad1')
      along(0, 0, [Math.PI, 0]) // front (back)
    else if (k === 'Numpad3')
      along(-top, 0, [top, 0]) // the figure's right (left)
    else if (k === 'Numpad7')
      along(Math.PI, top, [Math.PI, -top]) // above, its front up (below)
    else if (k === 'Numpad0') throughCamera()
    else if (k === 'Numpad4') nav.orbitBy(STEP, 0)
    else if (k === 'Numpad6') nav.orbitBy(-STEP, 0)
    else if (k === 'Numpad8') nav.orbitBy(0, -STEP)
    else if (k === 'Numpad2') nav.orbitBy(0, STEP)
    else if (k === 'NumpadAdd' || k === 'Equal') nav.zoomBy(1 / KEY_ZOOM)
    else if (k === 'NumpadSubtract' || k === 'Minus') nav.zoomBy(KEY_ZOOM)
    else if (k === 'Escape' && poser?.focus())
      poser.deselect() // the part, before the page's selection
    else return
    e.preventDefault()
    e.stopPropagation()
    dirty = true
  }
  renderer.domElement.addEventListener('keydown', onKey)

  // a plain left press (or a touch) on a ring poses the part, and does not reach the navigation (this
  // listens on the host, in the capture phase, before the canvas). The cursor stays the page's arrow
  // throughout (ADR 0082)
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
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || !e.isPrimary) return
    if (!poser?.grab(ndc(e))) return
    renderer.domElement.focus({ preventScroll: true })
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
    nav.apply()
    dirty = true
  }
  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(host)
  const reset = () => {
    if (!onFigure) frame(false)
  }
  renderer.domElement.addEventListener('dblclick', reset)

  const loop = () => {
    if (poser?.step()) dirty = posed = dragged = true
    const now = performance.now()
    if (posed && now - reported > REPORT) report()
    nav.update(now)
    if (dirty) {
      composer.render()
      poser?.place(size.h)
      renderer.autoClear = false
      renderer.clearDepth()
      scene.overrideMaterial = depthOnly
      renderer.render(scene, camera)
      scene.overrideMaterial = null
      if (cameraOn) renderer.render(guides, camera)
      if ((viewOn || blockersOn) && figure) {
        // the figure's matrices are up to date: it was just drawn; its body's axis is its origin (as on the plan)
        cone.place(eyesOf(figure), { x: figure.position.x, z: figure.position.z })
        if (viewOn) renderer.render(sight, camera)
        if (blockersOn) renderer.render(blockers, camera)
      }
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

  // the live demo's probe (probe.ts, ADR 0118): where a part and the selected part's rings are on screen
  const toScreen = (p: THREE.Vector3): Point => {
    const r = renderer.domElement.getBoundingClientRect()
    const v = p.clone().project(camera)
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }
  }
  const probe = (type: UserTypeId): ViewerProbe => ({
    type,
    selected: () => poser?.selectedPart() ?? null,
    part(name, toward, f = 0.5) {
      const parts = figure as unknown as Record<string, THREE.Object3D | undefined> | null
      const joint = parts?.[name]
      if (!figure || !joint) return null
      figure.updateMatrixWorld(true)
      // toward another joint: a point along the bone; else the middle of the part's own mesh
      const to = toward ? parts[toward] : undefined
      const image = (joint as THREE.Object3D & { image?: THREE.Object3D }).image
      const at = to
        ? joint.getWorldPosition(new THREE.Vector3()).lerp(to.getWorldPosition(new THREE.Vector3()), f)
        : image
          ? new THREE.Box3().setFromObject(image).getCenter(new THREE.Vector3())
          : joint.getWorldPosition(new THREE.Vector3())
      const s = toScreen(at)
      const r = renderer.domElement.getBoundingClientRect()
      return s.x > r.left && s.x < r.right && s.y > r.top && s.y < r.bottom ? s : null
    },
    ring(axis) {
      if (!poser?.selectedPart()) return null
      const p = poser
      const N = 72
      const ts = Array.from({ length: N }, (_, i) => (2 * Math.PI * i) / N)
      const centre = p.gumball.getWorldPosition(new THREE.Vector3())
      const eye = camera.position.clone().sub(centre).normalize()
      const others = (['x', 'y', 'z'] as const)
        .filter((a) => a !== axis)
        .flatMap((a) => ts.map((t) => toScreen(p.ringPoint(a, t)!)))
      // the point to take the ring by: on its near half, moving most on screen as the part turns, and clear of
      // the other rings (whose picks would take the press)
      let best = 0,
        score = -1
      for (const t of ts) {
        const w = p.ringPoint(axis, t)!
        const front = w.clone().sub(centre).normalize().dot(eye)
        if (front < 0.25) continue
        const s = toScreen(w),
          s2 = toScreen(p.ringPoint(axis, t + 0.05)!)
        const clear = Math.min(...others.map((o) => Math.hypot(o.x - s.x, o.y - s.y)))
        const sc = Math.hypot(s2.x - s.x, s2.y - s.y) * Math.min(1, clear / 14) * front
        if (sc > score) [best, score] = [t, sc]
      }
      if (score < 0) return null
      return {
        at: toScreen(p.ringPoint(axis, best)!),
        turned: (deg) => toScreen(p.ringPoint(axis, best + THREE.MathUtils.degToRad(deg))!),
      }
    },
  })

  let shownType: UserTypeId | null = null
  // the figure shown taken off the stage (kept built, in `built`)
  const clear = () => {
    setViewerProbe(null)
    shownType = null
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
      const made = built.get(type, height)
      figure = made.fig
      rest = made.rest
      figure.posture = pose ?? rest
      scene.add(figure)
      poser = createPoser(figure, camera, (s) => onSelect(s, type), onHandle)
      Object.assign(poser.options, options)
      overlay.add(poser.gumball)
      onSelect(null, type)
      frame()
      shownType = type
      setViewerProbe(probe(type))
    },
    setPose(pose) {
      if (!figure || !rest) return
      poser?.release()
      posed = dragged = false
      figure.posture = pose ?? rest
      measure()
      dirty = true
    },
    resetView: () => frame(false),
    showCamera(on) {
      if (on === cameraOn) return
      cameraOn = on
      measure()
      // shown, the view eases out to take it in (it stands above the figure, often out of view); hidden,
      // the view stays, and Home and the starting view frame the figure alone
      if (on && figure) nav.frame(whole)
      dirty = true
    },
    cameraShown: () => cameraOn,
    showView(on) {
      viewOn = on
      dirty = true
    },
    viewShown: () => viewOn,
    showBlockers(on) {
      blockersOn = on
      dirty = true
    },
    blockersShown: () => blockersOn,
    vision(field) {
      cone.fit(field)
      dirty = true
    },
    viewColour(css) {
      cone.colour(css)
      dirty = true
    },
    pose(o) {
      options = { ...o }
      if (poser) Object.assign(poser.options, options)
      dirty = true // the rings the body's limits hold still are faint only with the constraints on
    },
    prepare(type, height) {
      const { fig } = built.get(type, height)
      if (compiled || figure) return
      // a first render with the figure on stage compiles the shaders (and the ambient occlusion's)
      scene.add(fig)
      composer.render()
      scene.remove(fig)
      compiled = true
    },
    attach() {
      if (figure && shownType) setViewerProbe(probe(shownType))
      resize()
      dirty = true
      renderer.setAnimationLoop(loop)
    },
    detach() {
      setViewerProbe(null)
      renderer.setAnimationLoop(null)
      posed = dragged = false
      onUp()
    },
    dispose() {
      renderer.setAnimationLoop(null)
      posed = dragged = false
      onUp()
      clear()
      built.clear()
      ro.disconnect()
      host.removeEventListener('pointerdown', onDown, { capture: true })
      host.removeEventListener('pointermove', onHover)
      renderer.domElement.removeEventListener('dblclick', reset)
      renderer.domElement.removeEventListener('keydown', onKey)
      nav.dispose()
      gizmo.dispose()
      cone.dispose()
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

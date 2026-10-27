import * as THREE from 'three'
import { wrapAngle } from '../geometry'
import { wheelReader } from '../wheel'

// The mannequin viewer's navigation (ADR 0085), after Blender's 3D viewport, in place of three.js's
// OrbitControls. The view is a turntable: it looks at a pivot from `distance`, turned `yaw` about the
// vertical and tilted `pitch` above the horizon (no roll; straight above and below are reachable, without a
// flip). Every move is direct, one to one with the input, and never glides afterwards (ADR 0082); only the
// jumps between views (framing, a view along an axis) and a mouse wheel's notches are eased, and any input
// stops them where they are.
//
// - Drag (left or middle button, one finger, a trackpad's click and drag): orbits, at a fixed angle per
//   pixel, whatever the viewer's size. Shift + drag, a right drag: pans, the point under the cursor
//   following it. Ctrl / Cmd + drag: zooms, up to come closer. The modifier read at the press holds for the
//   drag. A left press that moves less than CLICK px is a click (the stage's, to select).
// - Mouse wheel and Ctrl + wheel: zoom, each notch eased over a few frames. Trackpad: a pinch zooms, a
//   two-finger scroll pans (wheel.ts tells them apart, as on the plan). Touch: one finger orbits, two pinch
//   and pan together.
// - Zooming in goes toward the point of the figure under the cursor, which stays under it (and the pivot
//   with it, so the next orbit turns about what was zoomed into); off the figure it goes straight in.
//   Zooming out brings the pivot back to the figure's home by the time the home distance is reached.
// - The pivot stays within `bounds` (the figure and its camera, ADR 0084), and the distance within
//   NEAR..FAR times the home distance: a move that would pass them stops there, without pulling back.

const ORBIT = THREE.MathUtils.degToRad(0.45) // per pixel dragged (Blender's turntable: 0.4)
const CLICK = 4 // px: a left press that moves less is a click
const DOLLY = 0.006 // zoom per pixel of a Ctrl + drag
const NEAR = 0.08 // the closest distance, as a multiple of the home view's
const FAR = 2.5 // the furthest
const MARGIN = 1.06 // a framed box's room in the view
const SMOOTH = 280 // ms: a jump between views (Blender's Smooth View: 200)
const NOTCH = 60 // ms: a wheel notch's time constant
const ANCHOR_GAP = 200 // ms between wheel events that start a new zoom (and look for a new anchor)

/** Where the view stands: it looks at `pivot` from `distance` (m), turned `yaw` (radians, 0 from the
 *  figure's front, +z) about the vertical and tilted `pitch` above the horizon. */
interface View {
  pivot: THREE.Vector3
  distance: number
  yaw: number
  pitch: number
}

interface Navigation {
  /** The view an eased move is heading for, or the view now (a copy). */
  goal(): View
  /** Goes to `v`, eased unless `instant`. */
  go(v: View, instant?: boolean): void
  /** The view at `yaw` and `pitch` that frames `box` (its centre the pivot). */
  framing(box: THREE.Box3, yaw: number, pitch: number): View
  /** Frames `box` from the current angle, eased. */
  frame(box: THREE.Box3): void
  /** Turns to `yaw` and `pitch` about the pivot, eased. */
  turn(yaw: number, pitch: number): void
  /** Turns by `dYaw`, `dPitch` about the pivot, eased (keys). */
  orbitBy(dYaw: number, dPitch: number): void
  /** Zooms by `f` (> 1 out) about the pivot, eased (keys). */
  zoomBy(f: number): void
  /** The home view: the zoom limits and where zooming out returns the pivot. */
  setHome(v: View): void
  /** The box the pivot stays in (empty: anywhere). */
  setBounds(b: THREE.Box3): void
  /** Puts the camera where the view stands (after a resize, say). */
  apply(): void
  /** Advances the eased moves. Once a frame. */
  update(now: number): void
  dispose(): void
}

/** Navigation of `camera` by input on `el` (its canvas). `pick` gives the figure's surface under a point
 *  (normalised device coordinates), or null; `click` hears a left click (or a tap); `changed` hears every
 *  move of the view. */
export function createNavigation(
  camera: THREE.PerspectiveCamera,
  el: HTMLElement,
  hooks: {
    pick(ndc: THREE.Vector2): THREE.Vector3 | null
    click(ndc: THREE.Vector2, e: PointerEvent): void
    changed(): void
  },
): Navigation {
  const v: View = { pivot: new THREE.Vector3(), distance: 5, yaw: 0, pitch: 0 }
  let home: View = { pivot: new THREE.Vector3(), distance: 5, yaw: 0, pitch: 0 }
  let bounds = new THREE.Box3()
  const tmp = new THREE.Vector3()
  const right = new THREE.Vector3()
  const up = new THREE.Vector3()
  const euler = new THREE.Euler(0, 0, 0, 'YXZ')

  const apply = () => {
    euler.set(-v.pitch, v.yaw, 0)
    camera.quaternion.setFromEuler(euler)
    tmp.set(0, 0, v.distance).applyQuaternion(camera.quaternion)
    camera.position.copy(v.pivot).add(tmp)
    camera.updateMatrixWorld()
    hooks.changed()
  }
  const keepIn = () => {
    if (!bounds.isEmpty()) bounds.clampPoint(v.pivot, v.pivot)
  }
  const limits = () => [home.distance * NEAR, home.distance * FAR] as const

  // the eased moves: a jump to a view, and wheel notches not yet zoomed
  let jump: { from: View; to: View; t0: number } | null = null
  let notches = { log: 0, anchor: null as THREE.Vector3 | null }
  let last = performance.now()
  const stop = () => {
    jump = null
    notches.log = 0
  }

  // ---- the moves, each at once
  const orbit = (dx: number, dy: number) => {
    v.yaw = wrapAngle(v.yaw - dx * ORBIT)
    v.pitch = THREE.MathUtils.clamp(v.pitch + dy * ORBIT, -Math.PI / 2, Math.PI / 2)
    apply()
  }
  // the view moved so its content moves by (cx, cy) px: what is under the cursor at the pivot's depth stays
  // under it
  const pan = (cx: number, cy: number) => {
    const perPx = (2 * v.distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, el.clientHeight)
    right.set(1, 0, 0).applyQuaternion(camera.quaternion)
    up.set(0, 1, 0).applyQuaternion(camera.quaternion)
    v.pivot.addScaledVector(right, -cx * perPx).addScaledVector(up, cy * perPx)
    keepIn()
    apply()
  }
  // a zoom by `f` (> 1 out); in, toward `anchor` (a point that stays where it is on screen), out, the pivot
  // back toward home. False if a limit held it
  const zoom = (f: number, anchor: THREE.Vector3 | null) => {
    const [near, far] = limits()
    const d = v.distance
    const d2 = THREE.MathUtils.clamp(d * f, near, far)
    if (Math.abs(d2 - d) < 1e-9) return false
    const k = d2 / d
    if (k < 1 && anchor) v.pivot.sub(anchor).multiplyScalar(k).add(anchor)
    else if (k > 1 && d < home.distance) {
      const s = Math.min(1, Math.log(k) / Math.log(home.distance / d))
      v.pivot.lerp(home.pivot, s)
    }
    v.distance = d2
    keepIn()
    apply()
    return true
  }

  const ndc = (x: number, y: number) => {
    const r = el.getBoundingClientRect()
    return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2)
  }
  // the zoom's anchor: the figure under (x, y), kept while one zoom goes on at one place, so a pinch does
  // not hop between the figure and the background
  let anchorAt = { x: NaN, y: NaN, t: -Infinity, p: null as THREE.Vector3 | null }
  const anchor = (x: number, y: number, t: number) => {
    if (t - anchorAt.t > ANCHOR_GAP || Math.hypot(x - anchorAt.x, y - anchorAt.y) > 3)
      anchorAt = { x, y, t, p: hooks.pick(ndc(x, y)) }
    anchorAt.t = t
    return anchorAt.p
  }

  // ---- mouse, pen and touch
  type Mode = 'orbit' | 'pan' | 'dolly'
  let drag: {
    id: number
    mode: Mode
    x: number
    y: number
    x0: number
    y0: number
    moved: boolean
    click: boolean
    anchor: THREE.Vector3 | null
  } | null = null
  const touches = new Map<number, { x: number; y: number }>()
  let two: { gap: number; x: number; y: number } | null = null // two fingers down: their gap and middle
  let spent = false // touch: a pinch happened, so no finger orbits until all are up

  const modeOf = (e: PointerEvent): Mode | null => {
    const ctrl = e.ctrlKey || e.metaKey
    if (e.button === 0 || e.button === 1) return ctrl ? 'dolly' : e.shiftKey ? 'pan' : 'orbit'
    if (e.button === 2) return ctrl ? 'dolly' : 'pan'
    return null
  }
  // the drag keeps coming to the viewer outside it (a pointer the browser no longer tracks cannot be held)
  const capture = (e: PointerEvent) => {
    try {
      el.setPointerCapture(e.pointerId)
    } catch {
      // the drag still works while over the viewer
    }
  }
  const onDown = (e: PointerEvent) => {
    el.focus({ preventScroll: true })
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touches.size === 2) {
        drag = null // the first finger's orbit (or tap) gives way to the pinch
        spent = true
        two = twoOf()
      }
      if (touches.size !== 1 || spent) {
        capture(e)
        return
      }
    }
    const mode = modeOf(e)
    if (!mode || drag) return
    e.preventDefault()
    stop()
    capture(e)
    drag = {
      id: e.pointerId,
      mode,
      x: e.clientX,
      y: e.clientY,
      x0: e.clientX,
      y0: e.clientY,
      moved: false,
      click: e.button === 0 && !e.shiftKey && !e.ctrlKey && !e.metaKey,
      anchor: mode === 'dolly' ? hooks.pick(ndc(e.clientX, e.clientY)) : null,
    }
  }
  const twoOf = () => {
    const [a, b] = [...touches.values()]
    return { gap: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  }
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touches.size === 2 && two) {
        const now = twoOf()
        stop()
        if (now.gap > 0 && two.gap > 0) zoom(two.gap / now.gap, anchor(now.x, now.y, e.timeStamp))
        pan(now.x - two.x, now.y - two.y)
        two = now
        return
      }
    }
    if (!drag || e.pointerId !== drag.id) return
    let dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < CLICK) return
      drag.moved = true
      dx = e.clientX - drag.x0
      dy = e.clientY - drag.y0
    }
    drag.x = e.clientX
    drag.y = e.clientY
    if (drag.mode === 'orbit') orbit(dx, dy)
    else if (drag.mode === 'pan') pan(dx, dy)
    else zoom(Math.exp(dy * DOLLY), drag.anchor)
  }
  const onUp = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      touches.delete(e.pointerId)
      two = touches.size === 2 ? twoOf() : null
      if (touches.size === 0) spent = false
    }
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
    if (!drag || e.pointerId !== drag.id) return
    const { moved, click } = drag
    drag = null
    if (!moved && click && e.type === 'pointerup') hooks.click(ndc(e.clientX, e.clientY), e)
  }
  const onMenu = (e: Event) => e.preventDefault() // a right drag pans
  // a middle press would start the browser's autoscroll
  const onAux = (e: PointerEvent) => {
    if (e.button === 1) e.preventDefault()
  }

  // ---- wheel and trackpad
  const read = wheelReader()
  const onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const m = read(e)
    jump = null
    if ('pan' in m) {
      notches.log = 0
      pan(-m.pan[0], -m.pan[1])
      return
    }
    const a = anchor(e.clientX, e.clientY, e.timeStamp)
    if (m.notch) {
      // a notch adds to the zoom still to come; a turn of the wheel the other way starts again
      if (Math.sign(notches.log) !== Math.sign(Math.log(m.zoom))) notches.log = 0
      notches = { log: notches.log + Math.log(m.zoom), anchor: a }
    } else {
      notches.log = 0
      zoom(m.zoom, a)
    }
  }

  el.addEventListener('pointerdown', onDown)
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onUp)
  el.addEventListener('contextmenu', onMenu)
  el.addEventListener('auxclick', onAux as EventListener)
  el.addEventListener('mousedown', onAux as EventListener)
  el.addEventListener('wheel', onWheel, { passive: false })

  const copy = (w: View): View => ({ ...w, pivot: w.pivot.clone() })
  const go = (to: View, instant = false) => {
    notches.log = 0
    if (instant) {
      jump = null
      Object.assign(v, copy(to))
      apply()
      return
    }
    jump = { from: copy(v), to: copy(to), t0: performance.now() }
  }
  const framing = (box: THREE.Box3, yaw: number, pitch: number): View => {
    const centre = box.getCenter(new THREE.Vector3())
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, yaw, 0, 'YXZ'))
    const inv = q.clone().invert()
    const ty = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2),
      tx = ty * camera.aspect
    // the distance at which every corner is inside the view: |x| <= tx (d - z), |y| <= ty (d - z) in the
    // view's own axes, z toward the viewer
    let d = 0
    for (let i = 0; i < 8; i++) {
      tmp
        .set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
        .sub(centre)
        .applyQuaternion(inv)
      d = Math.max(d, tmp.z + Math.abs(tmp.x) / tx, tmp.z + Math.abs(tmp.y) / ty)
    }
    return { pivot: centre, distance: Math.max(d * MARGIN, 0.3), yaw, pitch }
  }

  return {
    goal: () => copy(jump ? jump.to : v),
    go,
    framing,
    frame: (box) => go(framing(box, v.yaw, v.pitch)),
    turn: (yaw, pitch) => go({ ...copy(v), yaw, pitch }),
    orbitBy(dYaw, dPitch) {
      const to = jump ? jump.to : v
      go({
        ...copy(to),
        yaw: to.yaw + dYaw,
        pitch: THREE.MathUtils.clamp(to.pitch + dPitch, -Math.PI / 2, Math.PI / 2),
      })
    },
    zoomBy(f) {
      jump = null
      notches = { log: notches.log + Math.log(f), anchor: null }
    },
    setHome(h) {
      home = copy(h)
    },
    setBounds(b) {
      bounds = b.clone()
      keepIn()
    },
    apply,
    update(now) {
      const dt = Math.min(now - last, 50)
      last = now
      if (jump) {
        const u = Math.min(1, (now - jump.t0) / SMOOTH)
        const s = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2 // ease in and out
        const { from, to } = jump
        v.pivot.lerpVectors(from.pivot, to.pivot, s)
        v.distance = from.distance * Math.pow(to.distance / from.distance, s)
        v.yaw = from.yaw + wrapAngle(to.yaw - from.yaw) * s // the shorter way round
        v.pitch = from.pitch + (to.pitch - from.pitch) * s
        if (u >= 1) {
          jump = null
          v.yaw = wrapAngle(v.yaw)
        }
        apply()
      }
      if (notches.log !== 0) {
        const part = Math.abs(notches.log) < 1e-3 ? notches.log : notches.log * (1 - Math.exp(-dt / NOTCH))
        notches.log -= part
        if (!zoom(Math.exp(part), notches.anchor)) notches.log = 0 // at a limit: the rest is dropped
      }
    },
    dispose() {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      el.removeEventListener('contextmenu', onMenu)
      el.removeEventListener('auxclick', onAux as EventListener)
      el.removeEventListener('mousedown', onAux as EventListener)
      el.removeEventListener('wheel', onWheel)
    },
  }
}

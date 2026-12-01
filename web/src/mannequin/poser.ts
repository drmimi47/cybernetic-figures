import * as THREE from 'three'
import { wrapAngle } from '../geometry'
import { RINGS } from '../rings'
import { Head, type Joint, Mannequin, Pelvis, Torso } from '../vendor/mannequin/index.js'

// Posing the Participant type card's mannequin with a gumball (ADR 0054, 0079, 0081), as in JustSketchMe or
// Cascadeur: mannequin.js's posture editor (src/editor/posture-editor.js, GPL-3.0, vendor/mannequin/README.md)
// ported to one figure in a viewer that is not the page. A click selects a part and puts a gumball on its
// joint (a drag from the part turns the view, ADR 0084): a sphere with a ring for each of its axes (x red, y
// green, z blue, in the part's own frame) and an outer ring facing the view, on every part. Dragging a ring
// turns the part about that axis toward the cursor; the outer ring spins it about the line of sight. Only the
// part selected turns (the head with its neck, which the library keeps as one), unless inverse kinematics is
// on: then the parts above it, up to the torso or pelvis, turn too so the point held follows the cursor.
// Turns stay within the body's limits while biological constraints are on (a ring the limits hold still is
// drawn faint), and go anywhere while they are off. The editor's posture Get / Set / Export, Add / Remove
// figure and Move X / Y / Z controls are left out of the workbench.

/** An axis of the selected part. */
export type Axis = 'x' | 'y' | 'z'
/** What a drag holds: an axis ring, or the outer ring (`spin`). */
export type Handle = Axis | 'spin'

export interface PoseOptions {
  /** A ring dragged turns the parts above the selected one too, up to the torso or pelvis. */
  ik: boolean
  /** Keep the parts within the body's limits. */
  constraints: boolean
}

/** The selected part, the names of its turns about x, y and z, and the axes the body's limits hold still. */
export interface Selected {
  part: string
  label: string
  axes: Record<Axis, string>
  locked: Record<Axis, boolean>
}

const EPS = 0.00001
const TINT = new THREE.Color(0x1971c2) // index.css --accent: the selected part, as selected seeds
const SHADE = 0.55 // how far a selected part moves toward TINT
const RADIUS = 64 // px: the gumball's radius on screen, whatever the zoom
const SPIN = 1.22 // the spin ring's radius, as a multiple of the sphere's
const LINE = 0.024 // a ring's thickness, as a multiple of the sphere's radius (about 1.5 px); twice under the cursor
const REACH = 0.14 // how far from a ring a press still takes it, likewise
const SPIN_STEP = 2 // degrees: the spin ring turns a part this much at a time, each within the body's limits
const FAINT = 0.3 // a ring's opacity while another is held, or while the body's limits hold it still

// every part and the names of its turns about x, y and z (the editor's names, one word per kind of turn:
// the head's nod is a tilt, ADR 0081; a knee's or an elbow's turns besides its bend move only with
// biological constraints off)
const PARTS: [string, string, string, string][] = [
  ['body', 'tilt', 'turn', 'bend'],
  ['pelvis', 'tilt', 'turn', 'bend'],
  ['torso', 'tilt', 'turn', 'bend'],
  ['neck', 'tilt', 'turn', 'tilt'],
  ['head', 'tilt', 'turn', 'tilt'],
  ...(['l', 'r'] as const).flatMap((s): [string, string, string, string][] => [
    [`${s}_leg`, 'straddle', 'turn', 'raise'],
    [`${s}_knee`, 'tilt', 'turn', 'bend'],
    [`${s}_ankle`, 'tilt', 'turn', 'bend'],
    [`${s}_arm`, 'straddle', 'turn', 'raise'],
    [`${s}_elbow`, 'tilt', 'turn', 'bend'],
    [`${s}_wrist`, 'bend', 'turn', 'tilt'],
    ...[0, 1, 2, 3, 4].flatMap((i): [string, string, string, string][] =>
      ['finger', 'mid', 'tip'].map((p) => [`${s}_${p}_${i}`, 'straddle', 'turn', 'bend']),
    ),
  ]),
]
const FINGERS = ['thumb', 'index finger', 'middle finger', 'ring finger', 'little finger']
const AXES = ['z', 'x', 'y'] as const // the order a part above the selected one tries them in (inverse kinematics)

/** "l_mid_1" -> "Left index finger, middle". */
function labelOf(part: string): string {
  const m = /^([lr])_(\w+?)(?:_(\d))?$/.exec(part)
  if (!m) return part[0].toUpperCase() + part.slice(1)
  const side = m[1] === 'l' ? 'Left' : 'Right'
  if (m[3] === undefined) return `${side} ${m[2]}`
  const finger = FINGERS[+m[3]]
  return `${side} ${finger}${m[2] === 'mid' ? ', middle' : m[2] === 'tip' ? ', tip' : ''}`
}

/** The model's part `name` (fingers' middle and tip phalanges are their `mid` and `tip`). */
function partOf(model: Mannequin, name: string): Joint {
  const m = /^([lr])_(mid|tip)_(\d)$/.exec(name)
  const parts = model as unknown as Record<string, Joint>
  return m ? parts[`${m[1]}_finger_${m[3]}`][m[2] as 'mid' | 'tip']! : parts[name]
}

/** The joints that turn as `joint`: the head with its neck (the library saves one turn for both). */
const together = (joint: Joint) => (joint instanceof Head && joint.parentJoint ? [joint, joint.parentJoint] : [joint])

/** Whether the body's limits hold `joint` still about `a` (a knee's or an elbow's sideways turn). */
const lockedAbout = (joint: Joint, a: Axis) => !joint.biologicallyImpossibleLevel && joint.minRot[a] === joint.maxRot[a]

export interface Poser {
  /** The gumball, drawn over the figure in a scene of its own. */
  gumball: THREE.Object3D
  /** A press at `ndc` (normalised device coordinates): takes the selected part's ring under it; true if it
   *  did (anything else is the view's to turn, ADR 0084). */
  grab(ndc: THREE.Vector2): boolean
  /** A click at `ndc`: selects the part under it; inside the gumball keeps the part selected; elsewhere
   *  selects nothing. True if it was on the figure or the gumball. */
  click(ndc: THREE.Vector2): boolean
  /** Whether a ring is held. */
  holding(): boolean
  /** The cursor at `ndc`, no button pressed: what a press there would take ('part': a part not selected),
   *  null if nothing; the ring under it is drawn thicker. */
  hover(ndc: THREE.Vector2): Handle | 'part' | null
  /** The cursor moved while a ring is held. */
  drag(ndc: THREE.Vector2): void
  /** Lets go; the part stays selected. */
  release(): void
  /** Selects nothing. */
  deselect(): void
  /** The selected part's own box (its mesh, not the parts it carries), null if none: what the view frames. */
  focus(): THREE.Box3 | null
  /** Turns the part held toward the cursor (once a frame); true while a ring is held. */
  step(): boolean
  /** Puts the gumball on the selected part, RADIUS px across in a view `height` px high. */
  place(height: number): void
  /** A point of the selected part's ring about `axis` (world), at `t` radians round it; a larger `t` is a
   *  positive turn about the axis. Null with no part selected. For the live demo's cursor (demo/probe.ts). */
  ringPoint(axis: Axis, t: number): THREE.Vector3 | null
  /** The selected part's name (PARTS), null if none. */
  selectedPart(): string | null
  options: PoseOptions
  dispose(): void
}

/** A poser for `model`, seen by `camera`; `onSelect` hears each part selected (null: none), `onHandle` the
 *  ring under the cursor or held (null: none). */
export function createPoser(
  model: Mannequin,
  camera: THREE.PerspectiveCamera,
  onSelect: (s: Selected | null) => void,
  onHandle: (h: Handle | null) => void,
): Poser {
  const names = new Map<THREE.Object3D, string>() // part -> its name in PARTS
  const axesOf = new Map<Joint, Selected['axes']>()
  for (const [name, x, y, z] of PARTS) {
    const j = partOf(model, name)
    names.set(j, name)
    axesOf.set(j, { x, y, z })
  }
  const options: PoseOptions = { ik: false, constraints: true }
  const mouse = new THREE.Vector2()
  const ray = new THREE.Raycaster()
  const dragPoint = new THREE.Vector3() // where the ring was taken, in the selected part's frame
  const gb = createGumball()
  let selected: Joint | null = null
  let held: Handle | null = null
  let lit: Handle | null = null // the ring reported to onHandle
  let spinFrom = 0 // the cursor's angle about the joint on screen, at the last spin step
  let viewHeight = 1
  const saved = new Map<THREE.MeshStandardMaterial, THREE.Color>()

  // the part a hit mesh belongs to: its nearest ancestor in PARTS; the neck moves with the head and the
  // pelvis with the body, as in the editor
  const hitPart = (o: THREE.Object3D | null): Joint | null => {
    for (; o && o !== model; o = o.parent) {
      const name = names.get(o)
      if (name === 'neck') return model.head
      if (name === 'pelvis') return model.body
      if (name) return o as Joint
    }
    return null
  }

  const highlight = (joint: Joint, on: boolean) =>
    joint.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      for (const mat of (Array.isArray(o.material) ? o.material : [o.material]) as THREE.MeshStandardMaterial[]) {
        if (on) {
          saved.set(mat, mat.color.clone())
          mat.color.lerp(TINT, SHADE)
        } else if (saved.has(mat)) mat.color.copy(saved.get(mat)!)
      }
    })

  // how far `joint` is from a possible posture: its own test, or how far its turns are past their limits
  const impossibility = (joint: Joint) => {
    if (joint.biologicallyImpossibleLevel) return joint.biologicallyImpossibleLevel()
    let over = 0
    for (const a of AXES) over += Math.max(0, joint.minRot[a] - joint[a], joint[a] - joint.maxRot[a])
    return over
  }

  // `joints` turned by `turn`, unless biological constraints are on and that leaves one of them outside the
  // body's limits and no nearer to them than it was: false, and nothing turned, if so (the last joint is the
  // one furthest up)
  const within = (joints: Joint[], turn: () => void) => {
    const was = joints.map((j) => j.quaternion.clone())
    const before = options.constraints ? joints.map(impossibility) : []
    turn()
    joints.at(-1)!.updateMatrixWorld(true)
    if (!options.constraints) return true
    const kept = joints.every((j, i) => {
      const after = impossibility(j)
      return after <= EPS || after < before[i] - EPS
    })
    if (kept) return true
    joints.forEach((j, i) => j.quaternion.copy(was[i]))
    joints.at(-1)!.updateMatrixWorld(true)
    return false
  }

  // turn `joint` by `angle` degrees about its own axis `a` (the head shares it with its neck)
  const relativeTurn = (joint: Joint, a: Axis, angle: number) => {
    const parts = together(joint)
    return within(parts, () => {
      for (const j of parts) j[a] += angle / parts.length
    })
  }

  // turn `joint` by `angle` (radians) about the world direction `axis`
  const turnAbout = (joint: Joint, axis: THREE.Vector3, angle: number) => {
    const parts = together(joint)
    const [head, neck] = parts
    const local = axis
      .clone()
      .applyQuaternion(parts.at(-1)!.parent!.getWorldQuaternion(new THREE.Quaternion()).invert())
    const spun = new THREE.Quaternion().setFromAxisAngle(local, angle)
    return within(parts, () => {
      if (!neck) head.quaternion.premultiply(spun)
      else {
        // head and neck turned alike, so that the two together turn by `angle`
        const both = spun.multiply(neck.quaternion.clone().multiply(head.quaternion))
        head.quaternion.slerpQuaternions(new THREE.Quaternion(), both, 0.5)
        neck.quaternion.copy(head.quaternion)
      }
    })
  }

  // how much nearer (> 0) the point held comes to the cursor on screen when `joint` turns by `angle` about
  // its axis `a`; the turn is kept only if `keepIfNearer` and it does come nearer
  const kinematic2D = (joint: Joint, a: Axis, angle: number, keepIfNearer = false) => {
    const onScreen = () => selected!.localToWorld(dragPoint.clone()).project(camera)
    const before = mouse.distanceTo(new THREE.Vector2().copy(onScreen()))
    const parts = together(joint)
    const was = parts.map((j) => j.quaternion.clone())
    if (!relativeTurn(joint, a, angle)) return 0
    const nearer = before - mouse.distanceTo(new THREE.Vector2().copy(onScreen()))
    if (keepIfNearer && nearer > 0) return nearer
    parts.forEach((j, i) => j.quaternion.copy(was[i]))
    parts.at(-1)!.updateMatrixWorld(true)
    return nearer
  }

  const inverseKinematics = (joint: Joint, axis: Axis, step: number) => {
    const up = kinematic2D(joint, axis, 0.001),
      down = kinematic2D(joint, axis, -0.001)
    if (up > 0 || down > 0) kinematic2D(joint, axis, up < down ? -step : step, true)
  }

  // the parts above `joint` that inverse kinematics turns too: up to the torso or pelvis (the head's neck
  // turns with the head)
  const above = (joint: Joint) => {
    const chain: Joint[] = []
    for (let j = together(joint).at(-1)!.parentJoint; j; j = j.parentJoint) {
      if (j instanceof Mannequin || j instanceof Pelvis || j instanceof Torso || j === model.body) break
      chain.push(j)
    }
    return chain
  }

  // the cursor's angle (radians) about the selected joint, on screen
  const screenAngle = () => {
    const c = selected!.getWorldPosition(new THREE.Vector3()).project(camera)
    return Math.atan2(mouse.y - c.y, (mouse.x - c.x) * camera.aspect)
  }

  // the ring under the cursor, if a part is selected: the spin ring, or an axis ring's near half
  const ringAt = () => {
    if (!selected) return null
    const centre = gb.root.position
    const eye = camera.position.clone().sub(centre).normalize()
    const picks = gb.rings.map((r) => r.pick)
    for (const h of ray.intersectObjects(picks, false)) {
      const handle = h.object.userData.handle as Handle
      if (handle !== 'spin' && h.point.clone().sub(centre).dot(eye) < -0.15 * gb.root.scale.x) continue
      return { handle, point: h.point }
    }
    return null
  }

  // the ring under the cursor or held drawn thicker (the others faint while one is held), the rings the
  // body's limits hold still faint, and the ring reported
  const light = (h: Handle | null) => {
    for (const r of gb.rings) {
      const on = r.handle === h
      const locked = r.handle !== 'spin' && options.constraints && !!selected && lockedAbout(selected, r.handle)
      r.line.geometry = on ? r.thick : r.thin
      ;(r.line.material as THREE.MeshBasicMaterial).opacity = (held && !on) || locked ? FAINT : 1
    }
    if (h !== lit) onHandle((lit = h))
  }

  const select = (part: Joint) => {
    if (part === selected) return
    if (selected) highlight(selected, false)
    selected = part
    highlight(part, true)
    const name = names.get(part)!
    const locked = { x: lockedAbout(part, 'x'), y: lockedAbout(part, 'y'), z: lockedAbout(part, 'z') }
    onSelect({ part: name, label: labelOf(name), axes: axesOf.get(part)!, locked })
  }

  const place = (height: number) => {
    viewHeight = height
    gb.root.visible = !!selected
    if (!selected) return
    selected.updateWorldMatrix(true, false)
    selected.getWorldPosition(gb.root.position)
    selected.getWorldQuaternion(gb.frame.quaternion)
    gb.facing.quaternion.copy(camera.quaternion)
    const d = camera.position.distanceTo(gb.root.position)
    gb.root.scale.setScalar((RADIUS * 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / height)
    gb.root.updateMatrixWorld(true)
    light(held ?? lit) // the constraints may have been ticked or unticked since
  }

  const release = () => {
    held = null
    light(null)
  }
  const deselect = () => {
    release()
    if (selected) highlight(selected, false)
    selected = null
    gb.root.visible = false
    onSelect(null)
  }

  return {
    gumball: gb.root,
    options,
    grab(ndc) {
      mouse.copy(ndc)
      if (selected) place(viewHeight)
      ray.setFromCamera(mouse, camera)
      const ring = ringAt()
      if (ring) {
        held = ring.handle
        dragPoint.copy(selected!.worldToLocal(ring.point.clone()))
        if (held === 'spin') spinFrom = screenAngle()
        light(held)
        return true
      }
      return false
    },
    click(ndc) {
      mouse.copy(ndc)
      if (selected) place(viewHeight)
      ray.setFromCamera(mouse, camera)
      const hit = ray.intersectObject(model, true).find((h) => hitPart(h.object))
      if (hit) {
        select(hitPart(hit.object)!)
        place(viewHeight)
        return true
      }
      // inside the sphere, between the rings: a near miss keeps the part
      if (selected && ray.intersectObject(gb.ball, false).length > 0) return true
      deselect()
      return false
    },
    holding: () => !!held,
    hover(ndc) {
      if (held) return held
      mouse.copy(ndc)
      ray.setFromCamera(mouse, camera)
      const ring = ringAt()
      const part = !ring && ray.intersectObject(model, true).find((h) => hitPart(h.object))
      const under = ring ? ring.handle : part && hitPart(part.object) !== selected ? 'part' : null
      light(under === 'part' ? null : under)
      return under
    },
    drag(ndc) {
      mouse.copy(ndc)
    },
    release,
    deselect,
    focus: () => (selected ? new THREE.Box3().setFromObject(selected.image) : null),
    step() {
      if (!selected || !held) return false
      if (held === 'spin') {
        const now = screenAngle()
        const d = wrapAngle(now - spinFrom) // the shorter way round
        spinFrom = now
        const toViewer = camera.getWorldDirection(new THREE.Vector3()).negate()
        const n = Math.ceil(Math.abs(THREE.MathUtils.radToDeg(d)) / SPIN_STEP)
        for (let i = 0; i < n; i++) if (!turnAbout(selected, toViewer, d / n)) break
        return true
      }
      // at each step size, the part about its ring's axis first, then (inverse kinematics) the parts above
      // it every way
      const chain = options.ik ? above(selected) : []
      for (let step = 5; step > 0.1; step *= 0.75) {
        inverseKinematics(selected, held, step)
        for (const j of chain) for (const a of AXES) inverseKinematics(j, a, step)
      }
      return true
    },
    place,
    ringPoint(axis, t) {
      if (!selected) return null
      place(viewHeight)
      // the ring lies across its axis: u x v = the axis, so t grows with a positive turn
      const [u, v] = RING_BASIS[axis]
      return gb.frame.localToWorld(u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t)))
    },
    selectedPart: () => (selected ? names.get(selected)! : null),
    dispose() {
      release()
      if (selected) highlight(selected, false)
      selected = null
      gb.root.removeFromParent()
      gb.root.traverse((o) => {
        if (o instanceof THREE.Mesh) o.material.dispose()
      })
      for (const r of gb.rings) {
        r.thin.dispose()
        r.thick.dispose()
        r.pick.geometry.dispose()
      }
      ;(gb.frame.children[0] as THREE.Mesh).geometry.dispose()
      gb.ball.geometry.dispose()
      gb.outline.geometry.dispose()
    },
  }
}

const RING_BASIS: Record<Axis, [THREE.Vector3, THREE.Vector3]> = {
  x: [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)],
  y: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)],
  z: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)],
}

interface Ring {
  handle: Handle
  /** What is drawn: `thin`, or `thick` under the cursor. */
  line: THREE.Mesh
  thin: THREE.TorusGeometry
  thick: THREE.TorusGeometry
  /** Wider and not drawn: what a press takes. */
  pick: THREE.Mesh
}

/** The gumball, radius 1 (scaled to RADIUS px by `place`): a faint sphere, whose depth hides the far half of
 *  each axis ring (`frame`, turned as the part), and its outline and the spin ring facing the view
 *  (`facing`). */
function createGumball() {
  const root = new THREE.Group()
  root.visible = false
  const frame = new THREE.Group()
  const facing = new THREE.Group()
  root.add(frame, facing)
  const ink = (color: THREE.ColorRepresentation, opacity = 1) =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false })
  const unseen = new THREE.MeshBasicMaterial({ visible: false })
  // drawn first, writing depth, just inside the rings so they do not flicker against it
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(1 - 2 * LINE, 32, 16),
    new THREE.MeshBasicMaterial({ color: 0x868e96, transparent: true, opacity: 0.12, toneMapped: false }),
  )
  frame.add(sphere)
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), unseen) // a click inside the sphere keeps the part
  frame.add(ball)
  const outline = new THREE.Mesh(new THREE.TorusGeometry(1, LINE / 2, 6, 96), ink(0x868e96, 0.6))
  facing.add(outline)
  const rings: Ring[] = (['x', 'y', 'z', 'spin'] as const).map((handle) => {
    const r = handle === 'spin' ? SPIN : 1
    const thin = new THREE.TorusGeometry(r, LINE, 6, 96)
    const line = new THREE.Mesh(thin, ink(RINGS[handle]))
    line.renderOrder = 1
    const pick = new THREE.Mesh(new THREE.TorusGeometry(r, REACH, 6, 48), unseen)
    pick.userData.handle = handle
    if (handle === 'x') line.rotation.y = pick.rotation.y = Math.PI / 2 // a torus lies about its own z
    if (handle === 'y') line.rotation.x = pick.rotation.x = Math.PI / 2
    ;(handle === 'spin' ? facing : frame).add(line, pick)
    return { handle, line, thin, thick: new THREE.TorusGeometry(r, 2 * LINE, 6, 96), pick }
  })
  return { root, frame, facing, rings, ball, outline }
}

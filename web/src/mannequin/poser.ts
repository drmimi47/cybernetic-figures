import * as THREE from 'three'
import { Ankle, Head, type Joint, Mannequin, Pelvis, Torso, Wrist } from '../vendor/mannequin/index.js'

// Posing the Seeds card's mannequin by dragging its parts (ADR 0054): mannequin.js's posture editor
// (src/editor/posture-editor.js, GPL-3.0, vendor/mannequin/README.md) ported to one figure in a viewer that
// is not the page. Grab a part and drag: the part turns about one of its axes (the chosen one, or with none
// chosen the mouse button's: left, right, middle) toward the cursor, within the body's limits unless
// biological constraints are off; with inverse kinematics on, the parts above it up to the torso or pelvis
// turn too. The editor's posture Get / Set / Export, Add / Remove figure and Move X / Y / Z controls are
// left out of the workbench for now (the moves are kept here, unused).

/** A rotation about one of the grabbed part's axes, or a move of the whole figure along one. */
export type PoseMode = 'x' | 'y' | 'z' | 'move-x' | 'move-y' | 'move-z' | null

export interface PoseOptions {
  /** Turn the parts above the grabbed one too, up to the torso or pelvis. */
  ik: boolean
  /** Keep the parts within the body's limits. */
  constraints: boolean
  /** What a drag does; null: the mouse button chooses the axis (left z, right x, middle y). */
  mode: PoseMode
}

/** The grabbed part and the names of its turns about z, x and y ('' where it does not turn). */
export interface Grabbed {
  part: string
  label: string
  axes: { z: string; x: string; y: string }
}

const EPS = 0.00001
const TINT = new THREE.Color(0x1971c2) // index.css --accent: the selected part, as selected seeds
const SHADE = 0.55 // how far a selected part moves toward TINT

// every part and the names of its turns about x, y and z (the editor's table)
const PARTS: [string, string, string, string][] = [
  ['body', 'tilt', 'turn', 'bend'],
  ['pelvis', 'tilt', 'turn', 'bend'],
  ['torso', 'tilt', 'turn', 'bend'],
  ['neck', 'tilt', 'turn', 'nod'],
  ['head', 'tilt', 'turn', 'nod'],
  ...(['l', 'r'] as const).flatMap((s): [string, string, string, string][] => [
    [`${s}_leg`, 'straddle', 'turn', 'raise'],
    [`${s}_knee`, '', '', 'bend'],
    [`${s}_ankle`, 'tilt', 'turn', 'bend'],
    [`${s}_arm`, 'straddle', 'turn', 'raise'],
    [`${s}_elbow`, '', '', 'bend'],
    [`${s}_wrist`, 'tilt', 'turn', 'bend'],
    [`${s}_finger_0`, 'straddle', 'turn', 'bend'],
    ...[1, 2, 3, 4].map((i): [string, string, string, string] => [`${s}_finger_${i}`, 'straddle', '', 'bend']),
    ...[0, 1, 2, 3, 4].map((i): [string, string, string, string] => [`${s}_mid_${i}`, '', '', 'bend']),
    ...[0, 1, 2, 3, 4].map((i): [string, string, string, string] => [`${s}_tip_${i}`, '', '', 'bend']),
  ]),
]
const FINGERS = ['thumb', 'index finger', 'middle finger', 'ring finger', 'little finger']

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

export interface Poser {
  /** Grabs the part under `ndc` (normalised device coordinates) with `buttons` pressed; false if none. */
  grab(ndc: THREE.Vector2, buttons: number): boolean
  /** The cursor moved while a part is held. */
  drag(ndc: THREE.Vector2, buttons: number): void
  release(): void
  /** Turns the held part toward the cursor (once a frame); true while a part is held. */
  step(): boolean
  options: PoseOptions
  dispose(): void
}

/** A poser for `model`, seen by `camera`; `onGrab` hears each part grabbed. */
export function createPoser(model: Mannequin, camera: THREE.Camera, onGrab: (g: Grabbed) => void): Poser {
  const names = new Map<THREE.Object3D, string>() // part -> its name in PARTS
  const axesOf = new Map<Joint, Grabbed['axes']>()
  for (const [name, x, y, z] of PARTS) {
    const j = partOf(model, name)
    names.set(j, name)
    axesOf.set(j, { x, y, z })
  }
  const options: PoseOptions = { ik: false, constraints: true, mode: 'y' }
  const mouse = new THREE.Vector2()
  const ray = new THREE.Raycaster()
  const dragPoint = new THREE.Vector3() // where the part was grabbed, in its own frame
  const gauge = createGauge()
  let held: Joint | null = null
  let buttons = 0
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
      if (!(o instanceof THREE.Mesh) || o === gauge || gauge.children.includes(o)) return
      for (const mat of (Array.isArray(o.material) ? o.material : [o.material]) as THREE.MeshStandardMaterial[]) {
        if (on) {
          saved.set(mat, mat.color.clone())
          mat.color.lerp(TINT, SHADE)
        } else if (saved.has(mat)) mat.color.copy(saved.get(mat)!)
      }
    })

  // a rotation is read in the order that keeps the chosen axis the last one applied (the editor's)
  const reorder = () => {
    if (!held) return
    const order = { z: 'XYZ', x: 'YZX', y: 'ZXY' } as const
    const m = options.mode
    if (m === 'z' || m === 'x' || m === 'y') held.rotation.reorder(order[m])
  }

  // turn (or move) `joint` by `angle` (degrees, or units), unless that leaves the body's limits
  const relativeTurn = (joint: Joint, axis: string, angle: number) => {
    if (axis.startsWith('position.')) {
      joint.position[axis.slice(9) as 'x' | 'y' | 'z'] += angle
      return
    }
    const a = axis as 'x' | 'y' | 'z'
    if (joint.biologicallyImpossibleLevel) {
      if (options.constraints) {
        // the part's own test: keep the turn if it is possible or less impossible than before
        const before = joint.biologicallyImpossibleLevel()
        joint[a] += angle
        joint.updateMatrix()
        joint.updateWorldMatrix(true, false)
        const after = joint.biologicallyImpossibleLevel()
        if (after > EPS && after >= before - EPS) {
          joint[a] -= angle
          return
        }
      } else {
        joint.biologicallyImpossibleLevel()
        joint[a] += angle
      }
    } else {
      const val = joint[a] + angle,
        min = joint.minRot[a],
        max = joint.maxRot[a]
      if (options.constraints || min === max) {
        if (val < min - EPS && angle < 0) return
        if (val > max + EPS && angle > 0) return
        if (min === max) return
      }
      joint[a] = val
    }
    joint.updateMatrix()
  }

  // how much nearer (> 0) the grabbed point comes to the cursor on screen when `joint` turns by `angle`;
  // the turn is kept only if `keepIfNearer` and it does come nearer
  const kinematic2D = (joint: Joint, axis: string, angle: number, keepIfNearer = false) => {
    if (joint instanceof Wrist) axis = axis === 'x' ? 'z' : axis === 'z' ? 'x' : axis // the wrist's z and x swap
    const onScreen = () => held!.localToWorld(dragPoint.clone()).project(camera)
    const before = mouse.distanceTo(new THREE.Vector2().copy(onScreen()))
    const a = axis as 'x' | 'y' | 'z'
    const old = axis.startsWith('position.') ? 0 : joint[a]
    const oldPos = joint.position.clone()
    let oldParent = 0
    if (joint instanceof Head && joint.parentJoint) {
      // the head turns half itself, half at the neck
      oldParent = joint.parentJoint[a]
      relativeTurn(joint, axis, angle / 2)
      relativeTurn(joint.parentJoint, axis, angle / 2)
      joint.parentJoint.updateMatrixWorld(true)
    } else relativeTurn(joint, axis, angle)
    joint.updateMatrixWorld(true)
    const nearer = before - mouse.distanceTo(new THREE.Vector2().copy(onScreen()))
    if (keepIfNearer && nearer > 0) return nearer
    if (axis.startsWith('position.')) joint.position.copy(oldPos)
    else joint[a] = old
    if (joint instanceof Head && joint.parentJoint) joint.parentJoint[a] = oldParent
    joint.updateMatrixWorld(true)
    return nearer
  }

  const inverseKinematics = (joint: Joint, axis: string, step: number) => {
    const up = kinematic2D(joint, axis, 0.001),
      down = kinematic2D(joint, axis, -0.001)
    if (up > 0 || down > 0) kinematic2D(joint, axis, up < down ? -step : step, true)
  }

  const deselect = () => {
    gauge.removeFromParent()
    if (held) highlight(held, false)
    held = null
  }

  return {
    options,
    grab(ndc, b) {
      mouse.copy(ndc)
      buttons = b || 1
      deselect()
      ray.setFromCamera(mouse, camera)
      const hit = ray.intersectObject(model, true).find((h) => hitPart(h.object))
      const part = hit && hitPart(hit.object)
      if (!hit || !part) return false
      held = part
      highlight(part, true)
      dragPoint.copy(part.worldToLocal(hit.point.clone()))
      if (!options.mode?.startsWith('move')) {
        part.image.add(gauge)
        gauge.position.y = part instanceof Ankle ? 2 : 0
      }
      reorder()
      const name = names.get(part)!
      onGrab({ part: name, label: labelOf(name), axes: axesOf.get(part)! })
      return true
    },
    drag(ndc, b) {
      mouse.copy(ndc)
      buttons = b || 1
    },
    release() {
      buttons = 0
      deselect()
    },
    step() {
      if (!held || !buttons) return false
      const m = options.mode
      const free = m === null
      const spin = held instanceof Ankle ? Math.PI / 2 : 0
      gauge.rotation.set(0, 0, -spin)
      if (m === 'x' || (free && buttons & 2)) gauge.rotation.set(0, Math.PI / 2, 2 * spin)
      if (m === 'y' || (free && buttons & 4)) gauge.rotation.set(Math.PI / 2, 0, -Math.PI / 2)
      const moving = !!m?.startsWith('move')
      let joint: Joint | undefined = moving ? model.body : held
      do {
        for (let step = 5; step > 0.1; step *= 0.75) {
          if (m === 'z' || (free && buttons & 1)) inverseKinematics(joint, 'z', step)
          if (m === 'x' || (free && buttons & 2)) inverseKinematics(joint, 'x', step)
          if (m === 'y' || (free && buttons & 4)) inverseKinematics(joint, 'y', step)
          if (moving) inverseKinematics(joint, `position.${m!.slice(5)}`, step)
        }
        joint = joint.parentJoint
      } while (
        joint &&
        !(joint instanceof Mannequin) &&
        !(joint instanceof Pelvis) &&
        !(joint instanceof Torso) &&
        options.ik
      )
      return true
    },
    dispose() {
      deselect()
      gauge.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose()
          o.material.dispose()
        }
      })
      ;(gauge.material as THREE.MeshBasicMaterial).alphaMap?.dispose()
    },
  }
}

/** The editor's rotation gauge: a quarter disc with arrows at both ends, drawn on the held part about the
 *  axis it turns on, in the selection's colour. */
function createGauge(): THREE.Mesh {
  const gauge = new THREE.Mesh(
    new THREE.CircleGeometry(10, 32, (9 / 4) * Math.PI, Math.PI / 2),
    new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide,
      color: TINT,
      transparent: true,
      opacity: 0.6,
      alphaMap: gaugeTexture(),
      depthWrite: false,
    }),
  )
  const ink = new THREE.MeshBasicMaterial({ color: TINT })
  gauge.add(new THREE.Mesh(new THREE.TorusGeometry(10, 0.1, 8, 32, Math.PI / 2).rotateZ(Math.PI / 4), ink))
  gauge.add(new THREE.Mesh(new THREE.ConeGeometry(0.7, 3, 6).translate(-10, 0, 0).rotateZ((5 * Math.PI) / 4), ink))
  gauge.add(new THREE.Mesh(new THREE.ConeGeometry(0.7, 3, 6).translate(10, 0, 0).rotateZ((3 * Math.PI) / 4), ink))
  return gauge
}

/** The gauge's alpha: a radial fade with rings and spokes every 15°. */
function gaugeTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const r = size / 2
  const g = canvas.getContext('2d')!
  g.fillStyle = 'black'
  g.fillRect(0, 0, size, size)
  const grd = g.createRadialGradient(r, r, r / 2, r, r, r)
  grd.addColorStop(0, 'black')
  grd.addColorStop(1, 'gray')
  g.fillStyle = grd
  g.fillRect(1, 1, size - 2, size - 2)
  g.strokeStyle = 'white'
  g.lineWidth = 1
  g.beginPath()
  for (let rr = r; rr > 0; rr -= 25) g.arc(r, r, rr, Math.PI, 2 * Math.PI)
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI + (i / 12) * Math.PI
    g.moveTo(r, r)
    g.lineTo(r + r * Math.cos(a), r + r * Math.sin(a))
  }
  g.stroke()
  return new THREE.CanvasTexture(canvas)
}

import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Mannequin } from '../vendor/mannequin/index.js'

// The mannequin's head and neck (ADR 0059): a featureless sculpted head, as a display mannequin's, on a
// ball joint, in place of mannequin.js's head (eye sockets, nose, ears and a crown that widens like a
// cartoon's) and its neck (a thin stalk hidden in that head).
// - Size: measured proportions, not the library's. Head height (chin to crown) is about 1/7.5 of stature
//   for an adult or teenager and 1/6.4 for a child, whose head is larger for its height; width and depth
//   are fractions of that height.
// - Form: a display mannequin's head, after the author's reference. The cranium is a round dome; below
//   its widest level the head is sculpted into planes: the face is a flat plane meeting the sides at a
//   soft cheek edge, and the jaw narrows toward the chin (a rounded trapezoid in plan). The jaw line is
//   nearly flat and rises toward the back, under the ears, where the back of the jaw is shallower than
//   the skull, so the neck ball shows beneath it. The head leans back a little, so the face is upright and
//   the skull rounds out behind.
// - Neck: a ball, as the other joints are, centred on the head's joint (so it stays put as the head
//   turns), resting on the shoulders with the head's jaw over its top. The head is built upright in the
//   library's standing posture, which tips the head back 8°.
// - Eyes: none are drawn, but the head keeps where they would be and which way they look (`image.userData`
//   `eye` and `gaze`, in its own frame), for the visual field on the plan (Display > FOV or Vision z-buffer,
//   and the Sense step, ADR 0060, 0087).

const HEAD = { adult: 1 / 7.5, child: 1 / 6.4 } // head height, as a share of stature
const WIDTH = 0.66 // ear to ear, as a share of the head's height
const DEPTH = 0.8 // brow to back, as a share of the head's height
const CRANIUM = 0.6 // the head's widest level (the dome's base), as a share of its height up from the chin
const TAPER = 0.22 // the jaw this much narrower than the dome
const CHIN = 0.22 // at the jaw, the chin this much narrower than the back of the jaw
const NAPE = 0.2 // at the jaw, the back of the head this much shallower than the skull
const RISE = 0.12 // the jaw line this much higher under the ears than at the chin, as a share of the head's height
const LEAN = 0.04 // the crown this far back and the chin this far forward, as a share of the head's height
// superellipse exponents: the dome is round (2); below it, higher (flatter, with tighter rounded edges)
const FACE = 5 // across the face, at the jaw: a flat face plane, with a defined edge at the cheeks
const NAPE_ROUND = 2.6 // across the back, at the jaw: still nearly round
const JAW_LINE = 6 // from the widest level down: the sides stay full almost to a flat jaw line
const BALL = 0.5 // the neck ball's diameter, as a share of the head's width
const SEAT = 0.2 // the ball's centre above the top of the shoulders, as a share of its diameter
const JAW = 0.2 // the jaw's lowest point above the ball's centre, as a share of its diameter
const AHEAD = 0.04 // the head's middle in front of the ball, as a share of the head's height
const DETAIL = [72, 56] // segments round and from chin to crown
const EYES = 0.5 // the eyes' level, as a share of the head's height up from the chin (about mid-height)
const SOCKET = 0.012 // m: the eyes this far behind the face's surface

// sign-keeping power, for superellipses
const spow = (x: number, p: number) => Math.sign(x) * Math.abs(x) ** p

/** The head, `h` tall, `w` wide and `d` deep, its lowest point (the chin) on y = 0, facing +x with +y up
 *  (the library's head frame): smooth, with no seam. */
function headGeometry(h: number, w: number, d: number): THREE.BufferGeometry {
  const sphere = new THREE.SphereGeometry(1, DETAIL[0], DETAIL[1])
  const p = sphere.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const c = THREE.MathUtils.clamp(v.y, -1, 1) // the sphere's height: -1 jaw .. 1 crown
    const phi = Math.atan2(v.z, v.x) // round from the face
    // the dome round, the part below flattening into full sides and a flat jaw line; the change is gradual,
    // so no crease shows where they meet
    const pv = 2 + (JAW_LINE - 2) * THREE.MathUtils.smoothstep(-c, 0, 0.6)
    const up = spow(c, 2 / pv)
    const out = spow(Math.sqrt(1 - c * c), 2 / pv)
    const t = Math.max(0, -up) // 0 at the widest level .. 1 on the jaw line
    const k = t * t * (3 - 2 * t) // the sculpting's share: starting gently, so the dome runs smoothly into it
    const face = THREE.MathUtils.smoothstep(Math.cos(phi), -0.3, 0.3) // 0 at the back .. 1 at the face
    const n = 2 + (NAPE_ROUND + (FACE - NAPE_ROUND) * face - 2) * THREE.MathUtils.smoothstep(t, 0, 0.6)
    const ahead = spow(Math.cos(phi), 2 / n) // -1 back .. 1 face
    const across = spow(Math.sin(phi), 2 / n)
    const y = h * (up >= 0 ? CRANIUM + up * (1 - CRANIUM) : CRANIUM * (1 + up)) + RISE * h * t * t * (1 - ahead) * 0.5
    p.setXYZ(
      i,
      (d / 2) * out * ahead * (1 - NAPE * k * Math.max(0, -ahead)) - LEAN * h * ((2 * y) / h - 1),
      y,
      (w / 2) * out * across * (1 - TAPER * k) * (1 - CHIN * k * (ahead + 1) * 0.5),
    )
  }
  // one vertex where the sphere's seam had two, so the normals run smooth across it
  sphere.deleteAttribute('normal')
  sphere.deleteAttribute('uv')
  const head = mergeVertices(sphere)
  sphere.dispose()
  head.computeBoundingBox()
  head.translate(0, -head.boundingBox!.min.y, 0)
  head.computeVertexNormals()
  return head
}

/** Gives `m` the sculpted head and the neck ball for a figure `stature` (m) tall (a child's when
 *  `child`). Run again after the figure is rescaled, it fits them to the new scale. */
export function reshapeHead(m: Mannequin, stature: number, child: boolean) {
  m.updateMatrixWorld(true)
  const h = stature * (child ? HEAD.child : HEAD.adult)
  const ball = BALL * WIDTH * h

  // the library's neck goes; the head's joint moves to the ball's centre, on the shoulders
  const neck = m.neck.image as THREE.Mesh
  if (neck.geometry.getAttribute('position')) {
    neck.geometry.dispose()
    neck.geometry = new THREE.BufferGeometry()
  }
  const shoulders = new THREE.Box3().setFromObject(m.torso.image, true).max.y
  const at = m.head.getWorldPosition(new THREE.Vector3()).setY(shoulders + SEAT * ball)
  m.head.position.copy(m.head.parent!.worldToLocal(at))
  m.updateMatrixWorld(true)

  const scale = m.head.getWorldScale(new THREE.Vector3()).x // world metres per head unit (the head scales evenly)
  let joint = m.head.children.find((o) => o.userData.neckBall) as THREE.Mesh | undefined
  if (!joint) {
    joint = new THREE.Mesh(undefined, new THREE.MeshStandardMaterial())
    joint.name = 'ParametricShape.Sphere' // a ball joint, coloured as the others (figure.ts)
    joint.userData.neckBall = true
    m.head.add(joint)
  }
  joint.geometry.dispose()
  joint.geometry = new THREE.SphereGeometry(ball / 2 / scale, 32, 20)

  const image = m.head.image as THREE.Mesh
  const s = image.getWorldScale(new THREE.Vector3())
  const head = headGeometry(h / s.y, (WIDTH * h) / s.z, (DEPTH * h) / s.x)
  head.translate((AHEAD * h) / s.x, (JAW * ball) / s.y, 0)
  // the eyes: at their level, on the middle line, just behind the face's surface there
  const level = (JAW * ball + EYES * h) / s.y
  const pos = head.attributes.position as THREE.BufferAttribute
  let face = 0
  for (let i = 0; i < pos.count; i++)
    if (Math.abs(pos.getY(i) - level) < (0.03 * h) / s.y && Math.abs(pos.getZ(i)) < (0.1 * WIDTH * h) / s.z)
      face = Math.max(face, pos.getX(i))
  const eye = new THREE.Vector3(face - SOCKET / s.x, level, 0)
  // the figure's up, in the head's frame: the head turned to it
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(image.getWorldQuaternion(new THREE.Quaternion()).invert())
  const upright = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up)
  head.applyQuaternion(upright)
  image.geometry.dispose()
  image.geometry = head
  image.userData.eye = eye.applyQuaternion(upright)
  image.userData.gaze = new THREE.Vector3(1, 0, 0).applyQuaternion(upright) // straight ahead, level, standing
  image.userData.up = new THREE.Vector3(0, 1, 0).applyQuaternion(upright) // the head's top: its tilt (ADR 0086)
}

/** Where `m`'s eyes are, which way they look and which way the head's top points, in world space (`m`'s
 *  matrices up to date). */
export function eyesOf(m: Mannequin): { at: THREE.Vector3; gaze: THREE.Vector3; up: THREE.Vector3 } {
  const image = m.head.image
  return {
    at: image.localToWorld((image.userData.eye as THREE.Vector3).clone()),
    gaze: (image.userData.gaze as THREE.Vector3).clone().transformDirection(image.matrixWorld),
    up: (image.userData.up as THREE.Vector3).clone().transformDirection(image.matrixWorld),
  }
}

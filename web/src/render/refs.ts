import * as THREE from 'three'
import type { UserTypeId } from '../userTypes'
import { AID_WIDTH } from '../userTypes'
import { fromIn } from '../units'
import type { Mannequin, Posture } from '../vendor/mannequin/index.js'
import { arcticLights } from '../mannequin/arctic'
import { figureCache } from '../mannequin/figure'
import { eyesOf } from '../mannequin/head'
import { planCamera, planView } from '../mannequin/planView'
import type { Mark, Marks, PoseSummary, Pt } from './api'

// The Render stage's reference images (ADR 0140): the perceptant's posed mannequin drawn on flat chroma green,
// (1) from directly overhead by the plan figure's own camera (planView.ts: the same square, the head toward the
// top of the image), so the cutout that comes back registers onto the square the plan draws the mannequin in,
// and (2) from its right side, a little above, so the model can see how high and how far forward each limb
// reaches (ADR 0144: a view from the front drew the face in). Also the pose's measurements in the figure's own
// frame (PoseSummary), from which the backend words the posture, and where each part lands in the overhead
// image and whether that camera sees it at all (`marks`). Loaded on demand with three.js.

const OVERHEAD_PX = 1024
const SIDE_PX = 768
const GREEN = 0x00ff00
// the side view: radians round from its front toward its right (a quarter turn: its right side), and up
const SIDE = { azimuth: -Math.PI / 2, elevation: 0.15, fov: 24 }
// a part is hidden from the overhead camera when the first surface straight above it is this far (m) above
// the joint: under the head, the shoulders or an arm, not just under its own limb's skin
const HIDDEN_BY = 0.1
// the rays tested round each joint (m, across and front to back): its centre and four points a limb's width out
const RING: [number, number][] = [
  [0, 0],
  [0.04, 0],
  [-0.04, 0],
  [0, 0.04],
  [0, -0.04],
]
// the parts placed in the overhead image for the prompt (ADR 0144), by the joint that stands for each
const MARKS: [keyof Marks, string][] = [
  ['head', 'head'],
  ['l_hand', 'l_wrist'],
  ['r_hand', 'r_wrist'],
  ['l_elbow', 'l_elbow'],
  ['r_elbow', 'r_elbow'],
  ['l_knee', 'l_knee'],
  ['r_knee', 'r_knee'],
  ['l_foot', 'l_ankle'],
  ['r_foot', 'r_ankle'],
]
const ENDS = new Set<keyof Marks>(['head', 'l_hand', 'r_hand', 'l_foot', 'r_foot'])
// a wheelchair on the plan (ADA 2010 305.3: 30" x 48" clear floor space): the box its render is fitted to, and
// the square that holds it (m, half side)
export const WHEELCHAIR: [number, number] = [fromIn(AID_WIDTH) - 0.06, fromIn(48) - 0.14]
const AID_HALF = 0.62

export interface References {
  /** base64 PNGs (no data: prefix). */
  overhead: string
  side: string
  /** The overhead square's half side (m): the plan figure's, or a wheelchair's. */
  half: number
  summary: PoseSummary
  /** The figure's box on the plan when it is not the mannequin's (a wheelchair; width, length, m). */
  target: [number, number] | null
}

interface Painter {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
}
let painter: Painter | null = null
const figures = figureCache('arctic', 4)
let queue: Promise<unknown> = Promise.resolve()

function setUp(): Painter {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setClearColor(GREEN, 1)
  const scene = new THREE.Scene()
  arcticLights(renderer, scene, { key: new THREE.Vector3(-1.2, 2.2, 1.6), strength: 2.1, ambient: 0.55, shadow: false })
  return { renderer, scene }
}

const b64 = (canvas: HTMLCanvasElement) => canvas.toDataURL('image/png').split(',', 2)[1]

/** The reference images and measurements of the mannequin of `type`, `height` m tall, in `pose` (null: its
 *  default posture). Draws run one at a time on one WebGL context kept for the page. */
export function referencesOf(
  type: UserTypeId,
  height: number,
  pose: Posture | null,
  aid: boolean,
): Promise<References> {
  const next = queue.then(() => draw(type, height, pose, aid))
  queue = next.catch(() => {})
  return next
}

function draw(type: UserTypeId, height: number, pose: Posture | null, aid: boolean): References {
  painter ??= setUp()
  const { renderer, scene } = painter
  const { fig, rest } = figures.get(type, height)
  fig.posture = pose ?? rest
  fig.updateMatrixWorld(true)
  scene.add(fig)
  try {
    const box = new THREE.Box3().setFromObject(fig)
    const view = planView(box)
    if (aid) view.half = Math.max(view.half, AID_HALF)
    const top = planCamera(view)
    renderer.setSize(OVERHEAD_PX, OVERHEAD_PX, false)
    renderer.render(scene, top)
    const overhead = b64(renderer.domElement)

    // the side view, framing the whole figure
    const size = box.getSize(new THREE.Vector3())
    const centre = box.getCenter(new THREE.Vector3())
    const camera = new THREE.PerspectiveCamera(SIDE.fov, 1, 0.05, 50)
    const reach = (0.5 * Math.max(size.y, size.x, size.z) * 1.15) / Math.tan(THREE.MathUtils.degToRad(SIDE.fov / 2))
    const dir = new THREE.Vector3(
      Math.sin(SIDE.azimuth) * Math.cos(SIDE.elevation),
      Math.sin(SIDE.elevation),
      Math.cos(SIDE.azimuth) * Math.cos(SIDE.elevation),
    )
    camera.position.copy(centre).addScaledVector(dir, reach)
    camera.lookAt(centre)
    renderer.setSize(SIDE_PX, SIDE_PX, false)
    renderer.render(scene, camera)
    const side = b64(renderer.domElement)

    return {
      overhead,
      side,
      half: view.half,
      summary: { ...measure(fig, height), marks: marksOf(fig, top) },
      target: aid ? WHEELCHAIR : null,
    }
  } finally {
    scene.remove(fig)
  }
}

const deg = THREE.MathUtils.radToDeg
const angle = (j: unknown, name: string) => Math.round((j as Record<string, number>)[name] ?? 0)

/** The posed figure measured in its own frame (feet on y = 0, facing +z, its left +x), positions as shares of
 *  its standing height. */
function measure(fig: Mannequin, height: number): PoseSummary {
  const at = (o: THREE.Object3D): Pt => {
    const p = o.getWorldPosition(new THREE.Vector3()).divideScalar(height)
    return { x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3) }
  }
  const { gaze } = eyesOf(fig)
  const pelvis = fig.pelvis.getWorldPosition(new THREE.Vector3())
  const neck = fig.neck.getWorldPosition(new THREE.Vector3())
  const spine = neck.sub(pelvis)
  return {
    pelvis: at(fig.pelvis),
    l_hand: at(fig.l_wrist),
    r_hand: at(fig.r_wrist),
    l_foot: at(fig.l_ankle),
    r_foot: at(fig.r_ankle),
    l_elbow: angle(fig.l_elbow, 'bend'),
    r_elbow: angle(fig.r_elbow, 'bend'),
    l_knee: angle(fig.l_knee, 'bend'),
    r_knee: angle(fig.r_knee, 'bend'),
    l_elbow_at: at(fig.l_elbow),
    r_elbow_at: at(fig.r_elbow),
    head: at(fig.head),
    head_turn: Math.round(deg(Math.atan2(gaze.x, gaze.z))),
    head_pitch: Math.round(deg(Math.asin(Math.max(-1, Math.min(1, gaze.y))))),
    lean: Math.round(deg(Math.atan2(spine.z, spine.y))),
  }
}

/** Where each part lands in the overhead image (% of its width from the left, of its height from the top) and
 *  whether the camera straight above sees it: a ray down onto the joint meets the figure first within
 *  HIDDEN_BY of it (the head, always seen, is not tested). */
function marksOf(fig: Mannequin, camera: THREE.OrthographicCamera): Marks {
  const ray = new THREE.Raycaster()
  const down = new THREE.Vector3(0, -1, 0)
  const out = {} as Marks
  for (const [name, joint] of MARKS) {
    const part = (fig as unknown as Record<string, THREE.Object3D>)[joint]
    // the head, the hands and the feet where they are drawn (the middle of their own shapes: a nodding head's
    // pivot is behind it); the elbows and knees at the joint
    const p = ENDS.has(name)
      ? new THREE.Box3().setFromObject(part, true).getCenter(new THREE.Vector3())
      : part.getWorldPosition(new THREE.Vector3())
    // seen if any ray of a small ring round the joint reaches it: a knee half under a forearm still shows
    const seen =
      name === 'head' ||
      RING.some(([dx, dz]) => {
        ray.set(new THREE.Vector3(p.x + dx, camera.position.y, p.z + dz), down)
        const hit = ray.intersectObject(fig, true)[0]
        return !!hit && hit.point.y <= p.y + HIDDEN_BY // a ray past the body altogether shows nothing
      })
    const ndc = p.clone().project(camera)
    const mark: Mark = { u: Math.round(50 * (ndc.x + 1)), v: Math.round(50 * (1 - ndc.y)), seen }
    out[name] = mark
  }
  return out
}

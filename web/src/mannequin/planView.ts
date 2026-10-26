import * as THREE from 'three'

// The plan figure's camera (ADR 0053, 0084), shared by the plan figure's draw (planFigure.ts) and the camera
// the mannequin viewer shows above the figure (cameraGizmo.ts), so the camera seen is the one that draws:
// orthographic, straight down over the figure's centre, the image's up toward the figure's front (+z),
// taking a square round the figure's furthest reach.

const MARGIN = 1.04 // the square's half side, as a multiple of the figure's furthest reach from its centre
const CLEAR = 0.25 // m: the square (the camera's frame, as the viewer draws it) above the figure's top
const DEPTH = 0.9 // the camera above its frame, as a multiple of the square's half side (the viewer's pyramid)

/** Where the plan figure's camera stands over a figure whose box is `box` (feet on y = 0): `half`, the
 *  square's half side (m); `frame`, the height (m) the viewer draws that square at; `height`, the camera's. */
export interface PlanView {
  half: number
  frame: number
  height: number
}

export function planView(box: THREE.Box3): PlanView {
  const half = MARGIN * Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z)
  const frame = box.max.y + CLEAR
  return { half, frame, height: frame + DEPTH * half }
}

/** The orthographic camera of `view`, seeing down to the floor. */
export function planCamera(view: PlanView): THREE.OrthographicCamera {
  const { half, height } = view
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, height + 0.5)
  camera.position.set(0, height, 0)
  camera.up.set(0, 0, 1) // the figure faces +z: up the image
  camera.lookAt(0, 0, 0)
  return camera
}

import * as THREE from 'three'
import type { PlanView } from './planView'

// The plan figure's camera as the mannequin viewer shows it (ADR 0084), drawn as Blender draws a camera in
// its 3D view: thin dark lines from the camera to the four corners of its frame, the frame itself, and a
// filled triangle beyond the frame's top edge marking the image's up (Blender's active camera). The frame
// is the square the plan figure takes, at true size, over the figure (planView.ts); the triangle points the
// way the figure faces. It is shown only: nothing picks it, and it does not move.

const INK = 0x111111 // Blender draws a camera not selected in black
const UP_BASE = 0.7 // the triangle's half base, as a multiple of the frame's half side
const UP_HEIGHT = 0.6 // its height, likewise
const UP_GAP = 0.12 // its gap from the frame's edge, likewise

export interface CameraGizmo {
  object: THREE.Object3D
  /** Draws the camera of `view` (a new posture reaches further or less). */
  fit(view: PlanView): void
  dispose(): void
}

export function createCameraGizmo(): CameraGizmo {
  // 4 frame edges and 4 lines to the camera, two points each
  const wire = new THREE.BufferGeometry()
  wire.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(16 * 3), 3))
  const lines = new THREE.LineSegments(wire, new THREE.LineBasicMaterial({ color: INK }))
  const tri = new THREE.BufferGeometry()
  tri.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * 3), 3))
  const up = new THREE.Mesh(tri, new THREE.MeshBasicMaterial({ color: INK, side: THREE.DoubleSide }))
  const object = new THREE.Group()
  object.name = 'plan camera'
  object.add(lines, up)
  object.visible = false // until fitted to a figure

  const set = (g: THREE.BufferGeometry, pts: number[]) => {
    const a = g.getAttribute('position') as THREE.BufferAttribute
    a.set(pts)
    a.needsUpdate = true
    g.computeBoundingBox()
    g.computeBoundingSphere()
  }
  return {
    object,
    fit({ half: h, frame: f, height: c }) {
      const corners = [
        [-h, -h],
        [h, -h],
        [h, h],
        [-h, h],
      ]
      const pts: number[] = []
      corners.forEach(([x, z], i) => {
        const [x1, z1] = corners[(i + 1) % 4]
        pts.push(x, f, z, x1, f, z1, x, f, z, 0, c, 0)
      })
      set(wire, pts)
      const z = h * (1 + UP_GAP)
      set(tri, [-UP_BASE * h, f, z, UP_BASE * h, f, z, 0, f, z + UP_HEIGHT * h])
      object.visible = true
    },
    dispose() {
      wire.dispose()
      tri.dispose()
      ;(lines.material as THREE.Material).dispose()
      ;(up.material as THREE.Material).dispose()
    },
  }
}

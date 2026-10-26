import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

// The mannequin's look (ADR 0053, 0054), after Rhino's Arctic display mode: every surface matte white
// (figure.ts; in debug view, material-ID colours, ADR 0057), lit by a soft white studio all round and a
// key light (and, in the Participant type card's viewer, ambient occlusion in the creases).

/** Lights `scene` in the Arctic way for `renderer`: a soft studio environment of strength `ambient` and a
 *  key light at `key` of strength `strength` (its shadow on when `shadow`). Returns a function that frees
 *  the environment. */
export function arcticLights(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  { key, strength, ambient, shadow }: { key: THREE.Vector3; strength: number; ambient: number; shadow: boolean },
): () => void {
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const env = pmrem.fromScene(room, 0.04).texture
  room.dispose()
  pmrem.dispose()
  scene.environment = env
  scene.environmentIntensity = ambient
  const sun = new THREE.DirectionalLight(0xffffff, strength)
  sun.position.copy(key)
  scene.add(sun, sun.target)
  if (shadow) {
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.radius = 6
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.01
    const c = sun.shadow.camera
    c.left = c.bottom = -1.6
    c.right = c.top = 1.6
    c.near = 0.1
    c.far = 12
  }
  return () => {
    env.dispose()
    sun.dispose()
  }
}

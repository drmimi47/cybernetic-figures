import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** A modern manual wheelchair and a walking cane, each merged into one geometry per material so every chair (and
 *  every cane) in a crowd is drawn by a few instanced meshes. */

type Parts = { metal: THREE.BufferGeometry[]; tyre: THREE.BufferGeometry[]; fabric: THREE.BufferGeometry[] }

function place(g: THREE.BufferGeometry, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0]) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...pos),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
    new THREE.Vector3(1, 1, 1),
  )
  g.applyMatrix4(m)
  // merged geometries must share their attributes: drop the uvs the shapes disagree on
  g.deleteAttribute('uv')
  return g.index ? g.toNonIndexed() : g
}

/** The wheelchair, origin on the floor under the seat's back edge midpoint, facing +z as a figure does; the seated
 *  figure's hips sit over its seat (poses.ts `wheel`). About 0.66 m wide, inside the aid's 30" clear width. */
export function wheelchairGeometry(): { metal: THREE.BufferGeometry; tyre: THREE.BufferGeometry; fabric: THREE.BufferGeometry } {
  const p: Parts = { metal: [], tyre: [], fabric: [] }
  const wheelR = 0.3
  const axleZ = -0.06
  const side = Math.PI / 2
  for (const x of [-1, 1]) {
    p.tyre.push(place(new THREE.TorusGeometry(wheelR - 0.012, 0.013, 10, 48), [x * 0.3, wheelR, axleZ], [0, side, 0]))
    p.metal.push(place(new THREE.TorusGeometry(wheelR - 0.035, 0.006, 6, 48), [x * 0.325, wheelR, axleZ], [0, side, 0]))
    p.metal.push(place(new THREE.CylinderGeometry(0.028, 0.028, 0.05, 16), [x * 0.3, wheelR, axleZ], [0, 0, side]))
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const r = (wheelR - 0.04) * 0.5
      p.metal.push(
        place(new THREE.CylinderGeometry(0.0018, 0.0018, wheelR - 0.04, 3), [x * 0.3, wheelR + Math.cos(a) * r, axleZ + Math.sin(a) * r], [a, 0, 0]),
      )
    }
    p.tyre.push(place(new THREE.TorusGeometry(0.06, 0.016, 8, 24), [x * 0.2, 0.076, 0.34], [0, side, 0]))
    p.metal.push(place(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6), [x * 0.2, 0.2, 0.34]))
    p.metal.push(place(new THREE.CylinderGeometry(0.011, 0.011, 0.5, 8), [x * 0.21, 0.47, 0.12], [side, 0, 0]))
    p.metal.push(place(new THREE.CylinderGeometry(0.011, 0.011, 0.42, 8), [x * 0.19, 0.3, 0.38], [-0.35, 0, 0]))
    p.metal.push(place(new THREE.CylinderGeometry(0.011, 0.011, 0.5, 8), [x * 0.21, 0.72, -0.12], [-0.12, 0, 0]))
  }
  p.fabric.push(place(new RoundedBoxGeometry(0.42, 0.05, 0.42, 2, 0.02), [0, 0.48, 0.1]))
  p.fabric.push(place(new RoundedBoxGeometry(0.42, 0.34, 0.035, 2, 0.015), [0, 0.7, -0.115], [-0.12, 0, 0]))
  p.metal.push(place(new RoundedBoxGeometry(0.36, 0.015, 0.14, 1, 0.006), [0, 0.12, 0.47]))
  return { metal: mergeGeometries(p.metal), tyre: mergeGeometries(p.tyre), fabric: mergeGeometries(p.fabric) }
}

/** A walking cane with a crook handle; origin at the grip, the shaft down -y, unit length (scaled to reach the
 *  floor from the hand). */
export function caneGeometry(): { wood: THREE.BufferGeometry; tip: THREE.BufferGeometry } {
  const shaft = place(new THREE.CylinderGeometry(0.011, 0.009, 1, 8), [0, -0.5, 0])
  const handle = place(new THREE.TorusGeometry(0.05, 0.011, 8, 16, Math.PI), [0, 0, 0.05], [0, Math.PI / 2, 0])
  const tip = place(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 10), [0, -0.985, 0])
  return { wood: mergeGeometries([shaft, handle]), tip }
}

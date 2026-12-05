import * as THREE from 'three'

/** The little stone the Posable window's figure kicks when it is left alone (idle.ts): a low-poly pebble made in code,
 *  an icosahedron split once (80 faces), a little wider than tall, each corner pushed in or out by a fixed amount so it
 *  is lumpy, the same every time. Drawn flat-shaded and matte in the window's grey (scene.ts). */

/** how far a corner may be pushed in or out (a share of the radius), and the stone's proportions */
const LUMPS = 0.16
const SHAPE = { x: 1.18, y: 0.86, z: 1 }

/** a fixed number in [0, 1) for a corner, the same for each copy of it (the faces do not share their corners) */
function lump(x: number, y: number, z: number): number {
  let t = (Math.imul(Math.round(x * 1000), 73856093) ^ Math.imul(Math.round(y * 1000), 19349663) ^ Math.imul(Math.round(z * 1000), 83492791)) >>> 0
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** The stone, `r` m across its middle (its half-height a little less). */
export function rockGeometry(r: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i)
    const y = p.getY(i)
    const z = p.getZ(i)
    const k = r * (1 + (lump(x, y, z) - 0.5) * 2 * LUMPS)
    p.setXYZ(i, x * SHAPE.x * k, y * SHAPE.y * k, z * SHAPE.z * k)
  }
  p.needsUpdate = true
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

import * as THREE from 'three'
import type { Ring } from './moves'

/** v1's posing gumball (web/src/mannequin/poser.ts `createGumball`, ADR 0079, 0081), drawn again for the Pose window:
 *  the drawing only, none of v1's handling of the pointer. As v1 draws it:
 *  - a faint grey sphere, and its grey outline facing the view;
 *  - a ring for each axis of the joint, in the joint's own frame: x red, y green, z blue (web/src/rings.ts); the sphere
 *    hides each ring's far half;
 *  - the amber spin ring outside it, facing the view;
 *  - the ring held drawn twice as thick, the others faint while it is; the rings a joint's limits hold still (a knee's
 *    or an elbow's turns besides its bend) faint too;
 *  - a set size on screen whatever the distance, drawn in a scene of its own over the figure.
 *  The window plays it by itself (moves.ts), so the ring held thickens and the others fade over a moment instead of
 *  at once. */

/** v1's colours (web/src/rings.ts) */
export const RING_INK = { x: '#e03131', y: '#2f9e44', z: '#1c7ed6', spin: '#f59f00' } as const
/** v1's sphere and outline grey */
const GREY = 0x868e96
/** the spin ring's radius, as a multiple of the sphere's (v1's SPIN) */
const SPIN = 1.22
/** a ring's thickness, as a share of the sphere's radius (v1's LINE: about 1.5 px at its 64 px radius) */
export const LINE = 0.024
/** a ring's opacity while another is held, or while the limits hold it still (v1's FAINT) */
const FAINT = 0.3

type Handle = Ring | 'spin'
const HANDLES: Handle[] = ['x', 'y', 'z', 'spin']

interface RingMesh {
  thin: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>
  thick: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>
}

export interface GumballLook {
  /** the ring held */
  ring: Ring
  /** 0..1: how far it is held (thick, the others faint) */
  lit: number
  /** 0..1: the gumball shown at all */
  shown: number
  /** the rings the joint's limits hold still */
  locked: Ring[]
}

const ink = (color: THREE.ColorRepresentation, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false })

export class Gumball {
  /** placed on the joint, scaled to its size on screen */
  readonly root = new THREE.Group()
  /** turned as the joint is: the sphere and the axis rings */
  readonly frame = new THREE.Group()
  /** turned to face the view: the outline and the spin ring */
  readonly facing = new THREE.Group()
  private readonly sphere: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>
  private readonly outline: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>
  private readonly rings = {} as Record<Handle, RingMesh>
  private line = LINE

  constructor() {
    this.root.add(this.frame, this.facing)
    // drawn first, writing depth, just inside the rings so they do not flicker against it: it hides their far halves
    this.sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1 - 2 * LINE, 48, 24),
      new THREE.MeshBasicMaterial({ color: GREY, transparent: true, opacity: 0.12, toneMapped: false }),
    )
    this.frame.add(this.sphere)
    this.outline = new THREE.Mesh(new THREE.TorusGeometry(1, LINE / 2, 6, 128), ink(GREY, 0.6))
    this.facing.add(this.outline)
    for (const h of HANDLES) {
      const r = h === 'spin' ? SPIN : 1
      const make = (k: number) => {
        const m = new THREE.Mesh(new THREE.TorusGeometry(r, k * LINE, 8, 128), ink(RING_INK[h]))
        m.renderOrder = 1
        // a torus lies about its own z
        if (h === 'x') m.rotation.y = Math.PI / 2
        if (h === 'y') m.rotation.x = Math.PI / 2
        ;(h === 'spin' ? this.facing : this.frame).add(m)
        return m
      }
      this.rings[h] = { thin: make(1), thick: make(2) }
    }
  }

  /** A ring's thickness as a share of the radius: v1's, or more where the gumball is drawn small, so a ring stays a
   *  line at least `px` wide. */
  setLine(radiusPx: number, px = 1.6): void {
    const line = Math.max(LINE, px / Math.max(1, radiusPx))
    if (Math.abs(line - this.line) < 1e-4) return
    this.line = line
    this.outline.geometry.dispose()
    this.outline.geometry = new THREE.TorusGeometry(1, line / 2, 6, 128)
    this.sphere.geometry.dispose()
    this.sphere.geometry = new THREE.SphereGeometry(1 - 2 * line, 48, 24)
    for (const h of HANDLES) {
      const r = h === 'spin' ? SPIN : 1
      const { thin, thick } = this.rings[h]
      thin.geometry.dispose()
      thin.geometry = new THREE.TorusGeometry(r, line, 8, 128)
      thick.geometry.dispose()
      thick.geometry = new THREE.TorusGeometry(r, 2 * line, 8, 128)
    }
  }

  /** Put it on a joint at `at`, turned as `q`, `radius` m across (its size on screen, worked out by the caller), facing
   *  `camera`, and show the ring held. */
  place(at: THREE.Vector3, q: THREE.Quaternion, radius: number, camera: THREE.Camera, look: GumballLook): void {
    this.root.position.copy(at)
    this.root.scale.setScalar(Math.max(1e-4, radius))
    this.frame.quaternion.copy(q)
    this.facing.quaternion.copy(camera.quaternion)
    const shown = Math.max(0, Math.min(1, look.shown))
    this.root.visible = shown > 1e-3
    const lit = Math.max(0, Math.min(1, look.lit))
    this.sphere.material.opacity = 0.12 * shown
    this.outline.material.opacity = 0.6 * shown
    for (const h of HANDLES) {
      const { thin, thick } = this.rings[h]
      const held = h === look.ring
      const still = h !== 'spin' && look.locked.includes(h)
      // held: thin gives way to thick; the others fade while it is held, as one the limits hold still always is
      const base = shown * (still ? FAINT : 1)
      thin.material.opacity = held ? base * (1 - lit) : still ? base : base * (1 - (1 - FAINT) * lit)
      thick.material.opacity = held ? base * lit : 0
      thick.visible = thick.material.opacity > 1e-3
      thin.visible = thin.material.opacity > 1e-3
    }
  }

  dispose(): void {
    this.root.removeFromParent()
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose()
        ;(o.material as THREE.Material).dispose()
      }
    })
  }
}

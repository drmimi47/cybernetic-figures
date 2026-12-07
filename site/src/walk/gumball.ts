import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { GUM, type Handle } from './motion'

/** Rhino's Gumball (Rhino 7 and 8), drawn in the walk-through's scene at the figure's feet: from its middle (a small
 *  white ball with a dark edge), an arrow for each axis with a cone head (X red, Y green, Z blue) that moves it along
 *  that axis; a quarter-circle rotation arc for each axis, between the other two and clear of them, in its colour; a
 *  small scale box on each shaft just inside its head; and the floor's planar square (between X and Y, in Z's blue),
 *  the one handle of the three squares this loop takes. Every line is a tube of one weight, and every part lies on a
 *  thin halo of the paper, so where one crosses another it is broken cleanly, and the gumball stands off the floor and
 *  the figure. Drawn over everything (no depth test, drawn last), as Rhino draws it over the object, its size set on the
 *  screen by the scene, and turned about Z as the overlay says (Rhino's gumball aligned to the object), so that from the
 *  drawing's camera its three arrows lie well apart (motion.ts `gumYaw`).
 *
 *  The handle the cursor takes is lit in Rhino's yellow, drawn over the rest and outlined in a thin dark line (so it
 *  reads in the page's grey too, where the yellow is a light grey), and the others dim. Turning the Z arc moves the arc
 *  round with the cursor over a faint fan of the angle swept, the arrows staying where they were (turned with it, two
 *  of them would come to lie over the Z arrow on the screen). Colours from the `--walk-gumball-*` tokens.
 *
 *  Its own axes are the plan's: X east (world +x), Y north (world -z), Z up (world +y), turned as a whole about Z. */

/** A colour token of the page (a plain hex in tokens.css), or the fallback. */
export function token(name: string, fallback: string): THREE.Color {
  const v = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  try {
    return new THREE.Color(v || fallback)
  } catch {
    return new THREE.Color(fallback)
  }
}

/** the gumball's axes in its own frame (the world's, before it is turned) */
const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 0, -1), z: new THREE.Vector3(0, 1, 0) }
type Axis = keyof typeof AXES
/** each rotation arc's plane: from one axis to the next */
const ARC_PLANE: Record<Axis, [Axis, Axis]> = { x: ['y', 'z'], y: ['z', 'x'], z: ['x', 'y'] }
/** the order they are drawn in, over each other (each part takes three: its halo, its line, its fill); the lit one is
 *  drawn over them all */
const ORDER = { wedge: 10, arc: 20, square: 40, arrow: 50, box: 70, ball: 80 }
const LIT_OVER = 100
/** the strength the other parts dim to while a handle is taken */
const DIM = 0.35
/** the halo's strength, against its part's */
const HALO_A = 0.92
/** the fan of the angle swept as the Z arc is turned: its strength and segments */
const WEDGE_A = 0.16
const WEDGE_N = 48

/** A geometry built along +y (three's cylinders and cones), turned to run along `axis`. */
function along(g: THREE.BufferGeometry, axis: THREE.Vector3): THREE.BufferGeometry {
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis))
  return g
}

/** A geometry built in the xy plane, laid in the plane from `a` (its x) to `b` (its y). */
function inPlane(g: THREE.BufferGeometry, a: THREE.Vector3, b: THREE.Vector3): THREE.BufferGeometry {
  g.applyMatrix4(new THREE.Matrix4().makeBasis(a, b, a.clone().cross(b)))
  return g
}

/** An arrow along +y, grown by `e` all round (its halo and its line are the same arrow grown): an open shaft from
 *  GUM.shaft[0] to the head, and a cone head to 1 whose sides stand `e` off the head's. */
function arrowGeom(e: number): THREE.BufferGeometry {
  const [s0, s1] = GUM.shaft
  const shaft = new THREE.CylinderGeometry(GUM.shaftR + e, GUM.shaftR + e, s1 - (s0 - e), 12, 1, true)
  shaft.translate(0, (s0 - e + s1) / 2, 0)
  const slope = Math.atan(GUM.headR / (1 - s1))
  const tip = 1 + e / Math.sin(slope)
  const h = tip - (s1 - e)
  const head = new THREE.ConeGeometry(h * Math.tan(slope), h, 24, 1)
  head.translate(0, s1 - e + h / 2, 0)
  const g = mergeGeometries([shaft.toNonIndexed(), head.toNonIndexed()])
  shaft.dispose()
  head.dispose()
  return g
}

/** A rotation arc in the xy plane, a quarter round less GUM.arcGap at each end, grown by `e` */
function arcGeom(e: number): THREE.BufferGeometry {
  const gap = GUM.arcGap - e / GUM.arcR
  const g = new THREE.TorusGeometry(GUM.arcR, GUM.arcT + e, 8, 40, Math.PI / 2 - 2 * gap)
  g.rotateZ(gap)
  return g
}

/** The floor's planar square in the xy plane, grown by `e` */
function squareGeom(e: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(GUM.squareS + 2 * e, GUM.squareS + 2 * e)
  g.translate(GUM.square, GUM.square, 0)
  return g
}

interface Layer {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
}

interface Part {
  name: string
  node: THREE.Group
  fill: Layer
  halo: Layer | null
  line: Layer | null
  color: THREE.Color
  handle: Handle | null
  /** the handle it sits on (a scale box on its arrow): drawn over it and not dimmed while it is taken, not lit */
  rides: Handle | null
  /** its strength at rest, its line's strength at rest (the middle's edge is always drawn), dimmed with the rest */
  base: number
  lineBase: number
  dims: boolean
  order: number
}

export class Gumball {
  readonly group = new THREE.Group()
  private readonly parts: Part[] = []
  private readonly lit: THREE.Color
  private readonly zArc: Part
  private readonly wedge: Layer
  private readonly wedgePos: Float32Array
  private a = -1
  private hot: Handle | null = null
  private litK = -1
  private rot = NaN

  constructor() {
    this.group.name = 'gumball'
    const colour: Record<Axis, THREE.Color> = {
      x: token('--walk-gumball-x', '#e0262b'),
      y: token('--walk-gumball-y', '#1f9e36'),
      z: token('--walk-gumball-z', '#2450e0'),
    }
    this.lit = token('--walk-gumball-active', '#ffd21f')
    const halo = token('--walk-gumball-halo', '#fbfaf7')
    const line = token('--walk-gumball-line', '#1c1c1e')
    const axes = Object.keys(AXES) as Axis[]

    // the fan of the angle swept as the Z arc turns, under everything (its points set as it turns)
    this.wedgePos = new Float32Array((WEDGE_N + 1) * 2 * 3)
    const wg = new THREE.BufferGeometry()
    wg.setAttribute('position', new THREE.BufferAttribute(this.wedgePos, 3).setUsage(THREE.DynamicDrawUsage))
    const idx: number[] = []
    for (let i = 0; i < WEDGE_N; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 2)
    wg.setIndex(idx)
    this.wedge = this.layer('wedge', wg, colour.z, ORDER.wedge, THREE.DoubleSide)
    this.wedge.mesh.visible = false
    this.group.add(this.wedge.mesh)

    // the rotation arcs, behind the arrows (the Z arc the one handle taken)
    for (const axis of axes) {
      const [a, b] = ARC_PLANE[axis]
      this.add(`arc-${axis}`, (e) => inPlane(arcGeom(e), AXES[a], AXES[b]), colour[axis], ORDER.arc + axes.indexOf(axis) * 3, {
        halo,
        line,
        handle: axis === 'z' ? 'z' : null,
      })
    }
    // the floor's planar square, a little see-through
    this.add('square-xy', (e) => inPlane(squareGeom(e), AXES.x, AXES.y), colour.z, ORDER.square, {
      halo,
      line,
      handle: 'xy',
      base: 0.8,
      side: THREE.DoubleSide,
    })
    // the arrows, Z (the shortest on the screen) behind
    for (const axis of ['z', 'x', 'y'] as Axis[]) {
      this.add(`arrow-${axis}`, (e) => along(arrowGeom(e), AXES[axis]), colour[axis], ORDER.arrow + ['z', 'x', 'y'].indexOf(axis) * 3, {
        halo,
        line,
        handle: axis === 'z' ? null : axis,
      })
    }
    // the scale boxes (Rhino's; not taken here), sitting on their shafts: over their arrow, and with it when it is
    // taken, in their own colour
    for (const axis of axes) {
      const box = new THREE.BoxGeometry(GUM.boxS, GUM.boxS, GUM.boxS)
      box.translate(0, GUM.box, 0)
      this.add(`box-${axis}`, (e) => (e === 0 ? along(box, AXES[axis]) : null), colour[axis], ORDER.box + axes.indexOf(axis) * 3, {
        rides: axis === 'z' ? null : axis,
      })
    }
    // the middle: a white ball with a dark edge, never dimmed
    this.add('ball', (e) => new THREE.SphereGeometry(GUM.ball + e, 20, 12), token('--walk-gumball-centre', '#f6f6f4'), ORDER.ball, {
      halo,
      line: token('--walk-gumball-edge', '#5b5b5b'),
      lineBase: 1,
      dims: false,
    })
    this.zArc = this.parts.find((p) => p.name === 'arc-z')!
    this.group.visible = false
  }

  private layer(name: string, geom: THREE.BufferGeometry, color: THREE.Color, order: number, side: THREE.Side): Layer {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      side,
    })
    const mesh = new THREE.Mesh(geom, mat)
    mesh.name = name
    mesh.renderOrder = order
    mesh.frustumCulled = false
    return { mesh, mat }
  }

  /** A part: its fill, and under it its line and halo (the same shape grown by GUM.line and GUM.halo), in a node of
   *  its own. `make(e)` builds its shape grown by `e` (null: no halo or line). */
  private add(
    name: string,
    make: (e: number) => THREE.BufferGeometry | null,
    color: THREE.Color,
    order: number,
    o: {
      halo?: THREE.Color
      line?: THREE.Color
      handle?: Handle | null
      rides?: Handle | null
      base?: number
      lineBase?: number
      dims?: boolean
      side?: THREE.Side
    },
  ): void {
    const side = o.side ?? THREE.FrontSide
    const node = new THREE.Group()
    node.name = `${name}-node`
    const fill = this.layer(name, make(0)!, color, order + 2, side)
    let halo: Layer | null = null
    let line: Layer | null = null
    const hg = o.halo ? make(GUM.halo) : null
    if (hg && o.halo) {
      halo = this.layer(`${name}-halo`, hg, o.halo, order, side)
      node.add(halo.mesh)
    }
    const lg = o.line ? make(GUM.line) : null
    if (lg && o.line) {
      line = this.layer(`${name}-line`, lg, o.line, order + 1, side)
      node.add(line.mesh)
    }
    node.add(fill.mesh)
    this.group.add(node)
    this.parts.push({
      name,
      node,
      fill,
      halo,
      line,
      color: color.clone(),
      handle: o.handle ?? null,
      rides: o.rides ?? null,
      base: o.base ?? 1,
      lineBase: o.lineBase ?? 0,
      dims: o.dims ?? true,
      order,
    })
  }

  /** The names of its parts (for the tests). */
  names(): string[] {
    return this.parts.map((p) => p.name)
  }

  /** Set it as the overlay says: at plan (x, y), `h` m over the floor, `size` m an arrow's reach, turned `yaw` (ccw,
   *  its X from the plan's), its Z arc turned `rot` further (the turn being dragged), of strength `a`, the handle `hot`
   *  lit `lit` (0..1). */
  set(x: number, y: number, h: number, size: number, yaw: number, rot: number, a: number, hot: Handle | null, lit: number): void {
    this.group.visible = a > 0.002
    if (!this.group.visible) return
    this.group.position.set(x, h, -y)
    this.group.scale.setScalar(size)
    this.group.rotation.set(0, yaw, 0)
    if (rot !== this.rot) {
      this.rot = rot
      this.zArc.node.rotation.set(0, rot, 0)
      this.sweep(rot)
    }
    if (a !== this.a || hot !== this.hot || lit !== this.litK) {
      this.a = a
      this.hot = hot
      this.litK = lit
      const dim = hot === null ? 0 : lit
      for (const p of this.parts) {
        const k = p.handle !== null && p.handle === hot ? lit : 0
        const rides = p.rides !== null && p.rides === hot && lit > 0
        const s = a * p.base * (k > 0 || rides || !p.dims ? 1 : 1 - (1 - DIM) * dim)
        p.fill.mat.color.copy(p.color).lerp(this.lit, k)
        p.fill.mat.opacity = s
        if (p.halo) p.halo.mat.opacity = s * HALO_A
        if (p.line) {
          const l = s * Math.max(p.lineBase, k)
          p.line.mat.opacity = l
          p.line.mesh.visible = l > 0.002
        }
        const over = k > 0 || rides ? LIT_OVER : 0
        if (p.fill.mesh.renderOrder !== p.order + 2 + over) {
          p.fill.mesh.renderOrder = p.order + 2 + over
          if (p.line) p.line.mesh.renderOrder = p.order + 1 + over
          if (p.halo) p.halo.mesh.renderOrder = p.order + over
        }
      }
      const zk = hot === 'z' ? lit : 0
      this.wedge.mat.opacity = a * WEDGE_A * zk
    }
    this.wedge.mesh.visible = this.wedge.mat.opacity > 0.002 && Math.abs(rot) > 1e-4
  }

  /** The fan from the Z arc's middle at rest round `rot` (in the floor, between GUM.wedge's radii). */
  private sweep(rot: number): void {
    const [r0, r1] = GUM.wedge
    const p = this.wedgePos
    for (let i = 0; i <= WEDGE_N; i++) {
      const t = Math.PI / 4 + (rot * i) / WEDGE_N
      const c = Math.cos(t)
      const s = -Math.sin(t)
      const j = i * 6
      p[j] = r0 * c
      p[j + 2] = r0 * s
      p[j + 3] = r1 * c
      p[j + 5] = r1 * s
    }
    const pos = this.wedge.mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    pos.needsUpdate = true
  }

  dispose(): void {
    const free = (l: Layer | null) => {
      if (!l) return
      l.mesh.geometry.dispose()
      l.mat.dispose()
    }
    for (const p of this.parts) {
      free(p.fill)
      free(p.halo)
      free(p.line)
    }
    free(this.wedge)
  }
}

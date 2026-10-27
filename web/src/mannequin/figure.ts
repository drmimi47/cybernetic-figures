import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { fromIn } from '../units'
import { USER_TYPES, type UserTypeId } from '../userTypes'
import { Child, GROUND_LEVEL, Mannequin, type Posture } from '../vendor/mannequin/index.js'
import { reshapeHead } from './head'

// A participant type's mannequin (ADR 0054): mannequin.js's articulated figure (vendor/mannequin, GPL-3.0)
// at the type's height, in the library's default posture, recoloured (`colourFigure`): on the plan the Arctic
// look, matte off-white with the ball joints a shade darker; in the viewer white with the ball joints black
// (ADR 0081). The library's generic figure (neither its Male nor its
// Female body) for every type, and its Child for a child: it scales the head with the height, so a shorter
// figure gets a child's larger head. The library scales a
// figure evenly, so its width then follows the type's shoulder width (userTypes.ts): the shoulders move in
// or out and the chest widens with them (the limbs keep their shape, so posing does not shear them). Its
// head and neck are replaced (head.ts, ADR 0059), and the figure scaled again to the height. The library
// shades its surfaces with normals taken by finite differences, which fail at a surface's poles (a dark
// oval on each side of a shoe): they are worked out again from the mesh. Each look is one entry of LOOKS, the
// one place a figure's materials are set (ADR 0084: a look made later, in Blender say, is one more entry;
// README.md).

/** The parts a look dresses, each with what hangs from it (a hand's fingers are the hand), in order down the
 *  chains: mannequin.js's joints, by its names (README.md). */
const PARTS = [
  'pelvis',
  'torso',
  'neck',
  'head',
  'l_arm',
  'l_elbow',
  'l_wrist',
  'r_arm',
  'r_elbow',
  'r_wrist',
  'l_leg',
  'l_knee',
  'l_ankle',
  'r_leg',
  'r_knee',
  'r_ankle',
] as const
const SURFACE = 0xf2f2f0 // every part: one matte off-white
const JOINTS = 0xdcdbd6 // the ball joints a shade darker, so the articulation reads
const POSING = 0xffffff // the viewer: white
const POSING_JOINTS = 0x111111 // and the ball joints black, so each joint posed reads against the parts
const ROUGHNESS = 0.86

/** How a figure is dressed: the plan's Arctic look, or the viewer's. */
type Look = 'arctic' | 'posing'

/** A look: each part's surface (by its index in PARTS) and the ball joints' colour, and how matte and how
 *  metallic both are (MeshStandardMaterial). */
interface LookSpec {
  surface: (part: number) => THREE.ColorRepresentation
  joints: THREE.ColorRepresentation
  roughness: number
  metalness: number
}
const LOOKS: Record<Look, LookSpec> = {
  arctic: { surface: () => SURFACE, joints: JOINTS, roughness: ROUGHNESS, metalness: 0 },
  posing: { surface: () => POSING, joints: POSING_JOINTS, roughness: ROUGHNESS, metalness: 0 },
}

/** The mannequin of `id` in `look`: feet on y = 0, facing +z (its left toward +x), as tall as `stature` (m;
 *  the type's by default, ADR 0070) and as wide across the upper arms as the type's shoulder width. */
export function createFigure(id: UserTypeId, look: Look = 'arctic', stature?: number): Mannequin {
  const t = USER_TYPES.find((u) => u.id === id)!
  stature ??= fromIn(t.height)
  const m = id === 'child' ? new Child(stature) : new Mannequin(false, stature)
  smoothNormals(m)
  // the new head changes the height a little: scaled back to it, and the head made again at that scale
  for (let pass = 0; pass < 3; pass++) {
    reshapeHead(m, stature, id === 'child')
    m.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(m, true) // precise: the vertices, not the parts' boxes
    m.scale.multiplyScalar(stature / (box.max.y - box.min.y))
  }
  m.stepOnGround()
  m.position.y -= GROUND_LEVEL - 0.01 // the library stands it 1 cm under its own ground level
  fitShoulders(m, fromIn(t.shoulder))
  colourFigure(m, look)
  m.updateMatrixWorld(true)
  return m
}

/** Normals worked out again from the mesh, its coincident vertices merged (as at a parametric surface's
 *  poles and seam), for the parts drawn in one material (a merged-in joint sphere keeps its own). */
function smoothNormals(m: Mannequin) {
  m.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.geometry.groups.length) return
    const g = o.geometry.clone()
    g.deleteAttribute('normal')
    g.deleteAttribute('uv') // the library's stripes, which the figure does not show
    const merged = mergeVertices(g)
    g.dispose()
    merged.computeVertexNormals()
    o.geometry.dispose()
    o.geometry = merged
  })
}

/** Dresses a figure in `look` (LOOKS). */
function colourFigure(m: Mannequin, look: Look) {
  const spec = LOOKS[look]
  const part = new Map<THREE.Object3D, number>(PARTS.map((k, i) => [m[k], i]))
  m.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    let index = 0
    for (let a: THREE.Object3D | null = o; a; a = a.parent)
      if (part.has(a)) {
        index = part.get(a)!
        break
      }
    const joint = o.name === 'ParametricShape.Sphere'
    const mats: THREE.MeshStandardMaterial[] = Array.isArray(o.material) ? o.material : [o.material]
    mats.forEach((mat, i) => {
      mat.map = null // the library's limb stripes
      const isJoint = joint || i > 0 // a second material is a joint sphere merged in
      mat.color.set(isJoint ? spec.joints : spec.surface(index))
      mat.roughness = spec.roughness
      mat.metalness = spec.metalness
      mat.needsUpdate = true
    })
  })
}

/** Moves the shoulder joints in or out (and widens the chest with them) so the upper arms span `width`. */
function fitShoulders(m: Mannequin, width: number) {
  m.updateMatrixWorld(true)
  const reach = new THREE.Box3().setFromObject(m.l_arm.image).union(new THREE.Box3().setFromObject(m.r_arm.image))
  const joint = m.l_arm.getWorldPosition(new THREE.Vector3()).x // the shoulder joint's distance out
  const k = (width / 2 - (reach.max.x - joint)) / joint
  // the body is built facing its own +x, so across it is the joints' z
  m.l_arm.position.z *= k
  m.r_arm.position.z *= k
  m.torso.image.scale.z *= k
}

/** Frees a figure's geometry and materials. */
export function disposeFigure(root: THREE.Object3D) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    o.geometry.dispose()
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose()
  })
}

/** Mannequins in `look`, built by type and height when first wanted and kept, the latest `kept` (ADR 0074):
 *  the plan figures' (planFigure.ts) and the viewer's (stage.ts). A figure `inUse` holds is never freed. */
export function figureCache(look: Look, kept: number, inUse: (fig: Mannequin) => boolean = () => false) {
  const built = new Map<string, { fig: Mannequin; rest: Posture }>()
  return {
    /** The mannequin of `type`, `height` m tall, and its default posture (made if missing), kept as the
     *  latest. */
    get(type: UserTypeId, height: number): { fig: Mannequin; rest: Posture } {
      const key = `${type}|${height}`
      let made = built.get(key)
      if (made)
        built.delete(key) // kept as the latest
      else {
        const fig = createFigure(type, look, height)
        made = { fig, rest: fig.posture }
      }
      built.set(key, made)
      for (const [k, old] of built) {
        if (built.size <= kept) break
        if (inUse(old.fig)) continue
        built.delete(k)
        disposeFigure(old.fig)
      }
      return made
    },
    /** Frees every figure. */
    clear() {
      for (const { fig } of built.values()) disposeFigure(fig)
      built.clear()
    },
  }
}

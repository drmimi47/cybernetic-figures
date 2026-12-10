import * as THREE from 'three'
import { BODIES, type Body, type BodyType } from './body'
import { bodyStyle, type BodyStyle } from './bodyStyle'
import { breath } from './build'
import { caneGeometry, wheelchairGeometry } from './chair'
import { COLOR, bodyMaterial, materials, type Finish } from './materials'
import { DUTY, Gait } from './gait'
import { kitAt, placePart, type Kit } from './kit'
import { applyPose, blankPose, evalPose, mixPose, POSES, pushPose, walkPose, type PoseName, type PoseQ, type PoseSpec } from './poses'
import { Rig } from './rig'
import { Skeleton, skeletonStrength } from './skeleton'

/** Many mannequins at the cost of a few draw calls: each part (pelvis, waist, chest, ... foot, the joint balls) is one
 *  InstancedMesh and every figure fills its slots in each; wheelchairs and canes are instanced the same way. A Figure is
 *  plain state (where, facing, pose, colour); `Crowd.sync` writes the matrices of the figures that changed.
 *
 *  The bodies are porcelain, the site's switch's style (bodyStyle.ts, kit.ts) unless `body` says: the lay figure
 *  (lay.ts) or the earlier jointed body (sculpt.ts), in the site's finish (materials.ts `finish`: the Pose window's
 *  glaze, or the satin porcelain before it) unless `finish` says. They are built at `detail` 1 for close-ups and lower
 *  for a crowd seen from afar. A crowd can show the skeleton its figures are posed by (`setXray`): the bodies fade to a
 *  glaze and the keypoints and bones show through them (skeleton.ts). */

/** the detail a crowd of figures seen from afar is built at (about 9k triangles a figure) */
export const CROWD_DETAIL = 0.42

/** Resolves once the bodies a crowd draws at these detail levels are built, each after a frame: a scene waits for it
 *  before it makes its crowds, so building them does not hold one of the page's frames for long (kit.ts `kitAt`). */
export async function bodiesReady(details: number[], body: BodyStyle = bodyStyle()): Promise<void> {
  for (const d of details) {
    await breath()
    kitAt(d, body)
  }
}

/** The glow added in light as the shared one is, the canvas's alpha left as it was (Crowd's constructor says why). */
function alphaKeepingGlow(glow: THREE.Material): THREE.Material {
  const m = glow.clone()
  m.blending = THREE.CustomBlending
  m.blendEquation = THREE.AddEquation
  m.blendSrc = THREE.SrcAlphaFactor
  m.blendDst = THREE.OneFactor
  m.blendEquationAlpha = THREE.AddEquation
  m.blendSrcAlpha = THREE.ZeroFactor
  m.blendDstAlpha = THREE.OneFactor
  return m
}

export class Figure {
  readonly index: number
  readonly rig: Rig
  readonly body: Body
  /** world position of the figure's feet (x, z on the floor; y raises it) */
  readonly pos = new THREE.Vector3()
  /** radians about +y; 0 faces +z */
  heading = 0
  /** 0 hidden .. 1 full size */
  appear = 1
  /** 0 a body .. 1 a flat cut-out, facing its heading */
  flat = 0
  /** its height drawn against its own, its volume kept (thinner when taller): 1 as it is; the story's Place chapter
   *  stretches a figure as it falls and squashes it as it lands */
  stretch = 1
  /** 0 no shadow .. 1 its own: the story's Place chapter casts none from a figure in the air (Crowd's `shade`) */
  shadow = 1
  readonly color = COLOR.porcelain.clone()
  readonly visorColor = COLOR.visor.clone()
  /** visor glow 0 .. 1 (the accent) */
  glow = 0
  /** an extra gaze on top of the pose (rad): `yaw` turns the head left (+) or right, `pitch` tips it down (+);
   *  shared between the chest, the neck and the head */
  readonly look = { yaw: 0, pitch: 0 }
  /** the pose shown, and the two it may be easing between */
  readonly pose: PoseQ = blankPose()
  private from: PoseQ = blankPose()
  private to: PoseQ = blankPose()
  private mixT = 1
  private mixDur = 0.6
  poseName: PoseName = 'stand'
  /** walk cycle state: `phase` in cycles (the left heel lands at whole numbers); `pace` 1 for a brisk walk sets
   *  the arms' swing; `speed` (m/s) sets stride and cadence (gait.ts) */
  walking = false
  /** a wheelchair user on the move: the arms push the rims */
  pushing = false
  phase = 0
  pace = 1
  speed = 1.25
  dirty = true
  private gait: Gait | null = null
  private gaitSpeed = -1
  private stride = 1
  private readonly last = new THREE.Vector3(NaN, 0, 0)
  private readonly spec: PoseSpec = {}
  /** where a walking cane's tip stands (crowd.ts): planted while the left foot is down */
  readonly caneTip = new THREE.Vector3()
  canePlanted = false

  constructor(index: number, body: Body) {
    this.index = index
    this.body = body
    this.rig = new Rig(body)
    this.setPose(Figure.restPose(body), 0)
  }

  static restPose(body: Body): PoseName {
    return body.type === 'wheelchair' ? 'wheel' : body.type === 'elderly' ? 'cane' : 'stand'
  }

  /** Ease into a named pose over `dur` seconds (0: at once). A wheelchair user's body stays seated; asked to walk,
   *  it pushes its rims. */
  setPose(name: PoseName, dur = 0.6): void {
    let pushing = false
    if (this.body.type === 'wheelchair' && name !== 'wheel') {
      pushing = name === 'walk'
      name = 'wheel'
    }
    if (name === this.poseName && pushing === this.pushing && dur > 0) return
    this.poseName = name
    this.pushing = pushing
    this.walking = name === 'walk'
    this.canePlanted = false
    if (this.walking || this.pushing) {
      this.mixT = 1
      return
    }
    const spec: PoseSpec = POSES[name as keyof typeof POSES]
    copyPose(this.pose, this.from)
    evalPose(spec, this.rig, this.to)
    this.mixT = dur > 0 ? 0 : 1
    this.mixDur = dur
    if (dur <= 0) copyPose(this.to, this.pose)
    this.dirty = true
  }

  /** Advance pose easing and the walk cycle by `dt` seconds. The cycle advances by the distance the figure moved
   *  over its stride (or, standing in place, as if walking at its speed). */
  tick(dt: number): void {
    if (this.walking || this.pushing) {
      const moved = Number.isNaN(this.last.x) ? 0 : Math.hypot(this.pos.x - this.last.x, this.pos.z - this.last.z)
      this.last.copy(this.pos)
      // a jump (a loop wrapping, a figure placed anew) is not a step
      const d = moved > 1e-6 && moved < 1 ? moved : this.speed * dt
      if (this.pushing) {
        // one push of the rims carries the chair about 0.9 m
        this.phase += d / 0.9
        evalPose(pushPose(this.phase), this.rig, this.pose)
      } else {
        if (!this.gait) this.gait = new Gait(this.rig, this.speed)
        if (this.gaitSpeed !== this.speed) {
          this.stride = this.gait.setSpeed(this.speed).stride
          this.gaitSpeed = this.speed
        }
        this.phase += d / this.stride
        const elderly = this.body.type === 'elderly'
        // the arms, trunk and head from the walk's pose (in step with the legs: the left leg leads at phase 0),
        // the legs and the pelvis's height from the gait; the pelvis does not turn, so the planted foot holds
        const spec = Object.assign(this.spec, walkPose(this.phase + 0.25, this.pace, elderly))
        const pitch = elderly ? 4 : 1
        spec.pelvis = [pitch, 0, 0]
        this.gait.legs(this.phase, spec, pitch)
        evalPose(spec, this.rig, this.pose)
      }
      this.dirty = true
    } else if (this.mixT < 1) {
      this.mixT = Math.min(1, this.mixT + dt / this.mixDur)
      mixPose(this.from, this.to, easeInOut(this.mixT), this.pose)
      this.dirty = true
    }
  }
}

function copyPose(src: PoseQ, out: PoseQ): PoseQ {
  for (const k of Object.keys(src.q) as (keyof PoseQ['q'])[]) out.q[k].copy(src.q[k])
  out.pelvisY = src.pelvisY
  out.lie = src.lie
  out.lieK = src.lieK
  return out
}

const DOWN = new THREE.Vector3(0, -1, 0)

/** texels a row of a crowd's shadow strengths */
const SHADE_ROW = 256

/** The shadow pass's material for one of a crowd's meshes, `slots` instances a figure: each figure's fragments kept in
 *  the share its strength in `tex` says (a fixed scatter over the shadow map, which the shadow's softening blurs into a
 *  lighter shadow), none at 0, all at 1. */
function shadeDepth(tex: THREE.DataTexture, slots: number): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial()
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShade = { value: tex }
    sh.uniforms.uSlots = { value: slots }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D uShade;\nuniform int uSlots;\nvarying float vShade;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nint shadeI = gl_InstanceID / uSlots;\nvShade = texelFetch(uShade, ivec2(shadeI % ${SHADE_ROW}, shadeI / ${SHADE_ROW}), 0).r;`,
      )
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vShade;`)
      .replace(
        'void main() {',
        `void main() {\n  if (vShade < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= vShade) discard;`,
      )
  }
  m.customProgramCacheKey = () => 'crowd-shade'
  return m
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

export class Crowd {
  readonly group = new THREE.Group()
  readonly figures: Figure[] = []
  private readonly meshes: Record<string, THREE.InstancedMesh> = {}
  private readonly kit: Kit
  private readonly props: { chair: THREE.InstancedMesh[]; cane: THREE.InstancedMesh[] }
  private readonly capacity: number
  private readonly m4 = new THREE.Matrix4()
  private readonly zero = new THREE.Matrix4().makeScale(0, 0, 0)
  private readonly tmpColor = new THREE.Color()
  private readonly grip = new THREE.Vector3()
  private readonly tip = new THREE.Vector3()
  private readonly dir = new THREE.Vector3()
  private readonly tilt = new THREE.Quaternion()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly sv = new THREE.Vector3()
  /** this crowd's own body and visor materials, so fading them shows its skeletons and no other crowd's */
  private readonly bodyMat: THREE.MeshPhysicalMaterial
  private readonly visorMat: THREE.MeshPhysicalMaterial
  /** the shared glow (materials.ts) over the earlier body's visor, this crowd's own on the lay figure's bare head */
  private readonly glowMat: THREE.Material
  private skeleton: Skeleton | null = null
  private xray = 0
  /** each figure's shadow strength (Figure.shadow, 0..255), read by its meshes' shadow pass: made the first time a
   *  figure casts less than its own, so a crowd that never asks draws its shadows as it always has */
  private shade: THREE.DataTexture | null = null
  /** the body it draws */
  readonly body: BodyStyle

  /** `detail`: 1 for close-ups, CROWD_DETAIL for a crowd seen from afar; `body`, `finish`: the site's switches unless
   *  given */
  constructor(capacity: number, { detail = 1, body = bodyStyle(), finish }: { detail?: number; body?: BodyStyle; finish?: Finish } = {}) {
    this.capacity = capacity
    this.body = body
    const kit = kitAt(detail, body)
    this.kit = kit
    const mat = materials()
    this.bodyMat = bodyMaterial(finish)
    this.visorMat = mat.visor.clone()
    this.visorMat.transparent = true
    // the lay figure has no dark visor under its glow, so while it glazes (the lineup's look) the glow lies on a
    // see-through head: added as it is, it would make the canvas opaque there and show a dark band, so this one adds
    // its light and leaves the canvas's alpha alone
    const bare = !('visor' in kit.parts)
    this.glowMat = bare ? alphaKeepingGlow(mat.glow) : mat.glow
    for (const [part, geom] of Object.entries(kit.parts)) {
      const material = part === 'visor' ? this.visorMat : part === 'glow' ? this.glowMat : this.bodyMat
      const mesh = new THREE.InstancedMesh(geom, material, capacity * kit.slots[part])
      mesh.name = part
      mesh.castShadow = part !== 'glow' && part !== 'visor'
      mesh.receiveShadow = part !== 'glow'
      mesh.frustumCulled = false
      if (part === 'glow') mesh.renderOrder = 5
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      const initial = part === 'visor' ? COLOR.visor : part === 'glow' ? COLOR.black : COLOR.porcelain
      for (let i = 0; i < mesh.count; i++) {
        mesh.setMatrixAt(i, this.zero)
        mesh.setColorAt(i, initial)
      }
      this.meshes[part] = mesh
      this.group.add(mesh)
    }
    const chair = wheelchairGeometry()
    const cane = caneGeometry()
    const prop = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = new THREE.InstancedMesh(g, m, capacity)
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      for (let i = 0; i < capacity; i++) mesh.setMatrixAt(i, this.zero)
      this.group.add(mesh)
      return mesh
    }
    this.props = {
      chair: [prop(chair.metal, mat.metal), prop(chair.tyre, mat.tyre), prop(chair.fabric, mat.fabric)],
      cane: [prop(cane.wood, mat.wood), prop(cane.tip, mat.tyre)],
    }
  }

  /** Make another material draw this crowd's bodies as they are posed, for a copy of a body mesh in another look (the
   *  loft's flat cutout). Every part is posed by its instance matrices, so it needs nothing (a skinned body, drawn until
   *  the lay figure, needed its joints). Returns the material. */
  skin<M extends THREE.Material>(material: M): M {
    return material
  }

  add(type: BodyType | Body): Figure {
    if (this.figures.length >= this.capacity) throw new Error('crowd is full')
    const body = typeof type === 'string' ? BODIES[type] : type
    const f = new Figure(this.figures.length, body)
    this.figures.push(f)
    return f
  }

  /** Advance every figure's animation. */
  tick(dt: number): void {
    for (const f of this.figures) f.tick(dt)
  }

  /** Show the skeletons the figures are posed by: 0 porcelain bodies, 1 the bodies a faint glaze over their
   *  keypoints and bones. The visor and its glow go entirely, so the head is its one keypoint. The skeleton fades with
   *  its own strength (skeleton.ts `skeletonStrength`), every bone alike, not only as the body covers it: it is gone
   *  while the body is still mostly glazed, and comes in once the body has begun to glaze. The skeleton is built the
   *  first time it is asked for. */
  setXray(k: number): void {
    k = Math.max(0, Math.min(1, k))
    if (k === this.xray) return
    this.xray = k
    if (k > 0 && !this.skeleton) {
      this.skeleton = new Skeleton(this.capacity)
      this.group.add(this.skeleton.group)
      for (const f of this.figures) f.dirty = true
    }
    // a lit visor dims with the glaze
    for (const f of this.figures) if (f.glow > 0) f.dirty = true
    this.bodyMat.opacity = 1 - 0.74 * k
    this.visorMat.opacity = 1 - k
    this.visorMat.depthWrite = k < 0.5
    this.skeleton?.setStrength(skeletonStrength(k))
  }

  /** Make the shadow pass that reads each figure's shadow strength now, for a crowd that will ask for less than a
   *  figure's own (the story's drop): so it is compiled with the scene (build.ts `warm`), not on the frame that first
   *  asks, which it would hold. */
  prepareShade(): void {
    if (!this.shade) this.useShade()
  }

  /** The shadow strengths, and every shadow-casting mesh's shadow pass made to read them. */
  private useShade(): THREE.DataTexture {
    const rows = Math.ceil(this.capacity / SHADE_ROW)
    const tex = new THREE.DataTexture(new Uint8Array(SHADE_ROW * rows).fill(255), SHADE_ROW, rows, THREE.RedFormat, THREE.UnsignedByteType)
    tex.needsUpdate = true
    for (const [part, mesh] of Object.entries(this.meshes)) if (mesh.castShadow) mesh.customDepthMaterial = shadeDepth(tex, this.kit.slots[part])
    for (const mesh of [...this.props.chair, ...this.props.cane]) mesh.customDepthMaterial = shadeDepth(tex, 1)
    this.shade = tex
    return tex
  }

  /** Write the changed figures' matrices and colours to the GPU. */
  sync(force = false): void {
    let any = false
    let shaded = false
    for (const f of this.figures) {
      if (!f.dirty && !force) continue
      f.dirty = false
      any = true
      this.write(f)
      const sh = Math.round(255 * Math.max(0, Math.min(1, f.shadow)))
      if (sh < 255 || this.shade) {
        const data = (this.shade ?? this.useShade()).image.data as Uint8Array
        if (data[f.index] !== sh) {
          data[f.index] = sh
          shaded = true
        }
      }
    }
    if (shaded) this.shade!.needsUpdate = true
    if (!any) return
    this.skeleton?.flush()
    for (const mesh of Object.values(this.meshes)) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
    for (const mesh of [...this.props.chair, ...this.props.cane]) mesh.instanceMatrix.needsUpdate = true
  }

  private write(f: Figure): void {
    const a = Math.max(0, f.appear)
    const hidden = a < 1e-3
    const root = f.rig.j.root
    root.position.copy(f.pos)
    root.rotation.set(0, f.heading, 0)
    const sa = hidden ? 1e-3 : a
    // stretched or squashed about its feet, its volume kept (1: as built)
    const st = f.stretch
    const wide = st === 1 ? 1 : 1 / Math.sqrt(st)
    root.scale.set(sa * wide, sa * st, sa * wide * Math.max(0.025, 1 - f.flat))
    applyPose(f.rig, f.pose)
    if (f.look.yaw !== 0 || f.look.pitch !== 0) {
      // the chest follows a little, the neck more, the head the most
      this.e.set(0, f.look.yaw * 0.18, 0, 'YXZ')
      f.rig.j.spine.quaternion.multiply(this.q.setFromEuler(this.e))
      this.e.set(f.look.pitch * 0.4, f.look.yaw * 0.32, 0, 'YXZ')
      f.rig.j.neck.quaternion.multiply(this.q.setFromEuler(this.e))
      this.e.set(f.look.pitch * 0.6, f.look.yaw * 0.5, 0, 'YXZ')
      f.rig.j.head.quaternion.multiply(this.q.setFromEuler(this.e))
    }
    f.rig.update()
    this.skeleton?.write(f.index, f.rig, hidden)
    for (const at of this.kit.attach) {
      const mesh = this.meshes[at.part]
      const slot = f.index * this.kit.slots[at.part] + at.slot
      // the glow band across the eyes is never drawn since 2026-12-09 (the author's ask: "remove the horizontal visor
      // from the mannequins"); a figure's `glow` still runs, it only no longer shows on the head
      if (hidden || at.part === 'glow') {
        mesh.setMatrixAt(slot, this.zero)
        continue
      }
      mesh.setMatrixAt(slot, placePart(this.body, f.rig, at, this.m4))
      if (at.part === 'visor') {
        mesh.setColorAt(slot, f.visorColor)
      } else if (at.part === 'glow') {
        // additive: black adds nothing, so the glow is the accent scaled by how much the figure is perceiving (and
        // gone under the glaze, where the skeleton's head stands for it)
        this.tmpColor.copy(COLOR.accent).multiplyScalar(f.glow * (1 - this.xray) * 1.25)
        mesh.setColorAt(slot, this.tmpColor)
      } else {
        mesh.setColorAt(slot, f.color)
      }
    }
    // the wheelchair under a seated wheelchair user
    const chairOn = !hidden && f.body.type === 'wheelchair'
    if (chairOn) {
      this.e.set(0, f.heading, 0)
      this.q.setFromEuler(this.e)
      this.sv.set(sa * wide, sa * st, sa * wide * Math.max(0.025, 1 - f.flat))
      this.m4.compose(f.pos, this.q, this.sv)
    }
    for (const mesh of this.props.chair) mesh.setMatrixAt(f.index, chairOn ? this.m4 : this.zero)
    // the cane, held at the grip and standing to the floor, the handle forward
    const caneOn = !hidden && f.body.type === 'elderly' && (f.poseName === 'cane' || f.walking) && f.flat < 0.5
    if (caneOn) {
      this.grip.set(0, -0.06 * f.rig.s, 0.01).applyMatrix4(f.rig.j.wristR.matrixWorld)
      this.e.set(0, f.heading, 0)
      this.q.setFromEuler(this.e)
      let len = Math.max(1e-3, this.grip.y - f.pos.y)
      if (f.walking) {
        // walking, the cane goes down a little ahead with the left foot and stands where it landed until that
        // foot lifts, then swings forward under the hand
        const u = f.phase - Math.floor(f.phase)
        const down = u < DUTY
        const fx = Math.sin(f.heading)
        const fz = Math.cos(f.heading)
        if (down && !f.canePlanted) f.caneTip.set(this.grip.x + fx * 0.06, f.pos.y, this.grip.z + fz * 0.06)
        f.canePlanted = down
        const lift = down ? 0 : 0.04 * Math.sin((Math.PI * (u - DUTY)) / (1 - DUTY))
        const tip = down ? f.caneTip : this.tip.set(this.grip.x + fx * 0.06, f.pos.y + lift, this.grip.z + fz * 0.06)
        this.dir.subVectors(tip, this.grip)
        len = Math.max(1e-3, this.dir.length())
        this.tilt.setFromUnitVectors(DOWN, this.dir.divideScalar(len))
        this.q.premultiply(this.tilt)
      }
      this.sv.set(sa, len, sa)
      this.m4.compose(this.grip, this.q, this.sv)
    }
    for (const mesh of this.props.cane) mesh.setMatrixAt(f.index, caneOn ? this.m4 : this.zero)
  }

  dispose(): void {
    // the part shapes are shared (kit.ts kitAt) and kept; the props' are this crowd's own
    for (const mesh of Object.values(this.meshes)) mesh.dispose()
    for (const mesh of [...this.props.chair, ...this.props.cane]) {
      mesh.geometry.dispose()
      mesh.dispose()
    }
    if (this.shade) {
      for (const mesh of [...Object.values(this.meshes), ...this.props.chair, ...this.props.cane]) mesh.customDepthMaterial?.dispose()
      this.shade.dispose()
    }
    if (this.glowMat !== materials().glow) this.glowMat.dispose()
    this.bodyMat.dispose()
    this.visorMat.dispose()
    this.skeleton?.dispose()
  }
}

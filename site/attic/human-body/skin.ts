import * as THREE from 'three'
import { BONE, BONES, bindPose, buildOf, MORPH_ATTRIBUTES, type HumanBody } from './anatomy'
import { JOINTS, type Joint, type Rig } from './rig'
import type { PartName } from './shapes'

/** Many skinned bodies in one draw call (docs/v2/mannequin-body.md §3): each figure's joint matrices go into one row
 *  of a float texture, and a vertex shader patch reads its four joints from the row of its instance (`gl_InstanceID`)
 *  and blends them (linear blend skinning), as GPU Gems 3 ch. 2 draws a crowd. The patch works on any material, so
 *  the porcelain, its shadow and a flat look all deform alike. */

/** the part whose size (rig.ts `scale`) each joint's flesh takes, as the classic body's parts do */
const PART: Partial<Record<Joint, PartName>> = {
  pelvis: 'pelvis',
  spine: 'chest',
  neck: 'neck',
  head: 'head',
  shoulderL: 'upperArm',
  shoulderR: 'upperArm',
  elbowL: 'forearm',
  elbowR: 'forearm',
  wristL: 'hand',
  wristR: 'hand',
  hipL: 'thigh',
  hipR: 'thigh',
  kneeL: 'shin',
  kneeR: 'shin',
  ankleL: 'foot',
  ankleR: 'foot',
}

const offsets = new WeakMap<Rig, THREE.Matrix4[]>()

/** Each joint's matrix from the bind pose to this figure's own frame: the figure's part sizes against the canonical
 *  body's, then the bind pose undone. Per figure, fixed: its joint's world matrix times this poses its flesh. */
export function boneOffsets(rig: Rig, inverseBind: THREE.Matrix4[]): THREE.Matrix4[] {
  let o = offsets.get(rig)
  if (o) return o
  const canon = bindPose()
  o = JOINTS.map((j, i) => {
    const part = PART[j]
    const s = new THREE.Vector3(1, 1, 1)
    if (part) {
      s.copy(rig.scale[part]).divide(canon.scale[part])
      // the neck's length is the head joint's height over it (its classic scale has a constant in it)
      if (j === 'neck') s.y = rig.j.head.position.y / canon.j.head.position.y
    }
    return new THREE.Matrix4().makeScale(s.x, s.y, s.z).multiply(inverseBind[i])
  })
  offsets.set(rig, o)
  return o
}

const tmp = new THREE.Matrix4()

/** Write a posed figure's joint matrices (after `rig.update()`) into `out` at `offset` (16 floats a joint). */
export function writeBones(rig: Rig, inverseBind: THREE.Matrix4[], out: Float32Array, offset: number): void {
  const o = boneOffsets(rig, inverseBind)
  for (let i = 0; i < BONES; i++) {
    tmp.multiplyMatrices(rig.j[JOINTS[i]].matrixWorld, o[i])
    tmp.toArray(out, offset + i * 16)
  }
}

/** floats in a figure's row: its joints' matrices, then one texel of its builds' weights (anatomy.ts buildOf) */
const ROW = BONES * 16 + 4

/** One row per figure: its joint matrices (BONES x 4 texels), then its builds' weights (one texel). */
export class BoneTexture {
  readonly texture: THREE.DataTexture
  readonly data: Float32Array
  readonly uniform: { value: THREE.DataTexture }
  constructor(capacity: number) {
    const w = ROW / 4
    const h = Math.max(1, capacity)
    this.data = new Float32Array(w * h * 4)
    this.texture = new THREE.DataTexture(this.data, w, h, THREE.RGBAFormat, THREE.FloatType)
    this.texture.minFilter = THREE.NearestFilter
    this.texture.magFilter = THREE.NearestFilter
    this.texture.generateMipmaps = false
    this.texture.needsUpdate = true
    this.uniform = { value: this.texture }
  }

  /** figure `i`'s row, from its rig */
  write(i: number, rig: Rig, inverseBind: THREE.Matrix4[]): void {
    writeBones(rig, inverseBind, this.data, i * ROW)
    const [a, b] = buildOf(rig.body.type)
    this.data[i * ROW + BONES * 16] = a
    this.data[i * ROW + BONES * 16 + 1] = b
  }

  flush(): void {
    this.texture.needsUpdate = true
  }

  dispose(): void {
    this.texture.dispose()
  }
}

/** the GLSL the patch adds: the instance's build (its morphs' weights, the texel after its joints), four joints a
 *  vertex, read from the instance's row */
const SKIN_PARS = /* glsl */ `
uniform highp sampler2D keBones;
attribute vec4 keBone;
attribute vec4 keWeight;
attribute vec3 keMorphA;
attribute vec3 keMorphB;
attribute vec3 keNormalA;
attribute vec3 keNormalB;
vec2 keBuild() {
  return texelFetch(keBones, ivec2(${BONES * 4}, gl_InstanceID), 0).xy;
}
vec3 keMorph(vec3 p) {
  vec2 b = keBuild();
  return p + b.x * keMorphA + b.y * keMorphB;
}
vec3 keMorphNormal(vec3 n) {
  vec2 b = keBuild();
  return normalize(n + b.x * (keNormalA - n) + b.y * (keNormalB - n));
}
mat4 keBoneAt(float b) {
  int x = int(b + 0.5) * 4;
  int y = gl_InstanceID;
  return mat4(texelFetch(keBones, ivec2(x, y), 0), texelFetch(keBones, ivec2(x + 1, y), 0),
              texelFetch(keBones, ivec2(x + 2, y), 0), texelFetch(keBones, ivec2(x + 3, y), 0));
}
mat4 keM;
bool keReady = false;
mat4 keSkin() {
  if (!keReady) {
    vec4 w = keWeight / max(1e-4, dot(keWeight, vec4(1.0)));
    keM = w.x * keBoneAt(keBone.x) + w.y * keBoneAt(keBone.y) + w.z * keBoneAt(keBone.z) + w.w * keBoneAt(keBone.w);
    keReady = true;
  }
  return keM;
}
// a normal through the blended matrix: its cofactor, which is the inverse transpose up to scale (so a flattened
// figure's normals stay true)
vec3 keNormal(vec3 n) {
  mat3 m = mat3(keSkin());
  return normalize(cross(m[1], m[2]) * n.x + cross(m[2], m[0]) * n.y + cross(m[0], m[1]) * n.z);
}
`

/** Patch a material's shaders (in its onBeforeCompile) to skin by `bones`. Keeps any onBeforeCompile it had, run
 *  first; the vertex is skinned where three skins its own (`skinning_vertex`, after `begin_vertex`), so a look that
 *  pushes vertices along their normals there (an outline) does so in the bind pose, before the skin bends it. */
export function skinMaterial<M extends THREE.Material>(material: M, bones: { value: THREE.Texture }, key = 'ke-skin'): M {
  const before = material.onBeforeCompile.bind(material)
  // the key of the patch it had, taken now: three's default key is the source of `onBeforeCompile`, which is about
  // to be this function's for every skinned material, so two looks (a fill and its outline) would share a program
  const prevKey = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer)
    shader.uniforms.keBones = bones
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SKIN_PARS}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = keNormal(keMorphNormal(objectNormal));')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\ntransformed = (keSkin() * vec4(keMorph(transformed), 1.0)).xyz;')
  }
  material.customProgramCacheKey = () => `${key}|${prevKey}`
  material.needsUpdate = true
  return material
}

/** The shadow materials for a skinned mesh: the depth a light's shadow map takes, skinned the same way. */
export function skinnedShadows(bones: { value: THREE.Texture }) {
  // as the shadow map's own (WebGLShadowMap's default depth material)
  const depth = skinMaterial(new THREE.MeshDepthMaterial(), bones, 'ke-skin-depth')
  const distance = skinMaterial(new THREE.MeshDistanceMaterial(), bones, 'ke-skin-distance')
  return { depth, distance }
}

/** One skinned figure drawn on its own (the Pose window's): its own joints' texture, its material skinned, and a
 *  tint each joint can take (0..1 toward `tintColor` by `shade`), which the weights carry smoothly across the joints. */
export class SkinnedFigure {
  readonly mesh: THREE.InstancedMesh
  readonly bones = new BoneTexture(1)
  /** how far each joint's flesh goes toward the tint, by the rig's joint order */
  readonly tint = { value: new Float32Array(BONES) }
  private readonly human: HumanBody
  private readonly shadows: ReturnType<typeof skinnedShadows>

  constructor(human: HumanBody, material: THREE.MeshStandardMaterial, tintColor?: THREE.Color, shade = 0) {
    this.human = human
    if (tintColor) {
      const color = { value: tintColor }
      const k = { value: shade }
      material.onBeforeCompile = (sh) => {
        sh.uniforms.keTint = this.tint
        sh.uniforms.keTintColor = color
        sh.uniforms.keShade = k
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>\nuniform float keTint[${BONES}];\nvarying float vKeTint;`)
          .replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\n{ vec4 w = keWeight / max(1e-4, dot(keWeight, vec4(1.0)));\n' +
              '  vKeTint = w.x * keTint[int(keBone.x + 0.5)] + w.y * keTint[int(keBone.y + 0.5)] + w.z * keTint[int(keBone.z + 0.5)] + w.w * keTint[int(keBone.w + 0.5)]; }',
          )
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 keTintColor;\nuniform float keShade;\nvarying float vKeTint;')
          .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, keTintColor, keShade * vKeTint);')
      }
    }
    skinMaterial(material, this.bones.uniform, tintColor ? 'ke-skin-tint' : 'ke-skin')
    this.mesh = new THREE.InstancedMesh(human.body, material, 1)
    this.mesh.setMatrixAt(0, new THREE.Matrix4())
    this.mesh.frustumCulled = false
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
    this.shadows = skinnedShadows(this.bones.uniform)
    this.mesh.customDepthMaterial = this.shadows.depth
    this.mesh.customDistanceMaterial = this.shadows.distance
  }

  /** Pose the skin from the rig (its matrices current). */
  update(rig: Rig): void {
    this.bones.write(0, rig, this.human.inverseBind)
    this.bones.flush()
  }

  dispose(): void {
    // the body's shape is shared (anatomy.ts humanAt); the material is the caller's
    this.mesh.dispose()
    this.bones.dispose()
    this.shadows.depth.dispose()
    this.shadows.distance.dispose()
  }
}

/** The skin's vertices posed on the CPU (for the tests and offline checks): world positions of `body`'s vertices for a
 *  rig whose matrices are current. */
export function skinOnCpu(human: HumanBody, rig: Rig): Float32Array {
  const bones = new Float32Array(BONES * 16)
  writeBones(rig, human.inverseBind, bones, 0)
  const pos = human.body.getAttribute('position') as THREE.BufferAttribute
  const jb = human.body.getAttribute('keBone') as THREE.BufferAttribute
  const jw = human.body.getAttribute('keWeight') as THREE.BufferAttribute
  const [ka, kb] = buildOf(rig.body.type)
  const ma = human.body.getAttribute(MORPH_ATTRIBUTES[0][0]) as THREE.BufferAttribute
  const mb = human.body.getAttribute(MORPH_ATTRIBUTES[1][0]) as THREE.BufferAttribute
  const out = new Float32Array(pos.count * 3)
  const m = new THREE.Matrix4()
  const acc = new Float32Array(16)
  const v = new THREE.Vector3()
  const d = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    acc.fill(0)
    let s = 0
    for (let k = 0; k < 4; k++) s += jw.getComponent(i, k)
    for (let k = 0; k < 4; k++) {
      const w = jw.getComponent(i, k) / (s || 1)
      if (w <= 0) continue
      const b = jb.getComponent(i, k)
      for (let e = 0; e < 16; e++) acc[e] += w * bones[b * 16 + e]
    }
    m.fromArray(acc)
    v.fromBufferAttribute(pos, i)
    if (ka) v.addScaledVector(d.fromBufferAttribute(ma, i), ka)
    if (kb) v.addScaledVector(d.fromBufferAttribute(mb, i), kb)
    v.applyMatrix4(m)
    out[i * 3] = v.x
    out[i * 3 + 1] = v.y
    out[i * 3 + 2] = v.z
  }
  return out
}

export { BONE }

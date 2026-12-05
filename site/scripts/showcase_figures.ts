/** Dev only (scripts/showcase_figures.html, driven by scripts/export_showcase_figures.mjs in headless Chrome): the
 *  site's mannequin, the lay figure (three/crowd.ts, its satin porcelain), posed by a spec in poses.ts's terms (as
 *  scripts/pose_solve.mjs writes one) and drawn from any side by an orthographic camera, as the passes a figure set
 *  into a drawing is made from (scripts/showcase_composite.py):
 *  - shade: the porcelain under the studio light (three/studio.ts), the key from the picture's upper left, transparent
 *    round the figure;
 *  - parts: each pixel's depth from the camera (16 bits in red and green, `DEPTH` m across) and which part it is (blue:
 *    the crowd's mesh, 1..n; alpha 0 where there is no figure), drawn without anti-aliasing so no two parts mix.
 *  Both cover the same square, `frame` m a side round the figure's middle, at `ppm` px a metre. `window.shoot` returns
 *  them with where the figure's floor point (its `pos`) and any asked world points fall in the picture (px). */
import * as THREE from 'three'
import { BODIES, type BodyType } from '../src/three/body'
import { bodiesReady, Crowd, type Figure } from '../src/three/crowd'
import { evalPose, type PoseSpec } from '../src/three/poses'
import { studioLight } from '../src/three/studio'

export interface ShotFigure {
  body: BodyType
  spec: PoseSpec
  /** m: the figure's floor point, world (y up) */
  pos?: [number, number, number]
  /** degrees about +y: 0 faces +z (the camera at az 0), 90 faces +x (the picture's right) */
  heading?: number
  /** degrees: the gaze on top of the pose (crowd.ts Figure.look) */
  look?: [number, number]
  /** an elderly figure's cane in its right hand */
  cane?: boolean
}

export interface ShotView {
  /** degrees: the camera's side round the figure (0 on +z, looking toward -z; 90 on +x) */
  az?: number
  /** degrees: how far the camera looks down (0 level, 90 straight down as a plan draws a figure) */
  el?: number
  /** px a metre */
  ppm: number
  /** m: the square drawn, round the figure's middle (default 2.6) */
  frame?: number
  /** world points (m) whose place in the picture to return */
  points?: [number, number, number][]
  /** m from the figure's middle: the key light along the picture's right, up and toward the camera (default
   *  [-4, 6, 4], from the upper left a little toward the viewer); set it to match a drawing's own light */
  key?: [number, number, number]
}

export interface Shot {
  size: number
  /** PNG data URL */
  shade: string
  /** raw RGBA, base64, `size` x `size`, rows from the top */
  parts: string
  /** px: the floor point, and each asked point */
  anchor: [number, number]
  points: [number, number][]
  /** m: the depth the parts pass spans (its 16 bits) */
  depth: number
  /** the part meshes' names, by their id - 1 */
  names: string[]
}

declare global {
  interface Window {
    shoot?: (fig: ShotFigure, view: ShotView) => Promise<Shot>
    shotError?: string
  }
}

const D = Math.PI / 180
/** m: the depth the parts pass spans, from the camera's near plane */
const DEPTH = 8
const TYPES: BodyType[] = ['child', 'teen', 'adult', 'elderly', 'wheelchair']

function partsMaterial(id: number) {
  return new THREE.ShaderMaterial({
    uniforms: { uId: { value: id / 255 }, uNear: { value: 0 }, uSpan: { value: DEPTH } },
    vertexShader: /* glsl */ `
      varying float vZ;
      void main() {
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        vec4 mv = modelViewMatrix * p;
        vZ = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uId;
      uniform float uNear;
      uniform float uSpan;
      varying float vZ;
      void main() {
        float d = clamp((vZ - uNear) / uSpan, 0.0, 1.0) * 65535.0;
        float hi = floor(d / 256.0);
        float lo = d - hi * 256.0;
        gl_FragColor = vec4(hi / 255.0, lo / 255.0, uId, 1.0);
      }`,
  })
}

async function main() {
  const canvas = document.getElementById('gl') as HTMLCanvasElement
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.setClearColor(0x000000, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  const scene = new THREE.Scene()
  const light = studioLight(scene, renderer, 1.6)
  await bodiesReady([1], 'lay')
  const crowd = new Crowd(TYPES.length, { detail: 1, body: 'lay', finish: 'porcelain' })
  scene.add(crowd.group)
  const figs = new Map<BodyType, Figure>()
  for (const t of TYPES) {
    const f = crowd.add(t)
    f.appear = 0
    figs.set(t, f)
  }
  // the parts pass: each mesh its own material, its id in it
  const meshes = crowd.group.children.filter((o): o is THREE.InstancedMesh => (o as THREE.InstancedMesh).isInstancedMesh)
  const own = meshes.map((m) => m.material)
  const ids = meshes.map((_, i) => partsMaterial(i + 1))
  const names = meshes.map((m, i) => m.name || `prop${i}`)
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40)

  window.shoot = async (fig, view) => {
    const f = figs.get(fig.body)
    if (!f) throw new Error(`no body ${fig.body}`)
    for (const g of figs.values()) {
      g.appear = 0
      g.dirty = true
    }
    // the cane is drawn for an elderly figure only while its pose is named 'cane' (crowd.ts)
    f.setPose(fig.body === 'wheelchair' ? 'wheel' : fig.cane ? 'cane' : 'stand', 0)
    evalPose(fig.spec, f.rig, f.pose)
    const [px, py, pz] = fig.pos ?? [0, 0, 0]
    f.pos.set(px, py, pz)
    f.heading = (fig.heading ?? 0) * D
    f.look.yaw = (fig.look?.[0] ?? 0) * D
    f.look.pitch = (fig.look?.[1] ?? 0) * D
    f.appear = 1
    f.dirty = true
    crowd.sync(true)

    const az = (view.az ?? 0) * D
    const el = (view.el ?? 0) * D
    const frame = view.frame ?? 2.6
    const size = Math.round(frame * view.ppm)
    const mid = new THREE.Vector3(px, py + (BODIES[fig.body].stature * 0.5), pz)
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
    camera.position.copy(mid).addScaledVector(dir, 20)
    // looking straight down (a plan), the picture's up is the far side from az (0: toward -z)
    if (Math.abs(view.el ?? 0) > 89.9) camera.up.set(-Math.sin(az), 0, -Math.cos(az))
    else camera.up.set(0, 1, 0)
    camera.lookAt(mid)
    camera.left = -frame / 2
    camera.right = frame / 2
    camera.top = frame / 2
    camera.bottom = -frame / 2
    camera.near = 20 - DEPTH / 2
    camera.far = 20 + DEPTH / 2
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()

    // the key from the picture's upper left, a little toward the viewer; the rim from behind
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
    const [kr, ku, kd] = view.key ?? [-4, 6, 4]
    light.key.position.copy(mid).addScaledVector(right, kr).addScaledVector(up, ku).addScaledVector(dir, kd)
    light.key.target.position.copy(mid)
    light.key.target.updateMatrixWorld()
    light.key.intensity = 3.0
    light.hemi.intensity = 0.35
    scene.environmentIntensity = 0.3
    light.rim.position.copy(mid).addScaledVector(right, 5).addScaledVector(up, 3).addScaledVector(dir, -6)
    const sc = light.key.shadow.camera
    sc.left = -frame / 2
    sc.right = frame / 2
    sc.top = frame / 2
    sc.bottom = -frame / 2
    sc.near = 1
    sc.far = 30
    sc.updateProjectionMatrix()
    renderer.shadowMap.needsUpdate = true

    // shade
    renderer.setSize(size, size, false)
    meshes.forEach((m, i) => (m.material = own[i]))
    renderer.setRenderTarget(null)
    renderer.render(scene, camera)
    const shade = canvas.toDataURL('image/png')

    // parts, unblended, into a target of its own
    const rt = new THREE.WebGLRenderTarget(size, size, { samples: 0, depthBuffer: true })
    meshes.forEach((m, i) => (m.material = ids[i]))
    for (const m of ids) m.uniforms.uNear.value = camera.near
    const shadows = renderer.shadowMap.enabled
    renderer.shadowMap.enabled = false
    renderer.setRenderTarget(rt)
    renderer.setClearColor(0x000000, 0)
    renderer.clear()
    renderer.render(scene, camera)
    const buf = new Uint8Array(size * size * 4)
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf)
    renderer.setRenderTarget(null)
    renderer.shadowMap.enabled = shadows
    rt.dispose()
    meshes.forEach((m, i) => (m.material = own[i]))
    // GL rows run from the bottom: flip them
    const flipped = new Uint8Array(buf.length)
    const row = size * 4
    for (let y = 0; y < size; y++) flipped.set(buf.subarray((size - 1 - y) * row, (size - y) * row), y * row)
    let bin = ''
    for (let i = 0; i < flipped.length; i += 0x8000) bin += String.fromCharCode(...flipped.subarray(i, i + 0x8000))

    const toPx = (p: [number, number, number]): [number, number] => {
      const v = new THREE.Vector3(...p).project(camera)
      return [((v.x + 1) / 2) * size, ((1 - v.y) / 2) * size]
    }
    return {
      size,
      shade,
      parts: btoa(bin),
      anchor: toPx([px, py, pz]),
      points: (view.points ?? []).map(toPx),
      depth: DEPTH,
      names,
    }
  }
}

main().catch((e: unknown) => {
  window.shotError = String((e as Error)?.stack ?? e)
})

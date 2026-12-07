import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { finish, glazeRoomOf, setGlazeRoom } from './materials'

/** A scene's build, a step at a time. The slowest steps of making any of the site's scenes are its WebGL context, the
 *  studio's environment light prefiltered for it (PMREM), and its shaders: made in one go they hold the page for
 *  several frames at once, a freeze in the middle of a scroll. Each step here runs after the page has drawn a frame,
 *  the shaders compile off the main thread where the GPU allows (KHR_parallel_shader_compile), and the page's builds
 *  wait for each other (`queued`), so two sections coming near together do not pile their steps into one stretch. */

/** after the next frame is drawn: a step after it has the frame's whole budget to itself */
export const breath = () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0)))

/** ms of work a step of `warm` (or of a `pacer`) takes on before it lets the page draw a frame */
export const STEP_MS = 30

/** A build's breaths, taken only as needed: the function it returns lets the page draw a frame (`rest`, a `breath`)
 *  once `ms` of the build's work have passed since the last one, and returns at once otherwise. Many small steps (the
 *  library's nine posters, 2 to 9 ms each) then share a frame rather than each waiting for one of its own: with the
 *  page busy (the story drawing, 18 fps) a breath a step cost the library 1.6 s for 40 ms of work (measured
 *  2026-12-05). No frame is held longer than `ms` and the step after it. */
export function pacer(ms = STEP_MS, rest: () => Promise<void> = breath, now: () => number = () => performance.now()): () => Promise<void> {
  let since = now()
  return async () => {
    if (now() - since < ms) return
    await rest()
    since = now()
  }
}

/** ms a build waits at most for the one before it */
const WAIT_MS = 6000

/** a build waiting its turn: where its scene is on the page (an element of it), and when it asked */
interface Waiting {
  near?: Element | null
  seq: number
  start: () => void
}

/** px from the screen to an element: 0 on it, else how far above or below; Infinity where it is not on the page */
export function screenDistance(r: { top: number; bottom: number; width?: number; height?: number }, vh: number): number {
  if (r.width === 0 && r.height === 0 && r.top === 0 && r.bottom === 0) return Infinity
  return r.bottom < 0 ? -r.bottom : r.top > vh ? r.top - vh : 0
}

/** The build to start next among those waiting: the one whose scene is nearest the screen, as the page is now (so a
 *  section the reader has reached is built before one they have left or not come to, wherever the page's order puts
 *  them); a build that names no element counts as on the screen; at an equal distance, the one that asked first. Pure
 *  but for reading the elements' boxes (`dist`). */
export function pickNext<J extends { near?: Element | null; seq: number }>(waiting: readonly J[], dist: (el: Element) => number): number {
  let best = -1
  let bestD = Infinity
  waiting.forEach((w, i) => {
    const d = w.near ? dist(w.near) : 0
    if (best < 0 || d < bestD || (d === bestD && w.seq < waiting[best].seq)) {
      best = i
      bestD = d
    }
  })
  return best
}

const waiting: Waiting[] = []
let busy = false
let seq = 0

function startNext() {
  if (busy || !waiting.length) return
  const vh = typeof window === 'undefined' ? 0 : window.innerHeight
  const i = pickNext(waiting, (el) => screenDistance(el.getBoundingClientRect(), vh))
  const [w] = waiting.splice(i, 1)
  w.start()
}

/** Run `build` once the build running before it is done (or has failed, or taken over WAIT_MS), one at a time; of
 *  those waiting, the one nearest the screen goes first (`pickNext`, by `near`, an element of its scene: its canvas).
 *  Until 2026-12-06 they went in the order they asked, which was the page's order only while the page was built from
 *  the top down; a section moved up or down the page (pages/order.ts) now still gets its turn by where it is. */
export function queued<T>(build: () => Promise<T>, near?: Element | null): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    waiting.push({
      near,
      seq: seq++,
      start: () => {
        busy = true
        let freed = false
        const free = () => {
          if (freed) return
          freed = true
          clearTimeout(late)
          busy = false
          startNext()
        }
        const late = setTimeout(free, WAIT_MS)
        Promise.resolve()
          .then(build)
          .then(resolve, reject)
          .finally(free)
      },
    })
    startNext()
  })
}

/** the studio's environment: a room, prefiltered for the renderer it lights with (three/studio.ts) */
export interface Environment {
  texture: THREE.Texture
  dispose: () => void
}

/** The glaze's room (materials.ts `GLAZE`, the figures' finish): a grey studio with three softboxes facing its middle,
 *  a long one overhead, a tall strip on one side and a narrow one behind on the other, so the glaze shows the crisp
 *  streaks of a glazed piece under studio light rather than the even sheen of the room the rest of a scene reflects
 *  (RoomEnvironment). The Pose window's since 2026-12-03 (pose/scene.ts), every figure's since 2026-12-04. Each
 *  softbox: its size and where it hangs (m), facing the middle, and how bright it is. */
const SOFTBOXES: { size: [number, number]; at: [number, number, number]; k: number }[] = [
  { size: [3.2, 0.9], at: [0.3, 5, 0.6], k: 7 },
  { size: [0.8, 3.4], at: [-3.6, 1.2, 3.4], k: 9 },
  { size: [0.45, 2.8], at: [3.6, 1.6, -3.2], k: 6 },
]
/** the studio's grey, round the softboxes */
const STUDIO_GREY = 0.16
/** px, a side of the cube the glaze's room is drawn into: the room's own (PMREMGenerator's), so both are prefiltered
 *  by the same shaders into textures of one size, and a glazed figure is drawn by the same shader as one in porcelain */
const GLAZE_ROOM_PX = 256

/** The softboxes in their studio, as a scene to draw into a cube: the studio its background. */
function softboxStudio(): { scene: THREE.Scene; dispose: () => void } {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color().setScalar(STUDIO_GREY)
  const made: { dispose(): void }[] = []
  for (const b of SOFTBOXES) {
    const geom = new THREE.PlaneGeometry(...b.size)
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(b.k), side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(geom, mat)
    mesh.position.set(...b.at)
    mesh.lookAt(0, 0, 0)
    scene.add(mesh)
    made.push(geom, mat)
  }
  return { scene, dispose: () => made.forEach((m) => m.dispose()) }
}

/** The glaze's room drawn for `renderer` and prefiltered by `pmrem` (its own, freed after, unless given). Drawn into a
 *  cube with no depth buffer (no softbox hides another), which is freed once prefiltered, so the room leaves only its
 *  prefiltered texture on the GPU. */
export function glazeRoom(renderer: THREE.WebGLRenderer, pmrem?: THREE.PMREMGenerator): THREE.WebGLRenderTarget {
  const gen = pmrem ?? new THREE.PMREMGenerator(renderer)
  const studio = softboxStudio()
  const cube = new THREE.WebGLCubeRenderTarget(GLAZE_ROOM_PX, { type: THREE.HalfFloatType, depthBuffer: false })
  new THREE.CubeCamera(0.1, 100, cube).update(renderer, studio.scene)
  const target = gen.fromCubemap(cube.texture)
  cube.dispose()
  studio.dispose()
  if (!pmrem) gen.dispose()
  return target
}

/** The room's environment and, with the figures glazed (materials.ts `finish`), the glaze's room for the same
 *  renderer, prefiltered by the same generator, which is then freed: the scratch target it held on to until the room's
 *  end is as large as the glaze's room, so with the glaze the renderer keeps no more on the GPU than it did before. */
function withGlaze(renderer: THREE.WebGLRenderer, pmrem: THREE.PMREMGenerator, room: THREE.WebGLRenderTarget): Environment {
  const glaze = finish() === 'glaze' ? glazeRoom(renderer, pmrem) : null
  pmrem.dispose()
  if (glaze) setGlazeRoom(renderer, glaze.texture)
  return {
    texture: room.texture,
    dispose: () => {
      room.dispose()
      if (!glaze) return
      if (glazeRoomOf(renderer) === glaze.texture) setGlazeRoom(renderer, null)
      glaze.dispose()
    },
  }
}

export function roomEnvironment(renderer: THREE.WebGLRenderer): Environment {
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const target = pmrem.fromScene(room, 0.04)
  room.dispose()
  return withGlaze(renderer, pmrem, target)
}

/** three's PMREMGenerator, the parts of it `prepareEnvironment` compiles ahead (r186; private, so checked before use) */
interface PmremParts {
  _setSize(cubeSize: number): void
  _allocateTargets(): THREE.WebGLRenderTarget
  _lodMeshes: THREE.Mesh[]
  _blurMaterial: THREE.Material
  _ggxMaterial: THREE.Material
  _cubemapMaterial: THREE.Material | null
}

/** The studio's environment as `roomEnvironment` makes it, its shaders compiled first, off the main thread where the
 *  GPU allows: prefiltering the room is a few ms, but compiling its six shaders for a new renderer held the page for
 *  0.1 to 0.2 s. Each is compiled as it will be drawn (into a half-float target, by the camera that draws it), so
 *  `fromScene` finds it made. On a three whose generator is not as expected, it is made as `roomEnvironment` makes it. */
export async function prepareEnvironment(renderer: THREE.WebGLRenderer): Promise<Environment> {
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const parts = pmrem as unknown as Partial<PmremParts>
  if (typeof parts._setSize === 'function' && typeof parts._allocateTargets === 'function') {
    parts._setSize(256)
    const cubeUv = parts._allocateTargets()
    cubeUv.depthBuffer = true
    const plane = parts._lodMeshes?.[0]?.geometry
    const jobs: Promise<unknown>[] = []
    const was = renderer.getRenderTarget()
    renderer.setRenderTarget(cubeUv)
    const flat = new THREE.OrthographicCamera()
    const cube = new THREE.PerspectiveCamera(90, 1, 0.1, 100)
    const backdrop = new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false }),
    )
    if (plane && parts._blurMaterial && parts._ggxMaterial) {
      jobs.push(renderer.compileAsync(new THREE.Mesh(plane, parts._blurMaterial), flat))
      jobs.push(renderer.compileAsync(new THREE.Mesh(plane, parts._ggxMaterial), flat))
    }
    jobs.push(renderer.compileAsync(room, cube), renderer.compileAsync(backdrop, cube))
    // the glaze's room: its softboxes as its cube draws them, and the shader that lays a cube out to be prefiltered
    const studio = finish() === 'glaze' ? softboxStudio() : null
    if (studio) {
      jobs.push(renderer.compileAsync(studio.scene, cube))
      pmrem.compileCubemapShader()
      if (plane && parts._cubemapMaterial) jobs.push(renderer.compileAsync(new THREE.Mesh(plane, parts._cubemapMaterial), flat))
    }
    renderer.setRenderTarget(was)
    await Promise.all(jobs)
    cubeUv.dispose()
    backdrop.geometry.dispose()
    backdrop.material.dispose()
    studio?.dispose()
    await breath()
  }
  const target = pmrem.fromScene(room, 0.04)
  room.dispose()
  // the glaze's room in a step of its own
  if (finish() === 'glaze') await breath()
  return withGlaze(renderer, pmrem, target)
}

/** a scene's renderer and its environment, made ahead of the scene, each after a frame */
export interface Prebuilt {
  renderer: THREE.WebGLRenderer
  env: Environment
}

export async function prebuild(canvas: HTMLCanvasElement, params: THREE.WebGLRendererParameters = {}): Promise<Prebuilt> {
  await breath()
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', ...params })
  const env = await prepareEnvironment(renderer)
  return { renderer, env }
}

/** A built scene's shaders compiled and its textures sent to the GPU, before the frame that first shows it, a few of
 *  its parts a step; and, with `draw`, its shapes drawn once each, a few a step, into one pixel of the canvas (the rest
 *  of it left as it is), so the shaders its shadows are drawn with are made and its shapes sent too. */
export async function warm(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  textures: THREE.Texture[] = [],
  { draw = true }: { draw?: boolean } = {},
): Promise<void> {
  // the shaders, part by part (a part holding a light would count it twice, so it waits for the whole scene, below),
  // each part's own shadow shaders with it
  const parts = scene.children.filter((o) => !holdsLight(o))
  const shadows = shadowTarget(renderer, scene)
  let i = 0
  try {
    while (i < parts.length) {
      await breath()
      const t = performance.now()
      const jobs: Promise<unknown>[] = []
      do {
        const part = parts[i++]
        jobs.push(renderer.compileAsync(part, camera, scene))
        if (shadows) jobs.push(...compileShadowsOf(renderer, part, camera, scene, shadows))
      } while (i < parts.length && performance.now() - t < STEP_MS)
      await Promise.all(jobs)
    }
  } finally {
    shadows?.target.dispose()
  }
  // the rest: what the parts did not hold (those already made are found, not made again)
  await breath()
  await renderer.compileAsync(scene, camera)
  for (const t of textures) {
    await breath()
    renderer.initTexture(t)
  }
  if (!draw) return

  // each shape drawn alone, wherever the camera is (nothing left out for being off it), as many a step as fit
  const shapes: THREE.Object3D[] = []
  scene.traverse((o) => {
    if (o.visible && isShape(o)) shapes.push(o)
  })
  const culled = shapes.filter((o) => o.frustumCulled)
  const scissor = renderer.getScissor(new THREE.Vector4())
  const scissorTest = renderer.getScissorTest()
  for (const o of shapes) o.visible = false
  for (const o of culled) o.frustumCulled = false
  try {
    let k = 0
    while (k < shapes.length) {
      await breath()
      const t = performance.now()
      renderer.setScissorTest(true)
      renderer.setScissor(0, 0, 1, 1)
      do {
        const o = shapes[k++]
        o.visible = true
        renderer.render(scene, camera)
        o.visible = false
      } while (k < shapes.length && performance.now() - t < STEP_MS)
      renderer.setScissor(scissor)
      renderer.setScissorTest(scissorTest)
    }
  } finally {
    for (const o of shapes) o.visible = true
    for (const o of culled) o.frustumCulled = true
    renderer.setScissor(scissor)
    renderer.setScissorTest(scissorTest)
  }
}

/** the shadow map's choice of side for a material (three's WebGLShadowMap) */
const SHADOW_SIDE: Record<THREE.Side, THREE.Side> = {
  [THREE.FrontSide]: THREE.BackSide,
  [THREE.BackSide]: THREE.FrontSide,
  [THREE.DoubleSide]: THREE.DoubleSide,
}

/** What compiling a scene's shadow shaders needs: which kind of shadow its lights draw, and a render target to compile
 *  into (null if no light of it casts a shadow, or the renderer draws none) */
interface ShadowTarget {
  target: THREE.WebGLRenderTarget
  depth: boolean
  distance: boolean
}

function shadowTarget(renderer: THREE.WebGLRenderer, scene: THREE.Scene): ShadowTarget | null {
  if (!renderer.shadowMap.enabled) return null
  let depth = false
  let distance = false
  scene.traverse((o) => {
    const l = o as THREE.Light & { isPointLight?: boolean }
    if (!l.isLight || !l.castShadow) return
    if (l.isPointLight) distance = true
    else depth = true
  })
  return depth || distance ? { target: new THREE.WebGLRenderTarget(1, 1), depth, distance } : null
}

/** The shadow shaders of the meshes under `root` that bring their own (a skinned body's: skin.ts `skinnedShadows`),
 *  compiled as the shadow map will draw them, so the first frame with shadows does not make them: on the side the
 *  shadow map draws, into a render target (so neither tone mapping nor the output's colour space is in them), lit as
 *  `scene` is. Each mesh wears its shadow material only while its compile is asked for. */
function compileShadowsOf(
  renderer: THREE.WebGLRenderer,
  root: THREE.Object3D,
  camera: THREE.Camera,
  scene: THREE.Scene,
  { target, depth, distance }: ShadowTarget,
): Promise<unknown>[] {
  const jobs: Promise<unknown>[] = []
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || !mesh.castShadow || Array.isArray(mesh.material)) return
    const own = mesh.material
    const kinds = [depth ? mesh.customDepthMaterial : undefined, distance ? mesh.customDistanceMaterial : undefined]
    for (const shadow of kinds) {
      if (!shadow) continue
      shadow.side = own.shadowSide ?? SHADOW_SIDE[own.side]
      const was = renderer.getRenderTarget()
      renderer.setRenderTarget(target)
      mesh.material = shadow
      try {
        jobs.push(renderer.compileAsync(mesh, camera, scene))
      } finally {
        mesh.material = own
        renderer.setRenderTarget(was)
      }
    }
  })
  return jobs
}

/** The shadow shaders of the skinned bodies under `root` compiled ahead, for a scene not made ready by `warm` (the
 *  library's figure). */
export function compileShadows(renderer: THREE.WebGLRenderer, root: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene): Promise<unknown> {
  const shadows = shadowTarget(renderer, scene)
  if (!shadows) return Promise.resolve()
  const jobs = compileShadowsOf(renderer, root, camera, scene, shadows)
  return Promise.all(jobs).finally(() => shadows.target.dispose())
}

const isShape = (o: THREE.Object3D) => {
  const s = o as Partial<THREE.Mesh & THREE.Line & THREE.Points & THREE.Sprite>
  return !!(s.isMesh || s.isLine || s.isPoints || s.isSprite)
}

function holdsLight(o: THREE.Object3D): boolean {
  let found = false
  o.traverse((c) => {
    if ((c as THREE.Light).isLight) found = true
  })
  return found
}

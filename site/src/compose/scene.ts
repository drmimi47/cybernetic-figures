import * as THREE from 'three'
import { BODIES } from '../three/body'
import { breath, glazeRoom, pacer, queued, warm } from '../three/build'
import type { BodyStyle } from '../three/bodyStyle'
import { bodiesReady } from '../three/crowd'
import { kitAt, placePart, type Attach } from '../three/kit'
import { COLOR, materials } from '../three/materials'
import { applyPose, blankPose, evalPose } from '../three/poses'
import { Rig } from '../three/rig'
import { makeRenderer, STUDIO_DPR, studioLight } from '../three/studio'
import { syncPixelRatio } from '../zoom'
import { MASKS, type Mask } from './masks'
import { Composer, GHOST_TIMES, type ComposeFigure } from './motion'
import { EYE, FOCAL, HORIZON, PICTURE, rowOf } from './picture'

/** The Compose window's picture: the photo with one porcelain mannequin set into it, drawn by a camera matched to the
 *  photo by hand (picture.ts: its eye EYE m above the ground, level, the horizon on the sea line), the way the
 *  showcase's Letarouilly courtyard figure is set behind its column (scripts/showcase_composite.py), but live.
 *
 *  Drawn in three passes into one canvas the picture's shape:
 *  - the plate: the photo, with the chronophotograph's still frames laid in once (each drawn alone, faint, then the
 *    photo's own pixels of whatever stands in front of it drawn back over it, hand-traced polygons: masks.ts);
 *  - the live figure over the plate, with no shadow on the ground (the author, 2026-12-05: the contact shadow and the
 *    low sun's cast shadow are gone);
 *  - the plate's own pixels of whatever stands in front of the live figure drawn back over it, so a column it passes
 *    behind hides it (and a ghost in front of that column stays on it).
 *  Whether a mask stands in front is its foot's row on the ground against the figure's (masks.ts `depth`).
 *  Tone mapping is off: the plate's frames are drawn into textures, which three.js never tone-maps, so the live figure
 *  is drawn as they are. A frame is drawn only when the time shown or the size changed. */

/** degrees: the lens, from the focal length over the picture's height, centred on the horizon */
const FOV_FULL_H = 2 * HORIZON
/** the ghosts' strength in the chronophotograph, at full */
export const GHOST_ALPHA = 0.26
/** the glaze's white, toned a little toward the evening stone so the figure sits in the photo rather than on it */
const FIGURE_TONE = new THREE.Color('#e9e2d8')
/** the low sun: from the camera's left, a little in front of the figure, low, warm (the colonnade is lit so); it lights
 *  the figure but casts nothing */
const SUN = new THREE.Vector3(-5, 3.6, 4.5)

interface Part {
  mesh: THREE.Mesh
  at: Attach
}

/** A flat shape in the picture's pixels (y down), drawn in the screen camera; its uv the picture's, so a material that
 *  maps the photo shows the photo's own pixels there */
function pictureShape(poly: [number, number][]): THREE.ShapeGeometry {
  const shape = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, -y)))
  const g = new THREE.ShapeGeometry(shape)
  const pos = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / PICTURE.w, 1 + pos.getY(i) / PICTURE.h)
  uv.needsUpdate = true
  return g
}

export class ComposeScene {
  readonly renderer: THREE.WebGLRenderer
  /** the camera matched to the photo */
  readonly camera: THREE.PerspectiveCamera
  /** the picture's pixels, y down (meshes at y = -row) */
  private readonly flat = new THREE.OrthographicCamera(0, PICTURE.w, 0, -PICTURE.h, -10, 10)
  private readonly world = new THREE.Scene()
  private readonly photoScene = new THREE.Scene()
  private readonly plateScene = new THREE.Scene()
  private readonly ghostScene = new THREE.Scene()
  private readonly maskScene = new THREE.Scene()
  private readonly light: ReturnType<typeof studioLight>
  private readonly env: THREE.WebGLRenderTarget
  private readonly rig = new Rig(BODIES.adult)
  private readonly pose = blankPose()
  private readonly composer: Composer
  private readonly parts: Part[] = []
  private readonly style: BodyStyle
  private readonly glaze: THREE.MeshPhysicalMaterial
  private readonly figure = new THREE.Group()
  private readonly quad = new THREE.PlaneGeometry(PICTURE.w, PICTURE.h)
  private readonly photoMat: THREE.MeshBasicMaterial
  private readonly plateMat: THREE.MeshBasicMaterial
  private readonly ghostMat: THREE.ShaderMaterial
  /** the masks drawn from the photo (building the plate) and from the plate (over the live figure) */
  private readonly maskPhoto: THREE.MeshBasicMaterial
  private readonly maskPlate: THREE.MeshBasicMaterial
  private readonly masks: { mask: Mask; mesh: THREE.Mesh }[] = []
  private plate: THREE.WebGLRenderTarget | null = null
  private ghost: THREE.WebGLRenderTarget | null = null
  private width = 1
  private height = 1
  private drawn = ''
  /** the plate's ghosts are laid in for this size */
  private plated = ''

  /** The scene built a step at a time, once the page's builds before it are done (three/build.ts). */
  static create(canvas: HTMLCanvasElement, photo: THREE.Texture): Promise<ComposeScene> {
    return queued(async () => {
      await breath()
      const renderer = makeRenderer(canvas)
      await breath()
      const env = glazeRoom(renderer)
      await bodiesReady([1])
      await breath()
      const scene = new ComposeScene(renderer, env, photo)
      await warm(renderer, scene.world, scene.camera, [photo])
      await renderer.compileAsync(scene.photoScene, scene.flat)
      await renderer.compileAsync(scene.maskScene, scene.flat)
      await scene.compilePlate()
      return scene
    }, canvas)
  }

  /** Make the plate's shaders ahead, off the main thread where the GPU allows, as the screen's are: three.js makes a
   *  material's shader again for a pass drawn into a target (its output linear, not the screen's sRGB), and the plate's
   *  own materials are drawn with the plate mapped, faint or whole. Left to `layPlate`'s first step and the first frames
   *  that show the plate, they were made there, on the main thread, holding the page 0.17 to 0.19 s as the Plugins came
   *  on screen (measured 2026-12-08). A 1 px target and its texture stand in for the plate; the materials are left as
   *  they were. */
  private async compilePlate(): Promise<void> {
    const r = this.renderer
    const stand = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
    const into = (target: THREE.WebGLRenderTarget | null, scene: THREE.Object3D, camera: THREE.Camera) => {
      r.setRenderTarget(target)
      const ready = r.compileAsync(scene, camera)
      r.setRenderTarget(null)
      return ready
    }
    const maps = { plate: this.plateMat.map, mask: this.maskPlate.map, frame: this.ghostMat.uniforms.uFrame.value }
    const transparent = { plate: this.plateMat.transparent, mask: this.maskPlate.transparent }
    this.plateMat.map = stand.texture
    this.maskPlate.map = stand.texture
    this.ghostMat.uniforms.uFrame.value = stand.texture
    const jobs: Promise<unknown>[] = []
    // the plate's passes, into a target: the still frames, the photo, the frames laid on it, the photo's masks
    jobs.push(into(stand, this.world, this.camera), into(stand, this.photoScene, this.flat), into(stand, this.ghostScene, this.flat))
    // every mask shown, as before (a frame sets them for its figure)
    this.masksBefore(-Infinity, this.maskPhoto)
    jobs.push(into(stand, this.maskScene, this.flat), into(null, this.maskScene, this.flat))
    // the screen's passes that show the plate, faint and whole
    this.masksBefore(-Infinity, this.maskPlate)
    for (const faint of [true, false]) {
      this.plateMat.transparent = faint
      this.maskPlate.transparent = faint
      jobs.push(into(null, this.plateScene, this.flat), into(null, this.maskScene, this.flat))
    }
    await Promise.all(jobs)
    this.plateMat.map = maps.plate
    this.maskPlate.map = maps.mask
    this.ghostMat.uniforms.uFrame.value = maps.frame
    this.plateMat.transparent = transparent.plate
    this.maskPlate.transparent = transparent.mask
    this.plateMat.needsUpdate = true
    this.maskPlate.needsUpdate = true
    stand.dispose()
  }

  private constructor(renderer: THREE.WebGLRenderer, env: THREE.WebGLRenderTarget, photo: THREE.Texture) {
    this.renderer = renderer
    renderer.toneMapping = THREE.NoToneMapping
    renderer.setClearColor(COLOR.paper, 1)
    this.env = env
    this.composer = new Composer(this.rig)

    // the camera: level at the eye, the picture's rows centred on the horizon (the full frame twice the horizon's row
    // tall, the picture its top PICTURE.h rows)
    const fov = THREE.MathUtils.radToDeg(2 * Math.atan(FOV_FULL_H / 2 / FOCAL))
    this.camera = new THREE.PerspectiveCamera(fov, PICTURE.w / FOV_FULL_H, 0.1, 200)
    this.camera.setViewOffset(PICTURE.w, FOV_FULL_H, 0, 0, PICTURE.w, PICTURE.h)
    this.camera.position.set(0, EYE, 0)
    this.camera.lookAt(0, EYE, -1)
    this.camera.updateMatrixWorld()

    // the light: the glaze's softboxes for its sheen, the studio's key moved to the low sun
    this.light = studioLight(this.world, renderer, 4, { texture: env.texture, dispose: () => undefined })
    this.world.environment = env.texture
    this.world.environmentIntensity = 0.55
    this.light.hemi.intensity = 0.5
    this.light.key.intensity = 2.1
    this.light.rim.intensity = 0.35
    this.light.key.castShadow = false

    // the figure: the site's lay figure, part by part, in the glaze
    const kit = kitAt(1)
    this.style = kit.style
    this.glaze = materials().glaze.clone()
    this.glaze.transparent = false
    this.glaze.color.copy(FIGURE_TONE)
    this.glaze.envMap = env.texture
    for (const at of kit.attach) {
      if (at.part === 'glow') continue
      const mesh = new THREE.Mesh(kit.parts[at.part], this.glaze)
      mesh.matrixAutoUpdate = false
      this.figure.add(mesh)
      this.parts.push({ mesh, at })
    }
    this.world.add(this.figure)

    // the flat passes
    const flatMat = (map: THREE.Texture | null) => new THREE.MeshBasicMaterial({ map, toneMapped: false, depthTest: false, depthWrite: false })
    this.photoMat = flatMat(photo)
    this.plateMat = flatMat(null)
    const photoQuad = new THREE.Mesh(this.quad, this.photoMat)
    photoQuad.position.set(PICTURE.w / 2, -PICTURE.h / 2, 0)
    this.photoScene.add(photoQuad)
    const plateQuad = new THREE.Mesh(this.quad, this.plateMat)
    plateQuad.position.copy(photoQuad.position)
    this.plateScene.add(plateQuad)
    // a ghost laid on the plate: its frame (premultiplied, drawn over a clear ground) at the ghosts' strength
    this.ghostMat = new THREE.ShaderMaterial({
      uniforms: { uFrame: { value: null }, uK: { value: GHOST_ALPHA } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uFrame;
        uniform float uK;
        varying vec2 vUv;
        void main() { gl_FragColor = texture2D(uFrame, vUv) * uK; }`,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthTest: false,
      depthWrite: false,
    })
    const ghostQuad = new THREE.Mesh(this.quad, this.ghostMat)
    ghostQuad.position.copy(photoQuad.position)
    this.ghostScene.add(ghostQuad)
    this.maskPhoto = flatMat(photo)
    this.maskPlate = flatMat(null)
    for (const mask of MASKS) {
      const mesh = new THREE.Mesh(pictureShape(mask.poly), this.maskPlate)
      this.maskScene.add(mesh)
      this.masks.push({ mask, mesh })
    }
  }

  resize(w: number, h: number): void {
    if (!w || !h) return
    this.width = w
    this.height = h
    syncPixelRatio(this.renderer, STUDIO_DPR)
    this.renderer.setSize(w, h, false)
    this.drawn = ''
  }

  /** The figure posed as it is at `f`. */
  private place(f: ComposeFigure): void {
    const rig = this.rig
    rig.j.root.position.set(f.x, 0, f.z)
    rig.j.root.rotation.set(0, f.heading, 0)
    applyPose(rig, evalPose(f.spec, rig, this.pose))
    rig.update()
    for (const p of this.parts) {
      placePart(this.style, rig, p.at, p.mesh.matrix)
      p.mesh.matrixWorldNeedsUpdate = true
    }
    // the sun keeps its angle to the figure, so it is lit the same all the way
    const k = this.light.key
    k.position.set(f.x + SUN.x, SUN.y, f.z + SUN.z)
    k.target.position.set(f.x, 0, f.z)
    k.target.updateMatrixWorld()
  }

  /** Show the masks standing in front of a figure whose root is on the ground at row `row`, and only those. */
  private masksBefore(row: number, mat: THREE.Material): void {
    for (const m of this.masks) {
      m.mesh.visible = m.mask.depth > row
      m.mesh.material = mat
    }
  }

  private targets(): { plate: THREE.WebGLRenderTarget; ghost: THREE.WebGLRenderTarget } {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2())
    const make = () => new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 })
    if (!this.plate || this.plate.width !== size.x || this.plate.height !== size.y) {
      this.plate?.dispose()
      this.ghost?.dispose()
      this.plate = make()
      this.ghost = make()
      this.plateMat.map = this.plate.texture
      this.maskPlate.map = this.plate.texture
      this.ghostMat.uniforms.uFrame.value = this.ghost.texture
      this.plateMat.needsUpdate = true
      this.maskPlate.needsUpdate = true
    }
    return { plate: this.plate, ghost: this.ghost! }
  }

  /** Lay the chronophotograph into the plate: the photo, then each still frame from the farthest to the nearest, each
   *  drawn alone into a frame of its own, laid on faint, and the photo's own pixels of whatever stands in front of it
   *  drawn back over it (which hides any farther ghost there too, as it should). A pacer lets the page draw between
   *  frames, so laying it in never holds a scroll. */
  async layPlate(): Promise<void> {
    const key = this.sizeKey()
    if (this.plated === key) return
    // no ghosts shown while the plate is laid anew
    this.plated = ''
    const r = this.renderer
    const { plate, ghost } = this.targets()
    const pace = pacer()
    const shots = GHOST_TIMES.map((t) => this.composer.at(t)).sort((a, b) => rowOf(a) - rowOf(b))
    // each step sets the renderer up as it needs it: the window's own frames (`frame`) are drawn in between
    const step = (draw: () => void) => {
      const auto = r.autoClear
      const color = r.getClearColor(new THREE.Color())
      const alpha = r.getClearAlpha()
      r.autoClear = false
      draw()
      r.setRenderTarget(null)
      r.setClearColor(color, alpha)
      r.autoClear = auto
    }
    step(() => {
      r.setRenderTarget(plate)
      r.setClearColor(COLOR.paper, 1)
      r.clear()
      r.render(this.photoScene, this.flat)
    })
    for (const f of shots) {
      await pace()
      // a resize in between: laid again for the new size
      if (this.sizeKey() !== key) return this.layPlate()
      step(() => {
        this.place(f)
        r.setRenderTarget(ghost)
        // a clear ground, black and transparent: the frame is laid on premultiplied
        r.setClearColor(0x000000, 0)
        r.clear()
        r.render(this.world, this.camera)
        r.setRenderTarget(plate)
        r.render(this.ghostScene, this.flat)
        this.masksBefore(rowOf(f), this.maskPhoto)
        r.render(this.maskScene, this.flat)
      })
    }
    this.plated = key
    this.drawn = ''
  }

  /** the canvas's size, in CSS px and device px (a zoom changes the one without the other) */
  private sizeKey(): string {
    return `${this.width} ${this.height} ${this.renderer.getPixelRatio()}`
  }

  /** Draw the loop at `t` s: the plate (with the ghosts at `ghosts` of their strength laid over the bare photo), the live
   *  figure if `live`, and what stands in front of it. */
  frame(t: number, ghosts: number, live = true): void {
    const key = `${t.toFixed(4)} ${ghosts.toFixed(3)} ${live} ${this.width} ${this.height} ${this.plated}`
    if (key === this.drawn) return
    this.drawn = key
    const r = this.renderer
    r.setRenderTarget(null)
    r.autoClear = false
    r.clear()
    // the bare photo under the plate, the plate over it as strong as the ghosts are
    r.render(this.photoScene, this.flat)
    if (this.plated && ghosts > 0) {
      this.plateMat.transparent = ghosts < 1
      this.plateMat.opacity = ghosts
      r.render(this.plateScene, this.flat)
    }
    if (live) {
      const f = this.composer.at(t)
      this.place(f)
      r.clearDepth()
      r.render(this.world, this.camera)
      // what stands in front of it: the photo's pixels, then the plate's over them as strong as the ghosts (so a ghost
      // nearer than what hides the live figure stays on it)
      this.masksBefore(rowOf(f), this.maskPhoto)
      r.render(this.maskScene, this.flat)
      if (this.plated && ghosts > 0) {
        this.maskPlate.transparent = ghosts < 1
        this.maskPlate.opacity = ghosts
        this.masksBefore(rowOf(f), this.maskPlate)
        r.render(this.maskScene, this.flat)
      }
    }
    r.autoClear = true
  }

  dispose(): void {
    this.light.dispose()
    this.env.dispose()
    this.glaze.dispose()
    this.quad.dispose()
    for (const m of [this.photoMat, this.plateMat, this.ghostMat, this.maskPhoto, this.maskPlate]) m.dispose()
    for (const m of this.masks) m.mesh.geometry.dispose()
    this.plate?.dispose()
    this.ghost?.dispose()
  }
}

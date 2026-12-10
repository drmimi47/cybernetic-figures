import * as THREE from 'three'
import { PALETTE } from '../palette'
import { JointsOverlay } from '../pose/joints'
import { BODIES } from '../three/body'
import { Crowd, type Figure } from '../three/crowd'
import { evalPose, mixPose, blankPose, POSES, type PoseQ, type PoseSpec } from '../three/poses'
import { TIMING } from '../story/script'
import type { HouseData, Silhouettes } from './data'

/** The opening's third drawing: R-B, a loft with a mezzanine, in section (scripts/house_drawing.py, a drawn proposal).
 *  The drawing is two SVG layers, the linework seen beyond under the canvas and the near things, the book and the
 *  poché over it (no annotations or text of any kind); between them the site's own mannequins, drawn in
 *  an orthographic camera looking into the section at the drawing's exact scale, each in the pose solved for it offline (scripts/export_house.py).
 *  It opens close on where the figures will be. They fade in where they are, one after another, each settling into its
 *  pose from the shared pose it is nearest (so none passes through the sofa or the stair), as the site's porcelain
 *  mannequins. Then, still close, they turn into flat cutouts: a pale fill, unlit, with the skeleton they are posed by
 *  drawn over it as the Pose window draws it (pose/joints.ts: the rig's bones, the trunk's heavier, down the spine,
 *  the V from the waist to the hips and across the shoulders; a dot on every joint, the figure's left filled, its
 *  right a ring, its middle a ring round a dot). Still close, each figure fills up from what it rests on with a real
 *  person's silhouette in poché, the silhouette v1's Render model made of that mannequin seen side-on
 *  (scripts/export_loft_figures.py), the cutout and its skeleton going under the fill's line. Only then does the view
 *  pull out to the whole section, and the drawing holds in that style (decided 2026-12-03: until then the view pulled
 *  out first and the fill was seen whole; before that the poché was the mannequin's own outline, and before that they
 *  stayed porcelain; 2026-12-02: it opens close and pulls out, until then it opened whole and pushed in). */

const D = Math.PI / 180
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
const span = (k: number, [a, b]: readonly [number, number]) => clamp01((k - a) / (b - a))

/** section m: x0, x1, y0, y1 (y up) */
export type Region = [number, number, number, number]

/** The figures' looks, as shares of the loft's progress (as TIMING.house.open's are): `cut`, the porcelain turns into
 *  the flat cutout with its skeleton, close, after the last figure is in; `poche`, the silhouettes fill up, still
 *  close, one figure after another in the order they arrived (`FILL`), all of them whole before the view pulls out
 *  (`TIMING.house.open.pull`). Each eased. */
export const LOOKS = { cut: [0.625, 0.685] as const, poche: [0.735, 0.835] as const }
/** each figure's fill takes this share of `LOOKS.poche`, the next starting as far after it as lets the last end with it */
export const FILL = 0.6

/** The cutout: a fill a little lighter than the paper, a sheet laid on the drawing, cut out with a thin grey edge (the
 *  third ink); the skeleton in ink over it, each dot in a halo of the cutout's own white. The poché: the real person's
 *  silhouette in the second ink, a dark grey, solid against the paper yet apart from the drawing's black cut walls and
 *  slabs, so a figure standing on a cut slab does not merge into it, and the book in the teenager's hands (paper,
 *  outlined) reads on it. */
export const CUT_FILL = '#fbfaf6'
export const CUT_EDGE = PALETTE.ink3
// the second ink as it stood until the contrast pass of 2026-12-08 darkened the token (#625f59): kept here, so the
// silhouette stays 3:1 apart from the black cut walls (tests/drawings.test.ts)
export const POCHE_FILL = '#6b6862'
/** m: the cutout's edge, outside each part */
const EDGE_M = 0.012
/** the skeleton's sizes on screen, from the drawing's scale (px a metre), kept between the CSS px given: a dot, and the
 *  trunk's bones (the limbs' are as much thinner as the Pose window's) */
const DOT_M = 0.065
const DOT_PX = [5, 9] as const
const TRUNK_M = 0.02
const TRUNK_PX = [1.4, 2.2] as const
const LIMB_SHARE = 1.4 / 2.2
/** m: the fill's line starts this far under the figure and ends this far over it */
const FILL_PAD = 0.01

/** the figures in the order they arrive: the teenager on the sofa, then the two adults, as the brief names them */
export const ARRIVAL = ['B3', 'B2', 'B1'] as const
/** each figure's arrival overlaps the one before by this share of its own */
const OVERLAP = 0.22

export interface HouseState {
  /** 0 the drawing whole .. 1 close on the figures */
  push: number
  /** each figure's arrival, 0..1, by id: it fades in over the first 40% and settles into its pose over all of it */
  arrive: Record<string, number>
  /** 0 porcelain .. 1 the flat cutout with its skeleton */
  cut: number
  /** 0 the cutouts .. 1 every figure its poché silhouette */
  poche: number
  /** each figure's poché, 0..1, by id: how far up it the silhouette has filled */
  fill: Record<string, number>
}

/** The house's state at its progress `intro` (0..1). Pure. */
export function houseAt(intro: number): HouseState {
  const open = TIMING.house.open
  const [w0, w1] = open.wave
  const n = ARRIVAL.length
  const len = (w1 - w0) / (1 + (n - 1) * (1 - OVERLAP))
  const arrive: Record<string, number> = {}
  const fill: Record<string, number> = {}
  const [p0, p1] = LOOKS.poche
  ARRIVAL.forEach((id, i) => {
    const a = w0 + i * len * (1 - OVERLAP)
    arrive[id] = span(intro, [a, a + len])
    const f0 = p0 + (p1 - p0) * (n > 1 ? (i * (1 - FILL)) / (n - 1) : 0)
    fill[id] = smooth(span(intro, [f0, f0 + (p1 - p0) * FILL]))
  })
  // close on the figures until the pull, then out to the whole drawing
  return {
    push: 1 - smooth(span(intro, open.pull)),
    arrive,
    cut: smooth(span(intro, LOOKS.cut)),
    poche: smooth(span(intro, LOOKS.poche)),
    fill,
  }
}

/** px kept clear round the drawing in its box: the brief's box docks at the foot */
export interface Pad {
  top: number
  right: number
  bottom: number
  left: number
}

/** The region of the section a `w` x `h` px box shows so that `frame` fits inside it, clear of `pad`, as large as it
 *  can be and in the middle of what is left. Pure. */
export function fitRegion(frame: Region, w: number, h: number, pad: Pad): Region {
  const [fx0, fx1, fy0, fy1] = frame
  const aw = Math.max(1, w - pad.left - pad.right)
  const ah = Math.max(1, h - pad.top - pad.bottom)
  const scale = Math.min(aw / (fx1 - fx0), ah / (fy1 - fy0))
  const cx = (fx0 + fx1) / 2
  const cy = (fy0 + fy1) / 2
  const x0 = cx - (pad.left + aw / 2) / scale
  const y1 = cy + (pad.top + ah / 2) / scale
  return [x0, x0 + w / scale, y1 - h / scale, y1]
}

/** The close view's region: `zoom` fitted as `fitRegion` fits it, then slid sideways toward the middle of the drawing
 *  whole (`full`) as far as the box has room across: where the box shows the whole drawing's width, it is centred on
 *  the drawing, so the drawing is not seen off to one side with paper beyond it; where it shows only the close view's
 *  width (a phone), it is centred on the figures; in between, in proportion. Its scale and height are fitRegion's.
 *  Pure. */
export function closeRegion(zoom: Region, full: Region, w: number, h: number, pad: Pad): Region {
  const r = fitRegion(zoom, w, h, pad)
  const scale = w / (r[1] - r[0])
  const across = Math.max(1, w - pad.left - pad.right) / scale
  const zw = zoom[1] - zoom[0]
  const fw = full[1] - full[0]
  const k = fw > zw ? Math.max(0, Math.min(1, (across - zw) / (fw - zw))) : 0
  const zc = (zoom[0] + zoom[1]) / 2
  const cx = zc + ((full[0] + full[1]) / 2 - zc) * k
  const x0 = cx - (pad.left + (across * scale) / 2) / scale
  return [x0, x0 + w / scale, r[2], r[3]]
}

/** `a` toward `b` by k, the size eased in its ratio */
export function mixRegion(a: Region, b: Region, k: number): Region {
  const wa = a[1] - a[0]
  const wb = b[1] - b[0]
  const w = wa * Math.pow(wb / wa, k)
  const s = w / wa
  const ha = (a[3] - a[2]) * s
  const ca = [(a[0] + a[1]) / 2, (a[2] + a[3]) / 2]
  const cb = [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2]
  const cx = ca[0] + (cb[0] - ca[0]) * k
  const cy = ca[1] + (cb[1] - ca[1]) * k
  return [cx - w / 2, cx + w / 2, cy - ha / 2, cy + ha / 2]
}

interface Posed {
  id: string
  crowd: Crowd
  f: Figure
  from: PoseQ
  to: PoseQ
  /** its own body and visor materials, faded as it arrives and as it turns into the cutout */
  mats: THREE.Material[]
  /** its porcelain parts and visor */
  bodies: THREE.Object3D[]
  /** the same parts again, flat (the cutout's fill, and its edge), drawn where the porcelain is */
  fills: THREE.InstancedMesh[]
  /** the cutout's own fill and edge materials, cut off under its fill's line */
  flat: THREE.Material[]
  /** the skeleton it is posed by, drawn over the cutout as the Pose window draws one */
  joints: JointsOverlay
  /** the real person's silhouette: a quad over its region, in poché, shown under its fill's line */
  sil: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  /** section m: where its fill's line starts and ends */
  low: number
  high: number
  /** the fill's line: the cutout and its skeleton are kept over it, the silhouette under it */
  over: THREE.Plane
  under: THREE.Plane
}

export class HouseScene {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 120)
  private readonly renderer: THREE.WebGLRenderer
  private readonly data: HouseData
  // the section's world, mirrored so that seen from in front (the camera looking along +z) x runs to the right, as
  // on the drawing
  private readonly world = new THREE.Group()
  private readonly posed: Posed[] = []
  /** the edge's width, m, shared by every figure's edge */
  private readonly uEdge = { value: 0 }
  private readonly textures: THREE.Texture[] = []
  private width = 1
  private height = 1
  private pad: Pad = { top: 0, right: 0, bottom: 0, left: 0 }

  constructor(renderer: THREE.WebGLRenderer, data: HouseData, env: THREE.Texture | null, silhouettes: Silhouettes) {
    this.renderer = renderer
    this.data = data
    this.scene.background = null
    this.scene.environment = env
    this.scene.environmentIntensity = 0.42
    this.world.scale.x = -1
    this.scene.add(this.world)
    this.scene.add(new THREE.HemisphereLight(0xffffff, '#d9d3c8', 0.7))
    // the drawing's light: from the upper left, in front of the cut (the spike's figures were shaded from it)
    const key = new THREE.DirectionalLight(0xfff4e8, 2.4)
    key.position.set(-0.5 * 20 + 5, 0.75 * 20 + 2, -0.45 * 20)
    key.target.position.set(5, 2, 2)
    this.world.add(key, key.target)
    const fill = new THREE.DirectionalLight(0xdfe6ff, 0.45)
    fill.position.set(15, 6, -6)
    this.world.add(fill)

    for (const p of data.figures) {
      const reg = silhouettes.loft.figures[p.id]
      const img = silhouettes.images[p.id]
      if (!reg || !img) throw new Error(`house: no silhouette for ${p.id}`)
      const crowd = new Crowd(1, { detail: 1 })
      const f = crowd.add({ ...BODIES[p.body], stature: p.stature })
      f.pos.set(p.pos[0], p.pos[1], p.pos[2])
      f.heading = p.heading * D
      f.look.yaw = p.look[0] * D
      f.look.pitch = p.look[1] * D
      f.setPose('stand', 0)
      const to = evalPose(p.spec, f.rig, blankPose())
      // settling from the shared pose it is nearest, resting on what it rests on
      const base: PoseSpec = { ...POSES[p.blend], ...(p.blend === 'lie' ? { lie: p.spec.lie } : {}) }
      const from = evalPose(base, f.rig, blankPose())

      // the fill's line, in world space (the world is mirrored in x only): over it the cutout, under it the poché
      const low = Math.min(reg.box[2], reg.mannequin_box[2]) - FILL_PAD
      const high = Math.max(reg.box[3], reg.mannequin_box[3]) + FILL_PAD
      const over = new THREE.Plane(new THREE.Vector3(0, 1, 0), -low)
      const under = new THREE.Plane(new THREE.Vector3(0, -1, 0), low)

      // the cutout's own flat materials: the fill unlit, pushed a hair back so the porcelain over it wins the depth
      // test; the edge each part's back faces pushed out along their normals by `uEdge` m, behind the fill
      const flatFill = new THREE.MeshBasicMaterial({
        color: CUT_FILL,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
        clippingPlanes: [over],
      })
      const flatEdge = new THREE.MeshBasicMaterial({ color: CUT_EDGE, side: THREE.BackSide, toneMapped: false, clippingPlanes: [over] })
      flatEdge.onBeforeCompile = (sh) => {
        sh.uniforms.uEdge = this.uEdge
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uEdge;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * uEdge;')
      }
      // a human body (three/bodyStyle.ts) is one skin posed by its joints, not by its instance matrices: its flat
      // copies are skinned by the same joints (the edge pushed out before the skin bends it)
      crowd.skin(flatFill)
      crowd.skin(flatEdge)

      const mats = new Set<THREE.Material>()
      const bodies: THREE.Object3D[] = []
      const fills: THREE.InstancedMesh[] = []
      // a copy: the loop adds the fills to the same group
      for (const o of crowd.group.children.slice()) {
        const m = o as THREE.Mesh
        if (m.name === 'glow' || !m.material) continue
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) if (mat.transparent) mats.add(mat)
        m.castShadow = false
        m.receiveShadow = false
        if (!m.name) continue
        bodies.push(m)
        // the part again, flat, on the same instance matrices (the visor's glass left out of the outline)
        if (m.name === 'visor' || !(m instanceof THREE.InstancedMesh)) continue
        for (const mat of [flatFill, flatEdge]) {
          const flat = new THREE.InstancedMesh(m.geometry, mat, m.count)
          flat.instanceMatrix = m.instanceMatrix
          flat.frustumCulled = false
          flat.visible = false
          crowd.group.add(flat)
          fills.push(flat)
        }
      }

      // the skeleton, the Pose window's, laid over the cutout, its dots haloed in the cutout's white
      const joints = new JointsOverlay(f.rig, { over: true, halo: CUT_FILL })
      joints.clip([over])
      crowd.group.add(joints.group)

      // the silhouette: its image over its region of the section, at the figure's depth, the image's left on the
      // section's left (the world is mirrored, so is the quad's x: its local +x runs to the right on screen)
      const tex = new THREE.Texture(img)
      tex.needsUpdate = true
      this.textures.push(tex)
      const [rx0, rx1, ry0, ry1] = reg.region
      const sil = new THREE.Mesh(
        new THREE.PlaneGeometry(rx1 - rx0, ry1 - ry0),
        new THREE.MeshBasicMaterial({
          color: POCHE_FILL,
          alphaMap: tex,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
          clippingPlanes: [under],
        }),
      )
      sil.position.set((rx0 + rx1) / 2, (ry0 + ry1) / 2, p.pos[2])
      sil.renderOrder = 10
      sil.visible = false
      this.world.add(crowd.group, sil)
      this.posed.push({ id: p.id, crowd, f, from, to, mats: [...mats], bodies, fills, flat: [flatFill, flatEdge], joints, sil, low, high, over, under })
    }
  }

  resize(w: number, h: number, pad: Pad): void {
    this.width = Math.max(1, w)
    this.height = Math.max(1, h)
    this.pad = pad
  }

  /** The region of the section shown at `push`, for this box. */
  regionAt(push: number): Region {
    const { full, zoom } = this.data.frames
    const a = fitRegion(full, this.width, this.height, this.pad)
    const b = closeRegion(zoom, full, this.width, this.height, this.pad)
    return mixRegion(a, b, push)
  }

  /** Draw the figures as `s` has them; returns the region of the section drawn, for the drawing's layers. */
  frame(s: HouseState): Region {
    const r = this.regionAt(s.push)
    this.set(r, s)
    this.renderer.setClearColor(0x000000, 0)
    this.draw()
    return r
  }

  /** Render with the fill's lines on: the renderer's local clipping is this drawing's alone, put back as it was. */
  private draw(): void {
    const r = this.renderer
    const clip = r.localClippingEnabled
    r.localClippingEnabled = true
    r.render(this.scene, this.camera)
    r.localClippingEnabled = clip
  }

  private set(r: Region, s: HouseState): void {
    const cam = this.camera
    const cx = (r[0] + r[1]) / 2
    const cy = (r[2] + r[3]) / 2
    // looking along +z from in front of the cut; the world is mirrored in x
    cam.position.set(-cx, cy, -60)
    cam.up.set(0, 1, 0)
    cam.lookAt(-cx, cy, 0)
    cam.left = -(r[1] - r[0]) / 2
    cam.right = (r[1] - r[0]) / 2
    cam.top = (r[3] - r[2]) / 2
    cam.bottom = -(r[3] - r[2]) / 2
    cam.updateProjectionMatrix()
    // the edge grows as the porcelain goes
    this.uEdge.value = EDGE_M * s.cut
    // the skeleton at the drawing's scale
    const pxm = this.width / (r[1] - r[0])
    const trunk = Math.min(TRUNK_PX[1], Math.max(TRUNK_PX[0], TRUNK_M * pxm))
    const size = { dot: Math.min(DOT_PX[1], Math.max(DOT_PX[0], DOT_M * pxm)), trunk, limb: trunk * LIMB_SHARE }
    for (const p of this.posed) {
      const t = s.arrive[p.id] ?? 1
      const fade = smooth(t / 0.4)
      const fill = s.fill[p.id] ?? s.poche
      p.crowd.group.visible = fade > 0.002
      // the porcelain fades over the flat fill, so a part never shows through another
      const glaze = fade * (1 - s.cut)
      for (const m of p.mats) m.opacity = glaze
      for (const b of p.bodies) b.visible = glaze > 0.002
      // the fill's line, rising from what the figure rests on: the cutout and its skeleton over it, the poché under it
      const line = p.low + (p.high - p.low) * fill
      p.over.constant = -line
      p.under.constant = line
      const cutout = s.cut > 0.002 && fill < 0.999
      for (const f of p.fills) f.visible = cutout
      p.joints.group.visible = cutout
      p.joints.setOpacity(s.cut * fade)
      p.joints.size(size)
      p.sil.visible = fill > 0.001 && fade > 0.002
      mixPose(p.from, p.to, smooth(t), p.f.pose)
      p.f.dirty = true
      p.crowd.sync()
      // the crowd has posed the rig (with its look) for its parts: the skeleton is read off it
      p.joints.update(p.f.rig, () => 0)
    }
  }

  /** Compile its shaders ahead of its first frame (drawing nothing): every look at once, so none compiles later. */
  async compile(): Promise<void> {
    const fill = Object.fromEntries(this.posed.map((p) => [p.id, 0.5]))
    this.set(this.regionAt(1), { push: 1, arrive: {}, cut: 0.5, poche: 0.5, fill })
    const r = this.renderer
    const clip = r.localClippingEnabled
    r.localClippingEnabled = true
    const ready = r.compileAsync(this.scene, this.camera)
    r.localClippingEnabled = clip
    await ready
    // the fill's lines are a program's own variant, made only as a frame is drawn: drawn once into no pixels at all
    const scissor = r.getScissor(new THREE.Vector4())
    const test = r.getScissorTest()
    r.setScissor(0, 0, 0, 0)
    r.setScissorTest(true)
    this.draw()
    r.setScissorTest(test)
    r.setScissor(scissor)
  }

  dispose(): void {
    for (const p of this.posed) {
      // the fills share their parts' shapes and matrices, which the crowd disposes
      for (const f of p.fills) p.crowd.group.remove(f)
      for (const m of p.flat) m.dispose()
      p.joints.dispose()
      p.sil.geometry.dispose()
      p.sil.material.dispose()
      p.crowd.dispose()
    }
    for (const t of this.textures) t.dispose()
  }
}

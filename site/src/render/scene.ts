import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Plan, Polygon } from '../data'
import { PALETTE } from '../palette'
import type { Look } from '../sections/renderStyles'
import { CUT, extrude, shapeOf } from '../story/plan3d'
import { wallInfill, type Rect } from '../story/poche'
import { breath, prebuild, queued, warm, type Prebuilt } from '../three/build'
import { bodiesReady, Crowd, type Figure } from '../three/crowd'
import { COLOR } from '../three/materials'
import { studioLight } from '../three/studio'
import { between, BODY_OF, closeOf, groupOf, hop, poseAs, squareOf, standOf, viewOf, wholeOf, type Household, type View } from './household'
import { COVER, GROUP, GROUP_STOP, ORDER, STEPS, stepsAt, type RenderState } from './wipe'
import { pixelRatio, syncPixelRatio } from '../zoom'

/** The Render window's picture: v1's demo flat straight down (an orthographic camera over the plan), drawn as the site
 *  draws a plan (the walls' poché in ink, the cavities between wall pieces filled, the windows in their glass tint, the
 *  doorways and the furniture as thin outlines, as v1 draws them), and the household in it: porcelain mannequins in
 *  v1's poses, each turning into the render v1's Render stage made of it, laid as v1 lays it
 *  (web/src/components/PeopleLayer.tsx: a square of side 2 * half on the figure's spot, its top the figure's front).
 *
 *  Each render is a tile drawn over its mannequin by its own shader. While the figure is being rendered (`gen`), grain
 *  spreads over the mannequin inside the render's silhouette, blurred and widened (so it covers the mannequin), the
 *  mannequin draws in a little and goes, and the grain resolves in STEPS steps into the render: the render itself,
 *  blurred less each step (its mipmaps) and the grain lighter and finer, the grain outside the silhouette thinning
 *  out; a ring round the figure counts the steps. Nothing here is drawn by an image model: the grain is a fixed hash
 *  and what it resolves into is v1's render. Rendered, the tile shows a look: the render, or the sketch, outline or
 *  poché drawn from it (render/looks.ts), the sketch and the outline on the floor's white inside the poché's
 *  silhouette; across the style pass's line, one look on one side and the next on the other. No shadows (decided
 *  2026-12-02). The camera stands close on each figure in turn (closeOf), hopping between them (hop), then over the
 *  four of the style pass (groupOf) and the whole flat (wholeOf), all turned as the household's frame (viewOf) is. Its
 *  own small scene, so the story's stage is left as it is. */

/** the most device px a CSS px it draws at, following the page's zoom up to this (../zoom.ts) */
const RENDER_DPR = 2
/** m: the plan's floor and line heights */
const LINE_Y = 0.012
/** the mannequins' glaze, seen from above (the Render section's mannequins too, scripts/prompt_mannequins.ts) */
export const PORCELAIN = new THREE.Color('#d8d3ca')
/** m: how much each poché cell overlaps its neighbours (a drawing's seam, not the plan's geometry) */
const SEAM = 0.004
/** m: the key light's reach past the household's squares */
const LIGHT_REACH = 1.5
/** the floor's white, which the sketch and the outline are filled with */
const FLOOR = '#fbfaf6'
/** the ring's radius, per the render square's half side */
const RING = 1.06
/** the ring's line's radius in its own square (-1..1) */
const RING_AT = 0.9
/** how far a mannequin draws in (its scale lost) as the grain closes over it */
const SINK = 0.22
/** how much a drawn look's ink is strengthened per drawing pixel in a screen pixel (from 1, up to 4 times) */
const WEIGHT = 0.55

const LOOK_INDEX: Record<Look, number> = { render: 0, sketch: 1, outline: 2, poche: 3 }

const toWorld = (x: number, y: number) => new THREE.Vector3(x, 0, -y)
const UP = new THREE.Vector3(0, 1, 0)

/** The flat's filled wall cavities (story/poche.ts `wallInfill`, the rectangles kept), worked out in a worker
 *  (infillWorker.ts): its walls are not all square, so the fill takes a second or more, which on the page stalled
 *  whatever was on screen. Where workers are not to be had, worked out here. */
export function planInfill(plan: Plan): Promise<Rect[]> {
  const rooms = plan.spaces.map((s) => s.poly)
  const here = () => wallInfill(plan.walls, rooms).kept
  if (typeof Worker === 'undefined') return Promise.resolve(here())
  return new Promise((done) => {
    let worker: Worker
    try {
      worker = new Worker(new URL('./infillWorker.ts', import.meta.url), { type: 'module' })
    } catch {
      done(here())
      return
    }
    worker.onmessage = (e: MessageEvent<ReturnType<typeof wallInfill>>) => {
      worker.terminate()
      done(e.data.kept)
    }
    worker.onerror = () => {
      worker.terminate()
      done(here())
    }
    worker.postMessage({ walls: plan.walls, rooms })
  })
}

const rectPolygon = ([x0, y0, x1, y1]: Rect): Polygon => [
  [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
    [x0, y0],
  ],
]

/** a polygon laid flat at height `y` */
function flat(poly: Polygon, y: number): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(shapeOf(poly), 2)
  g.rotateX(-Math.PI / 2)
  g.translate(0, y, 0)
  return g
}

/** the outer rings of polygons as thin lines on the floor */
function outlines(polys: Polygon[], opacity: number): THREE.LineSegments {
  const segs: number[] = []
  for (const p of polys) {
    const r = p[0]
    for (let i = 0; i < r.length; i++) {
      const a = r[i]
      const b = r[(i + 1) % r.length]
      segs.push(a[0], LINE_Y, -a[1], b[0], LINE_Y, -b[1])
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3))
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: COLOR.ink, transparent: true, opacity, depthWrite: false }))
}

const VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec2 vWorld;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`

/** a figure's tile: the grain and the denoising while it is rendered, then its look either side of the line */
const TILE = /* glsl */ `
uniform sampler2D uRender;
uniform sampler2D uLooks;
uniform float uGen;
uniform float uSeed;
uniform float uFrom;
uniform float uTo;
uniform float uSplit;
uniform float uDir;
uniform vec2 uAcross;
uniform vec3 uInk;
uniform vec3 uPaper;
uniform float uSize;
varying vec2 vUv;
varying vec2 vWorld;

#define WEIGHT ${WEIGHT.toFixed(3)}
#define COVER ${COVER.toFixed(4)}
#define STEPS ${STEPS.toFixed(1)}

float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

// the render, or a look drawn from it: ink in its alpha, on the floor's white inside the poché's silhouette. Drawn
// smaller than its own size, a line drawing's thin lines are averaged away, so they are held at a least weight (the
// sketch's and the outline's ink strengthened by how many of the drawing's pixels fall in one of the screen's)
vec4 lookOf(float look) {
  if (look < 0.5) return texture2D(uRender, vUv);
  vec3 d = texture2D(uLooks, vUv).rgb;
  float per = max(fwidth(vUv.x), fwidth(vUv.y)) * uSize;
  float weight = look < 2.5 ? clamp(per * WEIGHT, 1.0, 4.0) : 1.0;
  float ink = clamp((look < 1.5 ? d.r : look < 2.5 ? d.g : d.b) * weight, 0.0, 1.0);
  return vec4(mix(uPaper, uInk, ink), max(d.b, ink));
}

void main() {
  vec4 c;
  if (uGen >= 1.0) {
    float side = (dot(vWorld, uAcross) - uSplit) * uDir;
    c = side < 0.0 ? lookOf(uTo) : lookOf(uFrom);
  } else {
    float cover = clamp(uGen / COVER, 0.0, 1.0);
    float q = clamp((uGen - COVER) / (1.0 - COVER), 0.0, 1.0);
    float st = floor(q * STEPS);
    float k = st / STEPS;
    // the grain changes at every step (and a few times while it spreads), finer each step
    float frame = uGen < COVER ? floor(cover * 6.0) : 6.0 + st;
    float n = floor(mix(40.0, 220.0, k * k));
    vec2 cell = floor(vUv * n);
    // the render's silhouette, blurred and widened, so the grain covers the mannequin
    float blob = smoothstep(0.01, 0.07, textureLod(uRender, (cell + 0.5) / n, 5.5).a);
    float g = hash(vec3(cell, uSeed + frame * 7.13));
    vec3 grain = vec3(g * g);
    float h = hash(vec3(cell, uSeed + 91.7));
    if (uGen < COVER) {
      c = vec4(grain, blob * step(h, cover));
    } else {
      float sigma = pow(1.0 - k, 1.3);
      vec4 r = textureLod(uRender, vUv, 5.5 * pow(1.0 - k, 1.5));
      vec3 col = r.rgb / max(r.a, 1e-3);
      float left = blob * step(h, sigma);
      c = vec4(mix(col, grain, clamp(sigma + left * (1.0 - r.a), 0.0, 1.0)), max(r.a, left));
    }
  }
  if (c.a < 0.003) discard;
  gl_FragColor = c;
  #include <colorspace_fragment>
}
`

/** the ring round a figure being rendered: faint all round, and the steps done drawn over it, clockwise from the top */
const RING_SHADER = /* glsl */ `
uniform float uSteps;
uniform float uShow;
uniform vec3 uInk;
varying vec2 vUv;
varying vec2 vWorld;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float fw = fwidth(r);
  float d = abs(r - ${RING_AT.toFixed(3)});
  float thin = 1.0 - smoothstep(0.5 * fw, 1.5 * fw, d);
  float thick = 1.0 - smoothstep(1.1 * fw, 2.1 * fw, d);
  float at = fract(atan(p.x, p.y) / 6.2831853 + 1.0);
  float done = step(at, uSteps) * step(0.001, uSteps);
  float a = max(thin * 0.3, thick * done) * uShow;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uInk, a);
  #include <colorspace_fragment>
}
`

type TileMesh = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}

export class RenderScene {
  readonly renderer: THREE.WebGLRenderer
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 120)
  private readonly scene = new THREE.Scene()
  private readonly plan = new THREE.Group()
  private readonly crowd: Crowd
  private readonly figs: Figure[]
  /** each figure's size on its tile (its stand's scale, household.ts standOf) */
  private readonly sizes: number[]
  private readonly tiles: TileMesh[] = []
  private readonly rings: TileMesh[] = []
  private readonly light: ReturnType<typeof studioLight>
  /** what the last frame drew ('' to draw again) */
  private drawn = ''
  /** the camera's stops (plan m): close on each figure in ORDER, the household, the whole flat */
  private stops: View[] = []
  /** the picture's frame now (plan m) */
  view: View

  /** The scene built a step at a time, once the page's builds before it are done (three/build.ts): its renderer, its
   *  light, the rest, then its shaders compiled and its textures sent. */
  static create(canvas: HTMLCanvasElement, data: Household, renders: THREE.Texture[], looks: THREE.Texture[], infill: Rect[]): Promise<RenderScene> {
    return queued(async () => {
      const prebuilt = await prebuild(canvas)
      await bodiesReady([1])
      await breath()
      const scene = new RenderScene(canvas, data, renders, looks, infill, prebuilt)
      await warm(scene.renderer, scene.scene, scene.camera, [...renders, ...looks])
      return scene
    }, canvas)
  }

  constructor(
    canvas: HTMLCanvasElement,
    private readonly data: Household,
    renders: THREE.Texture[],
    looks: THREE.Texture[],
    /** the flat's filled wall cavities (`planInfill`) */
    infill: Rect[],
    /** its renderer and light made ahead, a step each (`create`) */
    prebuilt?: Prebuilt,
  ) {
    const r = prebuilt?.renderer ?? new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    r.setPixelRatio(pixelRatio(RENDER_DPR))
    r.outputColorSpace = THREE.SRGBColorSpace
    r.toneMapping = THREE.NeutralToneMapping
    // no shadows: the figures lie on the plan as the renders do
    r.shadowMap.enabled = false
    this.renderer = r
    this.scene.background = new THREE.Color(PALETTE.paper)
    this.stopsFor(16 / 9)
    this.view = this.stops[0]

    // light: the studio's, its key light high over the household
    const pts = data.people.flatMap(squareOf)
    const xs = pts.map((p) => p[0])
    const ys = pts.map((p) => p[1])
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2
    // m: the squares' half diagonal and a little beyond it
    const reach = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 + LIGHT_REACH
    this.light = studioLight(this.scene, r, reach, prebuilt?.env)
    const target = toWorld(cx, cy)
    const key = this.light.key
    // straight down, porcelain reads against the white floor by its shading alone: a lower key light and less fill
    // than the story's
    key.position.copy(target).addScaledVector(new THREE.Vector3(-0.38, 0.86, 0.34).normalize(), 40)
    key.intensity = 3.1
    this.light.hemi.intensity = 0.3
    this.scene.environmentIntensity = 0.28
    key.target.position.copy(target)
    key.shadow.camera.far = 90
    key.shadow.camera.updateProjectionMatrix()
    this.light.rim.position.copy(target).add(new THREE.Vector3(30, 20, -30))

    this.buildPlan(infill)
    this.scene.add(this.plan)

    // the household as porcelain mannequins (the lay figure, the site's), each in v1's pose, where the demo placed it
    this.crowd = new Crowd(data.people.length, { detail: 1 })
    this.scene.add(this.crowd.group)
    this.sizes = data.people.map((m) => standOf(m).scale)
    this.figs = data.people.map((m, i) => {
      const f = this.crowd.add(BODY_OF[m.type])
      // out of the rest pose (an elderly body's is with a cane: v1's carries none), then v1's
      f.setPose('stand', 0)
      poseAs(m, f.rig, f.pose)
      // the rig faces +z at 0; a plan heading counts from +x
      const facing = m.heading + Math.PI / 2
      // on its spot as its stand says (household.ts standOf): its hips over v1's, and laid on its render
      const st = standOf(m)
      f.pos.copy(toWorld(m.x, m.y)).add(new THREE.Vector3(st.x, 0, st.z).applyAxisAngle(UP, facing))
      f.heading = facing + st.turn
      f.appear = this.sizes[i]
      // a shade under the story's porcelain, so a body lit from above stands off the white floor
      f.color.copy(PORCELAIN)
      f.dirty = true
      return f
    })
    this.crowd.sync(true)

    // each figure's tile, laid as v1 lays its render: a square of side 2 * half on the figure's spot, its top the
    // figure's front; and its ring, on the floor under the mannequin
    const ink = new THREE.Color(PALETTE.ink)
    const paper = new THREE.Color(FLOOR)
    data.people.forEach((m, i) => {
      const tex = renders[i]
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 8
      const geom = new THREE.PlaneGeometry(m.half * 2, m.half * 2)
      geom.rotateX(-Math.PI / 2)
      const tile = new THREE.Mesh(
        geom,
        new THREE.ShaderMaterial({
          vertexShader: VERTEX,
          fragmentShader: TILE,
          uniforms: {
            uRender: { value: tex },
            uLooks: { value: looks[i] },
            uGen: { value: 0 },
            uSeed: { value: 13.7 * (i + 1) },
            uFrom: { value: 0 },
            uTo: { value: 0 },
            uSplit: { value: 0 },
            uDir: { value: 1 },
            uAcross: { value: new THREE.Vector2(0, 1) },
            uInk: { value: ink },
            uPaper: { value: paper },
            uSize: { value: (tex.image as { width?: number } | undefined)?.width ?? 768 },
          },
          transparent: true,
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      tile.position.copy(toWorld(m.x, m.y)).setY(0.02)
      // the image's top (plan north, laid flat) turned to the figure's heading
      tile.rotation.y = m.heading - Math.PI / 2
      tile.renderOrder = 10
      tile.visible = false
      this.tiles.push(tile)
      this.scene.add(tile)

      const side = (2 * m.half * RING) / RING_AT
      const ringGeom = new THREE.PlaneGeometry(side, side)
      ringGeom.rotateX(-Math.PI / 2)
      const ring = new THREE.Mesh(
        ringGeom,
        new THREE.ShaderMaterial({
          vertexShader: VERTEX,
          fragmentShader: RING_SHADER,
          uniforms: { uSteps: { value: 0 }, uShow: { value: 0 }, uInk: { value: ink } },
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      // on the floor, under the mannequin, over the plan's lines
      ring.position.copy(toWorld(m.x, m.y)).setY(0.016)
      ring.renderOrder = 4
      ring.visible = false
      this.rings.push(ring)
      this.scene.add(ring)
    })
  }

  /** The flat as the site draws a plan, straight down: a white slab on the paper, the walls' poché in ink up to the
   *  cut (the cavities between wall pieces filled, story/poche.ts), the windows in their glass tint, the doorways and
   *  the furniture as thin outlines. */
  private buildPlan(infill: Rect[]): void {
    const plan = this.data.plan
    const [bx0, by0, bx1, by1] = plan.bounds
    const slabGeom = new THREE.BoxGeometry(bx1 - bx0 + 0.6, 0.2, by1 - by0 + 0.6)
    slabGeom.translate((bx0 + bx1) / 2, -0.1, -(by0 + by1) / 2)
    const slab = new THREE.Mesh(slabGeom, new THREE.MeshStandardMaterial({ color: FLOOR, roughness: 0.95 }))
    this.plan.add(slab)

    // each filled cavity a hair larger than its cell, so the cells meet with no seam of floor between them
    const cells = infill.map(([x0, y0, x1, y1]): Rect => [x0 - SEAM, y0 - SEAM, x1 + SEAM, y1 + SEAM])
    const walls = new THREE.Mesh(
      mergeGeometries([...plan.walls, ...cells.map(rectPolygon)].map((p) => extrude(p, 0, CUT))),
      new THREE.MeshBasicMaterial({ color: COLOR.ink, toneMapped: false }),
    )
    this.plan.add(walls)

    if (plan.windows.length) {
      const glass = new THREE.Mesh(
        mergeGeometries(plan.windows.map((w) => flat(w.poly, CUT + 0.002))),
        new THREE.MeshBasicMaterial({ color: '#a9bccb', toneMapped: false }),
      )
      this.plan.add(glass)
    }
    this.plan.add(outlines(plan.doors.map((d) => d.poly), 0.42))
    this.plan.add(outlines(plan.furniture.map((f) => f.poly), 0.34))
  }

  /** the camera's stops for a window `aspect` wide: close on each figure in ORDER, over the four, the whole flat (all
   *  turned as the household's own frame is) */
  private stopsFor(aspect: number): void {
    const near = viewOf(this.data, aspect)
    const close = ORDER.map((row) => closeOf(this.data.people[row], near, aspect))
    this.stops = [...close, groupOf(this.data, GROUP, near, aspect), wholeOf(this.data, aspect, near)]
  }

  resize(w: number, h: number): void {
    if (!w || !h) return
    syncPixelRatio(this.renderer, RENDER_DPR)
    this.renderer.setSize(w, h, false)
    this.drawn = ''
    this.stopsFor(w / h)
  }

  /** The frame for the camera `cam.k` of the way between two stops: a hop from one figure to the next, a zoom else. */
  viewAt(cam: RenderState['cam']): View {
    const a = this.stops[cam.from]
    const b = this.stops[cam.to]
    if (cam.from === cam.to || cam.k <= 0) return a
    if (cam.k >= 1) return b
    return cam.from < GROUP_STOP && cam.to < GROUP_STOP ? hop(a, b, cam.k) : between(a, b, cam.k)
  }

  private place(v: View): void {
    this.view = v
    const cam = this.camera
    const at = toWorld(v.cx, v.cy)
    cam.position.copy(at).setY(60)
    // the plan direction that points up the picture
    cam.up.set(Math.cos(v.up), 0, -Math.sin(v.up))
    cam.lookAt(at)
    cam.left = -v.halfW
    cam.right = v.halfW
    cam.top = v.halfH
    cam.bottom = -v.halfH
    cam.updateProjectionMatrix()
  }

  /** Draw a frame of the timeline (render/wipe.ts): the camera where `s.cam` says, each figure a mannequin, being
   *  rendered or rendered as `s.gen` says, the rendered ones in `s.look.to` on the line's one side and `s.look.from` on
   *  the other. Nothing is drawn when nothing changed. */
  frame(s: Pick<RenderState, 'cam' | 'gen' | 'look'>): void {
    const v = this.viewAt(s.cam)
    const ux = Math.cos(v.up)
    const uy = Math.sin(v.up)
    // the line, across the picture (plan m along its right): across = x * uy - y * ux
    const split = v.cx * uy - v.cy * ux + (s.look.wipe - 0.5) * 2 * v.halfW
    const key = [v.cx, v.cy, v.halfH, split, ...s.gen].map((x) => x.toFixed(4)).join(' ') + s.look.from + s.look.to + s.look.dir
    if (key === this.drawn) return
    this.drawn = key
    this.place(v)

    this.figs.forEach((f, i) => {
      const g = s.gen[i]
      // the mannequin stays until the grain has covered it, drawing in a little as the grain closes over it (so no
      // hand or foot is left out of it when it goes)
      const a = (g < COVER ? 1 - SINK * smooth((g - 0.1) / (COVER - 0.1)) : 0) * this.sizes[i]
      if (a !== f.appear) {
        f.appear = a
        f.dirty = true
      }
      const tile = this.tiles[i]
      tile.visible = g > 0
      const u = tile.material.uniforms
      u.uGen.value = g
      u.uFrom.value = LOOK_INDEX[s.look.from]
      u.uTo.value = LOOK_INDEX[s.look.to]
      u.uDir.value = s.look.dir
      u.uSplit.value = split
      ;(u.uAcross.value as THREE.Vector2).set(uy, ux)
      // the ring comes with the grain and goes as the last steps are taken
      const ring = this.rings[i]
      const show = smooth(g / 0.1) * (1 - smooth((g - 0.9) / 0.1))
      ring.visible = show > 1e-3
      ring.material.uniforms.uShow.value = show
      ring.material.uniforms.uSteps.value = stepsAt(g)
      // the ring's top the picture's
      ring.rotation.y = v.up - Math.PI / 2
    })
    this.crowd.sync()
    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    this.crowd.dispose()
    this.light.dispose()
    const free = (o: THREE.Object3D) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
        o.geometry.dispose()
        const m = o.material as THREE.Material
        if (m instanceof THREE.ShaderMaterial) {
          for (const u of Object.values(m.uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose()
        }
        m.dispose()
      }
    }
    this.plan.traverse(free)
    for (const o of [...this.tiles, ...this.rings]) free(o)
  }
}

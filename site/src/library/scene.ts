import * as THREE from 'three'
import { bodiesReady, Crowd, type Figure } from '../three/crowd'
import { blankPose, evalPose, mixPose, POSES, type PoseQ } from '../three/poses'
import { breath, prepareEnvironment } from '../three/build'
import { studioLight } from '../three/studio'
import { ATLAS, LIBRARY_SEEDS, TILES, appearAt, luck, maxSpan, middleFigure, nearest, poster, spanAt, tileOffset, type Poster, type Quad } from './cells'
import { shiftOf, type LibraryData } from './data'
import { liftAt, SCENES, START_SPAN, smooth, type LibState, type SceneId } from './timeline'

/** The library section's picture, on one WebGL canvas: the library, thousands of quads drawn from the atlas in one
 *  instanced draw (cells.ts, paint.ts), each coming in as the view pulls out (`appearAt`); and the one figure, the
 *  site's own mannequin (three/crowd.ts), in an orthographic camera looking straight into the section at the drawing's
 *  scale. The drawing itself is two SVG layers in the page (sections/Library.tsx), the lines beyond under this canvas
 *  and the poché over it, as the opening's loft is drawn. The words over the library quieten the figures they touch
 *  (`hush`), with no plate behind them. A frame is drawn only when what it shows has changed. */

/** CSS px: the least height a library figure is drawn at, however far the view pulls out */
const MIN_PX = 8
/** log-span a figure takes to come in: it grows from a little under its size and fades in */
const POP = 0.06
/** the boxes the words over the library may quieten it in (`hush`): each line of the problem, the answer, the count
 *  and its source */
export const HUSH_BOXES = 16
/** a figure's opacity under the words, while they are all there: the crowd goes quiet where they are, figure by
 *  whole figure, so the words read on the night with no plate behind them; quieter under the small type of the count
 *  and its source, as small grey letters need more (decided 2026-12-03: until then they sat on a square-cut plate of
 *  the night, which read as a black box) */
export const HUSH_TO = { line: 0.15, small: 0.07 }

/** px: a stage's box */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** section m: x0, x1, y0, y1 */
export type Region = [number, number, number, number]

const VERT = /* glsl */ `
attribute vec2 iOffset;
attribute vec2 iSize;
attribute vec4 iUV;
attribute vec3 iTint;
attribute float iAngle;
attribute float iAlpha;
attribute vec3 iInk;
attribute float iAppear;
uniform float uK;
uniform float uMinPx;
uniform float uMaxGrow;
uniform float uGrow;
uniform float uPop;
uniform vec2 uView;
uniform vec4 uHush[${HUSH_BOXES}];
uniform float uHushK[${HUSH_BOXES}];
uniform float uHushTo[${HUSH_BOXES}];
varying vec2 vUv;
varying vec3 vTint;
varying float vAlpha;
varying float vPx;
varying vec2 vInk;
void main() {
  // a figure drawn too small to read grows to a least height on screen, and as many of its crowd are left out as keep
  // the ink the same (by each one's rank, iInk.z - 1): a crowd far off stays people, not static
  bool fig = iInk.z > 0.5;
  float px = abs(iSize.y) * uK;
  float grow = fig ? clamp(uMinPx / max(px, 1e-4), 1.0, uMaxGrow) : 1.0;
  float keep = 1.0 / (grow * grow);
  // come in once the view's pull has passed its moment (cells.ts appearAt): from a little under its size, faded in
  float come = smoothstep(iAppear, iAppear + uPop, uGrow);
  float shown = (fig ? 1.0 - smoothstep(keep, keep + 0.08, iInk.z - 1.0) : 1.0) * come;
  vec2 c = position.xy * iSize * grow * mix(0.55, 1.0, come) * step(0.001, shown);
  float ca = cos(iAngle);
  float sa = sin(iAngle);
  c = vec2(ca * c.x - sa * c.y, sa * c.x + ca * c.y);
  vec2 at = iOffset + vec2(c.x, -c.y);
  vUv = vec2(mix(iUV.x, iUV.z, uv.x), mix(iUV.y, iUV.w, uv.y));
  vTint = iTint;
  vPx = iInk.z > 0.5 ? px * grow : 1e4;
  vInk = iInk.xy;
  // under the words (uHush: px boxes, y down), each figure that touches one is quietened whole, as far as its words
  // are shown: no plate, no soft edge, only the crowd going quiet where they are
  vec4 mc = projectionMatrix * modelViewMatrix * vec4(iOffset.x, -iOffset.y, 0.0, 1.0);
  vec2 sp = vec2(mc.x * 0.5 + 0.5, 0.5 - mc.y * 0.5) * uView;
  vec2 hb = abs(iSize) * uK * grow * 0.5;
  if (iAngle != 0.0) hb = vec2(max(hb.x, hb.y));
  float quiet = 1.0;
  for (int j = 0; j < ${HUSH_BOXES}; j++) {
    vec4 b = uHush[j];
    if (sp.x + hb.x > b.x && sp.x - hb.x < b.z && sp.y + hb.y > b.y && sp.y - hb.y < b.w) quiet = min(quiet, mix(1.0, uHushTo[j], uHushK[j]));
  }
  vAlpha = iAlpha * shown * quiet;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at.x, -at.y, 0.0, 1.0);
}
`
const FRAG = /* glsl */ `
uniform sampler2D uAtlas;
uniform float uOpacity;
uniform vec2 uTexSize;
uniform float uMaxLod;
uniform vec2 uSil;
varying vec2 vUv;
varying vec3 vTint;
varying float vAlpha;
varying float vPx;
varying vec2 vInk;
void main() {
  // the atlas's level for this size on screen, held to one whose cells are still apart (a coarser one blends a cell
  // with its neighbours: static, not people)
  vec2 d = max(abs(dFdx(vUv)), abs(dFdy(vUv))) * uTexSize;
  float lod = clamp(log2(max(max(d.x, d.y), 1e-6)), 0.0, uMaxLod);
  vec4 t = textureLod(uAtlas, vUv, lod);
  // drawn the other way round (premultiplied): a style drawn for the paper, in light ink on the night
  t.rgb = mix(t.rgb, t.a - t.rgb, vInk.x);
  // too small to read its drawing: its silhouette, solid, in the panel's ink
  float sil = 1.0 - smoothstep(uSil.x, uSil.y, vPx);
  float a = mix(t.a, smoothstep(0.05, 0.4, t.a), sil);
  vec3 rgb = mix(t.rgb, vec3(vInk.y) * a, sil);
  float o = vAlpha * uOpacity;
  if (a * o < 0.002) discard;
  gl_FragColor = vec4(rgb * vTint * o, a * o);
}
`

/** 0..1, a fixed scramble of i */
const rank = (i: number) => (Math.imul(i + 1, 2654435761) >>> 0) / 4294967296

/** A set of atlas quads drawn in one instanced call. Positions are LU (or px), y down. */
class Quads {
  readonly mesh: THREE.Mesh
  readonly geometry: THREE.InstancedBufferGeometry
  readonly material: THREE.ShaderMaterial
  readonly offset: THREE.InstancedBufferAttribute
  readonly size: THREE.InstancedBufferAttribute
  readonly uv: THREE.InstancedBufferAttribute
  readonly tint: THREE.InstancedBufferAttribute
  readonly angle: THREE.InstancedBufferAttribute
  readonly alpha: THREE.InstancedBufferAttribute
  readonly ink: THREE.InstancedBufferAttribute
  /** the log-span at which each comes in (cells.ts appearAt) */
  readonly appear: THREE.InstancedBufferAttribute

  /** px: the texture's size */
  private readonly texW: number
  private readonly texH: number

  constructor(n: number, atlas: THREE.Texture, texW = ATLAS.size, texH = ATLAS.size) {
    this.texW = texW
    this.texH = texH
    const g = new THREE.InstancedBufferGeometry()
    const base = new THREE.PlaneGeometry(1, 1)
    g.index = base.index
    g.setAttribute('position', base.getAttribute('position'))
    g.setAttribute('uv', base.getAttribute('uv'))
    this.offset = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2)
    this.size = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2)
    this.uv = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3)
    this.angle = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(1), 1)
    this.ink = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)
    this.appear = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)
    g.setAttribute('iAppear', this.appear)
    g.setAttribute('iOffset', this.offset)
    g.setAttribute('iSize', this.size)
    g.setAttribute('iUV', this.uv)
    g.setAttribute('iTint', this.tint)
    g.setAttribute('iAngle', this.angle)
    g.setAttribute('iAlpha', this.alpha)
    g.setAttribute('iInk', this.ink)
    g.instanceCount = n
    this.geometry = g
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uAtlas: { value: atlas },
        uOpacity: { value: 1 },
        uK: { value: 1 },
        uMinPx: { value: 0 },
        uMaxGrow: { value: 4 },
        uGrow: { value: 1e6 },
        uPop: { value: POP },
        uTexSize: { value: new THREE.Vector2(texW, texH) },
        uMaxLod: { value: ATLAS.levels - 1 },
        uSil: { value: new THREE.Vector2(9, 20) },
        uView: { value: new THREE.Vector2(1, 1) },
        uHush: { value: Array.from({ length: HUSH_BOXES }, () => new THREE.Vector4(0, 0, 0, 0)) },
        uHushK: { value: Array.from({ length: HUSH_BOXES }, () => 0) },
        uHushTo: { value: Array.from({ length: HUSH_BOXES }, () => HUSH_TO.line) },
      },
      transparent: true,
      premultipliedAlpha: true,
      // a mirrored quad (a negative width) turns its back to the camera
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    })
    this.mesh = new THREE.Mesh(g, this.material)
    this.mesh.frustumCulled = false
  }

  /** quad i: its middle and size (a negative width mirrors it), its atlas rect (px), tint and turn; a figure, whether
   *  it is drawn the other way round, its silhouette's grey, and its rank (0..1, fixed by i: which of a far crowd are
   *  left out first) */
  set(i: number, q: Pick<Quad, 'x' | 'y' | 'w' | 'h' | 'uv' | 'tint' | 'angle' | 'flip'> & Partial<Pick<Quad, 'kind' | 'invert' | 'sil'>>, dx = 0, dy = 0): void {
    this.offset.setXY(i, q.x + dx, q.y + dy)
    this.size.setXY(i, q.flip ? -q.w : q.w, q.h)
    const W = this.texW
    const H = this.texH
    const [x, y, w, h] = q.uv
    // inset half a texel, so a cell never samples its neighbour; the canvas's top row is the texture's v = 1
    this.uv.setXYZW(i, (x + 0.5) / W, 1 - (y + h - 0.5) / H, (x + w - 0.5) / W, 1 - (y + 0.5) / H)
    this.tint.setXYZ(i, q.tint[0], q.tint[1], q.tint[2])
    this.angle.setX(i, q.angle)
    this.ink.setXYZ(i, q.invert ? 1 : 0, q.sil ?? 0, q.kind === 'figure' ? 1 + rank(i) : 0)
  }

  touch(): void {
    for (const a of [this.offset, this.size, this.uv, this.tint, this.angle, this.alpha, this.ink]) a.needsUpdate = true
  }

  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
  }
}

export interface Layout {
  /** px: the stage */
  w: number
  h: number
  /** px: the drawing's sheet, docked beside the library, and over the whole stage */
  docked: Rect
  full: Rect
  /** px kept clear round the drawing inside the sheet: docked and whole */
  padDocked: [number, number, number, number]
  padFull: [number, number, number, number]
  /** px: the stage's part beside the docked sheet, where the library is looked at in the still */
  free: Rect
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const lerpRect = (a: Rect, b: Rect, t: number): Rect => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) })

/** The section region a sheet `r` shows with `frame` fitted inside it, clear of `pad` (top, right, bottom, left).
 *  Pure. */
export function fitFrame(frame: Region, r: Rect, pad: [number, number, number, number]): Region {
  const [fx0, fx1, fy0, fy1] = frame
  const [pt, pr, pb, pl] = pad
  const aw = Math.max(1, r.w - pl - pr)
  const ah = Math.max(1, r.h - pt - pb)
  const scale = Math.min(aw / (fx1 - fx0), ah / (fy1 - fy0))
  const cx = (fx0 + fx1) / 2
  const cy = (fy0 + fy1) / 2
  const x0 = cx - (pl + aw / 2) / scale
  const y1 = cy + (pt + ah / 2) / scale
  return [x0, x0 + r.w / scale, y1 - r.h / scale, y1]
}

/** The sheet's box and the region it shows at the timeline's `sheet` (0 off the stage to the right or below, 1 docked,
 *  2 the whole stage): `frame` fitted in it docked, going to `close` as it takes the whole stage. Pure. */
export function sheetAt(L: Layout, frame: Region, sheet: number, close: Region = frame): { rect: Rect; region: Region } {
  const k1 = smooth(Math.min(1, sheet))
  const k2 = smooth(Math.max(0, sheet - 1))
  const narrow = L.docked.y > L.h * 0.3
  const off: Rect = narrow ? { ...L.docked, y: L.h + 8 } : { ...L.docked, x: L.w + 8 }
  const rect = k2 > 0 ? lerpRect(L.docked, L.full, k2) : lerpRect(off, L.docked, k1)
  const pad = L.padDocked.map((v, i) => lerp(v, L.padFull[i], k2)) as [number, number, number, number]
  const fr = frame.map((v, i) => lerp(v, close[i], k2)) as Region
  return { rect, region: fitFrame(fr, rect, pad) }
}

/** how many of the sorted `a` are at most `v` */
function upTo(a: Float32Array, v: number): number {
  let lo = 0
  let hi = a.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (a[mid] <= v) lo = mid + 1
    else hi = mid
  }
  return lo
}

export class LibraryStage {
  readonly renderer: THREE.WebGLRenderer
  /** the middle poster: made in `build`, with the rest of the library */
  poster!: Poster
  private readonly atlas: THREE.CanvasTexture
  private lib!: Quads
  private readonly libScene = new THREE.Scene()
  private readonly libCam = new THREE.OrthographicCamera()
  private readonly figScene = new THREE.Scene()
  private readonly figCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -20, 20)
  // the figure and its light: made in `build`, a step at a time
  private light: ReturnType<typeof studioLight> | null = null
  private crowd!: Crowd
  private figure!: Figure
  /** each drawing's solved pose, its feet's place and its heading (rad): its feet at x 0 in every drawing, each
   *  drawing moved across to meet them (shiftOf) */
  private poses!: Record<SceneId, { q: PoseQ; pos: THREE.Vector3; heading: number }>
  private sitQ!: PoseQ
  private readonly settleQ = blankPose()
  private width = 1
  private height = 1
  private drawn = ''
  /** LU: where the view looks: the middle of the figure nearest the library's middle (cells.ts middleFigure, in the
   *  hero panel), the first to come in */
  private cx = 0
  private cy = 0
  /** each figure's middle (LU, x y x y ...) and its luck (cells.ts luck: when it comes in, wherever it is) */
  private xy = new Float32Array(0)
  private lucks = new Float32Array(0)
  /** each figure's moment in the view at the stage's shape, sorted (for the count), and the last of them */
  private moments = new Float32Array(0)
  private lastMoment = 0
  /** LU: the widest view the stage's shape allows (cells.ts maxSpan), and the half-size of the library's square round
   *  its middle (cells.ts nearest) */
  private widest = START_SPAN
  private half = START_SPAN
  /** the words' boxes over the library and how far each quietens it, as last set (`hush`) */
  private hushKey = ''
  /** figures in the whole library: LIBRARY_FIGURES */
  total = 0
  /** figures come into it so far, at the last frame drawn */
  count = 0

  /** `levels` the library's atlas and its smaller levels, each drawn at its own size (paint.ts), its mipmaps. Then
   *  `build` it before drawing. */
  constructor(canvas: HTMLCanvasElement, levels: HTMLCanvasElement[]) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    r.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1))
    r.outputColorSpace = THREE.SRGBColorSpace
    r.toneMapping = THREE.NeutralToneMapping
    r.setClearColor(0x000000, 0)
    // its passes draw over each other: each frame clears once, itself
    r.autoClear = false
    this.renderer = r

    const t = new THREE.CanvasTexture(levels[0])
    t.colorSpace = THREE.NoColorSpace
    t.premultiplyAlpha = true
    // its mipmaps drawn, not averaged: an average of a figure's lines is a grey smudge (decided 2026-12-03)
    t.mipmaps = levels
    t.generateMipmaps = false
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.magFilter = THREE.LinearFilter
    t.anisotropy = 4
    this.atlas = t
  }

  /** The library, poster by poster; the figure and its light; then every shader compiled and the atlas sent to the
   *  GPU: each step after a frame has been drawn, as one long task would stall whatever the page is showing (the story
   *  above, as it ends). */
  async build(data: LibraryData): Promise<void> {
    const r = this.renderer
    // the library: the middle poster and its eight neighbours, each its own, quad for quad; then cut to the
    // LIBRARY_FIGURES nearest the figure at their middle, a square of them (cells.ts nearest)
    const posters: Poster[] = []
    for (const seed of LIBRARY_SEEDS) {
      await breath()
      posters.push(poster(seed))
    }
    this.poster = posters[0]
    const all = posters.reduce((n, p) => n + p.figures, 0)
    const quads: Quad[] = []
    const xy = new Float32Array(all * 2)
    for (const [t, [tx, ty]] of TILES.entries()) {
      const [dx, dy] = tileOffset(tx, ty)
      for (const q of posters[t].quads) {
        xy[2 * quads.length] = q.x + dx
        xy[2 * quads.length + 1] = q.y + dy
        quads.push(q)
      }
    }
    const mid = middleFigure(xy)
    this.cx = xy[2 * mid]
    this.cy = xy[2 * mid + 1]
    await breath()
    const { keep, half } = nearest(xy, this.cx, this.cy)
    this.half = half
    this.total = keep.length
    this.lib = new Quads(this.total, this.atlas)
    this.xy = new Float32Array(this.total * 2)
    this.lucks = new Float32Array(this.total)
    await breath()
    keep.forEach((i, n) => {
      this.lib.set(n, quads[i], xy[2 * i] - quads[i].x, xy[2 * i + 1] - quads[i].y)
      this.xy[2 * n] = xy[2 * i]
      this.xy[2 * n + 1] = xy[2 * i + 1]
      this.lucks[n] = luck(n)
    })
    this.lib.touch()
    this.timeIn()
    this.libScene.add(this.lib.mesh)

    await breath()
    // the figure, lit as the site's close-ups are, without shadows (a section has none)
    const env = await prepareEnvironment(r)
    await breath()
    this.light = studioLight(this.figScene, r, 3, env)
    this.light.key.castShadow = false
    // its body, built in a worker (crowd.ts bodiesReady), so making the figure does not hold the page
    await bodiesReady([1])
    await breath()
    this.crowd = new Crowd(1, { detail: 1 })
    this.figScene.add(this.crowd.group)
    this.figure = this.crowd.add('adult')
    const D = Math.PI / 180
    this.poses = {} as typeof this.poses
    for (const id of SCENES) {
      const sc = data.scenes.find((s) => s.id === id)
      if (!sc) throw new Error(`library.json: no ${id}`)
      const f = sc.figure
      this.poses[id] = {
        q: evalPose(f.spec, this.figure.rig, blankPose()),
        pos: new THREE.Vector3(f.pos[0] + shiftOf(sc), f.pos[1], f.pos[2]),
        heading: f.heading * D,
      }
    }
    this.sitQ = evalPose({ ...POSES.sit, seat: data.stair.tread[2].y + 0.04 }, this.figure.rig, blankPose())
    // its shaders, compiled with it shown
    this.figure.appear = 1
    this.crowd.sync(true)
    await breath()
    await r.compileAsync(this.figScene, this.figCam)
    this.figure.appear = 0
    this.figure.dirty = true
    await breath()
    await r.compileAsync(this.libScene, this.libCam)
    // the atlas sent to the GPU now, not on the first frame it is seen
    await breath()
    r.initTexture(this.atlas)
  }

  /** The widest view at the stage's shape, and each figure's moments (cells.ts appearAt): when it comes in, for the
   *  GPU, and when it is in the view, sorted for the count. */
  private timeIn(): void {
    if (!this.lib) return
    this.widest = maxSpan(this.width, this.height, this.half)
    const m = appearAt(this.xy, this.lucks, this.width, this.height, this.cx, this.cy, START_SPAN, this.widest)
    ;(this.lib.appear.array as Float32Array).set(m.appear)
    this.lib.appear.needsUpdate = true
    this.moments = m.seen.slice().sort()
    this.lastMoment = this.moments.length ? this.moments[this.moments.length - 1] : 0
  }

  /** The words over the library: each line's box on the stage (px: x0, y0, x1, y1, y down) and how far it quietens the
   *  figures it touches, 0..1 (its words' opacity: the crowd goes quiet as they come and comes back as they go); at most
   *  HUSH_BOXES of them. */
  hush(boxes: { box: [number, number, number, number]; k: number; small?: boolean }[]): void {
    if (!this.lib) return
    const key = boxes.map((b) => `${b.box.map((v) => Math.round(v)).join(',')}:${b.k.toFixed(3)}${b.small ? 's' : ''}`).join('|')
    if (key === this.hushKey) return
    this.hushKey = key
    const u = this.lib.material.uniforms
    const vs = u.uHush.value as THREE.Vector4[]
    const ks = u.uHushK.value as number[]
    const to = u.uHushTo.value as number[]
    for (let j = 0; j < HUSH_BOXES; j++) {
      const b = boxes[j]
      if (b) vs[j].set(b.box[0], b.box[1], b.box[2], b.box[3])
      else vs[j].set(0, 0, 0, 0)
      ks[j] = b ? b.k : 0
      to[j] = b?.small ? HUSH_TO.small : HUSH_TO.line
    }
    this.drawn = ''
  }

  resize(w: number, h: number): void {
    if (!w || !h) return
    const shape = w / h !== this.width / this.height
    this.width = w
    this.height = h
    this.renderer.setSize(w, h, false)
    if (shape) this.timeIn()
    this.drawn = ''
  }

  /** The library's camera at the state: its middle (LU), its span (LU across the stage's shorter side) and px a LU,
   *  and the screen point its middle falls on: the stage's middle, or the part beside the docked drawing. */
  private libView(s: LibState, L: Layout): { k: number; span: number; sx: number; sy: number } {
    const span = spanAt(s.cam.zoom, this.widest, START_SPAN)
    const k = Math.min(L.w, L.h) / span
    const sx = lerp(L.w / 2, L.free.x + L.free.w / 2, s.cam.free)
    const sy = lerp(L.h / 2, L.free.y + L.free.h / 2, s.cam.free)
    return { k, span, sx, sy }
  }

  /** Draw the state. `sheet` is the drawing's box and region (sheetAt). */
  frame(s: LibState, L: Layout, sheet: { rect: Rect; region: Region }): void {
    const key = JSON.stringify([s, sheet.rect, this.width, this.height])
    if (key === this.drawn) return
    this.drawn = key
    const r = this.renderer
    const W = this.width
    const H = this.height
    r.setScissorTest(false)
    r.setClearColor(0x000000, 0)
    r.clear(true, true, false)

    // the library, on the night: gone up with it by `lift` px as it leaves (Library.tsx moves the night itself)
    const v = this.libView(s, L)
    const lift = liftAt(s.clear, H)
    v.sy -= lift
    // the people come in as the view pulls out, an even random share of the library at a time (all of it by the
    // widest view); the count, those in the view, then the rest of the library
    const grow = lerp(Math.log(v.span), Math.max(Math.log(v.span), this.lastMoment), s.rest)
    this.count = upTo(this.moments, grow)
    if (s.library > 0.001 && lift < H) {
      const cam = this.libCam
      cam.left = this.cx - v.sx / v.k
      cam.right = this.cx + (W - v.sx) / v.k
      cam.top = -(this.cy - v.sy / v.k)
      cam.bottom = -(this.cy + (H - v.sy) / v.k)
      cam.near = -10
      cam.far = 10
      cam.position.set(0, 0, 1)
      cam.updateProjectionMatrix()
      cam.updateMatrixWorld()
      const u = this.lib.material.uniforms
      u.uOpacity.value = s.library
      u.uK.value = v.k
      u.uMinPx.value = MIN_PX
      u.uGrow.value = grow
      ;(u.uView.value as THREE.Vector2).set(W, H)
      // cut straight at the night's foot (the scissor counts up from the canvas's foot)
      if (lift > 0) {
        r.setScissorTest(true)
        r.setScissor(0, lift, W, H - lift)
      }
      r.render(this.libScene, cam)
      r.setScissorTest(false)
    }

    // the sheet: docked beside the library (the still), cleared see-through so the drawing's layers show; over the
    // whole stage, the library has gone up off it with the night
    const sr = sheet.rect
    const pr = (n: number) => Math.round(n)
    const inSheet = sr.x < W && sr.y < H && sr.w > 1 && sr.h > 1
    if (inSheet) {
      r.setScissorTest(true)
      r.setScissor(pr(sr.x), pr(H - sr.y - sr.h), pr(sr.w), pr(sr.h))
      if (s.sheet < 1.999) r.clear(true, true, false)

      // the figure, at the drawing's scale: the camera spans the whole canvas in section m
      if (s.figure > 0.001) {
        this.pose(s)
        const [x0, x1, , y1] = sheet.region
        const k = sr.w / (x1 - x0)
        const cam = this.figCam
        cam.left = x0 - sr.x / k
        cam.right = x0 + (W - sr.x) / k
        cam.top = y1 + sr.y / k
        cam.bottom = y1 - (H - sr.y) / k
        cam.position.set(0, 0, 10)
        cam.lookAt(0, 0, 0)
        cam.updateProjectionMatrix()
        cam.updateMatrixWorld()
        r.render(this.figScene, cam)
      }
      r.setScissorTest(false)
    }
  }

  /** the figure: settling into the stair's pose as it comes, then from drawing to drawing */
  private pose(s: LibState): void {
    const f = this.figure
    const a = this.poses[s.pose.from]
    const b = this.poses[s.pose.to]
    const k = smooth(s.pose.k)
    if (s.settle < 1) mixPose(this.sitQ, a.q, smooth(s.settle), this.settleQ)
    mixPose(s.settle < 1 ? this.settleQ : a.q, b.q, k, f.pose)
    f.pos.lerpVectors(a.pos, b.pos, k)
    f.heading = lerp(a.heading, b.heading, k)
    // it pops up where it is, a little over its size and back, as the opening's figures do
    const t = Math.min(1, s.figure)
    f.appear = t >= 1 ? 1 : t * (1 + 0.12 * Math.sin(Math.PI * t))
    f.dirty = true
    this.crowd.sync()
  }

  dispose(): void {
    this.lib?.dispose()
    this.atlas.dispose()
    this.crowd?.dispose()
    this.light?.dispose()
    this.figScene.environment?.dispose()
  }
}

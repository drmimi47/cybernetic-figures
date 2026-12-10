import * as THREE from 'three'
import { PALETTE } from '../palette'
import { bodiesReady, Crowd, type Figure } from '../three/crowd'
import { blankPose, evalPose, mixPose, POSES, type PoseQ } from '../three/poses'
import { breath, pacer, prepareEnvironment } from '../three/build'
import { SightSet, sightShared, type Sight, type SightShared } from '../three/sightlines'
import { studioLight } from '../three/studio'
import { FadePass } from './fadePass'
import { pixelRatio, syncPixelRatio } from '../zoom'
import {
  ATLAS,
  LIBRARY_SEEDS,
  NEAR,
  POP,
  POP_FROM,
  TILES,
  appearAt,
  luck,
  maxSpan,
  middleFigure,
  nearCovers,
  nearPlan,
  nearUV,
  nearest,
  poster,
  spanAt,
  tileOffset,
  type NearPlan,
  type NearTexture,
  type Poster,
  type Quad,
} from './cells'
import { HUSH_FADE, type HushBox } from './copy'
import { shiftOf, type LibraryData } from './data'
import { SCENES, START_SPAN, smooth, type LibState, type PoseId } from './timeline'
import { coverage, traceMask } from './trace'

/** samples a side to a stage px the standing figure's mask is drawn at, for its outline (`standOutline`) */
export const OUTLINE_SS = 4
/** times the traced outline is eased (trace.ts relax): the mask's steps out of the line, its place kept to the edge */
export const OUTLINE_RELAX = 3

/** The figure's sightlines as the film draws them on from its face in the doorway (timeline.ts, shot 5): a fan of rays
 *  about the way the body faces, each (degrees turned from it, degrees down, m long), landing on the floor and the
 *  drawing round it as Perceive's lines do. Fixed, so every loop draws the same. */
export const SIGHT_FAN: readonly [number, number, number][] = [
  [-38, 16, 2.4],
  [-25, 9, 3.1],
  [-12, 20, 2.0],
  [0, 6, 3.6],
  [12, 14, 2.7],
  [25, 22, 1.9],
  [38, 10, 2.9],
]
/** px: the film's sightlines' width (finer than Perceive's, as the film's drawing is) */
const SIGHT_PX = 2

/** The library section's picture, on one WebGL canvas: the library, thousands of quads drawn from the atlas in one
 *  instanced draw (cells.ts, paint.ts), each coming in as the view pulls out (`appearAt`); and the one figure, the
 *  site's own mannequin (three/crowd.ts), in an orthographic camera looking straight into the section at the drawing's
 *  scale, seated on the stair under the night and drawn only on the paper below the night's foot. The drawing itself
 *  is two SVG layers in the page (sections/Library.tsx), the lines beyond under this canvas and the poché over it, as
 *  the opening's loft is drawn. The words over the library quieten the figures they touch (`hush`), with no plate
 *  behind them. A frame is drawn only when what it shows has changed. */

/** CSS px: the least height a library figure is drawn at, however far the view pulls out */
const MIN_PX = 8
/** the most device px a CSS px the library draws at, following the page's zoom up to this (../zoom.ts) */
const LIBRARY_DPR = 1.5
/** log-span: the near texture (cells.ts NEAR) is kept on the GPU until the view has pulled this far past the close
 *  stretch's end, and sent again as the view comes back this near it */
export const NEAR_KEEP = 0.2
/** ms the near texture takes to come in over the atlas, once sent */
export const NEAR_FADE = 300
/** the boxes the words over the library may quieten it in (`hush`): each line of the problem and of the answer, as
 *  many as a narrow phone lays them out in, with room (16 until 2026-12-04, with the count and its source) */
export const HUSH_BOXES = 12
/** a figure's opacity under the words, while they are all there: the crowd goes quiet where they are, figure by
 *  whole figure, so the words read on the night with no plate behind them (decided 2026-12-03: until then they sat on
 *  a square-cut plate of the night, which read as a black box) */
export const HUSH_TO = 0.15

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
attribute vec4 iNearBox;
attribute vec4 iNear;
uniform float uK;
uniform float uMinPx;
uniform float uMaxGrow;
uniform float uGrow;
uniform float uPop;
uniform vec2 uView;
uniform vec4 uHush[${HUSH_BOXES}];
uniform float uHushK[${HUSH_BOXES}];
uniform float uHushTo;
uniform float uHushFade;
varying vec2 vUv;
varying vec3 vTint;
varying float vAlpha;
varying float vPx;
varying vec2 vInk;
varying vec2 vNear;
varying vec2 vNearIn;
varying float vHasNear;
void main() {
  // its cell painted large (cells.ts nearPlan), if it has one: the box its figure fills, on the quad (iNearBox) and in
  // the near texture (iNear)
  vHasNear = step(1e-6, iNearBox.z - iNearBox.x);
  vNearIn = (uv - iNearBox.xy) / max(iNearBox.zw - iNearBox.xy, vec2(1e-6));
  vNear = mix(iNear.xy, iNear.zw, vNearIn);
  // a figure drawn too small to read grows to a least height on screen, and as many of its crowd are left out as keep
  // the ink the same (by each one's rank, iInk.z - 1): a crowd far off stays people, not static
  bool fig = iInk.z > 0.5;
  float px = abs(iSize.y) * uK;
  float grow = fig ? clamp(uMinPx / max(px, 1e-4), 1.0, uMaxGrow) : 1.0;
  float keep = 1.0 / (grow * grow);
  // come in once the view's pull has passed its moment (cells.ts appearAt): from a little under its size, faded in
  float come = smoothstep(iAppear, iAppear + uPop, uGrow);
  float shown = (fig ? 1.0 - smoothstep(keep, keep + 0.08, iInk.z - 1.0) : 1.0) * come;
  vec2 c = position.xy * iSize * grow * mix(${POP_FROM.toFixed(3)}, 1.0, come) * step(0.001, shown);
  float ca = cos(iAngle);
  float sa = sin(iAngle);
  c = vec2(ca * c.x - sa * c.y, sa * c.x + ca * c.y);
  vec2 at = iOffset + vec2(c.x, -c.y);
  vUv = vec2(mix(iUV.x, iUV.z, uv.x), mix(iUV.y, iUV.w, uv.y));
  vTint = iTint;
  vPx = iInk.z > 0.5 ? px * grow : 1e4;
  vInk = iInk.xy;
  // under the words (uHush: px boxes, y down), each figure is quietened whole, as far as its words are shown and as
  // far as it reaches into their box: wholly once it reaches the line's own box (padded), in part over the uHushFade
  // px before that, so a figure the pull carries across a box's edge goes quiet over a few px rather than at once
  // (the same sum as copy.ts hushReach). No plate, only the crowd going quiet where they are.
  vec4 mc = projectionMatrix * modelViewMatrix * vec4(iOffset.x, -iOffset.y, 0.0, 1.0);
  vec2 sp = vec2(mc.x * 0.5 + 0.5, 0.5 - mc.y * 0.5) * uView;
  vec2 hb = abs(iSize) * uK * grow * 0.5;
  if (iAngle != 0.0) hb = vec2(max(hb.x, hb.y));
  float quiet = 1.0;
  for (int j = 0; j < ${HUSH_BOXES}; j++) {
    vec4 b = uHush[j];
    float inX = min(sp.x + hb.x - b.x, b.z - (sp.x - hb.x));
    float inY = min(sp.y + hb.y - b.y, b.w - (sp.y - hb.y));
    float reach = clamp(min(inX, inY) / uHushFade, 0.0, 1.0);
    quiet = min(quiet, mix(1.0, uHushTo, uHushK[j] * reach));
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
uniform sampler2D uNear;
uniform vec2 uNearSize;
uniform float uNearOn;
varying vec2 vUv;
varying vec3 vTint;
varying float vAlpha;
varying float vPx;
varying vec2 vInk;
varying vec2 vNear;
varying vec2 vNearIn;
varying float vHasNear;
void main() {
  // the atlas's level for this size on screen, held to one whose cells are still apart (a coarser one blends a cell
  // with its neighbours: static, not people)
  vec2 d = max(abs(dFdx(vUv)), abs(dFdy(vUv))) * uTexSize;
  float rho = max(d.x, d.y);
  float lod = clamp(log2(max(rho, 1e-6)), 0.0, uMaxLod);
  vec4 t = textureLod(uAtlas, vUv, lod);
  // drawn larger than its atlas cell holds sharply (under ${(1 / NEAR.from).toFixed(2)} of its texels a px): its cell painted
  // large, from the near texture (its grey and alpha), going over to the atlas by the time that is a texel a px
  vec2 dn = max(abs(dFdx(vNear)), abs(dFdy(vNear))) * uNearSize;
  float near = uNearOn * vHasNear * (1.0 - smoothstep(${(1 / NEAR.from).toFixed(3)}, 1.0, rho));
  if (near > 0.0) {
    float ln = clamp(log2(max(max(dn.x, dn.y), 1e-6)), 0.0, ${Math.log2(NEAR.gutter).toFixed(1)});
    vec2 inside = step(vec2(0.0), vNearIn) * step(vNearIn, vec2(1.0));
    vec2 g = textureLod(uNear, vNear, ln).rg * (inside.x * inside.y);
    t = mix(t, vec4(vec3(g.r), g.g), near);
  }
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
  /** a figure drawn from the near texture (cells.ts nearUV): the box its figure fills on the quad, and that box in the
   *  near texture (0..1 each, as 16 bits); none, all 0 */
  readonly nearBox: THREE.InstancedBufferAttribute
  readonly nearRect: THREE.InstancedBufferAttribute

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
    this.nearBox = new THREE.InstancedBufferAttribute(new Uint16Array(n * 4), 4, true)
    this.nearRect = new THREE.InstancedBufferAttribute(new Uint16Array(n * 4), 4, true)
    g.setAttribute('iAppear', this.appear)
    g.setAttribute('iNearBox', this.nearBox)
    g.setAttribute('iNear', this.nearRect)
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
        uHushTo: { value: HUSH_TO },
        uHushFade: { value: HUSH_FADE },
        uNear: { value: null },
        uNearSize: { value: new THREE.Vector2(1, 1) },
        uNearOn: { value: 0 },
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
export function sheetAt(
  L: Layout,
  frame: Region,
  sheet: number,
  close: Region = frame,
  near = 0,
  focus: Focus | null = null,
): { rect: Rect; region: Region } {
  const k1 = smooth(Math.min(1, sheet))
  const k2 = smooth(Math.max(0, sheet - 1))
  const narrow = L.docked.y > L.h * 0.3
  const off: Rect = narrow ? { ...L.docked, y: L.h + 8 } : { ...L.docked, x: L.w + 8 }
  const rect = k2 > 0 ? lerpRect(L.docked, L.full, k2) : lerpRect(off, L.docked, k1)
  const pad = L.padDocked.map((v, i) => lerp(v, L.padFull[i], k2)) as [number, number, number, number]
  const fr = frame.map((v, i) => lerp(v, close[i], k2)) as Region
  const region = fitFrame(fr, rect, pad)
  if (!focus || near <= 0) return { rect, region }
  // close on the figure: its middle on the stage's, NEAR_FIGURE of the stage's shorter side tall, as the library's middle
  // figure stood as the library left it; the scale eased in its log, so the settle back reads as one even move
  const tall = focus.h / NEAR_FIGURE / Math.min(rect.w, rect.h)
  const close1: Region = [focus.x - (rect.w / 2) * tall, focus.x + (rect.w / 2) * tall, focus.y - (rect.h / 2) * tall, focus.y + (rect.h / 2) * tall]
  const w0 = region[1] - region[0]
  const w1 = close1[1] - close1[0]
  const w = w0 * Math.pow(w1 / w0, near)
  const c = w1 === w0 ? near : (w - w0) / (w1 - w0)
  const mid = (r: Region, i: 0 | 2) => (r[i] + r[i + 1]) / 2
  const cx = lerp(mid(region, 0), mid(close1, 0), c)
  const cy = lerp(mid(region, 2), mid(close1, 2), c)
  const h = (w * rect.h) / rect.w
  return { rect, region: [cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2] }
}

/** section m: the figure the drawing is seen close on (its box's middle, and its height) */
export interface Focus {
  x: number
  y: number
  h: number
}

/** the figure's height, close on it (sheetAt `near` 1), as a share of the stage's shorter side: as tall as the
 *  library's middle figure stands where the push back in ends (timeline.ts `PUSH_FLOOR`) */
export const NEAR_FIGURE = 0.42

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
   *  drawing moved across to meet them (shiftOf); and the figure standing alone, facing the viewer (the film's shot 2) */
  private poses!: Record<PoseId, { q: PoseQ; pos: THREE.Vector3; heading: number }>
  /** the figure drawn at an opacity (a dissolve), its sightlines from the doorway, and the point the camera orbits
   *  (its eyes there, world m) */
  private fade: FadePass | null = null
  private sights: SightSet | null = null
  private sightU: SightShared | null = null
  private readonly pivot = new THREE.Vector3()
  /** the eyes in the doorway, section m (x, y), once built: what the camera dollies in to */
  eye: [number, number] | null = null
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
  /** the last figure's moment in the view at the stage's shape (cells.ts appearAt `seen`): by then every one is in */
  private lastMoment = 0
  /** LU: the widest view the stage's shape allows (cells.ts maxSpan), and the half-size of the library's square round
   *  its middle (cells.ts nearest) */
  private widest = START_SPAN
  private half = START_SPAN
  /** the words' boxes over the library and how far each quietens it, as last set (`hush`) */
  private hushKey = ''
  /** figures in the whole library: LIBRARY_FIGURES */
  total = 0
  /** each figure's cell, height (LU) and half-size on the sheet (LU, x y x y ..., a turned figure's the larger both
   *  ways), and the log-span it comes in at (cells.ts appearAt): what nearPlan reads */
  private cellOf = new Int32Array(0)
  private heights = new Float32Array(0)
  private halves = new Float32Array(0)
  private appears: Float32Array = new Float32Array(0)
  /** the near texture (cells.ts NEAR): the figures the view opens close on, painted large (paint.ts NearPainter). Its
   *  plan at the stage's shape and pixels, and the scales it wants painted; the cells as painted, kept in memory while
   *  the library is on the stage; the texture made of them, on the GPU only through the close stretch (to NEAR_KEEP
   *  past its end); and an empty one in its place otherwise */
  private nearPlanned: NearPlan | null = null
  private nearWant: { cell: number; scale: number }[] = []
  private nearNeed: { cell: number; scale: number }[] | null = null
  private nearData: NearTexture | null = null
  private nearTex: THREE.DataTexture | null = null
  private readonly nearNone: THREE.DataTexture
  /** ms (performance.now) the near texture was first sent: it comes in over the atlas over NEAR_FADE ms; -1 not yet */
  private nearSince = -1
  /** the near cells painted, not yet drawn; the library off the stage (its near cells let go until it is back) */
  private nearFresh = false
  private away = false

  /** `levels` the library's atlas and its smaller levels, each drawn at its own size (paint.ts), its mipmaps. Then
   *  `build` it before drawing. */
  constructor(canvas: HTMLCanvasElement, levels: HTMLCanvasElement[]) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    r.setPixelRatio(pixelRatio(LIBRARY_DPR))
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
    const none = new THREE.DataTexture(new Uint8Array(2), 1, 1, THREE.RGFormat, THREE.UnsignedByteType)
    none.internalFormat = 'RG8'
    none.unpackAlignment = 1
    none.needsUpdate = true
    this.nearNone = none
  }

  /** The library, poster by poster; the figure and its light; then every shader compiled and the atlas sent to the
   *  GPU: each step after a frame has been drawn, as one long task would stall whatever the page is showing (the story
   *  above, as it ends). The posters and the quads, a few ms each, share a frame up to STEP_MS of work (`pacer`); the
   *  heavier steps after them each wait for one of their own. */
  async build(data: LibraryData): Promise<void> {
    const r = this.renderer
    // the library: the middle poster and its eight neighbours, each its own, quad for quad; then cut to the
    // LIBRARY_FIGURES nearest the figure at their middle, a square of them (cells.ts nearest)
    const posters: Poster[] = []
    await breath()
    const pace = pacer()
    for (const seed of LIBRARY_SEEDS) {
      await pace()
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
    await pace()
    const { keep, half } = nearest(xy, this.cx, this.cy)
    this.half = half
    this.total = keep.length
    this.lib = new Quads(this.total, this.atlas)
    this.xy = new Float32Array(this.total * 2)
    this.lucks = new Float32Array(this.total)
    this.cellOf = new Int32Array(this.total)
    this.heights = new Float32Array(this.total)
    this.halves = new Float32Array(this.total * 2)
    this.lib.material.uniforms.uNear.value = this.nearNone
    await pace()
    keep.forEach((i, n) => {
      const q = quads[i]
      this.lib.set(n, q, xy[2 * i] - q.x, xy[2 * i + 1] - q.y)
      this.xy[2 * n] = xy[2 * i]
      this.xy[2 * n + 1] = xy[2 * i + 1]
      this.lucks[n] = luck(n)
      this.cellOf[n] = q.cell
      this.heights[n] = q.h
      const hw = Math.abs(q.w) / 2
      const hh = q.h / 2
      const turned = q.angle ? Math.max(hw, hh) : 0
      this.halves[2 * n] = turned || hw
      this.halves[2 * n + 1] = turned || hh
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
    this.poses.stand = { q: evalPose(POSES.stand, this.figure.rig, blankPose()), pos: new THREE.Vector3(0, 0, 0), heading: 0 }
    // the eyes in the doorway, and the sightlines from them: the figure posed there a moment to find them
    this.pose({ pose: { from: 'door', to: 'door', k: 1 }, figure: 1 } as LibState)
    this.crowd.sync(true)
    const eye = this.figure.rig.eyeWorld(new THREE.Vector3())
    this.pivot.copy(eye)
    this.eye = [eye.x, eye.y]
    const h = this.poses.door.heading
    const sights: Sight[] = SIGHT_FAN.map(([turn, down, len]) => {
      const a = h + (turn * Math.PI) / 180
      const d = (down * Math.PI) / 180
      const to = new THREE.Vector3(Math.sin(a) * Math.cos(d), -Math.sin(d), Math.cos(a) * Math.cos(d)).multiplyScalar(len).add(eye)
      // plan m (x, y, z up), as sightlines.ts takes them: the world's (x, up, toward the viewer)
      return { from: [eye.x, -eye.z, eye.y], to: [to.x, -to.z, to.y] }
    })
    this.sightU = sightShared(new THREE.Color(PALETTE.ink), new THREE.Color(PALETTE.card))
    this.sights = new SightSet(sights, this.sightU, { width: SIGHT_PX })
    // no dot at the eyes the lines leave from (SightSet's last point): set a little out of the face, it floats beside
    // the head from most of the orbit's angles, like a mistake (the author's ask, 2026-12-10); the lines' own ends keep
    // theirs
    const points = this.sights.group.children.find((o) => (o as THREE.Points).isPoints) as THREE.Points | undefined
    points?.geometry.setDrawRange(0, SIGHT_FAN.length)
    this.sights.set(0, 0)
    this.figScene.add(this.sights.group)
    this.fade = new FadePass(r)
    // seated on the stair, its shaders compiled so
    this.pose({ pose: { from: 'stair', to: 'stair', k: 0 }, figure: 1 } as LibState)
    this.figure.appear = 1
    this.crowd.sync(true)
    await breath()
    // the sightlines compiled with the figure (hidden until the film draws them)
    this.sights.group.visible = true
    await r.compileAsync(this.figScene, this.figCam)
    this.sights.set(0, 0)
    this.figure.dirty = true
    await breath()
    await r.compileAsync(this.libScene, this.libCam)
    // the atlas sent to the GPU now, not on the first frame it is seen
    await breath()
    r.initTexture(this.atlas)
    r.initTexture(this.nearNone)
  }

  /** The widest view at the stage's shape, and each figure's moments (cells.ts appearAt): when it comes in, for the
   *  GPU, and the last moment one is in the view (the still brings the whole library in by then). */
  private timeIn(): void {
    if (!this.lib) return
    this.widest = maxSpan(this.width, this.height, this.half)
    const m = appearAt(this.xy, this.lucks, this.width, this.height, this.cx, this.cy, START_SPAN, this.widest)
    ;(this.lib.appear.array as Float32Array).set(m.appear)
    this.lib.appear.needsUpdate = true
    this.appears = m.appear
    this.lastMoment = m.seen.reduce((a, t) => Math.max(a, t), 0)
    this.planNear()
  }

  /** The figures the stage, at its shape and pixels, shows larger than their atlas cell holds sharply as the view opens
   *  close (cells.ts nearPlan), and the scales their cells are to be painted at. */
  private planNear(): void {
    if (!this.lib || this.appears.length !== this.total) return
    const fig = { xy: this.xy, half: this.halves, height: this.heights, cell: this.cellOf, appear: this.appears }
    const plan = nearPlan(fig, this.width, this.height, this.renderer.getPixelRatio(), this.cx, this.cy, START_SPAN, this.widest)
    this.nearPlanned = plan
    this.nearWant = plan.cells
    this.nearNeed = null
    this.fitNear()
  }

  /** The near cells to paint (paint.ts NearPainter), or null: none wanted, those painted hold them, or the library is
   *  off the stage. The same array until the stage's shape or pixels change. */
  nearNeeds(): { cell: number; scale: number }[] | null {
    if (this.away || !this.nearWant.length || nearCovers(this.nearData?.asked ?? null, this.nearWant)) return null
    if (!this.nearNeed) this.nearNeed = this.nearWant
    return this.nearNeed
  }

  /** whether a frame is wanted though the scroll has not moved: the near texture painted and not yet drawn, or coming in */
  get nearBusy(): boolean {
    return this.nearFresh || (this.nearTex !== null && performance.now() - this.nearSince < NEAR_FADE)
  }

  /** The near cells, painted (paint.ts NearPainter): drawn from on the next frame, the figures planned whose cells it
   *  holds. */
  nearSet(t: NearTexture): void {
    if (!this.lib) return
    // sent again, at the next frame; coming in over the atlas only if none was shown before (a stage resized while
    // shown takes the new one at once)
    const shown = this.nearTex !== null
    this.dropNear()
    if (!shown) this.nearSince = -1
    this.nearData = t
    this.nearFresh = true
    this.fitNear()
  }

  /** each planned figure whose cell the near texture holds: where its figure is in it (cells.ts nearUV); every other
   *  figure, none */
  private fitNear(): void {
    if (!this.lib) return
    const box = this.lib.nearBox.array as Uint16Array
    const rect = this.lib.nearRect.array as Uint16Array
    box.fill(0)
    rect.fill(0)
    const t = this.nearData
    const plan = this.nearPlanned
    if (t && plan) {
      const at = new Map(t.cells.map((c) => [c.cell, nearUV(c, t.w, t.h)]))
      const q = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 65535)
      for (const i of plan.figures) {
        const u = at.get(this.cellOf[i])
        if (!u) continue
        for (let j = 0; j < 4; j++) {
          box[4 * i + j] = q(u.box[j])
          rect[4 * i + j] = q(u.rect[j])
        }
      }
    }
    this.lib.nearBox.needsUpdate = true
    this.lib.nearRect.needsUpdate = true
    this.drawn = ''
  }

  /** the near texture off the GPU (its cells kept, to send again) */
  private dropNear(): void {
    this.nearTex?.dispose()
    this.nearTex = null
  }

  /** The near texture at the view's log-span `at`, the library shown `library` (0..1): sent to the GPU through the close
   *  stretch, off it once the view has pulled NEAR_KEEP past its end (sent again as it comes back half that near, where
   *  every figure it holds is drawn from the atlas anyway); its cells let go with the library (painted again as it comes
   *  back). How far it is in (uNearOn), for the frame's key. */
  private nearAt(at: number, library: number): number {
    const u = this.lib.material.uniforms
    this.nearFresh = false
    if (library <= 0.001) {
      if (!this.away) {
        this.away = true
        this.dropNear()
        this.nearData = null
        this.fitNear()
      }
    } else this.away = false
    const t = this.nearData
    const end = this.nearPlanned?.end ?? -Infinity
    const keep = t !== null && at < end + (this.nearTex ? NEAR_KEEP : NEAR_KEEP / 2)
    if (keep && t && !this.nearTex) {
      const tex = new THREE.DataTexture(t.data, t.w, t.h, THREE.RGFormat, THREE.UnsignedByteType)
      tex.internalFormat = 'RG8'
      tex.colorSpace = THREE.NoColorSpace
      tex.generateMipmaps = true
      tex.minFilter = THREE.LinearMipmapLinearFilter
      tex.magFilter = THREE.LinearFilter
      tex.needsUpdate = true
      this.renderer.initTexture(tex)
      this.nearTex = tex
      if (this.nearSince < 0) this.nearSince = performance.now()
    } else if (!keep && this.nearTex) this.dropNear()
    u.uNear.value = this.nearTex ?? this.nearNone
    ;(u.uNearSize.value as THREE.Vector2).set(t?.w ?? 1, t?.h ?? 1)
    const on = this.nearTex ? smooth((performance.now() - this.nearSince) / NEAR_FADE) : 0
    u.uNearOn.value = on
    return on
  }

  /** The words over the library: each line's box on the stage (copy.ts hushBoxes) and how far it quietens the figures
   *  that reach into it, 0..1 (its words' opacity: the crowd goes quiet as they come and comes back as they go); at
   *  most HUSH_BOXES of them. */
  hush(boxes: HushBox[]): void {
    if (!this.lib) return
    const key = boxes.map((b) => `${b.box.map((v) => v.toFixed(2)).join(',')}:${b.k.toFixed(3)}`).join('|')
    if (key === this.hushKey) return
    this.hushKey = key
    const u = this.lib.material.uniforms
    const vs = u.uHush.value as THREE.Vector4[]
    const ks = u.uHushK.value as number[]
    for (let j = 0; j < HUSH_BOXES; j++) {
      const b = boxes[j]
      if (b) vs[j].set(b.box[0], b.box[1], b.box[2], b.box[3])
      else vs[j].set(0, 0, 0, 0)
      ks[j] = b ? b.k : 0
    }
    this.drawn = ''
  }

  resize(w: number, h: number): void {
    if (!w || !h) return
    const shape = w / h !== this.width / this.height
    // a zoom may change the pixel ratio alone: the near figures are planned at the stage's pixels, so it counts as a size
    const size = syncPixelRatio(this.renderer, LIBRARY_DPR) || w !== this.width || h !== this.height
    this.width = w
    this.height = h
    this.renderer.setSize(w, h, false)
    if (this.sightU) {
      this.sightU.uRes.value.set(w, h)
      this.sightU.uDpr.value = this.renderer.getPixelRatio()
    }
    if (shape) this.timeIn()
    else if (size) this.planNear()
    this.drawn = ''
  }

  /** The library's camera at the state: its middle (LU), its span (LU across the stage's shorter side) and px a LU,
   *  and the screen point its middle falls on: the stage's middle, or the part beside the docked drawing. */
  private libView(s: LibState, L: Layout): { k: number; span: number; sx: number; sy: number } {
    // the pull runs from the floor (the middle figure close) to the widest, even in the span's log
    const floor = START_SPAN * Math.exp(s.cam.floor ?? 0)
    const span = spanAt(s.cam.zoom, Math.max(floor, this.widest), floor)
    const k = Math.min(L.w, L.h) / span
    const sx = lerp(L.w / 2, L.free.x + L.free.w / 2, s.cam.free)
    const sy = lerp(L.h / 2, L.free.y + L.free.h / 2, s.cam.free)
    return { k, span, sx, sy }
  }

  /** Draw the state. `sheet` is the drawing's box and region (sheetAt). */
  frame(s: LibState, L: Layout, sheet: { rect: Rect; region: Region }): void {
    // the near cells kept while the library is still to come or to come back (the film's act shows it from its shot 3)
    const on = this.lib ? this.nearAt(Math.log(this.libView(s, L).span), s.keepNear ? 1 : s.library) : 0
    const key = JSON.stringify([s, sheet.rect, this.width, this.height, on])
    if (key === this.drawn) return
    this.drawn = key
    const r = this.renderer
    const W = this.width
    const H = this.height
    r.setScissorTest(false)
    r.setClearColor(0x000000, 0)
    r.clear(true, true, false)

    // the library, on the night (Library.tsx fades the night itself to the paper as the library fades)
    const v = this.libView(s, L)
    // the people come in as the view pulls out, an even random share of the library at a time (all of it well before
    // the widest view); the still, the whole library
    const grow = lerp(Math.log(v.span), Math.max(Math.log(v.span), this.lastMoment), s.rest)
    if (s.library > 0.001) {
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
      r.render(this.libScene, cam)
    }

    // the sheet: docked beside the library (the still), cleared see-through so the drawing's layers show; over the
    // whole stage, the figure drawn over the library as it fades, once it comes in (the scissor counts up from the
    // canvas's foot)
    const sr = sheet.rect
    const pr = (n: number) => Math.round(n)
    const docked = s.sheet < 1.999
    const foot = pr(H - sr.y - sr.h)
    const head = pr(H - sr.y)
    if (sr.x < W && sr.y < H && sr.w > 1 && sr.h > 1 && head > foot && s.figure > 0.001 && s.figO > 0.001) {
      r.setScissorTest(true)
      r.setScissor(pr(sr.x), foot, pr(sr.w), head - foot)
      if (docked) r.clear(true, true, false)

      // the figure, at the drawing's scale
      this.pose(s)
      const cam = this.figCam
      this.aim(cam, sheet, s.orbit)
      this.sights?.set(s.sight.t, s.sight.o)
      if (s.figO >= 0.999) r.render(this.figScene, cam)
      else this.fade?.render(this.figScene, cam, s.figO)
      r.setScissorTest(false)
    }
  }

  /** The figure's camera at `sheet` (its box and region): it spans the whole canvas in section m, looking straight
   *  into the section; orbiting `th` rad (the film's shot 5), it turns about the up axis through the eyes, which hold
   *  their place on the screen. `crop` (stage px: x0, y0, x1, y1) narrows it to that part of the canvas, drawn the same. */
  private aim(cam: THREE.OrthographicCamera, sheet: { rect: Rect; region: Region }, th: number, crop?: [number, number, number, number]): void {
    const sr = sheet.rect
    const [W, H] = [this.width, this.height]
    const [x0, x1, , y1] = sheet.region
    const k = sr.w / (x1 - x0)
    const left = x0 - sr.x / k
    const right = x0 + (W - sr.x) / k
    const top = y1 + sr.y / k
    const bottom = y1 - (H - sr.y) / k
    const [cx, cy, hw, hh] = [(left + right) / 2, (top + bottom) / 2, (right - left) / 2, (top - bottom) / 2]
    const P = this.pivot
    const [rx, rz] = [Math.cos(th), -Math.sin(th)]
    const off = P.x - cx
    const T = new THREE.Vector3(P.x - off * rx, cy, P.z - off * rz)
    cam.left = crop ? -hw + crop[0] / k : -hw
    cam.right = crop ? -hw + crop[2] / k : hw
    cam.top = crop ? hh - crop[1] / k : hh
    cam.bottom = crop ? hh - crop[3] / k : -hh
    cam.position.set(T.x + 10 * Math.sin(th), T.y, T.z + 10 * Math.cos(th))
    cam.up.set(0, 1, 0)
    cam.lookAt(T)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
  }

  /** The figure standing alone (the film's shot 2) traced to its outline, for the cut-out the mannequin dissolves from:
   *  the same mannequin in the same pose, drawn by the same camera at `sheet` (the stand's, close: Library.tsx), but
   *  flat and alone into a mask OUTLINE_SS times finer than the stage's px round the figure; its edge traced where the
   *  mask's coverage crosses half (trace.ts), so the line lies on the body's edge. An SVG path in stage px; null until
   *  the figure is built. */
  standOutline(sheet: { rect: Rect; region: Region }): string | null {
    if (!this.figure || !this.width || !this.height) return null
    const r = this.renderer
    const [W, H] = [this.width, this.height]
    // the part of the stage round the figure: it stands in the middle, under NEAR_FIGURE of the shorter side tall
    const tall = NEAR_FIGURE * Math.min(W, H)
    const crop: [number, number, number, number] = [
      Math.max(0, Math.floor(W / 2 - tall * 0.5)),
      Math.max(0, Math.floor(H / 2 - tall * 0.62)),
      Math.min(W, Math.ceil(W / 2 + tall * 0.5)),
      Math.min(H, Math.ceil(H / 2 + tall * 0.62)),
    ]
    const S = OUTLINE_SS
    const w = (crop[2] - crop[0]) * S
    const h = (crop[3] - crop[1]) * S
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -20, 20)
    this.aim(cam, sheet, 0, crop)
    this.pose({ pose: { from: 'stand', to: 'stand', k: 0 }, figure: 1 })
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType })
    const flat = new THREE.MeshBasicMaterial({ color: 0xffffff })
    const sightsOn = this.sights?.group.visible ?? false
    if (this.sights) this.sights.group.visible = false
    this.figScene.overrideMaterial = flat
    const [clear, clearA] = [r.getClearColor(new THREE.Color()), r.getClearAlpha()]
    const buf = new Uint8Array(w * h * 4)
    try {
      r.setRenderTarget(rt)
      r.setScissorTest(false)
      r.setClearColor(0x000000, 0)
      r.clear(true, true, false)
      r.render(this.figScene, cam)
      r.readRenderTargetPixels(rt, 0, 0, w, h, buf)
    } finally {
      r.setRenderTarget(null)
      r.setClearColor(clear, clearA)
      this.figScene.overrideMaterial = null
      if (this.sights) this.sights.group.visible = sightsOn
      rt.dispose()
      flat.dispose()
      // drawn again as the film stands, next frame
      this.drawn = ''
    }
    // read two samples a side to a cell (its coverage, 5 levels), the cells half a stage px: the edge between them
    const c = coverage(buf, w, h, 2)
    return traceMask(c.v, c.w, c.h, { cell: 2 / S, ox: crop[0], oy: crop[1], smoothing: OUTLINE_RELAX })
  }

  /** the figure: seated on the stair from the start, then from drawing to drawing (decided 2026-12-04: until then it
   *  popped in after the answer and sat down from a plain seated pose into the stair's) */
  private pose(s: Pick<LibState, 'pose' | 'figure'>): void {
    const f = this.figure
    const a = this.poses[s.pose.from]
    const b = this.poses[s.pose.to]
    const k = smooth(s.pose.k)
    mixPose(a.q, b.q, k, f.pose)
    f.pos.lerpVectors(a.pos, b.pos, k)
    f.heading = lerp(a.heading, b.heading, k)
    f.appear = s.figure
    f.flat = 0
    f.dirty = true
    this.crowd.sync()
  }

  dispose(): void {
    this.fade?.dispose()
    this.sights?.dispose()
    this.lib?.dispose()
    this.atlas.dispose()
    this.dropNear()
    this.nearNone.dispose()
    this.nearData = null
    this.crowd?.dispose()
    this.light?.dispose()
    this.figScene.environment?.dispose()
  }
}

import * as THREE from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { PALETTE } from '../palette'
import type { Joint, Rig } from '../three/rig'

/** The Pose window's skeleton: the rig's own joints and the bones between them, drawn over the porcelain as if seen
 *  through it, as the story's x-ray shows a crowd's (three/skeleton.ts), and a dot on every joint the gumball can take,
 *  as v1 draws each joint that can be posed as a black ball on the white mannequin (web/src/mannequin/figure.ts
 *  POSING_JOINTS, ADR 0081). The page is black and white, so a side is told by its fill: the figure's left joints are
 *  filled ink dots, its right ones hollow ink rings, and the joints down its middle (the waist, where the pelvis and the
 *  spine both turn, the neck and the head) a ring round a dot; the trunk's bones are drawn heavier than the limbs'. The
 *  joint being posed has the stronger dot: larger, with a ring round it. Each dot sits in a thin paper halo, so it reads
 *  where it crosses a bone. Nothing here is guessed: every point is a joint of the rig the figure is posed by, or a
 *  fixed point on a part (the hand's and the foot's tips, the crown) a bone ends at.
 *
 *  The opening's loft draws the same skeleton over its flat cutouts (opening/house.ts): built `over` everything drawn
 *  before it, its `group` added to the figure's, sized to the drawing's scale (`size`), faded (`setOpacity`) and cut off
 *  below a line as the poché fills up (`clip`). The Pose window keeps the defaults. */

export type DotKind = 'filled' | 'hollow' | 'centre'

/** The joints with a dot, in the order drawn: down the middle, then each side's arm and leg. The pelvis turns about the
 *  same point as the spine (the waist), so one dot marks both. */
export const DOT_JOINTS: Joint[] = [
  'spine',
  'neck',
  'head',
  ...(['L', 'R'] as const).flatMap((s) => (['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'] as const).map((j) => `${j}${s}` as Joint)),
]

/** A joint's dot: the figure's left filled, its right hollow, its middle a ring round a dot. */
export function dotKind(j: Joint): DotKind {
  if (j.endsWith('L')) return 'filled'
  if (j.endsWith('R')) return 'hollow'
  return 'centre'
}

/** The dot a joint's gumball lights: its own, or for the pelvis the waist's it shares with the spine. */
export const dotOf = (j: Joint): Joint | null => (j === 'pelvis' ? 'spine' : DOT_JOINTS.includes(j) ? j : null)

/** Points a bone ends at that are not joints: fixed points on a part, in its joint's frame (canonical m, scaled with
 *  the part): the hand's tip, the foot's toe at its sole, the head's crown. */
type End = Joint | 'handL' | 'handR' | 'toeL' | 'toeR' | 'crown'

/** The bones: the trunk's (the spine, the neck and head, the hips and the shoulders from it), then the limbs'. */
export const BONES: { from: End; to: End; trunk: boolean }[] = [
  { from: 'spine', to: 'neck', trunk: true },
  { from: 'neck', to: 'head', trunk: true },
  { from: 'head', to: 'crown', trunk: true },
  { from: 'spine', to: 'hipL', trunk: true },
  { from: 'spine', to: 'hipR', trunk: true },
  { from: 'neck', to: 'shoulderL', trunk: true },
  { from: 'neck', to: 'shoulderR', trunk: true },
  ...(['L', 'R'] as const).flatMap((s) => [
    { from: `shoulder${s}` as End, to: `elbow${s}` as End, trunk: false },
    { from: `elbow${s}` as End, to: `wrist${s}` as End, trunk: false },
    { from: `wrist${s}` as End, to: `hand${s}` as End, trunk: false },
    { from: `hip${s}` as End, to: `knee${s}` as End, trunk: false },
    { from: `knee${s}` as End, to: `ankle${s}` as End, trunk: false },
    { from: `ankle${s}` as End, to: `toe${s}` as End, trunk: false },
  ]),
]

/** CSS px: a dot's diameter, the joint being posed's, and the bones' widths */
const DOT = 9
const DOT_ON = 15
const TRUNK_W = 2.2
const LIMB_W = 1.4
/** how strong the bones are over the glaze */
const TRUNK_A = 0.85
const LIMB_A = 0.62
/** the share of a dot's sprite its ink takes; the rest is its paper halo */
const INK_R = 0.8

const KIND_ID: Record<DotKind, number> = { filled: 0, hollow: 1, centre: 2 }

/** CSS px: the sizes a skeleton is drawn at (the Pose window's by default) */
export interface JointSizes {
  dot: number
  trunk: number
  limb: number
}

export interface JointsOptions {
  /** drawn over everything drawn before it, after it in the order (the loft's cutouts), instead of depth-tested */
  over?: boolean
  /** the halo's colour round each dot: the paper by default, or what the skeleton is laid on */
  halo?: string
}

export class JointsOverlay {
  /** drawn after the figure, depth-tested only against the blocks (scene.ts) */
  readonly scene = new THREE.Scene()
  /** the bones and dots, in `scene`; another scene can take it instead (the loft's figures) */
  readonly group = new THREE.Group()
  private readonly dotPos: THREE.BufferAttribute
  private readonly dotOn: THREE.BufferAttribute
  private readonly dotMat: THREE.ShaderMaterial
  private readonly lines: { seg: LineSegments2; buf: THREE.InstancedInterleavedBuffer; arr: Float32Array; bones: typeof BONES; mat: LineMaterial }[] = []
  private readonly local: Record<string, { joint: Joint; at: THREE.Vector3 }>
  private readonly v = new THREE.Vector3()

  constructor(rig: Rig, { over = false, halo = PALETTE.paper }: JointsOptions = {}) {
    const s = rig.s
    this.scene.add(this.group)
    this.local = {
      handL: { joint: 'wristL', at: new THREE.Vector3(0, -rig.tip * 0.85, 0.008 * s) },
      handR: { joint: 'wristR', at: new THREE.Vector3(0, -rig.tip * 0.85, 0.008 * s) },
      toeL: { joint: 'ankleL', at: new THREE.Vector3(0, rig.sole.y + 0.022 * s, rig.sole.toe) },
      toeR: { joint: 'ankleR', at: new THREE.Vector3(0, rig.sole.y + 0.022 * s, rig.sole.toe) },
      crown: { joint: 'head', at: rig.crown.clone() },
    }

    // the bones: the trunk's heavier than the limbs'
    for (const trunk of [true, false]) {
      const bones = BONES.filter((b) => b.trunk === trunk)
      const geom = new LineSegmentsGeometry()
      const arr = new Float32Array(bones.length * 6)
      geom.setPositions(arr)
      const buf = (geom.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute).data as THREE.InstancedInterleavedBuffer
      buf.setUsage(THREE.DynamicDrawUsage)
      const mat = new LineMaterial({
        color: PALETTE.ink,
        linewidth: trunk ? TRUNK_W : LIMB_W,
        worldUnits: false,
        transparent: true,
        opacity: trunk ? TRUNK_A : LIMB_A,
        depthWrite: false,
        depthTest: !over,
        // laid over a mirrored drawing (the loft's section) the bones' quads wind the other way: drawn from both sides
        side: over ? THREE.DoubleSide : THREE.FrontSide,
      })
      mat.toneMapped = false
      const seg = new LineSegments2(geom, mat)
      seg.frustumCulled = false
      seg.renderOrder = (over ? 20 : 0) + (trunk ? 1 : 0)
      this.group.add(seg)
      this.lines.push({ seg, buf, arr, bones, mat })
    }

    // the dots
    const n = DOT_JOINTS.length
    const g = new THREE.BufferGeometry()
    this.dotPos = new THREE.BufferAttribute(new Float32Array(n * 3), 3)
    this.dotPos.setUsage(THREE.DynamicDrawUsage)
    this.dotOn = new THREE.BufferAttribute(new Float32Array(n), 1)
    this.dotOn.setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.dotPos)
    g.setAttribute('on', this.dotOn)
    g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(DOT_JOINTS.map((j) => KIND_ID[dotKind(j)])), 1))
    this.dotMat = new THREE.ShaderMaterial({
      uniforms: {
        uPx: { value: 1 },
        uDot: { value: DOT },
        uDotOn: { value: DOT_ON },
        uOpacity: { value: 1 },
        uInk: { value: new THREE.Color(PALETTE.ink) },
        uPaper: { value: new THREE.Color(halo) },
      },
      vertexShader: /* glsl */ `
        #include <clipping_planes_pars_vertex>
        attribute float kind;
        attribute float on;
        uniform float uPx;
        uniform float uDot;
        uniform float uDotOn;
        varying float vKind;
        varying float vOn;
        void main() {
          vKind = kind;
          vOn = on;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          #include <clipping_planes_vertex>
          gl_Position = projectionMatrix * mvPosition;
          // the sprite: the dot and its halo, larger for the joint being posed
          gl_PointSize = mix(uDot, uDotOn, on) / ${INK_R.toFixed(2)} * uPx;
        }`,
      fragmentShader: /* glsl */ `
        #include <clipping_planes_pars_fragment>
        uniform vec3 uInk;
        uniform vec3 uPaper;
        uniform float uOpacity;
        varying float vKind;
        varying float vOn;
        void main() {
          #include <clipping_planes_fragment>
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float d = length(c);
          float aa = fwidth(d);
          if (d > 1.0 + aa) discard;
          float r = ${INK_R.toFixed(2)};
          // 0 paper, 1 ink, inside the dot's own radius
          float body = 1.0 - smoothstep(r - aa, r + aa, d);
          float rim = mix(0.3, 0.24, vOn) * r;
          float ring = body * smoothstep(r - rim - aa, r - rim + aa, d);
          float dot = 1.0 - smoothstep(0.34 * r - aa, 0.34 * r + aa, d);
          float ink = vKind < 0.5 ? body : vKind < 1.5 ? ring : max(ring, dot);
          // the joint being posed: a thin ring round its dot, in its halo
          float outer = vOn * smoothstep(0.9 - aa, 0.9 + aa, d) * (1.0 - smoothstep(1.0 - aa, 1.0, d));
          ink = max(ink, outer);
          float alpha = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
          gl_FragColor = vec4(mix(uPaper, uInk, ink), alpha * uOpacity);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      depthTest: !over,
      toneMapped: false,
      clipping: true,
    })
    const pts = new THREE.Points(g, this.dotMat)
    pts.frustumCulled = false
    pts.renderOrder = over ? 22 : 2
    pts.onBeforeRender = (renderer) => {
      this.dotMat.uniforms.uPx.value = renderer.getPixelRatio()
    }
    this.group.add(pts)
  }

  /** Draw it at these sizes, CSS px (the joint being posed's dot keeps its share of the others'). */
  size({ dot, trunk, limb }: JointSizes): void {
    this.dotMat.uniforms.uDot.value = dot
    this.dotMat.uniforms.uDotOn.value = (dot * DOT_ON) / DOT
    for (const l of this.lines) l.mat.linewidth = l.bones[0].trunk ? trunk : limb
  }

  /** Fade it: 0 gone .. 1 as drawn. */
  setOpacity(k: number): void {
    this.dotMat.uniforms.uOpacity.value = k
    for (const l of this.lines) l.mat.opacity = k * (l.bones[0].trunk ? TRUNK_A : LIMB_A)
  }

  /** Cut it off on the far side of these planes (world space; the renderer's local clipping on), or not at all. */
  clip(planes: THREE.Plane[] | null): void {
    for (const m of [this.dotMat, ...this.lines.map((l) => l.mat)]) m.clippingPlanes = planes
  }

  private at(e: End, rig: Rig, out: THREE.Vector3): THREE.Vector3 {
    const l = this.local[e]
    if (l) return out.copy(l.at).applyMatrix4(rig.j[l.joint].matrixWorld)
    return rig.j[e as Joint].getWorldPosition(out)
  }

  /** Draw the rig as it is posed (matrices current); `on` gives each joint how strongly it is the one being posed. */
  update(rig: Rig, on: (j: Joint) => number): void {
    for (const l of this.lines) {
      l.bones.forEach((b, i) => {
        this.at(b.from, rig, this.v).toArray(l.arr, i * 6)
        this.at(b.to, rig, this.v).toArray(l.arr, i * 6 + 3)
      })
      l.buf.needsUpdate = true
    }
    DOT_JOINTS.forEach((j, i) => {
      rig.j[j].getWorldPosition(this.v).toArray(this.dotPos.array as Float32Array, i * 3)
      ;(this.dotOn.array as Float32Array)[i] = Math.max(0, Math.min(1, on(j)))
    })
    this.dotPos.needsUpdate = true
    this.dotOn.needsUpdate = true
  }

  dispose(): void {
    for (const l of this.lines) {
      l.seg.geometry.dispose()
      l.mat.dispose()
    }
    this.group.traverse((o) => {
      if (o instanceof THREE.Points) o.geometry.dispose()
    })
    this.dotMat.dispose()
  }
}

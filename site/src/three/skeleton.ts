import * as THREE from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { BONES, KEYPOINTS, KP, KP_COLOR, KP_COUNT, keypointTone, writeKeypoints, type KpTone } from './keypoints'
import type { Rig } from './rig'

/** A crowd's skeletons, drawn as a pose overlay is: each keypoint a dot with a light ring, each bone a line of
 *  constant pixel width, coloured by side (keypoints.ts). All figures in two draw calls: one LineSegments2 for the
 *  bones, one Points for the dots. Both are drawn with the opaque things and depth-tested, so walls hide them and a
 *  translucent body drawn after them (crowd.ts `setXray`) lies over them: the skeleton reads as inside the figure.
 *  Whole, they are opaque; faded (`setStrength`), they are blended over what is behind them. */

// where a hidden figure's points go: far above the camera's reach, and every bone of zero length
const FAR = 1e5
const RING = new THREE.Color('#fbfaf6')

/** the x-ray at and below which the skeleton is gone (`skeletonStrength`) */
const SHOW_FROM = 0.25

/** How strongly a crowd's skeletons show at x-ray `k` (crowd.ts `setXray`: 0 porcelain .. 1 glazed): none up to
 *  SHOW_FROM, then rising smoothly to whole at 1. The fading body covers most of a skeleton, but not all of it: the
 *  torso's sides (shoulder to hip) run outside the lay figure's narrow waist, where no body lies over them, so shown
 *  whole until the body was solid they stayed after every other bone had gone under it (and came first the other
 *  way). So the skeleton fades itself, every bone alike, gone while the body is still mostly glazed. */
export function skeletonStrength(k: number): number {
  const t = Math.max(0, Math.min(1, (k - SHOW_FROM) / (1 - SHOW_FROM)))
  return t * t * (3 - 2 * t)
}

/** Blend a skeleton material over what is behind it by its alpha (the canvas's alpha as a transparent body's is), as
 *  an opaque one at alpha 1, while it is still drawn with the opaque things, before the bodies. */
function fadeable<M extends THREE.Material>(m: M): M {
  m.blending = THREE.CustomBlending
  m.blendEquation = THREE.AddEquation
  m.blendSrc = THREE.SrcAlphaFactor
  m.blendDst = THREE.OneMinusSrcAlphaFactor
  m.blendEquationAlpha = THREE.AddEquation
  m.blendSrcAlpha = THREE.OneFactor
  m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor
  return m
}

export class Skeleton {
  readonly group = new THREE.Group()
  private readonly kp: Float32Array
  private readonly segs: Float32Array
  private readonly segBuf: THREE.InstancedInterleavedBuffer
  private readonly ptsPos: THREE.BufferAttribute
  private readonly lineMat: LineMaterial
  private readonly dotMat: THREE.ShaderMaterial
  private readonly pts: THREE.Points
  private readonly lines: LineSegments2
  private readonly bones: Int32Array

  /** `width`: the bones' width, CSS px; `dot`: the dots' diameter, m, kept between `dotPx` CSS px; `palette`: the
   *  colours by side (the keypoint palette, keypoints.ts `KP_COLOR`, unless given) */
  constructor(
    capacity: number,
    { width = 2, dot = 0.05, dotPx = [3, 8] as [number, number], palette = KP_COLOR as Record<KpTone, string> } = {},
  ) {
    this.kp = new Float32Array(capacity * KP_COUNT * 3)
    for (let i = 1; i < this.kp.length; i += 3) this.kp[i] = FAR
    this.bones = new Int32Array(BONES.flatMap(([a, b]) => [KP[a], KP[b]]))

    // bones
    const geom = new LineSegmentsGeometry()
    this.segs = new Float32Array(capacity * BONES.length * 6)
    for (let i = 1; i < this.segs.length; i += 3) this.segs[i] = FAR
    geom.setPositions(this.segs)
    const cols = new Float32Array(this.segs.length)
    const c = new THREE.Color()
    for (let f = 0; f < capacity; f++) {
      BONES.forEach(([, , tone], b) => {
        c.set(palette[tone])
        const o = (f * BONES.length + b) * 6
        c.toArray(cols, o)
        c.toArray(cols, o + 3)
      })
    }
    geom.setColors(cols)
    this.segBuf = (geom.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute).data as THREE.InstancedInterleavedBuffer
    this.segBuf.setUsage(THREE.DynamicDrawUsage)
    this.lineMat = fadeable(new LineMaterial({ linewidth: width, vertexColors: true, worldUnits: false }))
    this.lineMat.toneMapped = false
    this.lines = new LineSegments2(geom, this.lineMat)
    this.lines.frustumCulled = false
    this.lines.renderOrder = 1

    // dots
    const pg = new THREE.BufferGeometry()
    this.ptsPos = new THREE.BufferAttribute(this.kp, 3)
    this.ptsPos.setUsage(THREE.DynamicDrawUsage)
    pg.setAttribute('position', this.ptsPos)
    const pc = new Float32Array(this.kp.length)
    for (let f = 0; f < capacity; f++) {
      KEYPOINTS.forEach((k, i) => c.set(palette[keypointTone(k)]).toArray(pc, (f * KP_COUNT + i) * 3))
    }
    pg.setAttribute('kpColor', new THREE.BufferAttribute(pc, 3))
    this.dotMat = new THREE.ShaderMaterial({
      uniforms: {
        uDot: { value: dot },
        uViewH: { value: 1000 },
        uMin: { value: dotPx[0] },
        uMax: { value: dotPx[1] },
        uRing: { value: RING.clone() },
        uAlpha: { value: 1 },
      },
      // a dot of `dot` m at its depth, in device pixels, kept between uMin and uMax
      vertexShader: /* glsl */ `
        attribute vec3 kpColor;
        uniform float uDot;
        uniform float uViewH;
        uniform float uMin;
        uniform float uMax;
        varying vec3 vColor;
        void main() {
          vColor = kpColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          // perspective: the size falls off with depth; orthographic (projectionMatrix[2][3] == 0): it does not
          float depth = mix(1.0, max(1e-3, -mv.z), -projectionMatrix[2][3]);
          gl_PointSize = clamp(uDot * projectionMatrix[1][1] * 0.5 * uViewH / depth, uMin, uMax);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uRing;
        uniform float uAlpha;
        varying vec3 vColor;
        void main() {
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float d = length(c);
          if (d > 1.0) discard;
          float aa = fwidth(d);
          gl_FragColor = vec4(mix(vColor, uRing, smoothstep(0.6 - aa, 0.6 + aa, d)), uAlpha);
          #include <colorspace_fragment>
        }`,
      toneMapped: false,
    })
    fadeable(this.dotMat)
    this.pts = new THREE.Points(pg, this.dotMat)
    this.pts.frustumCulled = false
    this.pts.renderOrder = 2
    // gl_PointSize is in device pixels
    const vp = new THREE.Vector4()
    this.pts.onBeforeRender = (renderer) => {
      const dpr = renderer.getPixelRatio()
      const u = this.dotMat.uniforms
      u.uViewH.value = renderer.getViewport(vp).w * dpr
      u.uMin.value = dotPx[0] * dpr
      u.uMax.value = dotPx[1] * dpr
    }
    this.group.add(this.lines, this.pts)
    this.group.visible = false
  }

  /** Write figure `i`'s skeleton from its rig (matrices current), or put it away. */
  write(i: number, rig: Rig, hidden: boolean): void {
    const o = i * KP_COUNT * 3
    if (hidden) {
      for (let k = 0; k < KP_COUNT; k++) {
        this.kp[o + k * 3] = 0
        this.kp[o + k * 3 + 1] = FAR
        this.kp[o + k * 3 + 2] = 0
      }
    } else {
      writeKeypoints(rig, this.kp, o)
    }
    const nb = BONES.length
    for (let b = 0; b < nb; b++) {
      const a = o + this.bones[b * 2] * 3
      const z = o + this.bones[b * 2 + 1] * 3
      const s = (i * nb + b) * 6
      this.segs[s] = this.kp[a]
      this.segs[s + 1] = this.kp[a + 1]
      this.segs[s + 2] = this.kp[a + 2]
      this.segs[s + 3] = this.kp[z]
      this.segs[s + 4] = this.kp[z + 1]
      this.segs[s + 5] = this.kp[z + 2]
    }
  }

  /** How strongly the skeletons show, 0 gone .. 1 whole (`skeletonStrength`). Every bone and dot fades alike. Faded,
   *  they write no depth, so a body drawn after them still lies over the bones inside it and none punches a hole
   *  through a body behind it; whole, they draw as they always have. */
  setStrength(s: number): void {
    s = Math.max(0, Math.min(1, s))
    this.lineMat.opacity = s
    this.dotMat.uniforms.uAlpha.value = s
    this.lineMat.depthWrite = this.dotMat.depthWrite = s >= 1
    this.group.visible = s > 0
  }

  /** Upload what `write` changed. */
  flush(): void {
    this.segBuf.needsUpdate = true
    this.ptsPos.needsUpdate = true
  }

  dispose(): void {
    this.lines.geometry.dispose()
    this.lineMat.dispose()
    this.pts.geometry.dispose()
    this.dotMat.dispose()
  }
}

import * as THREE from 'three'

/** Sightlines: what a figure takes in, drawn as thick lines that shoot from its face to each thing it registers (a door,
 *  a seat, a wall, another figure's face), each ending in a small marker: a "3D isovist" of a few rays rather than the
 *  floor it sees filled in (the spotlight-like cone the Perceive window drew until 2026-12-08, the author's ask). One
 *  shared implementation for every place the site draws what a figure takes in: the Perceive window (perceive/scene.ts)
 *  and the Library film's nurse (sections/ReelClinic.tsx). (The story stage's own cone, story/stage.ts `fovGroup`, is
 *  drawn only in its Perceive and Revise chapters, which the page does not play.)
 *
 *  To use it: one `sightShared(ink, paper)` for the canvas (set its `uRes` to the canvas's CSS px and `uDpr` to its
 *  pixel ratio on every resize), then a `new SightSet(sights, shared)` per figure, `scene.add(set.group)`; each frame
 *  `set.set(t, opacity)`, `t` the s since its lines started drawing on (0 draws them again), `opacity` 0..1; `width`
 *  sets the lines' px; `ends` are where they land (world), for tags; `dispose()` when done.
 *
 *  Each figure's lines are one `SightSet`: a mesh of screen-space quads (a fixed width in px, whatever the zoom, as v1
 *  draws its strokes) and one of point sprites for the markers and the eye they leave from, in a few draw calls, no
 *  textures and no post-processing. A set is drawn on from the face, line by line (`STAGGER` apart, each `DRAW_S`
 *  long, eased out), the marker popping in as its line lands; once drawn a faint pulse runs out along each line now and
 *  then. Its strength (`opacity`) lets the figure chosen stand out and the others recede. Plan metres in (x, y, z up),
 *  as the plan model and v1's viewers give them; the world is three's (x, z up, -y). */

/** px: a line's width on the screen, and a marker's and the eye's size */
export const SIGHT_W = 3.2
export const SIGHT_DOT = 13
export const SIGHT_EYE = 9
/** s: one line drawing on, and the wait before the next starts */
export const DRAW_S = 0.55
export const STAGGER = 0.16
/** m: how far short of what it runs to a line stops, so its marker sits in front of the surface it lands on, and how
 *  far out of the face it starts */
export const SIGHT_INSET = 0.08
export const SIGHT_OUT = 0.06

export type P3 = readonly [number, number, number]

/** One sightline: from the eyes to what it lands on (plan m, z up) */
export interface Sight {
  from: P3
  to: P3
}

/** s: when line `k` of a set is fully drawn, and when the whole set is */
export const drawnAt = (k: number) => k * STAGGER + DRAW_S
export const setDrawnAt = (n: number) => (n > 0 ? drawnAt(n - 1) : 0)

/** 0..1: how far line `k` has drawn `t` s after its set started (eased out); the shader's `drawn` */
export function drawn(k: number, t: number): number {
  const p = Math.max(0, Math.min(1, (t - k * STAGGER) / DRAW_S))
  return 1 - (1 - p) ** 3
}

const world = (p: P3) => new THREE.Vector3(p[0], p[2], -p[1])

/** a line's ends in the world, drawn: out of the face by SIGHT_OUT, short of its target by SIGHT_INSET */
export function sightEnds(s: Sight): [THREE.Vector3, THREE.Vector3] {
  const a = world(s.from)
  const b = world(s.to)
  const d = b.clone().sub(a)
  const L = d.length()
  if (L < 1e-6) return [a, b]
  d.divideScalar(L)
  const out = Math.min(SIGHT_OUT, L * 0.2)
  const inset = Math.min(SIGHT_INSET, L * 0.2)
  return [a.addScaledVector(d, out), b.addScaledVector(d, -inset)]
}

const EASE = /* glsl */ `
  uniform float uT;
  uniform float uStagger;
  uniform float uDur;
  float drawnOf(float k) {
    float p = clamp((uT - k * uStagger) / uDur, 0.0, 1.0);
    float q = 1.0 - p;
    return 1.0 - q * q * q;
  }`

/** The uniforms every set shares: the canvas's size in CSS px, its pixel ratio, and the ink */
export interface SightShared {
  uRes: { value: THREE.Vector2 }
  uDpr: { value: number }
  uColor: { value: THREE.Color }
  uHalo: { value: THREE.Color }
}

export function sightShared(color: THREE.Color, halo: THREE.Color): SightShared {
  return { uRes: { value: new THREE.Vector2(1, 1) }, uDpr: { value: 1 }, uColor: { value: color }, uHalo: { value: halo } }
}

/** One figure's sightlines, drawn on and faded as a whole */
export class SightSet {
  readonly group = new THREE.Group()
  readonly count: number
  /** where each line lands, drawn (world): for a tag over its marker */
  readonly ends: THREE.Vector3[]
  private readonly u: { uT: { value: number }; uOpacity: { value: number }; uWidth: { value: number } }
  private readonly geoms: THREE.BufferGeometry[] = []
  private readonly mats: THREE.Material[] = []

  constructor(
    sights: readonly Sight[],
    shared: SightShared,
    { width = SIGHT_W, dot = SIGHT_DOT, eye = SIGHT_EYE, order = 20 }: { width?: number; dot?: number; eye?: number; order?: number } = {},
  ) {
    this.count = sights.length
    this.u = { uT: { value: 0 }, uOpacity: { value: 0 }, uWidth: { value: width } }
    const uniforms = { ...shared, ...this.u, uStagger: { value: STAGGER }, uDur: { value: DRAW_S } } as unknown as Record<
      string,
      THREE.IUniform
    >
    const ends = sights.map(sightEnds)
    this.ends = ends.map(([, b]) => b)

    // the lines: a quad each, its far end carried out from the face as it draws
    const A: number[] = []
    const B: number[] = []
    const end: number[] = []
    const side: number[] = []
    const kk: number[] = []
    const idx: number[] = []
    ends.forEach(([a, b], k) => {
      const o = end.length
      for (const [e, s] of [
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
      ]) {
        A.push(a.x, a.y, a.z)
        B.push(b.x, b.y, b.z)
        end.push(e)
        side.push(s)
        kk.push(k)
      }
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2)
    })
    const lg = new THREE.BufferGeometry()
    // (position: the start, so three's bounds and culling see the lines; the shader reads aA, aB)
    lg.setAttribute('position', new THREE.Float32BufferAttribute(A, 3))
    lg.setAttribute('aA', new THREE.Float32BufferAttribute(A, 3))
    lg.setAttribute('aB', new THREE.Float32BufferAttribute(B, 3))
    lg.setAttribute('aEnd', new THREE.Float32BufferAttribute(end, 1))
    lg.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1))
    lg.setAttribute('aK', new THREE.Float32BufferAttribute(kk, 1))
    lg.setIndex(idx)
    const lm = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        attribute vec3 aA;
        attribute vec3 aB;
        attribute float aEnd;
        attribute float aSide;
        attribute float aK;
        uniform vec2 uRes;
        uniform float uWidth;
        ${EASE}
        varying float vAlong;
        varying float vK;
        void main() {
          float p = drawnOf(aK);
          vec3 P = mix(aA, aB, aEnd * p);
          vec4 a = projectionMatrix * viewMatrix * vec4(aA, 1.0);
          vec4 b = projectionMatrix * viewMatrix * vec4(aB, 1.0);
          vec2 d = (b.xy / b.w - a.xy / a.w) * uRes;
          d = length(d) > 1e-5 ? normalize(d) : vec2(1.0, 0.0);
          vec4 c = projectionMatrix * viewMatrix * vec4(P, 1.0);
          c.xy += vec2(-d.y, d.x) * aSide * uWidth * 0.5 / (uRes * 0.5) * c.w;
          gl_Position = c;
          vAlong = aEnd * p;
          vK = aK;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        ${EASE}
        varying float vAlong;
        varying float vK;
        void main() {
          // a little fainter at the face, full where it lands; once drawn, a pulse runs out along it now and then
          float a = uOpacity * mix(0.5, 1.0, smoothstep(0.0, 0.7, vAlong));
          float done = step(1.0, drawnOf(vK));
          float run = fract((uT - vK * 0.37) / 2.6) * 1.6 - 0.3;
          float pulse = done * exp(-pow((vAlong - run) * 7.0, 2.0)) * 0.45;
          float alpha = min(1.0, a * (1.0 + pulse));
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(mix(uColor, vec3(1.0), pulse * 0.35), alpha);
          #include <colorspace_fragment>
        }`,
    })
    const lines = new THREE.Mesh(lg, lm)
    lines.renderOrder = order
    lines.frustumCulled = false
    this.group.add(lines)
    this.geoms.push(lg)
    this.mats.push(lm)

    // the markers where they land, and the eye they leave from (k -1: there from the start)
    const P: number[] = []
    const pk: number[] = []
    const size: number[] = []
    ends.forEach(([, b], k) => {
      P.push(b.x, b.y, b.z)
      pk.push(k)
      size.push(dot)
    })
    if (ends.length) {
      // the eye: where the lines leave the face, a little out of it the way they go on the whole (inside the head the
      // head would hide it)
      const e = world(sights[0].from)
      const mean = new THREE.Vector3()
      for (const [a, b] of ends) mean.add(b.clone().sub(a).normalize())
      if (mean.lengthSq() > 1e-6) e.addScaledVector(mean.normalize(), SIGHT_OUT * 2)
      P.push(e.x, e.y, e.z)
      pk.push(-1)
      size.push(eye)
    }
    const pg = new THREE.BufferGeometry()
    pg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
    pg.setAttribute('aK', new THREE.Float32BufferAttribute(pk, 1))
    pg.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 1))
    const pm = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        attribute float aK;
        attribute float aSize;
        uniform float uDpr;
        ${EASE}
        varying float vIn;
        varying float vEye;
        varying float vK;
        void main() {
          float p = aK < 0.0 ? 1.0 : drawnOf(aK);
          // it pops in as its line lands: a touch over its size, then settling
          float land = smoothstep(0.82, 1.0, p);
          float settle = aK < 0.0 ? 1.0 : clamp((uT - aK * uStagger - uDur) / 0.25, 0.0, 1.0);
          vIn = land;
          vEye = aK < 0.0 ? 1.0 : 0.0;
          vK = aK;
          gl_PointSize = aSize * uDpr * land * mix(1.35, 1.0, settle);
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uHalo;
        uniform float uOpacity;
        uniform float uT;
        varying float vIn;
        varying float vEye;
        varying float vK;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          if (r > 1.0 || vIn < 0.01) discard;
          float aa = 0.08;
          // a marker: an ink dot in a paper halo inside a ring that breathes; the eye: an ink dot in a paper halo
          float dot = 1.0 - smoothstep(0.4 - aa, 0.4, r);
          float halo = 1.0 - smoothstep(0.6 - aa, 0.6, r);
          float breathe = 0.5 + 0.5 * sin(uT * 2.4 - vK * 1.3);
          float ring = (1.0 - vEye) * (smoothstep(0.74, 0.8, r) - smoothstep(0.92, 0.98, r)) * mix(0.45, 0.85, breathe);
          vec3 col = mix(uHalo, uColor, dot);
          float a = max(halo, ring) * uOpacity * vIn;
          if (a < 0.004) discard;
          gl_FragColor = vec4(mix(uColor, col, halo), a);
          #include <colorspace_fragment>
        }`,
    })
    const points = new THREE.Points(pg, pm)
    points.renderOrder = order + 1
    points.frustumCulled = false
    this.group.add(points)
    this.geoms.push(pg)
    this.mats.push(pm)
  }

  /** `t` s since the set started drawing (past `setDrawnAt(count)`: all drawn), at `opacity` (0 hides it) */
  set(t: number, opacity: number): void {
    this.u.uT.value = t
    this.u.uOpacity.value = opacity
    this.group.visible = opacity > 0.003
  }

  /** px: its lines' width */
  set width(px: number) {
    this.u.uWidth.value = px
  }

  dispose(): void {
    for (const g of this.geoms) g.dispose()
    for (const m of this.mats) m.dispose()
  }
}

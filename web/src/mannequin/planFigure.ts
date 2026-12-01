import * as THREE from 'three'
import type { UserTypeId } from '../userTypes'
import type { Mannequin, Posture } from '../vendor/mannequin/index.js'
import { arcticLights } from './arctic'
import { figureCache } from './figure'
import { eyesOf } from './head'
import { planCamera, planView } from './planView'

// Mannequins as plan figures (ADR 0053, 0054, 0055): a participant type's mannequin (figure.ts) in a seed's
// posture (or the default one), drawn from straight above by an orthographic camera onto a transparent
// square, as a plan figure is drawn: matte white, shaded by a light low from the front left, with an ink outline round the figure and finer lines where one
// part meets or passes over another. Everything is drawn on the GPU at SS times the image size and scaled
// down, so the lines are continuous and smooth;
// each part (a hand counts as one) gets an ID colour, and the lines are where the ID or the depth changes,
// never from shading. The silhouette is kept too, for the outline the plan draws behind it in screen
// pixels. The plan places the square centred on the seed, at true size, turned to the seed's facing. The
// camera (planView.ts) is the one the mannequin viewer shows above the figure (ADR 0084).

const PX = 1024 // image side, pixels
const SS = 2 // drawn at SS x PX, then scaled down: smooth lines
// the seed dots' outline colour (index.css .people .marker, #232323)
const INK = new THREE.Color(35 / 255, 35 / 255, 35 / 255)
const OUTLINE = 2.6 // px (in the image): the line round the figure and where a part passes over another
const SEAM = 1.3 // px: the line where two parts meet
const STEP = 0.025 // m: a depth change this large between neighbouring pixels is a part passing over another
const REACH = 4 // px (at SS): the furthest the line search looks; must cover OUTLINE * SS / 2 + 1
const FIGURES = 8 // mannequins (type and height) kept for the next draws

export interface PlanFigure {
  /** The mannequin from above, facing up the image (object URL of a PNG). */
  href: string
  /** Its silhouette in INK, outline included. */
  silhouette: string
  /** Half the square's side (m); the body centre is the square's centre. */
  half: number
}

/** A posed figure's eyes (for its field of view, ADR 0086) in the figure's own frame, from the body centre on the
 *  floor, +z the way it faces, +x its left, +y up (m): where they are, the line of sight and the head's top
 *  (unit vectors). */
export interface FigureEyes {
  at: [number, number, number]
  gaze: [number, number, number]
  up: [number, number, number]
}

/** Frees a figure's images. */
export function freePlanFigure(f: PlanFigure) {
  URL.revokeObjectURL(f.href)
  URL.revokeObjectURL(f.silhouette)
}

interface Painter {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  shade: THREE.WebGLRenderTarget
  ids: THREE.WebGLRenderTarget
  composite: THREE.ShaderMaterial
  quad: THREE.Scene
}
/** A painter per image side, each its own WebGL context kept for the page. */
const painters = new Map<number, Painter>()
/** The mannequins drawn or asked for their eyes, by type and height (the latest FIGURES kept). */
const figures = figureCache('arctic', FIGURES)

/** The eyes of the mannequin of `type`, `height` m tall, in `pose` (null: its default posture). Nothing
 *  is drawn: the figure is posed and its eyes read (head.ts). */
export function figureEyes(type: UserTypeId, height: number, pose: Posture | null): FigureEyes {
  const { fig, rest } = figures.get(type, height)
  fig.posture = pose ?? rest
  fig.updateMatrixWorld(true)
  const { at, gaze, up } = eyesOf(fig)
  return { at: at.toArray(), gaze: gaze.toArray(), up: up.toArray() }
}
let queue: Promise<unknown> = Promise.resolve()

/** The mannequin of `type`, `height` m tall, in `pose` (null: its default posture) as a plan figure, an image
 *  `px` pixels square. Draws run one at a time, on a WebGL context kept for the page. */
export function drawPlanFigure(
  type: UserTypeId,
  height: number,
  pose: Posture | null,
  px: number = PX,
): Promise<PlanFigure> {
  const next = queue.then(() => paint(type, height, pose, px))
  queue = next.catch(() => {})
  return next
}

/** Built ahead (the live demo's preload, ADR 0150), so the first plan figures drawn do not wait on it: the
 *  mannequin of `type`, `height` m tall (~0.1 s of the main thread), or with `px` also the painter for `px`
 *  images, its WebGL context made and its shaders compiled by drawing that figure once (~0.4 s). */
export async function preparePlanFigure(type: UserTypeId, height: number, px?: number) {
  if (px === undefined) figures.get(type, height)
  else if (!painters.has(px)) freePlanFigure(await drawPlanFigure(type, height, null, px))
}
export { PX as PLAN_FIGURE_PX }

function setUp(px: number): Painter {
  const S = px * SS
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(S, S, false)
  renderer.setClearColor(0x000000, 0)
  const scene = new THREE.Scene()
  // the key light low from the front left, so the rounded parts shade toward their edges from above
  arcticLights(renderer, scene, { key: new THREE.Vector3(-1.2, 2.2, 1.6), strength: 2.1, ambient: 0.5, shadow: false })
  const shade = new THREE.WebGLRenderTarget(S, S, { samples: 4, type: THREE.HalfFloatType })
  const ids = new THREE.WebGLRenderTarget(S, S, { depthTexture: new THREE.DepthTexture(S, S) })
  ids.texture.minFilter = ids.texture.magFilter = THREE.NearestFilter
  const composite = new THREE.ShaderMaterial({
    uniforms: {
      tShade: { value: shade.texture },
      tId: { value: ids.texture },
      tDepth: { value: ids.depthTexture },
      texel: { value: new THREE.Vector2(1 / S, 1 / S) },
      outline: { value: (OUTLINE * SS) / 2 },
      seam: { value: (SEAM * SS) / 2 },
      step: { value: 0 },
      ink: { value: INK },
      silhouette: { value: false },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tShade, tId, tDepth;
      uniform vec2 texel;
      uniform float outline, seam, step;
      uniform vec3 ink;
      uniform bool silhouette;
      varying vec2 vUv;
      void main() {
        vec4 id0 = texture2D(tId, vUv);
        float z0 = texture2D(tDepth, vUv).x;
        bool on = id0.a > 0.5;
        // distance (px) to the nearest pixel across the outline (off / on the figure, or a part over
        // another) and across a seam (another part, touching)
        float dOut = 99.0, dSeam = 99.0;
        for (int y = -${REACH}; y <= ${REACH}; y++)
          for (int x = -${REACH}; x <= ${REACH}; x++) {
            vec2 o = vec2(float(x), float(y));
            float r = length(o);
            if (r > float(${REACH})) continue;
            vec4 id = texture2D(tId, vUv + o * texel);
            bool there = id.a > 0.5;
            if (there != on) dOut = min(dOut, r);
            else if (on && distance(id.rgb, id0.rgb) > 0.001) {
              if (abs(texture2D(tDepth, vUv + o * texel).x - z0) > step) dOut = min(dOut, r);
              else dSeam = min(dSeam, r);
            }
          }
        // the boundary lies half a pixel short of the nearest pixel across it; one pixel of smoothing
        float line = max(1.0 - smoothstep(outline - 0.5, outline + 0.5, dOut - 0.5),
                         on ? 1.0 - smoothstep(seam - 0.5, seam + 0.5, dSeam - 0.5) : 0.0);
        if (silhouette) {
          float a = on ? 1.0 : line;
          gl_FragColor = vec4(ink * a, a);
          return;
        }
        gl_FragColor = vec4(texture2D(tShade, vUv).rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 rgb = on ? mix(gl_FragColor.rgb, ink, line) : ink;
        float a = on ? 1.0 : line;
        gl_FragColor = vec4(rgb * a, a); // the canvas takes premultiplied alpha
      }`,
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  })
  const quad = new THREE.Scene()
  quad.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), composite))
  return { renderer, scene, shade, ids, composite, quad }
}

/** An ID material per part: the parts under a wrist (fingers, nails) are the hand, one part; a mesh with
 *  a joint sphere merged in has two. */
function idMaterials(fig: Mannequin): Map<THREE.Mesh, THREE.Material | THREE.Material[]> {
  const out = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
  const hands = new Map<THREE.Object3D, THREE.ShaderMaterial>()
  let n = 0
  const make = () => {
    n++
    return new THREE.ShaderMaterial({
      uniforms: { id: { value: new THREE.Vector3((n & 255) / 255, ((n >> 8) & 255) / 255, 0.5) } },
      vertexShader: `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 id; void main() { gl_FragColor = vec4(id, 1.0); }`,
      side: THREE.DoubleSide,
    })
  }
  fig.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    let hand: THREE.Object3D | null = null
    for (let a: THREE.Object3D | null = o; a; a = a.parent)
      if (a === fig.l_wrist || a === fig.r_wrist) {
        hand = a
        break
      }
    if (hand) {
      if (!hands.has(hand)) hands.set(hand, make())
      out.set(o, Array.isArray(o.material) ? o.material.map(() => hands.get(hand)!) : hands.get(hand)!)
    } else out.set(o, Array.isArray(o.material) ? o.material.map(make) : make())
  })
  return out
}

/** The canvas's pixels scaled down to `px`, as a PNG object URL. */
async function snapshot(src: HTMLCanvasElement, px: number): Promise<string> {
  const c = document.createElement('canvas')
  c.width = c.height = px
  const g = c.getContext('2d')!
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  g.drawImage(src, 0, 0, px, px)
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
  if (!blob) throw new Error('plan figure: no image')
  return URL.createObjectURL(blob)
}

async function paint(type: UserTypeId, height: number, pose: Posture | null, px: number): Promise<PlanFigure> {
  let painter = painters.get(px)
  if (!painter) painters.set(px, (painter = setUp(px)))
  const { renderer, scene, shade, ids, composite, quad } = painter
  const { fig, rest } = figures.get(type, height)
  fig.posture = pose ?? rest
  fig.updateMatrixWorld(true)
  scene.add(fig)
  try {
    const view = planView(new THREE.Box3().setFromObject(fig))
    const { half } = view
    const camera = planCamera(view)

    renderer.setRenderTarget(shade)
    renderer.clear()
    renderer.render(scene, camera)

    // the parts' IDs and depths
    const own = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
    const swap = idMaterials(fig)
    for (const [m, mat] of swap) {
      own.set(m, m.material)
      m.material = mat
    }
    renderer.setRenderTarget(ids)
    renderer.clear()
    renderer.render(scene, camera)
    for (const [m, mat] of own) m.material = mat
    for (const mat of new Set([...swap.values()].flat())) mat.dispose()

    composite.uniforms.step.value = STEP / (camera.far - camera.near) // the depth texture is 0..1, near to far
    renderer.setRenderTarget(null)
    composite.uniforms.silhouette.value = false
    renderer.render(quad, camera)
    const href = await snapshot(renderer.domElement, px)
    composite.uniforms.silhouette.value = true
    renderer.render(quad, camera)
    const silhouette = await snapshot(renderer.domElement, px)
    return { href, silhouette, half }
  } finally {
    scene.remove(fig)
  }
}

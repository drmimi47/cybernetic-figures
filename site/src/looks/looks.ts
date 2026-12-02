import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { caneGeometry, wheelchairGeometry } from '../three/chair'
import { COLOR, materials as siteMaterials } from '../three/materials'
import type { Joint } from '../three/rig'
import { buildShapes, type PartName } from '../three/shapes'
import { BALLS, ball, chestMark, sculptedBody, shellBody, triangles, waistCore } from '../three/sculpt'

/** The five studies: each a set of part geometries, materials, a light and whether it takes ambient occlusion. Every
 *  study poses on the site's own rig (three/rig.ts) and poses (three/poses.ts); only the drawing changes. */

export type LookId = 'today' | 'porcelain' | 'shell' | 'ink' | 'contour'

export interface LookInfo {
  id: LookId
  name: string
  after: string
  line: string
  /** what changes: geometry, surface, light */
  changes: [string, string][]
  fits: string
}

export const LOOKS: LookInfo[] = [
  {
    id: 'today',
    name: 'Today',
    after: 'The site as it is',
    line: 'Capsules and lathes in a matte clay, under one key light. It holds up at plan scale; up close the limbs show their 28 sides and the parts sit on one another without settling.',
    changes: [
      ['Geometry', 'Lathed capsules, 20 to 48 sides; capsule hands and feet'],
      ['Surface', 'Matte clay, a little sheen and clearcoat'],
      ['Light', 'Environment at 0.42, a sky fill, one key, a rim'],
    ],
    fits: 'The baseline every study is measured against.',
  },
  {
    id: 'porcelain',
    name: 'Porcelain',
    after: 'After NVIDIA’s MotionBricks',
    line: 'Each part sculpted rather than turned: calves, quadriceps, pectorals, shoulder blades, a mitten hand with a thumb, a foot with a sole. A warm satin white under the room’s light, with ambient occlusion where the parts meet: smooth, pale and matte, as MotionBricks shows its bodies.',
    changes: [
      ['Geometry', 'Sculpted parts: radius by height and direction, 36 to 64 sides'],
      ['Surface', 'Satin glaze: clearcoat over a soft sheen'],
      ['Light', 'Environment-led, a key from high left, GTAO where parts meet'],
    ],
    fits: 'The story, the closing group, the manifesto: anywhere a figure is seen close. Next step: one skinned mesh on the same joints, to close the seams at waist, elbow and knee.',
  },
  {
    id: 'shell',
    name: 'Shell',
    after: 'After Unreal’s Manny and Quinn',
    line: 'The same anatomy as satin shells pulled back from the joints, with graphite balls at shoulder, elbow, wrist, hip, knee and ankle, a dark waist, dark hands and a glossy face plate. It reads as a rig: something to pose.',
    changes: [
      ['Geometry', 'Sculpted shells with gaps; 12 joint balls, a waist core'],
      ['Surface', 'Two tones: satin shell, graphite joints, a chevron in the accent'],
      ['Light', 'As Porcelain, ambient occlusion in every joint'],
    ],
    fits: 'The Pose plugin and anything about editing a figure: the joints are where you grab it.',
  },
  {
    id: 'ink',
    name: 'Ink',
    after: 'After the plan’s own line',
    line: 'Paper-white in two flat tones, every part outlined in ink at a constant 1.6 px however far it stands. The figure joins the drawing instead of standing on it.',
    changes: [
      ['Geometry', 'Sculpted body, each part drawn with a back-face outline'],
      ['Surface', 'Toon shading in two paper tones, ink visor'],
      ['Light', 'Flat: sky light and one key for the tone step'],
    ],
    fits: 'Plan views and exported drawings: it prints, and it never fights the poché.',
  },
  {
    id: 'contour',
    name: 'Contour',
    after: 'After the section cut and the survey',
    line: 'The body drawn by level lines every 30 mm, held level in the world as a plan is cut, with one line in the accent at the figure’s own eye height. It shows what the project measures: where a person’s eyes are.',
    changes: [
      ['Geometry', 'Sculpted body, outlined as Ink'],
      ['Surface', 'Matte paper; level lines and the eye line drawn in the shader'],
      ['Light', 'Flat, as Ink'],
    ],
    fits: 'The perceptant chapters: eye height is the number the site keeps returning to.',
  },
]

export interface Extra {
  geom: THREE.BufferGeometry
  joint: Joint
  /** scale like this part, or a ball of this radius (m, canonical adult) scaled by the body's girth */
  scale: PartName | number
  mat: THREE.Material
  outline?: boolean
}

/** Per-figure materials (the contour look's eye line is each figure's own). */
export interface MatSet {
  part: Partial<Record<PartName, THREE.Material>>
  extras: Extra[]
  glow: THREE.MeshBasicMaterial
  seat: THREE.Material
  chair: [THREE.Material, THREE.Material, THREE.Material]
  cane: [THREE.Material, THREE.Material]
  /** the eye line's height (m, world), and the level lines' spacing (m), for the contour look */
  eye?: { value: number }
  step?: { value: number }
}

export interface Kit {
  id: LookId
  geom: Record<PartName, THREE.BufferGeometry>
  chair: { metal: THREE.BufferGeometry; tyre: THREE.BufferGeometry; fabric: THREE.BufferGeometry }
  cane: { wood: THREE.BufferGeometry; tip: THREE.BufferGeometry }
  seat: THREE.BufferGeometry
  light: 'site' | 'soft' | 'flat'
  ao: boolean
  /** px: the ink outline's width, 0 none */
  outline: number
  outlineColor: THREE.Color
  shadow: { opacity: number; color: THREE.Color }
  mats(): MatSet
  /** triangles per figure: here, and at the detail a crowd of 250 would use */
  tris: { close: number; crowd: number }
}

const PAIRED: Record<PartName, number> = {
  pelvis: 1,
  chest: 1,
  neck: 1,
  head: 1,
  visor: 1,
  glow: 1,
  upperArm: 2,
  forearm: 2,
  hand: 2,
  thigh: 2,
  shin: 2,
  foot: 2,
}

const countParts = (geom: Partial<Record<PartName, THREE.BufferGeometry>>, extra: { g: THREE.BufferGeometry; times: number }[] = []) =>
  triangles([
    ...(Object.entries(geom) as [PartName, THREE.BufferGeometry][]).filter(([p]) => p !== 'glow').map(([p, g]) => ({ g, times: PAIRED[p] })),
    ...extra,
  ])

const glowMat = () =>
  new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
/** the drawn looks lay the accent over the visor (added to a chalk visor at night it would turn pink) */
const glowOver = () => new THREE.MeshBasicMaterial({ color: COLOR.accent, toneMapped: false, transparent: true, opacity: 0, depthWrite: false })

// ---- shared props ---------------------------------------------------------------------------------------------

let props: { chair: ReturnType<typeof wheelchairGeometry>; cane: ReturnType<typeof caneGeometry>; seat: THREE.BufferGeometry } | null = null
function sharedProps() {
  if (!props) {
    const seat = new RoundedBoxGeometry(0.44, 0.46, 0.42, 3, 0.03)
    seat.translate(0, 0.23, -0.02)
    props = { chair: wheelchairGeometry(), cane: caneGeometry(), seat }
  }
  return props
}

// ---- the ink outline ------------------------------------------------------------------------------------------

/** A back-face hull pushed out along its normals by a constant width on screen: the silhouette of each part in ink.
 *  `uRes` is the view's size in device pixels, set before each view renders. */
export function outlineMaterial(color: THREE.Color, widthPx: number) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: color.clone() }, uWidth: { value: widthPx }, uRes: OUTLINE_RES },
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      uniform float uWidth;
      uniform vec2 uRes;
      void main() {
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vec2 dir = (projectionMatrix * vec4(n, 0.0)).xy;
        float len = length(dir);
        if (len > 1e-5) clip.xy += (dir / len) * uWidth * 2.0 / uRes * clip.w;
        gl_Position = clip;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      void main() { gl_FragColor = vec4(uColor, 1.0); }`,
  })
}
/** every outline's resolution (CSS px, so the width is in CSS px), shared: each view sets it before it renders */
export const OUTLINE_RES = { value: new THREE.Vector2(1000, 1000) }

// ---- the contour surface --------------------------------------------------------------------------------------

/** A matte surface drawn with level lines every `step` m (world height) and an accent line at `eye`. */
function contourMaterial(fill: THREE.Color, line: THREE.Color, lineAlpha: number, eye: { value: number }, step: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ color: fill, roughness: 1, metalness: 0 })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLine = { value: line }
    sh.uniforms.uLineA = { value: lineAlpha }
    sh.uniforms.uStep = step
    sh.uniforms.uEye = eye
    sh.uniforms.uAccent = { value: COLOR.accent }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vWorld;\nuniform vec3 uLine;\nuniform float uLineA;\nuniform float uStep;\nuniform float uEye;\nuniform vec3 uAccent;',
      )
      .replace(
        '#include <dithering_fragment>',
        /* glsl */ `#include <dithering_fragment>
        float yy = vWorld.y / uStep;
        float fw = max(fwidth(yy), 1e-4);
        float d = abs(fract(yy + 0.5) - 0.5);
        float ln = 1.0 - smoothstep(fw * 0.35, fw * 1.25, d);
        // fade the lines where they crowd (a surface seen edge-on from above)
        ln *= 1.0 - smoothstep(0.22, 0.45, fw);
        float fe = max(fwidth(vWorld.y), 1e-5);
        float eyeLn = 1.0 - smoothstep(fe * 0.9, fe * 2.1, abs(vWorld.y - uEye));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uLine, ln * uLineA);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uAccent, eyeLn);`,
      )
  }
  m.customProgramCacheKey = () => 'contour'
  return m
}

// ---- the kits -------------------------------------------------------------------------------------------------

const cache = new Map<string, Kit>()

/** the detail a crowd of figures would be built at (the Plan view shows it) */
export const CROWD_DETAIL = 0.42

/** A look's kit; `crowd` builds it at the crowd's detail, as the story would draw 250 figures. */
export function kit(id: LookId, night: boolean, crowd = false): Kit {
  const key = `${id}:${night}:${crowd}`
  let k = cache.get(key)
  if (!k) {
    k = build(id, night, crowd)
    cache.set(key, k)
  }
  return k
}

let siteGeom: Record<PartName, THREE.BufferGeometry> | null = null
type Sculpted = ReturnType<typeof sculptedBody>
type Shell = ReturnType<typeof shellBody>
let sculpted: { close: Sculpted; crowd: Sculpted; tris: { close: number; crowd: number } } | null = null
let shell: { close: Shell; crowd: Shell; tris: { close: number; crowd: number } } | null = null

function sculptedGeom() {
  if (!sculpted) {
    const close = sculptedBody(1)
    const crowd = sculptedBody(CROWD_DETAIL)
    sculpted = { close, crowd, tris: { close: countParts(close), crowd: countParts(crowd) } }
  }
  return sculpted
}

function shellGeom() {
  if (!shell) {
    const close = shellBody(1)
    const crowd = shellBody(CROWD_DETAIL)
    const extras = (d: number) => [
      { g: ball(d), times: BALLS.length },
      { g: waistCore(d), times: 1 },
    ]
    const { plate: plateC, ...restC } = close
    const { plate: plateK, ...restK } = crowd
    shell = {
      close,
      crowd,
      tris: {
        close: countParts(restC, [...extras(1), { g: plateC, times: 1 }]),
        crowd: countParts(restK, [...extras(CROWD_DETAIL), { g: plateK, times: 1 }]),
      },
    }
  }
  return shell
}

function build(id: LookId, night: boolean, crowd: boolean): Kit {
  const detail = crowd ? CROWD_DETAIL : 1
  const p = sharedProps()
  const base = {
    id,
    chair: p.chair,
    cane: p.cane,
    seat: p.seat,
    outline: 0,
    outlineColor: COLOR.ink.clone(),
  }
  if (id === 'today') {
    siteGeom ??= buildShapes()
    const m = siteMaterials()
    const clay = m.clay.clone()
    clay.color.copy(COLOR.clay)
    const visor = m.visor.clone()
    visor.color.copy(COLOR.visor)
    const seat = new THREE.MeshStandardMaterial({ color: night ? '#2a2b30' : '#e2ded5', roughness: 0.8 })
    const tris = countParts(siteGeom)
    const geom = siteGeom
    return {
      ...base,
      geom,
      light: 'site',
      ao: false,
      shadow: { opacity: night ? 0.45 : 0.2, color: new THREE.Color(0x2a2620) },
      tris: { close: tris, crowd: tris },
      mats: () => ({
        part: { pelvis: clay, chest: clay, neck: clay, head: clay, visor, upperArm: clay, forearm: clay, hand: clay, thigh: clay, shin: clay, foot: clay },
        extras: [],
        glow: glowMat(),
        seat,
        chair: [m.metal, m.tyre, m.fabric],
        cane: [m.wood, m.tyre],
      }),
    }
  }

  if (id === 'porcelain') {
    const g = sculptedGeom()
    const body = new THREE.MeshPhysicalMaterial({
      color: '#ece8e1',
      roughness: 0.46,
      metalness: 0,
      sheen: 0.35,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color('#fff6ec'),
      clearcoat: 0.32,
      clearcoatRoughness: 0.32,
    })
    const visor = new THREE.MeshPhysicalMaterial({ color: '#141519', roughness: 0.1, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 })
    const seat = new THREE.MeshPhysicalMaterial({ color: night ? '#3a3b40' : '#dcd7ce', roughness: 0.6, clearcoat: 0.1 })
    const metal = new THREE.MeshStandardMaterial({ color: '#2a2a2e', roughness: 0.3, metalness: 0.8 })
    const tyre = new THREE.MeshStandardMaterial({ color: '#17171a', roughness: 0.85 })
    const fabric = new THREE.MeshStandardMaterial({ color: '#2c2c30', roughness: 0.9 })
    const wood = new THREE.MeshStandardMaterial({ color: '#cdb99c', roughness: 0.55 })
    return {
      ...base,
      geom: crowd ? g.crowd : g.close,
      light: 'soft',
      ao: true,
      shadow: { opacity: night ? 0.4 : 0.13, color: new THREE.Color(0x2a2620) },
      tris: g.tris,
      mats: () => ({
        part: { pelvis: body, chest: body, neck: body, head: body, visor, upperArm: body, forearm: body, hand: body, thigh: body, shin: body, foot: body },
        extras: [],
        glow: glowMat(),
        seat,
        chair: [metal, tyre, fabric],
        cane: [wood, tyre],
      }),
    }
  }

  if (id === 'shell') {
    const g = shellGeom()
    const { plate, ...geom } = crowd ? g.crowd : g.close
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: '#e9e7e2',
      roughness: 0.34,
      metalness: 0,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
      sheen: 0.2,
      sheenRoughness: 0.5,
    })
    const graphite = new THREE.MeshPhysicalMaterial({ color: '#2a2b30', roughness: 0.42, metalness: 0.25, clearcoat: 0.4, clearcoatRoughness: 0.3 })
    const face = new THREE.MeshPhysicalMaterial({ color: '#18191d', roughness: 0.14, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06 })
    const mark = new THREE.MeshStandardMaterial({ color: COLOR.accent, emissive: COLOR.accent, emissiveIntensity: 0.35, roughness: 0.4 })
    const seat = new THREE.MeshPhysicalMaterial({ color: night ? '#3a3b40' : '#d9d5cc', roughness: 0.5, clearcoat: 0.2 })
    const metal = new THREE.MeshStandardMaterial({ color: '#2a2a2e', roughness: 0.3, metalness: 0.8 })
    const tyre = new THREE.MeshStandardMaterial({ color: '#17171a', roughness: 0.85 })
    const fabric = new THREE.MeshStandardMaterial({ color: '#2c2c30', roughness: 0.9 })
    const ballG = ball(detail)
    const core = waistCore(detail)
    const chevron = chestMark(geom.chest)
    // the shell's visor is the face plate: the glow band lights over it when the figure is seeing
    const { visor: _visor, ...parts } = geom
    void _visor
    return {
      ...base,
      geom: { ...parts, visor: plate } as Record<PartName, THREE.BufferGeometry>,
      light: 'soft',
      ao: true,
      shadow: { opacity: night ? 0.4 : 0.13, color: new THREE.Color(0x2a2620) },
      tris: g.tris,
      mats: () => ({
        part: {
          pelvis: shellMat,
          chest: shellMat,
          neck: graphite,
          head: shellMat,
          visor: face,
          upperArm: shellMat,
          forearm: shellMat,
          hand: graphite,
          thigh: shellMat,
          shin: shellMat,
          foot: shellMat,
        },
        extras: [
          ...BALLS.map((b) => ({ geom: ballG, joint: b.joint as Joint, scale: b.r, mat: graphite })),
          { geom: core, joint: 'pelvis' as Joint, scale: 'pelvis' as PartName, mat: graphite },
          { geom: chevron, joint: 'spine' as Joint, scale: 'chest' as PartName, mat: mark },
        ],
        glow: glowMat(),
        seat,
        chair: [metal, tyre, fabric],
        cane: [graphite, tyre],
      }),
    }
  }

  // the drawn looks: ink and contour
  const sg = sculptedGeom()
  const g = { ...sg, close: crowd ? sg.crowd : sg.close }
  const ink = night ? new THREE.Color('#efede7') : COLOR.ink.clone()
  const fillHex = night ? '#1b1c21' : '#fbfaf6'
  const outline = 1.6
  const inkFlat = new THREE.MeshBasicMaterial({ color: ink })
  if (id === 'ink') {
    const steps = new Uint8Array(night ? [110, 255] : [150, 255])
    const grad = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat)
    grad.minFilter = grad.magFilter = THREE.NearestFilter
    grad.needsUpdate = true
    const fill = new THREE.MeshToonMaterial({ color: fillHex, gradientMap: grad })
    const seat = new THREE.MeshToonMaterial({ color: night ? '#26272c' : '#ece8e0', gradientMap: grad })
    return {
      ...base,
      geom: g.close,
      light: 'flat',
      ao: false,
      outline,
      outlineColor: ink,
      shadow: { opacity: night ? 0.5 : 0.09, color: night ? new THREE.Color(0x000000) : COLOR.ink.clone() },
      tris: g.tris,
      mats: () => ({
        part: { pelvis: fill, chest: fill, neck: fill, head: fill, visor: inkFlat, upperArm: fill, forearm: fill, hand: fill, thigh: fill, shin: fill, foot: fill },
        extras: [],
        glow: glowOver(),
        seat,
        chair: [inkFlat, inkFlat, fill],
        cane: [inkFlat, inkFlat],
      }),
    }
  }

  // contour
  const lineCol = night ? new THREE.Color('#efede7') : COLOR.ink.clone()
  const fill = new THREE.Color(night ? '#1b1c21' : '#f8f6f1')
  const seat = new THREE.MeshStandardMaterial({ color: night ? '#26272c' : '#ebe7df', roughness: 1 })
  return {
    ...base,
    geom: g.close,
    light: 'flat',
    ao: false,
    outline: 1.3,
    outlineColor: ink,
    shadow: { opacity: night ? 0.5 : 0.08, color: night ? new THREE.Color(0x000000) : COLOR.ink.clone() },
    tris: g.tris,
    mats: () => {
      const eye = { value: -10 }
      const step = { value: 0.03 }
      const body = contourMaterial(fill, lineCol, night ? 0.5 : 0.42, eye, step)
      return {
        part: { pelvis: body, chest: body, neck: body, head: body, visor: inkFlat, upperArm: body, forearm: body, hand: body, thigh: body, shin: body, foot: body },
        extras: [],
        glow: glowOver(),
        seat,
        chair: [inkFlat, inkFlat, body],
        cane: [inkFlat, inkFlat],
        eye,
        step,
      }
    },
  }
}

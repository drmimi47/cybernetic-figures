import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { rng, type Graph, type Pt } from '../data'

/** The two diagrams the story draws over the plan, both from v1's own data:
 *  - the plan as read (Read): each space of its access graph a dot in its kind's colour, sized by its area, the
 *    dots arriving a door at a time out from the main entrance; a ring at each entrance;
 *  - circulation (Populate): Path Activity's own trips, every room to every room and in from the entrances
 *    (v1 /api/lines, ADR 0052), drawn as they are walked.
 *  Plan (x, y) is world (x, -z). */

const NODE_Y = 0.07

export interface GraphUniforms {
  uGrow: { value: number }
  uOpacity: { value: number }
  uMax: { value: number }
  uLink: { value: THREE.Color }
  uHalo: { value: THREE.Color }
}

/** A flat ribbon through `pts` (plan coordinates) at floor height, with per-point attributes. */
function strip(pts: Pt[], width: number, attrs: Record<string, number[]>): THREE.BufferGeometry {
  const pos: number[] = []
  const out: Record<string, number[]> = Object.fromEntries(Object.keys(attrs).map((k) => [k, []]))
  const idx: number[] = []
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(pts.length - 1, i + 1)]
    let dx = b[0] - a[0]
    let dy = b[1] - a[1]
    const L = Math.hypot(dx, dy) || 1
    dx /= L
    dy /= L
    const nx = -dy * (width / 2)
    const ny = dx * (width / 2)
    const [x, y] = pts[i]
    pos.push(x + nx, 0, -(y + ny), x - nx, 0, -(y - ny))
    for (const k of Object.keys(attrs)) out[k].push(attrs[k][i], attrs[k][i])
    if (i < pts.length - 1) {
      const o = i * 2
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  for (const k of Object.keys(attrs)) g.setAttribute(k, new THREE.Float32BufferAttribute(out[k], 1))
  g.setIndex(idx)
  return g
}

/** A flat disc at (x, y), with per-vertex attributes. */
function disc(x: number, y: number, r: number, attrs: Record<string, number>, segs = 24): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(r, segs)
  g.rotateX(-Math.PI / 2)
  g.translate(x, 0, -y)
  g.deleteAttribute('normal')
  g.deleteAttribute('uv')
  const n = g.getAttribute('position').count
  for (const [k, v] of Object.entries(attrs)) g.setAttribute(k, new THREE.Float32BufferAttribute(new Float32Array(n).fill(v), 1))
  return g
}

function ringGeom(x: number, y: number, r0: number, r1: number, attrs: Record<string, number>): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(r0, r1, 40)
  g.rotateX(-Math.PI / 2)
  g.translate(x, 0, -y)
  g.deleteAttribute('normal')
  g.deleteAttribute('uv')
  const n = g.getAttribute('position').count
  for (const [k, v] of Object.entries(attrs)) g.setAttribute(k, new THREE.Float32BufferAttribute(new Float32Array(n).fill(v), 1))
  return g
}

const GRAPH_VERT = /* glsl */ `
  attribute float aDepth;
  attribute vec3 aColor;
  varying float vDepth;
  varying vec3 vColor;
  void main() {
    vDepth = aDepth;
    vColor = aColor;
    vec3 p = position;
    p.y += ${NODE_Y.toFixed(3)};
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`

/** The access graph's spaces as dots, and its entrances as rings; `kindColor` gives a space its kind's colour. */
export function buildGraph(graph: Graph, kindColor: (type: string) => THREE.Color, ink: THREE.Color, paper: THREE.Color) {
  const max = Math.max(1, graph.max_depth)
  const u: GraphUniforms = {
    uGrow: { value: 0 },
    uOpacity: { value: 0 },
    uMax: { value: max },
    uLink: { value: ink.clone() },
    uHalo: { value: paper.clone() },
  }
  const depthOf = (i: number) => (graph.nodes[i].depth < 0 ? max + 1 : graph.nodes[i].depth)

  // a disc in the space's kind's colour on a paper halo, sized by the space's area
  const nodeGeoms: THREE.BufferGeometry[] = []
  const haloGeoms: THREE.BufferGeometry[] = []
  const colour = (g: THREE.BufferGeometry, c: THREE.Color) => {
    const cnt = g.getAttribute('position').count
    const col = new Float32Array(cnt * 3)
    for (let k = 0; k < cnt; k++) c.toArray(col, k * 3)
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3))
    return g
  }
  graph.nodes.forEach((n, i) => {
    const r = Math.max(0.3, Math.min(0.85, 0.2 + Math.sqrt(n.area) * 0.055))
    const d = depthOf(i)
    const c = n.depth < 0 ? new THREE.Color('#b9b5ad') : kindColor(n.type)
    nodeGeoms.push(colour(disc(n.x, n.y, r, { aDepth: d }), c))
    const h = disc(n.x, n.y, r + 0.16, { aDepth: d })
    h.translate(0, -0.004, 0)
    haloGeoms.push(colour(h, c))
  })
  const nodeFrag = (halo: boolean) => /* glsl */ `
    uniform float uGrow;
    uniform float uOpacity;
    uniform float uMax;
    uniform vec3 uHalo;
    varying float vDepth;
    varying vec3 vColor;
    void main() {
      float front = uGrow * (uMax + 1.5);
      float a = smoothstep(vDepth - 0.7, vDepth - 0.2, front);
      float alpha = uOpacity * a;
      if (alpha < 0.01) discard;
      gl_FragColor = vec4(${halo ? 'uHalo' : 'vColor'}, alpha);
      #include <colorspace_fragment>
    }`
  const mkNodes = (geoms: THREE.BufferGeometry[], halo: boolean, order: number) => {
    const m = new THREE.Mesh(
      mergeGeometries(geoms),
      new THREE.ShaderMaterial({
        uniforms: u as unknown as Record<string, THREE.IUniform>,
        transparent: true,
        depthWrite: false,
        vertexShader: GRAPH_VERT,
        fragmentShader: nodeFrag(halo),
      }),
    )
    m.renderOrder = order
    return m
  }
  const halos = mkNodes(haloGeoms, true, 8)
  const nodes = mkNodes(nodeGeoms, false, 9)

  // the entrances: a ring at each, the main one larger and pulsing
  const ringGeoms = graph.entrances.map((e) =>
    ringGeom(e.x, e.y, e.main ? 0.9 : 0.55, e.main ? 1.18 : 0.72, { aMain: e.main ? 1 : 0 }),
  )
  const rings = new THREE.Mesh(
    mergeGeometries(ringGeoms),
    new THREE.ShaderMaterial({
      uniforms: u as unknown as Record<string, THREE.IUniform>,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute float aMain;
        varying float vMain;
        void main() {
          vMain = aMain;
          vec3 p = position;
          p.y += ${NODE_Y.toFixed(3)};
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uGrow;
        uniform float uOpacity;
        uniform vec3 uLink;
        varying float vMain;
        void main() {
          float a = uOpacity * smoothstep(0.0, 0.08, uGrow) * mix(0.7, 1.0, vMain);
          if (a < 0.01) discard;
          gl_FragColor = vec4(uLink, a);
          #include <colorspace_fragment>
        }`,
    }),
  )
  rings.renderOrder = 9

  const group = new THREE.Group()
  group.add(halos, nodes, rings)
  group.visible = false
  const main = graph.entrances.find((e) => e.main) ?? graph.entrances[0]
  return { group, u, main: main ? ([main.x, main.y] as Pt) : null }
}

// ---------------------------------------------------------------------------------------------------------------

export interface FlowUniforms {
  uTrips: { value: number }
  uOpacity: { value: number }
  uTime: { value: number }
  uTrip: { value: THREE.Color }
  uTripHead: { value: THREE.Color }
}

/** Path Activity's trips as ribbons on the floor. Each trip has its own moment in the draw (aStart); a comet runs
 *  along it, leaving its trail, and once drawn, pulses keep moving along it. */
export function buildFlows(trips: Pt[][], trip: THREE.Color, tripHead: THREE.Color) {
  const u: FlowUniforms = {
    uTrips: { value: 0 },
    uOpacity: { value: 0 },
    uTime: { value: 0 },
    uTrip: { value: trip.clone() },
    uTripHead: { value: tripHead.clone() },
  }
  const r = rng(13)
  const geoms: THREE.BufferGeometry[] = []
  for (const t of trips) {
    if (t.length < 2) continue
    const cum = [0]
    for (let i = 1; i < t.length; i++) cum.push(cum[i - 1] + Math.hypot(t[i][0] - t[i - 1][0], t[i][1] - t[i - 1][1]))
    const L = cum[cum.length - 1] || 1
    const start = r() * 0.72
    geoms.push(
      strip(t, 0.15, {
        aS: cum.map((c) => c / L),
        aLen: cum.map(() => L),
        aStart: cum.map(() => start),
      }),
    )
  }
  const mat = new THREE.ShaderMaterial({
    uniforms: u as unknown as Record<string, THREE.IUniform>,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aS;
      attribute float aLen;
      attribute float aStart;
      varying float vS;
      varying float vLen;
      varying float vStart;
      void main() {
        vS = aS; vLen = aLen; vStart = aStart;
        vec3 p = position;
        p.y += 0.03;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTrips;
      uniform float uOpacity;
      uniform float uTime;
      uniform vec3 uTrip;
      uniform vec3 uTripHead;
      varying float vS;
      varying float vLen;
      varying float vStart;
      void main() {
        float prog = clamp((uTrips - vStart) / 0.26, 0.0, 1.0);
        if (prog <= 0.0 || vS > prog) discard;
        float behind = (prog - vS) * vLen;
        // the comet's head while the trip is walked, then pulses that keep moving along it
        float head = (prog < 1.0) ? exp(-behind / 2.2) : 0.0;
        float pulse = smoothstep(0.82, 1.0, fract(vS * vLen / 7.0 - uTime * 0.42 + vStart * 9.0)) * smoothstep(0.0, 0.3, uTrips - vStart - 0.26);
        // a walked trip stays a little stronger than it did (0.16 until 2026-12-08), so it reads over Exterior
        // Visibility's heatmap, which comes in under it
        float a = uOpacity * clamp(0.24 + 0.75 * head + 0.5 * pulse, 0.0, 1.0);
        vec3 col = mix(uTrip, uTripHead, clamp(head + pulse, 0.0, 1.0));
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(mergeGeometries(geoms), mat)
  mesh.renderOrder = 3
  mesh.visible = false
  return { mesh, u }
}

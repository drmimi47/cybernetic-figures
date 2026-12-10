import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { multi, samePolygon, type Grid, type MultiPolygon, type Plan, type Polygon, type Pt } from '../data'
import { COLOR } from '../three/materials'
import { wallInfill, type Rect } from './poche'

/** The plan as a model: walls cut at a plan height with ink caps (poché), sills and glass at the windows, door
 *  swings drawn on the floor, furniture, room tints, and the field Populate samples. Plan (x, y) is world
 *  (x, -z); every mesh is built at unit height and scaled, so the walls can rise out of a flat drawing. */

export const CUT = 1.35 // m: the plan's cut height, where the walls are drawn as poché

export const toWorld = (x: number, y: number, h = 0) => new THREE.Vector3(x, h, -y)

export function shapeOf(poly: Polygon): THREE.Shape {
  const s = new THREE.Shape(poly[0].map(([x, y]) => new THREE.Vector2(x, y)))
  for (let i = 1; i < poly.length; i++) s.holes.push(new THREE.Path(poly[i].map(([x, y]) => new THREE.Vector2(x, y))))
  return s
}

/** A polygon extruded from `y0` to `y1` (m), standing on the world's floor. */
export function extrude(poly: Polygon, y0: number, y1: number, bevel = 0): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shapeOf(poly), {
    depth: Math.max(1e-4, y1 - y0 - 2 * bevel),
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: 3,
    curveSegments: 4,
  })
  g.rotateX(-Math.PI / 2)
  g.translate(0, y0 + bevel, 0)
  return g
}

/** Mark each vertex as cap (faces up) or side, for the poché material. */
function markCaps(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute('normal')
  const cap = new Float32Array(n.count)
  for (let i = 0; i < n.count; i++) cap[i] = n.getY(i) > 0.5 ? 1 : 0
  g.setAttribute('aCap', new THREE.BufferAttribute(cap, 1))
  return g
}

/** A wall's sides at its foot, as a share of their tone, and the share of its height (the cut) they take to come up to
 *  it: a little shade where a wall meets the floor, as an ambient occlusion would put it, so each wall's foot draws a
 *  line along the floor (the contrast pass of 2026-12-08). */
export const WALL_FOOT = 0.72
export const WALL_FOOT_RISE = 0.4

/** Uniforms the story animates. */
export const pocheUniforms = {
  uCap: { value: COLOR.ink.clone() },
  uSide: { value: COLOR.wall.clone() },
  uFoot: { value: WALL_FOOT },
}

/** Walls drawn like a plan: a flat ink cap at the cut, grey sides below it (COLOR.wall), darker to their foot. */
export function pocheMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCap = pocheUniforms.uCap
    sh.uniforms.uSide = pocheUniforms.uSide
    sh.uniforms.uFoot = pocheUniforms.uFoot
    // every wall is built at unit height (scaled to the walls' height), so its own y runs 0 at the floor to 1 at the cut
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aCap;\nvarying float vCap;\nvarying float vRise;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCap = aCap;\nvRise = position.y;')
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uCap;\nuniform vec3 uSide;\nuniform float uFoot;\nvarying float vCap;\nvarying float vRise;',
      )
      .replace(
        'vec4 diffuseColor = vec4( diffuse, opacity );',
        `vec4 diffuseColor = vec4( uSide * (1.0 - vCap) * mix(uFoot, 1.0, smoothstep(0.0, ${WALL_FOOT_RISE.toFixed(3)}, vRise)), opacity );`,
      )
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive + uCap * vCap;')
  }
  return m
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

// the poché fill of a plan's walls, worked out once for every stage that draws the same plan and revision
const infills = new WeakMap<Polygon[], { revised: Plan['spaces']; fill: ReturnType<typeof wallInfill> }>()

/** Poché (poche.ts): the voids v1's wall pieces close round, filled as wall. `kept` stand with the revised plan's
 *  walls; `removed` lie in the floor the revision opens (the rooms it changes), and go with the wall it takes out. */
function pocheInfill(plan: Plan, revisedSpaces: Plan['spaces']) {
  const known = infills.get(plan.walls)
  if (known?.revised === revisedSpaces) return known.fill
  const opened = revisedSpaces.filter((s) => !plan.spaces.some((p) => samePolygon(p.poly, s.poly)))
  const fill = wallInfill(
    plan.walls,
    plan.spaces.map((s) => s.poly),
    opened.map((s) => s.poly),
  )
  infills.set(plan.walls, { revised: revisedSpaces, fill })
  return fill
}

export interface PlanModel {
  group: THREE.Group
  walls: THREE.Mesh
  glass: THREE.Mesh
  removedWall: THREE.Mesh
  furniture: THREE.Mesh
  oldDesk: THREE.Mesh
  newDesk: THREE.Mesh
  doors: THREE.LineSegments
  rooms: THREE.Mesh
  slab: THREE.Mesh
  windowMarks: THREE.Mesh
  roomUniforms: { uSweep: { value: number }; uOpacity: { value: number } }
  /** set the walls' height (m) */
  setWallHeight(h: number): void
}

/** `revised`: the plan as the revision leaves it (its walls, and its rooms, to find the floor it opens); `sweep[i]`:
 *  when space i's tint arrives in the Read sweep, 0..1 (its depth from the main entrance); `tint`: the colour of a
 *  kind of space. */
export function buildPlan(
  plan: Plan,
  change: { walls_removed: MultiPolygon; furniture_removed: Polygon[]; furniture_added: Polygon[] },
  revised: Pick<Plan, 'walls' | 'spaces'>,
  sweep: number[],
  tint: (type: string) => THREE.Color,
  windowColor: THREE.Color,
): PlanModel {
  const group = new THREE.Group()
  group.name = 'plan'

  // the walls of the revised plan, plus the piece the revision removes as its own mesh, so it can sink away.
  // Poché: a drawing convention applied to v1's geometry (poche.ts), not a change to it. v1's wall pieces leave the
  // cavity of a double or furred wall empty, so the wall drew as an ink outline round paper. Each void the pieces close
  // round on every side, no wider than CAVITY_MAX and in no room, is filled here as wall, with the same ink cap and
  // light sides (in the clinic, 100 cavities 0.04 to 0.38 m wide). Doorways, openings and rooms are never filled. The
  // fill in the opening the revision makes goes with the wall it removes, and sinks with it.
  const infill = pocheInfill(plan, revised.spaces)
  const wallGeoms = [...revised.walls, ...infill.kept.map(rectPolygon)].map((p) => markCaps(extrude(p, 0, 1)))
  const sills = plan.windows.map((w) => markCaps(extrude(w.poly, 0, w.sill / CUT)))
  const walls = new THREE.Mesh(mergeGeometries([...wallGeoms, ...sills]), pocheMaterial())
  walls.castShadow = true
  walls.receiveShadow = true
  group.add(walls)

  const removedWall = new THREE.Mesh(
    mergeGeometries(
      [...change.walls_removed, ...infill.removed.map(rectPolygon)].map((p) => markCaps(extrude(p, 0, 1))),
    ),
    walls.material,
  )
  removedWall.castShadow = true
  removedWall.receiveShadow = true
  group.add(removedWall)

  const glass = new THREE.Mesh(
    mergeGeometries(plan.windows.map((w) => extrude(w.poly, w.sill / CUT, 1))),
    new THREE.MeshPhysicalMaterial({
      color: '#d6e2ea',
      roughness: 0.08,
      metalness: 0,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  )
  group.add(glass)

  // furniture, without the desk the revision replaces
  const same = (a: Polygon, b: Polygon) =>
    a[0].length === b[0].length && a[0].every(([x, y], i) => Math.abs(x - b[0][i][0]) + Math.abs(y - b[0][i][1]) < 1e-6)
  const kept = plan.furniture.filter((f) => !change.furniture_removed.some((r) => same(r, f.poly)))
  const furnMat = new THREE.MeshStandardMaterial({ color: COLOR.furniture, roughness: 0.75, metalness: 0 })
  const furniture = new THREE.Mesh(
    mergeGeometries(kept.map((f) => extrude(f.poly, 0, f.height, Math.min(0.04, f.height * 0.08)))),
    furnMat,
  )
  furniture.castShadow = true
  furniture.receiveShadow = true
  group.add(furniture)
  const deskH = plan.furniture.find((f) => f.category === 'desk')?.height ?? 1.05
  const oldDesk = new THREE.Mesh(
    mergeGeometries(change.furniture_removed.map((p) => extrude(p, 0, deskH, 0.03))),
    furnMat,
  )
  const newDesk = new THREE.Mesh(
    mergeGeometries(change.furniture_added.map((p) => extrude(p, 0, deskH, 0.03))),
    new THREE.MeshStandardMaterial({ color: COLOR.furniture, roughness: 0.75, metalness: 0 }),
  )
  for (const m of [oldDesk, newDesk]) {
    m.castShadow = true
    m.receiveShadow = true
    group.add(m)
  }

  // door swings: the leaf's arc, drawn on the floor
  const segs: number[] = []
  for (const d of plan.doors) {
    for (const poly of multi(d.swing)) {
      const r = poly[0]
      for (let i = 0; i < r.length - 1; i++) segs.push(r[i][0], 0.012, -r[i][1], r[i + 1][0], 0.012, -r[i + 1][1])
    }
  }
  const doorGeom = new THREE.BufferGeometry()
  doorGeom.setAttribute('position', new THREE.Float32BufferAttribute(segs, 3))
  const doors = new THREE.LineSegments(
    doorGeom,
    new THREE.LineBasicMaterial({ color: COLOR.ink, transparent: true, opacity: 0.5, depthWrite: false }),
  )
  group.add(doors)

  // the windows, marked while the plan is read (Read), on the walls' cut (stage.ts lifts them to the walls' height)
  const windowMarks = new THREE.Mesh(
    mergeGeometries(
      plan.windows.map((w) => {
        const g = new THREE.ShapeGeometry(shapeOf(w.poly), 1)
        g.rotateX(-Math.PI / 2)
        g.translate(0, 0.03, 0)
        return g
      }),
    ),
    new THREE.MeshBasicMaterial({ color: windowColor, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
  )
  windowMarks.renderOrder = 6
  windowMarks.visible = false
  group.add(windowMarks)

  // rooms: a tint per kind of space, revealed a door at a time out from the main entrance
  const roomGeoms: THREE.BufferGeometry[] = []
  plan.spaces.forEach((s, i) => {
    const g = new THREE.ShapeGeometry(shapeOf(s.poly), 2)
    g.rotateX(-Math.PI / 2)
    g.translate(0, 0.004, 0)
    const c = tint(s.type)
    const n = g.getAttribute('position').count
    const col = new Float32Array(n * 3)
    for (let k = 0; k < n; k++) c.toArray(col, k * 3)
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setAttribute('aSweep', new THREE.BufferAttribute(new Float32Array(n).fill(sweep[i] ?? 1), 1))
    roomGeoms.push(g)
  })
  const roomUniforms = {
    uSweep: { value: 0 },
    uOpacity: { value: 0 },
  }
  const roomMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    toneMapped: false,
    depthWrite: false,
    blending: THREE.MultiplyBlending,
    premultipliedAlpha: true,
  })
  roomMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, roomUniforms)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSweep;\nvarying float vSweep;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSweep = aSweep;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSweep;\nuniform float uSweep;\nuniform float uOpacity;')
      .replace(
        '#include <opaque_fragment>',
        `float k = uOpacity * smoothstep(vSweep, vSweep + 0.1, uSweep * 1.1);
        gl_FragColor = vec4(mix(vec3(1.0), diffuseColor.rgb, k), 1.0);`,
      )
  }
  const rooms = new THREE.Mesh(mergeGeometries(roomGeoms), roomMat)
  rooms.renderOrder = 1
  rooms.receiveShadow = false
  group.add(rooms)

  // the slab the plan stands on: a white model on the paper
  const [bx0, by0, bx1, by1] = plan.bounds
  const slabGeom = new THREE.BoxGeometry(bx1 - bx0 + 0.6, 0.2, by1 - by0 + 0.6)
  slabGeom.translate((bx0 + bx1) / 2, -0.1, -(by0 + by1) / 2)
  const slab = new THREE.Mesh(slabGeom, new THREE.MeshStandardMaterial({ color: COLOR.floor, roughness: 0.95 }))
  slab.receiveShadow = true
  group.add(slab)

  const setWallHeight = (h: number) => {
    const s = Math.max(0.004, h)
    walls.scale.y = s
    glass.scale.y = s
    glass.visible = h > 0.3
  }
  setWallHeight(CUT)
  return {
    group,
    walls,
    glass,
    removedWall,
    furniture,
    oldDesk,
    newDesk,
    doors,
    rooms,
    slab,
    windowMarks,
    roomUniforms,
    setWallHeight,
  }
}

/** The field Populate samples, drawn as graphite on the floor: soft shading where a body is likely, with contour
 *  lines every tenth. Multiplied over the floor, so shadows and tints show through. One layer of it (v1's
 *  monochromatic heatmap of one layer) is drawn the same way in an ink of its own. */
export function buildField(grid: Grid, tex: THREE.Texture, ink = '#3a3631') {
  const w = grid.nx * grid.res
  const h = grid.ny * grid.res
  const geom = new THREE.PlaneGeometry(w, h)
  geom.rotateX(-Math.PI / 2)
  geom.translate(grid.x0 + w / 2, 0.008, -(grid.y0 + h / 2))
  tex.colorSpace = THREE.NoColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  const uniforms = {
    uTex: { value: tex },
    uOpacity: { value: 0 },
    uReveal: { value: 0 },
    uInk: { value: new THREE.Color(ink) },
    uTexel: { value: new THREE.Vector2(1 / grid.nx, 1 / grid.ny) },
  }
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.MultiplyBlending,
    premultipliedAlpha: true,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex;
      uniform float uOpacity;
      uniform float uReveal;
      uniform vec3 uInk;
      varying vec2 vUv;
      void main() {
        vec2 la = texture2D(uTex, vUv).ra;
        float v = la.x;
        float floorMask = step(0.5, la.y);
        // a reveal that rises with the value: the likeliest floor shades first
        float r = smoothstep(1.0 - uReveal * 1.15, 1.0 - uReveal * 1.15 + 0.25, v);
        float shade = pow(v, 1.35) * 0.62;
        float steps = v * 10.0;
        float line = 1.0 - smoothstep(0.0, fwidth(steps) * 1.2, abs(fract(steps - 0.5) - 0.5));
        float k = uOpacity * floorMask * r * clamp(shade + line * 0.32, 0.0, 0.85);
        gl_FragColor = vec4(mix(vec3(1.0), uInk, k), 1.0);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geom, mat)
  mesh.renderOrder = 2
  return { mesh, uniforms }
}

/** A flat ribbon along a polyline (plan coordinates), lying on the floor; `aS` runs 0..1 along it, `aX` -1..1
 *  across it, `aSeen` and `aSeen2` mark the stretches two fields of view take in. */
export function ribbon(
  line: Pt[],
  width: number,
  seen: (x: number, y: number) => boolean,
  seen2: (x: number, y: number) => boolean,
): THREE.BufferGeometry {
  // resample every 0.1 m so the seen stretches are drawn exactly
  const pts: Pt[] = []
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i]
    const [bx, by] = line[i + 1]
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.1))
    for (let k = 0; k < n; k++) pts.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n])
  }
  pts.push(line[line.length - 1])
  const cum = [0]
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const total = cum[cum.length - 1] || 1
  const pos: number[] = []
  const s: number[] = []
  const across: number[] = []
  const vis: number[] = []
  const vis2: number[] = []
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
    pos.push(x + nx, 0.02, -(y + ny), x - nx, 0.02, -(y - ny))
    const sv = seen(x, y) ? 1 : 0
    const sv2 = seen2(x, y) ? 1 : 0
    s.push(cum[i] / total, cum[i] / total)
    across.push(1, -1)
    vis.push(sv, sv)
    vis2.push(sv2, sv2)
    if (i < pts.length - 1) {
      const o = i * 2
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aS', new THREE.Float32BufferAttribute(s, 1))
  g.setAttribute('aX', new THREE.Float32BufferAttribute(across, 1))
  g.setAttribute('aSeen', new THREE.Float32BufferAttribute(vis, 1))
  g.setAttribute('aSeen2', new THREE.Float32BufferAttribute(vis2, 1))
  g.setAttribute('aLen', new THREE.Float32BufferAttribute(new Float32Array(s.length).fill(total), 1))
  g.setIndex(idx)
  return g
}

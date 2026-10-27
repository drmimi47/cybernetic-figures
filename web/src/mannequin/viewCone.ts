import * as THREE from 'three'
import type { VisionField } from '../api'

// The posed figure's field of view as the mannequin viewer shows it (ADR 0086, 0088, 0090), drawn by the rules
// the plan's field is cast with (backend field/vision.py), so the two show one field:
// - each eye's field is its measured isopter: how far it reaches from the line of sight along eight
//   meridians, smoothly between them (`isopter`, as vision.py `_isopter`); the left eye's is the right's
//   mirrored;
// - the whole field is where either eye sees (100° each side, 60° up, 75° down, fullest low and outward);
//   past 90° each side it reaches behind the eyes, as a person's does;
// - the part both eyes see is where both do (55-60° all round, 75° down);
// - the figure's own body hides what lies below and behind its eyes: a sight line meeting the torso (a
//   cylinder on the body's axis, `torso` times the eye height in radius, up to `shoulders` times it) or the
//   neck above it (`neck` in radius, up to the eyes) stops there, as it does on the plan. It is tested for
//   each pixel drawn (`hideBehindBody`), not at the shell's rays: rays either side of the body's silhouette
//   end far apart, and a shell pulled in to them folds; tested per pixel, the edge of what the body hides
//   is its silhouette, smooth however the head turns, and it is drawn as the rims are (a line about a pixel
//   wide, `BODY_EDGE`);
// - a ray meeting the floor stops there (the floor has no silhouette, so the rays follow it smoothly).
// Each ray is drawn out to RADIUS m, or to the floor. The field is a shell at that distance, faint where
// one eye sees and stronger where both do, in its participant's field-of-view colour on the plan (the same
// opacities as the plan's, index.css .fov-field, .fov-binocular), with its rims, a few lines from the eyes
// and the line of sight. It is set on the head's frame (head.ts `eyesOf`) each time the figure is drawn, so
// it turns, nods and tilts with posing. It is shown only: nothing picks it, and it meets no walls (the
// viewer has none; the plan's field does).
// The body's two cylinders can be shown too (`blockers`): faint, with their rims and a few lines up their
// sides, seen through the figure they stand in.

const RADIUS = 0.6 // m: how far each ray is drawn
const INK = '#111111' // with no participant colour (as the plan figure's camera, cameraGizmo.ts)
const WHOLE = 0.1 // the shell's opacity where one eye sees (the plan's .fov-field)
const BOTH = 0.16 // added where both eyes see (the plan's .fov-binocular)
const LINES = 0.7 // the rims', the ribs' and the line of sight's opacity (the plan's .fov-gaze)
const AROUND = 96 // the shells' meridians
const OUT = 18 // and their divisions out from the line of sight
const RIBS = 8 // lines from the eyes to the rim
const BLOCKERS = 0.12 // the body's cylinders' opacity
const SIDES = 8 // lines up each cylinder's side

interface ViewCone {
  object: THREE.Object3D
  /** The body's cylinders, that hide what lies behind them (world space, placed with the field). */
  blockers: THREE.Object3D
  /** Draws `field`'s shape. */
  fit(field: VisionField): void
  /** Its colour: a CSS `hsl(h s% l%)` (the participant's field-of-view colour on the plan), or null for ink. */
  colour(css: string | null): void
  /** Sets it on the eyes `at`, looking along `gaze`, the head's top toward `up` (world space, y up, the floor
   *  at 0), the body's axis standing at (`axis.x`, `axis.z`). */
  place(eyes: { at: THREE.Vector3; gaze: THREE.Vector3; up: THREE.Vector3 }, axis: { x: number; z: number }): void
  dispose(): void
}

/** The unit direction `ecc` degrees from the line of sight along `meridian` (radians about it,
 *  counter-clockwise from the head's right as the eyes look), in the head's frame (+z the line of sight, +y
 *  its top, +x its left). */
const ray = (ecc: number, meridian: number) => {
  const e = THREE.MathUtils.degToRad(ecc)
  return new THREE.Vector3(-Math.sin(e) * Math.cos(meridian), Math.sin(e) * Math.sin(meridian), Math.cos(e))
}

/** How far (degrees) the field reaches from the line of sight along `meridian`: the whole field (either
 *  eye) and the part both eyes see. The right eye's isopter runs smoothly (a closed Catmull-Rom spline)
 *  through its eight measured reaches, temporal at 0; the left eye's is it mirrored (vision.py `_isopter`). */
function isopter(f: VisionField, meridian: number): { whole: number; both: number } {
  const reach = [f.temporal, f.up_temporal, f.up, f.up_nasal, f.nasal, f.down_nasal, f.down, f.down_temporal]
  const eye = (m: number) => {
    const t = ((((m % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI)) * 8
    const i = Math.floor(t),
      s = t - i
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => reach[(((i + k) % 8) + 8) % 8])
    return b + 0.5 * s * (c - a + s * (2 * a - 5 * b + 4 * c - d + s * (3 * (b - c) + d - a)))
  }
  const right = eye(meridian),
    left = eye(Math.PI - meridian)
  return { whole: Math.max(right, left), both: Math.min(right, left) }
}

type Part = 'whole' | 'both'

/** A shell's rays (out to the field's reach along each meridian) and its triangles. */
function shell(f: VisionField, part: Part): { dirs: THREE.Vector3[]; index: number[] } {
  const dirs: THREE.Vector3[] = []
  const index: number[] = []
  for (let i = 0; i < AROUND; i++) {
    const m = (2 * Math.PI * i) / AROUND
    const reach = isopter(f, m)[part]
    for (let j = 0; j <= OUT; j++) dirs.push(ray((reach * j) / OUT, m))
  }
  for (let i = 0; i < AROUND; i++)
    for (let j = 0; j < OUT; j++) {
      const a = i * (OUT + 1) + j,
        b = ((i + 1) % AROUND) * (OUT + 1) + j
      index.push(a, b, a + 1, b, b + 1, a + 1)
    }
  return { dirs, index }
}

/** A field's rim, as directions round it. */
function rim(f: VisionField, part: Part): THREE.Vector3[] {
  const n = 4 * AROUND
  const out: THREE.Vector3[] = []
  for (let k = 0; k < n; k++) {
    const m = (2 * Math.PI * k) / n
    out.push(ray(isopter(f, m)[part], m))
  }
  return out
}

/** The body, as the shells' and lines' pixels test it (world space, y up, the floor at 0): the eyes, the body's
 *  axis (x, z), the torso's and neck's radii and the shoulders' height. */
interface Body {
  eyes: { value: THREE.Vector3 }
  axis: { value: THREE.Vector2 }
  torso: { value: number }
  neck: { value: number }
  shoulders: { value: number }
}

/** Drops each pixel of `material` whose sight line from the eyes meets the body before reaching it: the torso
 *  from above or from its side, or the neck from its side (field/vision.py `_cylinder`, `body_hit`). With
 *  `BODY_EDGE` defined, the pixels along the edge of what the body hides are drawn at the lines' opacity. */
function hideBehindBody(material: THREE.Material, body: Body) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      bodyEyes: body.eyes,
      bodyAxis: body.axis,
      bodyTorso: body.torso,
      bodyNeck: body.neck,
      bodyShoulders: body.shoulders,
    })
    shader.vertexShader = `varying vec3 vWorld;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    )
    shader.fragmentShader = `varying vec3 vWorld;
uniform vec3 bodyEyes;
uniform vec2 bodyAxis;
uniform float bodyTorso, bodyNeck, bodyShoulders;
// whether a ray from eyes q (x, z) from a vertical cylinder's axis and h high, along unit d, meets the
// cylinder of radius r from y0 up to y1 within dist: its side from outside, or (cap) its top from above.
// Above 0 where it does, below where it does not, and 0 on the edge between, smoothly: each way of meeting
// it is the least of the conditions it needs (each 0 where it just holds), and the two the greater.
float meets(vec2 q, float h, vec3 d, float dist, float r, float y0, float y1, bool cap) {
  float m = -1e9;
  float qq = dot(q, q);
  if (qq > r * r) {
    float a = max(dot(d.xz, d.xz), 1e-12), b = dot(d.xz, q);
    float pass = abs(q.x * d.z - q.y * d.x) / sqrt(a); // the ray's nearest pass to the axis
    float t = (-b - sqrt(max(b * b - a * (qq - r * r), 0.0))) / a; // where it meets the side, or passes nearest
    float y = h + d.y * t;
    m = min(min(r - pass, t), min(dist - t, min(y - y0, y1 - y)));
  }
  if (cap && h > y1) {
    float t = (h - y1) / max(-d.y, 1e-6);
    m = max(m, min(min(-d.y, r - length(q + d.xz * t)), dist - t));
  }
  return m;
}
${shader.fragmentShader}`
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
{
  vec3 toward = vWorld - bodyEyes;
  float dist = length(toward);
  vec3 d = toward / max(dist, 1e-6);
  vec2 q = bodyEyes.xz - bodyAxis;
  float h = bodyEyes.y;
  float hidden = max(meets(q, h, d, dist - 1e-4, bodyTorso, 0.0, bodyShoulders, true),
    meets(q, h, d, dist - 1e-4, bodyNeck, bodyShoulders, h, false));
#ifdef BODY_EDGE
  float px = -hidden / max(length(vec2(dFdx(hidden), dFdy(hidden))), 1e-9); // pixels from the edge
  bodyEdge = 1.0 - smoothstep(0.5, 1.5, px);
#endif
  if (hidden > 0.0) discard;
}`,
      )
      .replace('void main() {', 'float bodyEdge = 0.0;\nvoid main() {')
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
#ifdef BODY_EDGE
gl_FragColor.a = mix(gl_FragColor.a, ${LINES.toFixed(2)}, bodyEdge);
#endif`,
      )
  }
}

export function createViewCone(): ViewCone {
  const body: Body = {
    eyes: { value: new THREE.Vector3() },
    axis: { value: new THREE.Vector2() },
    torso: { value: 0 },
    neck: { value: 0 },
    shoulders: { value: 0 },
  }
  const material = (opacity: number) => {
    const m = new THREE.MeshBasicMaterial({
      color: INK,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    hideBehindBody(m, body)
    return m
  }
  const lineMaterial = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: LINES, depthWrite: false })
  hideBehindBody(lineMaterial, body)
  const whole = new THREE.Mesh(new THREE.BufferGeometry(), material(WHOLE))
  whole.material.defines = { BODY_EDGE: '' } // the whole field's edge, drawn once (the part both eyes see is in it)
  const both = new THREE.Mesh(new THREE.BufferGeometry(), material(BOTH))
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), lineMaterial)
  const object = new THREE.Group()
  object.name = 'field of view'
  object.add(whole, both, lines)
  object.visible = false // until fitted and placed
  // the body's cylinders, each a unit cylinder standing on its base, scaled to the body
  const unit = new THREE.CylinderGeometry(1, 1, 1, 48, 1, false).translate(0, 0.5, 0)
  const outline: number[] = []
  for (const y of [0, 1])
    for (let k = 0; k < 48; k++)
      for (const j of [k, k + 1]) outline.push(Math.cos((j / 48) * 2 * Math.PI), y, Math.sin((j / 48) * 2 * Math.PI))
  for (let k = 0; k < SIDES; k++) {
    const a = (k / SIDES) * 2 * Math.PI
    outline.push(Math.cos(a), 0, Math.sin(a), Math.cos(a), 1, Math.sin(a))
  }
  const edges = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(outline, 3))
  const seen = { transparent: true, depthTest: false, depthWrite: false, color: INK }
  const fill = new THREE.MeshBasicMaterial({ ...seen, opacity: BLOCKERS, side: THREE.DoubleSide })
  const rims = new THREE.LineBasicMaterial({ ...seen, opacity: LINES })
  const cylinder = () => {
    const g = new THREE.Group()
    g.add(new THREE.Mesh(unit, fill), new THREE.LineSegments(edges, rims))
    return g
  }
  const torso = cylinder(),
    neck = cylinder()
  const blockers = new THREE.Group()
  blockers.name = 'body blockers'
  blockers.add(torso, neck)
  blockers.visible = false
  // each drawn point's ray, in the head's frame: the shells', then the lines' (pairs of points; a null
  // start is the eyes)
  let field: VisionField | null = null
  let shells: { mesh: THREE.Mesh; dirs: THREE.Vector3[] }[] = []
  let segments: (THREE.Vector3 | null)[] = []

  const basis = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const left = new THREE.Vector3()
  const world = new THREE.Vector3()
  const setPositions = (g: THREE.BufferGeometry, pts: THREE.Vector3[]) => {
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        pts.flatMap((p) => p.toArray()),
        3,
      ),
    )
    g.computeBoundingSphere()
  }
  return {
    object,
    blockers,
    fit(f) {
      field = f
      const w = shell(f, 'whole'),
        b = shell(f, 'both')
      for (const [m, s] of [
        [whole, w],
        [both, b],
      ] as const) {
        m.geometry.dispose()
        m.geometry = new THREE.BufferGeometry()
        m.geometry.setIndex(s.index)
      }
      shells = [
        { mesh: whole, dirs: w.dirs },
        { mesh: both, dirs: b.dirs },
      ]
      const outer = rim(f, 'whole'),
        inner = rim(f, 'both')
      segments = []
      for (const r of [outer, inner]) r.forEach((p, k) => segments.push(p, r[(k + 1) % r.length]))
      for (let k = 0; k < RIBS; k++) segments.push(null, outer[(k * outer.length) / RIBS])
      segments.push(null, ray(0, 0)) // the line of sight
      lines.geometry.dispose()
      lines.geometry = new THREE.BufferGeometry()
    },
    colour(css) {
      const m = css?.match(/hsl\(\s*([\d.]+)[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*\)/)
      const c = new THREE.Color(INK)
      if (m) c.setHSL(+m[1] / 360, +m[2] / 100, +m[3] / 100)
      for (const mat of [whole.material, both.material, lineMaterial, fill, rims] as THREE.MeshBasicMaterial[])
        mat.color.copy(c)
    },
    place({ at, gaze, up }, axis) {
      if (!field) return
      const z = gaze.clone().normalize()
      const y = up.clone().addScaledVector(z, -up.dot(z)).normalize()
      left.crossVectors(y, z)
      basis.makeBasis(left, y, z)
      turn.setFromRotationMatrix(basis)
      object.quaternion.copy(turn)
      object.position.copy(at)
      // the body each pixel is tested against (`hideBehindBody`)
      const h = at.y
      body.eyes.value.copy(at)
      body.axis.value.set(axis.x, axis.z)
      body.torso.value = field.torso * h
      body.neck.value = field.neck * h
      body.shoulders.value = field.shoulders * h
      torso.position.set(axis.x, 0, axis.z)
      torso.scale.set(body.torso.value, body.shoulders.value, body.torso.value)
      neck.position.set(axis.x, body.shoulders.value, axis.z)
      neck.scale.set(body.neck.value, h - body.shoulders.value, body.neck.value)
      // eyes within the neck's radius see past it (the shader tests its side from outside only)
      neck.visible = (at.x - axis.x) ** 2 + (at.z - axis.z) ** 2 > body.neck.value ** 2
      blockers.visible = true
      // how far each ray runs: to RADIUS or the floor (field/vision.py `look`)
      const reach = (d: THREE.Vector3) => {
        world.copy(d).applyQuaternion(turn)
        const t = world.y < -1e-9 ? Math.min(RADIUS, -h / world.y) : RADIUS
        return d.clone().multiplyScalar(t)
      }
      for (const s of shells) setPositions(s.mesh.geometry, s.dirs.map(reach))
      setPositions(
        lines.geometry,
        segments.map((d) => (d ? reach(d) : new THREE.Vector3())),
      )
      object.visible = true
    },
    dispose() {
      for (const m of [whole, both, lines]) {
        m.geometry.dispose()
        ;(m.material as THREE.Material).dispose()
      }
      for (const d of [unit, edges, fill, rims]) d.dispose()
    },
  }
}

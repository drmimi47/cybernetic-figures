import * as THREE from 'three'
import { easeTurn } from '../pose/moves'
import { BODIES } from '../three/body'
import type { BodyStyle } from '../three/bodyStyle'
import { breath, glazeRoom, queued, warm } from '../three/build'
import { bodiesReady } from '../three/crowd'
import { kitAt, placePart, type Attach } from '../three/kit'
import { COLOR, materials } from '../three/materials'
import { applyPose, blankPose, evalPose, mixPose } from '../three/poses'
import { JOINTS, Rig } from '../three/rig'
import { Skeleton, skeletonStrength } from '../three/skeleton'
import { makeRenderer, shadowFloor, STUDIO_DPR, studioLight } from '../three/studio'
import { syncPixelRatio } from '../zoom'
import { KP_COLOR, type KpTone } from '../three/keypoints'
import { P, pointsOf, ragdollBody, type Point, type RagdollBody } from './body'
import { canPress, dollStep, fadeOut, fadeState, stepFade } from './fade'
import { ROCK, clipAt, idleState, kickPlan, leave, rockAt, rockAt0, rockLocal, stepIdle, wake, type Clip, type ClipAt, type World } from './idle'
import { Puppet } from './puppet'
import { REACTIONS, bake, reactionFor, sample, type Baked, type ReactionName } from './react'
import { rockGeometry } from './rock'
import { MOOD_CLIPS } from './sad'
import { type Box } from './solver'
import { STILL_T, facing, handUp, lookInto, wavePose, waveSpec } from './wave'

/** The Posable window's picture (sections/Posable.tsx): the site's porcelain lay figure, in the glaze and the studio
 *  light of the Pose window (pose/scene.ts), standing on a faint grid in a small room it cannot leave.
 *
 *  - `wave`: at rest it waves at the reader (wave.ts), its head following the reader's pointer (`HEAD_FOLLOWS`), or
 *    looking about a little when the pointer is still.
 *  - `react`: clicked, it plays a short reaction (react.ts): on the head or the face it flinches; anywhere else on the
 *    body it stumbles back and catches itself, or waves back, bigger, in turn.
 *  - `sad`: left alone a while (idle.ts `IDLE_S`), it goes sad and kicks a little stone out of the window, again and
 *    again (idle.ts, sad.ts, rock.ts), its head no longer following the pointer, until the reader comes back (the
 *    pointer over it, a click, a drag): then it perks up, looks at the reader, gives a small happy wave and stands.
 *  - `doll`: taken hold of, it is a ragdoll with tone (puppet.ts, solver.ts, body.ts): the point nearest where it was
 *    taken follows the pointer on a plane facing the camera, the trunk firm and the limbs a little loose; let go, it
 *    keeps the speed it was thrown with, and either catches itself and stands, or goes down braced and lies there, its
 *    head held. Its joints stay inside the rig's limits throughout (angles.ts).
 *  - `settle`: caught on its feet, it settles to standing where it is, and waves again.
 *
 *  It never gets up from the floor. Once it has lain still a moment (puppet.ts `REST_S`), or once the reader has held it
 *  up in the air too long (fade.ts `HOLD_AIR_S`, the grip let go for them), it fades away where it is, and a fresh
 *  figure fades in at the room's middle, waving (fade.ts): the body, the visor, the skeleton and the shadow all fade
 *  alike. Fading away it cannot be taken hold of; fading in, it can once it is half there.
 *
 *  While the reader handles it, and until a second after it stands settled again, the body turns glassy and the
 *  colour skeleton it is posed by shows through, as the story's Pose chapter shows its figures (crowd.ts `setXray`:
 *  the body's glaze faded, the skeleton drawn with the opaque things beneath it, three/skeleton.ts), in the keypoint
 *  palette (`SKELETON_COLORS`). */

/** m: the room the figure stays in (its floor at y = 0), all of it in view */
export const BOX: Box = { min: [-0.95, 0, -0.8], max: [0.95, 2.05, 0.8] }
/** degrees: the lens, and how far above level the camera looks down */
const FOV = 24
const ELEVATION = 7
/** m: the height the camera looks at */
const LOOK_Y = 0.95
/** the room's corners kept this far inside the picture (normalised, 1 the edge) */
const FIT = 0.99
/** m: where the figure first stands */
const START: [number, number] = [0.05, -0.1]
/** m: a figure that catches itself stands at least this far inside the room's walls */
const STAND_IN = 0.32
/** the grid: its spacing and reach (m), and how strong its lines are at the middle */
const GRID_STEP = 0.25
const GRID_REACH = 3.5
const GRID_ALPHA = 0.16
/** the skeleton that shows through while the figure is handled: the site's keypoint palette (three/keypoints.ts, the
 *  story's Pose chapter's), the figure's left orange, its right blue, across the torso purple, the head green. One
 *  switch: any four colours here. */
export const SKELETON_COLORS: Record<KpTone, string> = KP_COLOR
/** the shadow floor's strength (the figure's shadow, faded with it) */
const SHADOW = 0.2
/** The head follows the reader's pointer while it stands. One switch: false, and it looks at the reader as it waves. */
export const HEAD_FOLLOWS = true
/** the head's look (LookingGroup.tsx's): the plane the pointer is read on, m in front of the head toward the camera; s
 *  the pointer counts as moving after it last moved; how quickly the look follows (1/s); and how far the slow look about
 *  goes while the pointer is still (a share of LookingGroup's) */
const LOOK = { plane: 0.6, active: 2.5, follow: 6, idle: 0.45 }
/** s: blending into a reaction from where the figure is, and out of it into the wave */
const REACT = { in: 0.14, out: 0.32 }
/** s: blending into each of the sad mood's clips from where the figure is */
const MOOD_BLEND = 0.35
/** the waving hand counts as down below this share of the way up (it goes sad only then) */
const HAND_DOWN = 0.02
/** a reader who asks for less motion sees a reaction this much faster (shorter) */
const REACT_STILL = 1.6
/** s: a figure caught on its feet settles to standing */
const SETTLE_S = 0.75
/** the glass and the skeleton: s to come in and to go, and s they stay after it stands settled */
const XRAY = { in: 0.3, out: 0.6, hold: 1 }

/** m: the head's reach for a pointer, from the head joint to the skull (a click inside it is on the face: it flinches);
 *  generous, so a finger finds it (a finger's reach is wider again, sections/Posable.tsx) */
const HEAD_R = 0.13
/** the shapes a pointer takes hold of: two points and a radius (m), for each part of the body; the head's is `FACE` */
const FACE = 3
const GRIPS: [Point, Point, number][] = [
  ['pelvis', 'spine', 0.13],
  ['spine', 'neck', 0.15],
  ['neck', 'head', 0.06],
  ['head', 'skull', HEAD_R],
  ...(['L', 'R'] as const).flatMap((x): [Point, Point, number][] => [
    [`shoulder${x}`, `elbow${x}`, 0.055],
    [`elbow${x}`, `hand${x}`, 0.05],
    [`hip${x}`, `knee${x}`, 0.08],
    [`knee${x}`, `ankle${x}`, 0.065],
    [`heel${x}`, `toe${x}`, 0.05],
  ]),
]

export type Mode = 'wave' | 'react' | 'doll' | 'settle' | 'sad'

interface Part {
  mesh: THREE.Mesh
  at: Attach
}

/** The grid on the floor, its lines fading out with distance into the window's ground. */
function floorGrid(color: THREE.Color): THREE.LineSegments {
  const pos: number[] = []
  const col: number[] = []
  const pieces = 20
  const alpha = (x: number, z: number) => {
    const r = Math.hypot(x, z) / GRID_REACH
    const k = Math.max(0, 1 - r)
    return GRID_ALPHA * k * k * (3 - 2 * k)
  }
  const add = (x0: number, z0: number, x1: number, z1: number) => {
    pos.push(x0, 0, z0, x1, 0, z1)
    col.push(color.r, color.g, color.b, alpha(x0, z0), color.r, color.g, color.b, alpha(x1, z1))
  }
  const n = Math.round(GRID_REACH / GRID_STEP)
  for (let i = -n; i <= n; i++) {
    const c = i * GRID_STEP
    for (let k = 0; k < pieces; k++) {
      const a = -GRID_REACH + (2 * GRID_REACH * k) / pieces
      const b = -GRID_REACH + (2 * GRID_REACH * (k + 1)) / pieces
      add(c, a, c, b)
      add(a, c, b, c)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false })
  const lines = new THREE.LineSegments(g, m)
  lines.position.y = 0.001
  lines.renderOrder = -1
  return lines
}

export interface PosableColors {
  /** the grid's lines */
  grid: THREE.Color
  /** the stone it kicks when it is left alone */
  rock?: THREE.Color
}

export class PosableScene {
  readonly renderer: THREE.WebGLRenderer
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60)
  mode: Mode = 'wave'
  private readonly scene = new THREE.Scene()
  private readonly light: ReturnType<typeof studioLight>
  private readonly env: THREE.WebGLRenderTarget
  private readonly floor: THREE.Mesh
  private readonly floorMat: THREE.ShadowMaterial
  private readonly grid: THREE.LineSegments
  private readonly rig = new Rig(BODIES.adult)
  private readonly body: RagdollBody
  private readonly puppet: Puppet
  private readonly parts: Part[] = []
  private readonly style: BodyStyle
  private readonly glaze: THREE.MeshPhysicalMaterial
  private readonly visor: THREE.MeshPhysicalMaterial
  private readonly figure = new THREE.Group()
  private readonly skeleton = new Skeleton(1, { palette: SKELETON_COLORS })
  /** the figure fading away and a fresh one fading in (fade.ts) */
  private readonly fade = fadeState()
  /** called when the scene lets go of the figure for the reader (held up too long): the page ends its drag */
  onLetGo: (() => void) | null = null
  /** the reactions a click plays, baked (react.ts), and the next one a click on the body plays */
  private readonly reactions: Baked[]
  private next = 0
  /** the last pick landed on the head (the face) */
  private face = false
  /** left alone (idle.ts): the timer and the mood, this cycle's kick, where the figure stands for the stone, the clip
   *  playing and the stone as drawn; the mood's clips baked (sad.ts) */
  private readonly idle = idleState()
  private readonly plan = kickPlan()
  private readonly world: World = { x: 0, z: 0, heading: 0, out: 1.4, local: { x: 0, z: 0 } }
  private readonly clip: ClipAt = { clip: 'sigh', t: 0, key: -1 }
  private readonly rockNow = rockAt0()
  private readonly moods: Record<Clip, Baked>
  private moodKey = -1
  private blendT = 0
  /** the window is on screen (sections/Posable.tsx), for the timer */
  private seen = false
  private readonly rock: THREE.Mesh
  private readonly rockMat: THREE.MeshStandardMaterial
  private readonly rockQ = new THREE.Quaternion()
  private readonly rockAxis = new THREE.Vector3()
  /** the figure's points as drawn, x y z each */
  private readonly pts: Float64Array
  private readonly corners: THREE.Vector3[] = []
  private width = 1
  private height = 1
  private dirty = true
  /** the reader asks for less motion (as the last frame was told) */
  private still = false
  /** s into the wave, the reaction and the settling; s the scene has run */
  private waveT = 0
  private reactT = 0
  private settleT = 0
  private clock = 0
  /** the reaction playing, and how fast */
  private reaction = 0
  private reactRate = 1
  /** where it stands (m) and which way it faces (radians), and how far a reaction carries it forward of there (m) */
  private readonly spot = new THREE.Vector2(...START)
  private heading = 0
  private readonly yaw = new THREE.Quaternion()
  private rootZ = 0
  private fromRootZ = 0
  private readonly spec = waveSpec()
  private readonly pose = blankPose()
  private readonly from = blankPose()
  private readonly stand = blankPose()
  /** the wave's first pose, where it stands (a reaction eases out into it) */
  private readonly standHere = blankPose()
  private readonly mixed = blankPose()
  private readonly mixed2 = blankPose()
  private readonly fromPelvis = new THREE.Vector3()
  /** the head's look (radians, away from the reader: + to its left, + down), and the pointer (normalised, -1..1 over
   *  the picture) and when it last moved (s, the scene's clock) */
  private lookYaw = 0
  private lookPitch = 0
  private readonly pointer = { x: 0, y: 0, at: -Infinity }
  /** 0..1: how glassy the body is, the skeleton showing; s it has stood settled */
  private xray = 0
  private settled = Infinity
  /** where a grab took hold (m), the plane it is dragged on, and the grabbed point's offset from the pointer */
  private readonly hit = new THREE.Vector3()
  private readonly plane = new THREE.Plane()
  private readonly lookPlane = new THREE.Plane()
  private readonly offset = new THREE.Vector3()
  private readonly ray = new THREE.Raycaster()
  private readonly ndc = new THREE.Vector2()
  private readonly v = new THREE.Vector3()
  private readonly v2 = new THREE.Vector3()
  private readonly v3 = new THREE.Vector3()
  private readonly v4 = new THREE.Vector3()

  /** The scene built a step at a time, once the page's builds before it are done (three/build.ts). */
  static create(canvas: HTMLCanvasElement, colors: PosableColors): Promise<PosableScene> {
    return queued(async () => {
      await breath()
      const renderer = makeRenderer(canvas, { alpha: true })
      await breath()
      const env = glazeRoom(renderer)
      await bodiesReady([1])
      await breath()
      const scene = new PosableScene(renderer, env, colors)
      await breath()
      // the skeleton and the stone shown while their shaders are made, so the first grab does not wait for them; then
      // put away
      scene.skeleton.group.visible = true
      scene.rock.visible = true
      await warm(renderer, scene.scene, scene.camera)
      scene.rock.visible = false
      scene.setXray(0)
      return scene
    })
  }

  private constructor(renderer: THREE.WebGLRenderer, env: THREE.WebGLRenderTarget, colors: PosableColors) {
    this.renderer = renderer
    renderer.setClearColor(0x000000, 0)
    this.env = env
    // the Pose window's light: the glaze reflects a studio of softboxes, the key high and to the camera's side
    this.light = studioLight(this.scene, renderer, 2.4, { texture: env.texture, dispose: () => undefined })
    this.scene.environment = env.texture
    this.scene.environmentIntensity = 1
    this.light.hemi.intensity = 0.45
    this.light.key.position.set(-2.6, 8, 4.5)
    this.light.key.target.position.set(0, 0, 0)
    this.light.key.shadow.radius = 8
    this.floor = shadowFloor(16, SHADOW)
    this.floorMat = this.floor.material as THREE.ShadowMaterial
    this.scene.add(this.floor)
    this.grid = floorGrid(colors.grid)
    this.scene.add(this.grid)

    // the figure, part by part, in the site's glaze: transparent from the start (as a crowd's body is), so it can turn
    // glassy over its skeleton without its shaders being made again
    const kit = kitAt(1)
    this.style = kit.style
    this.glaze = materials().glaze.clone()
    this.glaze.transparent = true
    this.glaze.color.copy(COLOR.glaze)
    this.visor = materials().visor.clone()
    this.visor.transparent = true
    this.visor.color.copy(COLOR.visor)
    for (const at of kit.attach) {
      if (at.part === 'glow') continue
      const mesh = new THREE.Mesh(kit.parts[at.part], at.part === 'visor' ? this.visor : this.glaze)
      mesh.matrixAutoUpdate = false
      mesh.castShadow = at.part !== 'visor'
      mesh.receiveShadow = true
      this.figure.add(mesh)
      this.parts.push({ mesh, at })
    }
    this.scene.add(this.figure)
    this.scene.add(this.skeleton.group)

    this.body = ragdollBody(BODIES.adult)
    this.puppet = new Puppet(this.body, BOX, this.rig)
    this.reactions = REACTIONS.map((r) => bake(r, this.rig))
    this.moods = {
      sadIn: bake(MOOD_CLIPS.sadIn, this.rig),
      sigh: bake(MOOD_CLIPS.sigh, this.rig),
      kick: bake(MOOD_CLIPS.kick, this.rig),
      perk: bake(MOOD_CLIPS.perk, this.rig),
    }
    // where the stone rests, in front of the right foot (poses the rig; the wave poses it again below)
    const local = rockLocal(this.rig)
    this.world.local.x = local.x
    this.world.local.z = local.z
    // the stone: matte, flat-shaded, in the window's pale grey; it fades, so drawn see-through from the start
    this.rockMat = new THREE.MeshStandardMaterial({ color: colors.rock ?? new THREE.Color(0xbebdbb), roughness: 0.92, metalness: 0, flatShading: true, transparent: true })
    this.rock = new THREE.Mesh(rockGeometry(ROCK_R), this.rockMat)
    this.rock.castShadow = true
    this.rock.receiveShadow = true
    this.rock.visible = false
    this.scene.add(this.rock)
    this.pts = new Float64Array(this.body.def.rest.length)
    for (const x of [BOX.min[0], BOX.max[0]]) for (const y of [BOX.min[1], BOX.max[1]]) for (const z of [BOX.min[2], BOX.max[2]]) this.corners.push(new THREE.Vector3(x, y, z))
    this.fit()
    this.faceCamera()
    this.poseWave(0)
  }

  resize(w: number, h: number): void {
    if (!w || !h) return
    this.width = w
    this.height = h
    syncPixelRatio(this.renderer, STUDIO_DPR)
    this.renderer.setSize(w, h, false)
    this.fit()
    this.dirty = true
  }

  /** The camera as close as keeps the whole room in the picture. */
  private fit(): void {
    const cam = this.camera
    cam.aspect = this.width / this.height
    cam.updateProjectionMatrix()
    const el = THREE.MathUtils.degToRad(ELEVATION)
    const place = (d: number) => {
      cam.position.set(0, LOOK_Y + d * Math.sin(el), d * Math.cos(el))
      cam.lookAt(0, LOOK_Y, 0)
      cam.updateMatrixWorld()
    }
    const inside = () => this.corners.every((c) => {
      this.v.copy(c).project(cam)
      return Math.abs(this.v.x) <= FIT && Math.abs(this.v.y) <= FIT && this.v.z < 1
    })
    let lo = 1
    let hi = 40
    for (let i = 0; i < 32; i++) {
      const mid = (lo + hi) / 2
      place(mid)
      if (inside()) hi = mid
      else lo = mid
    }
    place(hi)
  }

  private faceCamera(): void {
    this.heading = facing(this.spot.x, this.spot.y, this.camera.position.x, this.camera.position.z)
    this.yaw.setFromAxisAngle(this.v.set(0, 1, 0), this.heading)
  }

  /** The figure waving at `t` s, where it stands, looking where its look is. */
  private poseWave(t: number): void {
    const rig = this.rig
    rig.j.root.position.set(this.spot.x, 0, this.spot.y)
    rig.j.root.quaternion.copy(this.yaw)
    wavePose(t, this.spec)
    if (HEAD_FOLLOWS) lookInto(this.spec, this.lookYaw, this.lookPitch)
    evalPose(this.spec, rig, this.pose)
    rig.j.pelvis.position.set(0, 0, 0)
    applyPose(rig, this.pose)
    rig.update()
    this.rootZ = 0
  }

  /** The pointer at (nx, ny) (normalised over the picture; past its edges too), for the head to follow. */
  look(nx: number, ny: number): void {
    this.pointer.x = nx
    this.pointer.y = ny
    this.pointer.at = this.clock
  }

  /** The head's look moved on by `dt` s toward the pointer (after LookingGroup.tsx: read on a plane just in front of the
   *  head, facing the camera, clamped, smoothed; at rest a slow look about), away from looking at the reader, which the
   *  wave already does. Returns whether it moved. */
  private follow(dt: number): boolean {
    let ty = 0
    let tp = 0
    if (!this.still) {
      const rig = this.rig
      const head = rig.eyeWorld(this.v)
      const cam = this.camera.position
      if (this.clock - this.pointer.at < LOOK.active) {
        // where the pointer is, on a plane in front of the head, facing the camera
        this.camera.getWorldDirection(this.v2).negate()
        this.lookPlane.setFromNormalAndCoplanarPoint(this.v2, this.v3.copy(head).addScaledVector(this.v2, LOOK.plane))
        this.ndc.set(this.pointer.x, this.pointer.y)
        this.ray.setFromCamera(this.ndc, this.camera)
        if (this.ray.ray.intersectPlane(this.lookPlane, this.v4)) {
          // into the figure's own frame (turned by its heading): the pointer's way, less the camera's
          const up = this.v2.set(0, 1, 0)
          const p = this.v4.sub(head).applyAxisAngle(up, -this.heading)
          const c = this.v3.copy(cam).sub(head).applyAxisAngle(up, -this.heading)
          ty = Math.atan2(p.x, Math.max(0.05, p.z)) - Math.atan2(c.x, Math.max(0.05, c.z))
          tp = -Math.atan2(p.y, Math.hypot(p.x, p.z)) + Math.atan2(c.y, Math.hypot(c.x, c.z))
        }
      } else {
        // at rest: a slow look about
        const t = this.clock
        ty = (Math.sin(t * 0.31) * 0.55 + Math.sin(t * 0.83) * 0.12) * LOOK.idle
        tp = Math.sin(t * 0.23 + 1) * 0.12 * LOOK.idle
      }
    }
    const k = 1 - Math.exp(-dt * LOOK.follow)
    const dy = (ty - this.lookYaw) * k
    const dp = (tp - this.lookPitch) * k
    this.lookYaw += dy
    this.lookPitch += dp
    return Math.abs(dy) + Math.abs(dp) > 1e-5
  }

  /** The body glassy and the skeleton showing, by `k` (0 porcelain .. 1 glazed), as crowd.ts `setXray` does it. */
  private setXray(k: number): void {
    this.xray = k
    this.paint()
  }

  /** The materials as the glass (`xray`) and the fade (how much of the figure shows) have them: the body, the visor,
   *  the skeleton and the shadow, all by the same share. */
  private paint(): void {
    const k = this.xray
    const vis = this.fade.vis
    this.glaze.opacity = (1 - 0.74 * k) * vis
    this.visor.opacity = (1 - k) * vis
    this.visor.depthWrite = k < 0.5
    this.skeleton.setStrength(skeletonStrength(k) * vis)
    this.floorMat.opacity = SHADOW * vis
    this.figure.visible = vis > 0
  }

  /** The point a pointer at (nx, ny) (normalised, -1..1) would take hold of, or -1; `slack` widens the body's parts (a
   *  finger). Sets `hit`, where on the body it lands. */
  pick(nx: number, ny: number, slack = 1): number {
    this.face = false
    // fading away, or not yet half there: nothing to take hold of
    if (!canPress(this.fade)) return -1
    this.ndc.set(nx, ny)
    this.ray.setFromCamera(this.ndc, this.camera)
    const o = this.ray.ray.origin
    const d = this.ray.ray.direction
    const p = this.pts
    let best = Infinity
    let found = -1
    for (let g = 0; g < GRIPS.length; g++) {
      const [pa, pb, radius] = GRIPS[g]
      const a = P[pa]
      const b = P[pb]
      const A = this.v2.set(p[a * 3], p[a * 3 + 1], p[a * 3 + 2])
      const u = this.v3.set(p[b * 3], p[b * 3 + 1], p[b * 3 + 2]).sub(A)
      // the nearest points of the ray and the part's line
      const w = this.v4.copy(o).sub(A)
      const bb = d.dot(u)
      const cc = u.dot(u)
      const dd = d.dot(w)
      const ee = u.dot(w)
      const den = cc - bb * bb
      let tc = den > 1e-9 ? (ee - bb * dd) / den : 0
      tc = Math.max(0, Math.min(1, tc))
      const sc = Math.max(0, tc * bb - dd)
      // the gap between them
      const gx = o.x + d.x * sc - (A.x + u.x * tc)
      const gy = o.y + d.y * sc - (A.y + u.y * tc)
      const gz = o.z + d.z * sc - (A.z + u.z * tc)
      const gap = Math.sqrt(gx * gx + gy * gy + gz * gz)
      // inside the head's reach: on the face, whatever part is in front of it
      if (g === FACE && gap <= radius * slack) this.face = true
      if (gap > radius * slack || sc >= best) continue
      best = sc
      found = tc < 0.5 ? a : b
      this.hit.set(A.x + u.x * tc, A.y + u.y * tc, A.z + u.z * tc)
    }
    return found
  }


  /** The window is on screen (`seen`), for the timer that counts while it is left alone. */
  setSeen(seen: boolean): void {
    this.seen = seen
  }

  /** The reader is here, the pointer over the figure (or a finger on it): the timer starts again; sad, it perks up. */
  notice(): void {
    if (wake(this.idle)) this.dirty = true
  }

  /** Out of the sad mood at once, no stone (taken hold of), as it stands now. */
  private unmood(): void {
    leave(this.idle)
    if (this.mode === 'sad') this.mode = 'wave'
  }

  /** Take hold of the figure under the pointer, if it is under it. */
  grab(nx: number, ny: number, slack = 1): boolean {
    const i = this.pick(nx, ny, slack)
    if (i < 0) return false
    this.unmood()
    if (this.mode !== 'doll') this.toDoll('held')
    this.puppet.grab(i)
    this.camera.getWorldDirection(this.v)
    this.plane.setFromNormalAndCoplanarPoint(this.v, this.hit)
    const p = this.puppet.doll.pos
    this.offset.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).sub(this.hit)
    this.dirty = true
    return true
  }

  /** Pull the held point toward the pointer at (nx, ny). */
  drag(nx: number, ny: number): void {
    if (!this.holding) return
    this.ndc.set(nx, ny)
    this.ray.setFromCamera(this.ndc, this.camera)
    if (!this.ray.ray.intersectPlane(this.plane, this.v)) return
    this.v.add(this.offset)
    this.puppet.drag(this.v.x, this.v.y, this.v.z)
  }

  /** Let go (the reader's press came up). Fading away, it is left as it is. */
  release(): void {
    if (this.mode === 'doll' && this.fade.phase !== 'out') this.puppet.release()
  }

  /** the reader has hold of the figure (a figure fading away in the grip is no longer theirs) */
  get holding(): boolean {
    return this.mode === 'doll' && this.puppet.doll.grabbed >= 0 && this.fade.phase !== 'out'
  }

  /** A click on the figure at (nx, ny): standing, it reacts (on the face, a flinch; elsewhere, the next of the
   *  others); sad, it perks up (perking up already, it reacts); lying on the floor, it fades away and a fresh one comes
   *  at once. Returns whether the click was on it. */
  click(nx: number, ny: number, slack = 1): boolean {
    if (this.pick(nx, ny, slack) < 0) return false
    const face = this.face
    if (this.mode === 'sad') {
      if (wake(this.idle)) {
        this.dirty = true
        return true
      }
      this.unmood()
    }
    wake(this.idle)
    if (this.mode === 'wave' || this.mode === 'react') this.react(reactionFor(face, face ? 0 : this.next++))
    else if (this.mode === 'doll' && !this.holding && this.puppet.state === 'fall') this.goAway()
    return true
  }

  /** Fade the figure away where it is (a fresh one comes once it is gone, `fresh`). Held, the grip is let go for the
   *  reader, and it fades hanging where they held it. */
  private goAway(): void {
    if (!fadeOut(this.fade)) return
    this.dirty = true
    this.onLetGo?.()
  }

  /** The figure gone: a fresh one at the room's middle, waving, porcelain (no glass), the timer from nothing. */
  private fresh(): void {
    this.puppet.doll.release()
    this.spot.set(START[0], START[1])
    this.faceCamera()
    leave(this.idle)
    this.toWave(false)
    this.setXray(0)
  }

  /** Play a reaction (the next of the body's in turn, or the one named), from wherever the figure stands now. */
  react(name?: ReactionName): void {
    if (this.mode !== 'wave' && this.mode !== 'react') return
    const i = this.reactions.findIndex((b) => b.name === (name ?? reactionFor(false, this.next++)))
    const rig = this.rig
    // from the pose it is in: its joints, its pelvis's height, and how far a reaction had carried it
    for (const j of JOINTS) this.from.q[j].copy(rig.j[j].quaternion)
    this.from.pelvisY = rig.j.pelvis.position.y
    this.from.lie = 0
    this.from.lieK = 0
    this.fromRootZ = this.rootZ
    // it eases out into the wave as it stands here
    evalPose(wavePose(this.still ? STILL_T : 0, this.spec), rig, this.standHere)
    this.reaction = i
    this.reactRate = this.still ? REACT_STILL : 1
    this.reactT = 0
    this.mode = 'react'
    this.dirty = true
  }

  /** The reaction at its time: its baked frames, eased in from where the figure was and out into the wave; carried
   *  forward or back of where it stands as its stance says; nothing through the floor. */
  private poseReact(): void {
    const rig = this.rig
    const b = this.reactions[this.reaction]
    const t = this.reactT
    let z = sample(b, t, this.mixed)
    let pose = this.mixed
    const kin = easeTurn(t / REACT.in)
    if (kin < 1) {
      mixPose(this.from, this.mixed, kin, this.mixed2)
      z = this.fromRootZ + (z - this.fromRootZ) * kin
      pose = this.mixed2
    }
    const kout = easeTurn((t - (b.s - REACT.out)) / REACT.out)
    if (kout > 0) {
      if (pose !== this.mixed2) {
        mixPose(pose, this.standHere, kout, this.mixed2)
        pose = this.mixed2
      } else {
        mixPose(this.mixed2, this.standHere, kout, this.mixed2)
      }
      z *= 1 - kout
    }
    this.rootZ = z
    rig.j.root.position.set(this.spot.x + Math.sin(this.heading) * z, 0, this.spot.y + Math.cos(this.heading) * z)
    rig.j.root.quaternion.copy(this.yaw)
    for (const name of JOINTS) if (name !== 'root') rig.j[name].quaternion.copy(pose.q[name])
    rig.j.pelvis.position.set(0, pose.pelvisY, 0)
    rig.update()
    this.aboveFloor()
  }

  /** The rig raised so nothing of it is through the floor (its pelvis lifted). */
  private aboveFloor(): void {
    const rig = this.rig
    pointsOf(rig, this.body.specs, this.pts)
    const r = this.body.def.radius
    let low = 0
    for (let i = 0; i < r.length; i++) low = Math.min(low, this.pts[i * 3 + 1] - r[i])
    if (low < 0) {
      rig.j.pelvis.position.y -= low
      rig.update()
    }
  }

  /** The figure as a ragdoll with tone, from the pose it is in. */
  private toDoll(state: 'held' | 'fall'): void {
    this.rig.update()
    this.puppet.start(this.rig, state)
    this.mode = 'doll'
  }

  /** Caught on its feet: it settles straight to standing as the wave stands, where it is (a little in from the walls),
   *  three-quarters on to the reader. */
  private startSettle(): void {
    const rig = this.rig
    for (const name of JOINTS) this.from.q[name].copy(rig.j[name].quaternion)
    this.fromPelvis.copy(rig.j.pelvis.position)
    this.spot.set(
      THREE.MathUtils.clamp(this.fromPelvis.x, BOX.min[0] + STAND_IN, BOX.max[0] - STAND_IN),
      THREE.MathUtils.clamp(this.fromPelvis.z, BOX.min[2] + STAND_IN, BOX.max[2] - STAND_IN),
    )
    this.faceCamera()
    evalPose(wavePose(this.still ? STILL_T : 0, this.spec), rig, this.stand)
    this.stand.q.pelvis.premultiply(this.yaw)
    this.settleT = 0
    this.mode = 'settle'
  }

  /** The settling at `u` (0..1): from where it was caught to standing. */
  private poseSettle(u: number): void {
    const rig = this.rig
    rig.j.root.position.set(0, 0, 0)
    rig.j.root.quaternion.identity()
    const k = easeTurn(u)
    mixPose(this.from, this.stand, k, this.mixed)
    for (const name of JOINTS) if (name !== 'root') rig.j[name].quaternion.copy(this.mixed.q[name])
    rig.j.pelvis.position.copy(this.fromPelvis).lerp(this.v.set(this.spot.x, this.stand.pelvisY, this.spot.y), k)
    rig.update()
    this.aboveFloor()
  }

  /** Sad: the mood starts from the pose it is in. */
  private toSad(): void {
    this.mode = 'sad'
    this.moodKey = -1
    this.dirty = true
  }

  /** The mood's clip at its time (idle.ts `clipAt`), blended in from wherever the figure was when the clip began;
   *  carried forward or back of where it stands as its stance says. Returns whether a new clip began. */
  private poseMood(dt: number): boolean {
    const rig = this.rig
    clipAt(this.idle, this.plan, this.still, this.clip)
    if (this.clip.key < 0) return false
    const began = this.clip.key !== this.moodKey
    if (began) {
      for (const j of JOINTS) this.from.q[j].copy(rig.j[j].quaternion)
      this.from.pelvisY = rig.j.pelvis.position.y
      this.from.lie = 0
      this.from.lieK = 0
      this.fromRootZ = this.rootZ
      this.blendT = 0
      this.moodKey = this.clip.key
    } else {
      this.blendT += dt
    }
    const b = this.moods[this.clip.clip]
    const t = this.clip.clip === 'sigh' ? this.clip.t % b.s : this.clip.t
    let z = sample(b, t, this.mixed)
    let pose = this.mixed
    const k = this.still ? 1 : easeTurn(this.blendT / MOOD_BLEND)
    if (k < 1) {
      mixPose(this.from, this.mixed, k, this.mixed2)
      z = this.fromRootZ + (z - this.fromRootZ) * k
      pose = this.mixed2
    }
    this.rootZ = z
    rig.j.root.position.set(this.spot.x + Math.sin(this.heading) * z, 0, this.spot.y + Math.cos(this.heading) * z)
    rig.j.root.quaternion.copy(this.yaw)
    for (const name of JOINTS) if (name !== 'root') rig.j[name].quaternion.copy(pose.q[name])
    rig.j.pelvis.position.set(0, pose.pelvisY, 0)
    rig.update()
    this.aboveFloor()
    return began
  }

  /** The stone where idle.ts `rockAt` puts it, rolled and spun; returns whether it is shown. */
  private placeRock(): boolean {
    const r = rockAt(this.idle, this.plan, this.still, this.rockNow)
    this.rock.visible = r.shown
    if (!r.shown) return false
    this.rock.position.set(r.x, r.y, r.z)
    // rolled back in along the floor (about its roll's level axis), then spun about its flight's
    this.rock.quaternion.setFromAxisAngle(this.rockAxis.set(r.rx, 0, r.rz), r.roll)
    this.rockQ.setFromAxisAngle(this.rockAxis.set(r.ax, 0, r.az), r.spin)
    this.rock.quaternion.premultiply(this.rockQ)
    this.rockMat.opacity = r.opacity
    return true
  }

  /** m: how far either way of the window's middle the stone is out of sight, at depth `z` (the camera looks straight
   *  down the room's middle, so it is the same either way) */
  private outAt(z: number): number {
    const k = Math.abs(this.v.set(1, ROCK_R, z).project(this.camera).x - this.v2.set(0, ROCK_R, z).project(this.camera).x)
    return (OUT_NDC / Math.max(1e-3, k)) + ROCK_R * 2
  }

  /** Back to waving, where it stands, the look and the settling started afresh; `glassy`: still glassy a moment, as
   *  after it was handled (not after the mood, when it never was). */
  private toWave(glassy = true): void {
    this.mode = 'wave'
    this.waveT = 0
    this.settled = glassy ? 0 : Infinity
    this.lookYaw = 0
    this.lookPitch = 0
    this.poseWave(this.still ? STILL_T : 0)
  }

  /** Move on by `dt` s and draw, if anything changed. `still`: the reader asks for less motion, so the wave holds (and
   *  the head does not follow), a reaction is shorter. */
  frame(dt: number, still: boolean): void {
    this.still = still
    this.clock += dt

    // fading away, or a fresh figure fading in (fade.ts); gone, the fresh one is put in
    const fading = this.fade.phase !== 'shown'
    if (stepFade(this.fade, dt, still) === 'swap') this.fresh()
    if (fading) {
      this.paint()
      this.dirty = true
    }

    // left alone: the timer, and the mood once it runs out (idle.ts)
    const was = this.idle.phase
    const w = this.world
    w.x = this.spot.x
    w.z = this.spot.y
    w.heading = this.heading
    w.out = this.outAt(this.spot.y)
    const ready = still || handUp(this.waveT) < HAND_DOWN
    stepIdle(this.idle, dt, { standing: this.mode === 'wave', seen: this.seen, ready, still }, this.plan, w)
    if (was === 'rest' && this.idle.phase === 'sad' && this.mode === 'wave') this.toSad()
    const rockWas = this.rock.visible

    if (this.mode === 'sad') {
      if (this.idle.phase === 'rest') {
        // perked up: it stands as the wave stands, and waves
        this.toWave(false)
        this.dirty = true
      } else {
        const began = this.poseMood(dt)
        if (!still || began || this.idle.phase === 'perk') this.dirty = true
      }
    } else if (this.mode === 'wave') {
      if (!still) {
        this.waveT += dt
        this.dirty = true
      }
      if (HEAD_FOLLOWS && this.follow(dt)) this.dirty = true
      if (this.dirty) this.poseWave(still ? STILL_T : this.waveT)
      this.settled += dt
    } else if (this.mode === 'react') {
      this.reactT += dt * this.reactRate
      if (this.reactT >= this.reactions[this.reaction].s) this.toWave()
      else this.poseReact()
      this.dirty = true
    } else if (this.mode === 'doll') {
      const next = this.puppet.update(dt, this.rig)
      this.dirty = true
      // caught on its feet, it settles; lying still on the floor, or held up in the air too long, it fades away
      const step = dollStep(this.fade, dt, next, this.holding, this.puppet.clearance())
      if (step === 'settle') this.startSettle()
      else if (step === 'go') this.goAway()
    } else {
      this.settleT += dt
      const u = this.settleT / SETTLE_S
      if (u >= 1) this.toWave()
      else this.poseSettle(u)
      this.dirty = true
    }

    // the stone, while it is about (resting by a still sad figure, drawn once)
    const moving = this.mode !== 'sad' || !still || this.idle.phase === 'perk'
    if ((this.placeRock() && moving) || rockWas !== this.rock.visible) this.dirty = true

    // glassy, the skeleton showing, while it is handled and a moment after it stands settled (never in the mood)
    const want = (this.mode !== 'wave' && this.mode !== 'sad') || this.settled < XRAY.hold ? 1 : 0
    if (this.xray !== want) {
      const step = dt / (want > this.xray ? XRAY.in : XRAY.out)
      this.setXray(want > this.xray ? Math.min(want, this.xray + step) : Math.max(want, this.xray - step))
      this.dirty = true
    }

    if (!this.dirty) return
    this.dirty = false
    pointsOf(this.rig, this.body.specs, this.pts)
    for (const p of this.parts) {
      placePart(this.style, this.rig, p.at, p.mesh.matrix)
      p.mesh.matrixWorldNeedsUpdate = true
    }
    if (this.xray > 0) {
      this.skeleton.write(0, this.rig, false)
      this.skeleton.flush()
    }
    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    this.light.dispose()
    this.env.dispose()
    this.floor.geometry.dispose()
    ;(this.floor.material as THREE.Material).dispose()
    this.grid.geometry.dispose()
    ;(this.grid.material as THREE.Material).dispose()
    this.skeleton.dispose()
    // the part shapes are shared (kit.ts kitAt) and kept; the glaze and the visor are this figure's own
    this.glaze.dispose()
    this.visor.dispose()
    this.rock.geometry.dispose()
    this.rockMat.dispose()
  }
}

/** m: the stone's radius (idle.ts); a stone this far past the picture's edge (normalised, 1 the edge) is out of sight */
const ROCK_R = ROCK.r
const OUT_NDC = 1.04

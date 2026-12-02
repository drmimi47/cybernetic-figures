import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { COLOR } from '../three/materials'
import { evalPose, POSES, walkPose } from '../three/poses'
import { backgroundFor, type Engine, type View } from './engine'
import { kit } from './looks'
import { Mannequin } from './mannequin'
import { lights, NIGHT, PAPER } from './stage'

/** After MotionBricks: a porcelain figure walks to a bench and sits, the keyframes it is heading for drawn ahead of it
 *  as ghosts, and the bench marked as a smart primitive in the accent. The poses are the site's own (`walk`,
 *  `stand`, `sit`); the timing is written here, not generated. */

const A = new THREE.Vector3(-2.5, 0, 1.0)
const B = new THREE.Vector3(0.9, 0, -0.28)
const BENCH = new THREE.Vector3(0.75, 0, -0.66)
/** the root when seated: the hips over the bench (mannequin.ts puts a seat's centre 0.08 m ahead of the hips) */
const SEAT_Z = BENCH.z - 0.08
const AWAY = Math.atan2(B.x - A.x, B.z - A.z)
const BACK = Math.atan2(A.x - B.x, A.z - B.z)
const walkT = A.distanceTo(B) / 1.05

/** the script: [start (s), what] */
const T = {
  walk: 0,
  turn: walkT,
  sit: walkT + 0.7,
  seated: walkT + 1.6,
  rise: walkT + 4.8,
  turnBack: walkT + 5.7,
  back: walkT + 6.4,
  turnOut: 2 * walkT + 6.4,
  end: 2 * walkT + 7.2,
}

/** a keyframe ghost's opacity */
const GHOST = 0.42

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))
const lerpAngle = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t

export class Keys {
  readonly view: View
  private engine: Engine
  private night: boolean
  private fig!: Mannequin
  private ghosts: { m: Mannequin[]; mat: THREE.MeshStandardMaterial; until: number }[] = []
  private lines: LineMaterial[] = []
  private lineObjs: THREE.Object3D[] = []
  private camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100)
  private clock = 0
  private last = ''

  constructor(engine: Engine, canvas: HTMLCanvasElement, night: boolean) {
    this.engine = engine
    this.night = night
    this.view = engine.add(canvas, new THREE.Scene(), this.camera, {
      update: (dt) => this.update(dt),
      resize: (w, h) => this.frame(w, h),
      beforeAO: () => this.showGhosts(false),
      afterAO: () => this.showGhosts(true),
    })
    this.build()
  }

  setNight(night: boolean) {
    if (night === this.night) return
    this.night = night
    this.build()
  }

  private build() {
    const k = kit('porcelain', this.night)
    const scene = new THREE.Scene()
    scene.background = backgroundFor(this.night ? NIGHT : PAPER)
    lights(scene, k, this.engine.env, new THREE.Vector3(-0.8, 0, 0.1), 4.5)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: k.shadow.opacity, color: k.shadow.color }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    scene.add(floor)
    this.floor = floor

    // the bench, and its primitive: a wire box in the accent, a little proud of it
    const bench = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.46, 0.44, 3, 0.03), k.mats().seat)
    bench.position.set(BENCH.x, 0.23, BENCH.z)
    bench.castShadow = bench.receiveShadow = true
    scene.add(bench)
    const accent = COLOR.accent
    this.lines = []
    const lineMat = (width: number, dashed = false) => {
      const m = new LineMaterial({ color: accent, linewidth: width, dashed, dashSize: 0.09, gapSize: 0.07, worldUnits: false, transparent: true })
      this.lines.push(m)
      return m
    }
    const box = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.62, 0.56, 0.56))
    const boxLines = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(box), lineMat(1.6))
    boxLines.position.set(BENCH.x, 0.28, BENCH.z)
    scene.add(boxLines)
    // the path, dashed on the floor
    const path = new LineGeometry().setPositions([A.x, 0.004, A.z, B.x, 0.004, B.z])
    const pathLine = new Line2(path, lineMat(1.4, true))
    pathLine.computeLineDistances()
    scene.add(pathLine)
    // each keyframe's footprint: a ring and its facing
    const mid = A.clone().lerp(B, 0.5)
    for (const [at, heading] of [
      [mid, AWAY],
      [B, 0],
    ] as [THREE.Vector3, number][]) {
      const ring: number[] = []
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2
        ring.push(at.x + Math.cos(a) * 0.24, 0.005, at.z + Math.sin(a) * 0.24)
      }
      scene.add(new Line2(new LineGeometry().setPositions(ring), lineMat(1.4)))
      const tip = [at.x + Math.sin(heading) * 0.42, 0.005, at.z + Math.cos(heading) * 0.42]
      scene.add(new Line2(new LineGeometry().setPositions([at.x + Math.sin(heading) * 0.24, 0.005, at.z + Math.cos(heading) * 0.24, ...tip]), lineMat(1.4)))
    }

    this.lineObjs = scene.children.filter((o) => (o as LineSegments2).isLineSegments2)

    // the figure
    this.fig = new Mannequin(k, 'adult')
    scene.add(this.fig.group)

    // the keyframes: a walk step mid-path, the stand at the bench, the sit; each drawn as a depth pass then a
    // translucent pass, so a ghost shows its nearest surface once
    this.ghosts = []
    const depth = new THREE.MeshBasicMaterial({ colorWrite: false })
    const frames: { at: THREE.Vector3; heading: number; spec: Parameters<typeof evalPose>[0]; until: number; seated?: boolean }[] = [
      { at: mid, heading: AWAY, spec: walkPose(0.3), until: T.turn * 0.5 },
      { at: B, heading: 0, spec: POSES.stand, until: T.sit },
      { at: new THREE.Vector3(B.x, 0, SEAT_Z), heading: 0, spec: POSES.sit, until: T.seated },
    ]
    for (const fr of frames) {
      const mat = new THREE.MeshStandardMaterial({
        color: this.night ? '#d9d6cf' : '#c9c4bb',
        roughness: 0.6,
        transparent: true,
        opacity: GHOST,
        depthWrite: false,
        depthFunc: THREE.LessEqualDepth,
      })
      const pair = [new Mannequin(k, 'adult', { ghost: depth }), new Mannequin(k, 'adult', { ghost: mat })]
      for (const g of pair) {
        g.fig.pos.copy(fr.at)
        g.fig.heading = fr.heading
        evalPose(fr.spec, g.fig.rig, g.fig.pose)
        g.update()
        // after the figure, so the ghost never hides it
        g.group.renderOrder = 10
        scene.add(g.group)
      }
      this.ghosts.push({ m: pair, mat, until: fr.until })
    }
    this.view.set(scene, this.camera, true)
    if (this.view.cssW) this.frame(this.view.cssW, this.view.cssH)
  }

  private frame(w: number, h: number) {
    const cam = this.camera
    cam.aspect = w / h
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))
    // between the path's start and the bench's far end
    const target = new THREE.Vector3((A.x + BENCH.x + 0.8) / 2, 0.62, 0.15)
    const span = 4.9
    const dist = Math.max(1.15 / tan, span / (2 * tan * cam.aspect))
    const az = THREE.MathUtils.degToRad(14)
    const el = THREE.MathUtils.degToRad(24)
    cam.position.set(target.x + Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, target.z + Math.cos(az) * Math.cos(el) * dist)
    cam.lookAt(target)
    cam.updateProjectionMatrix()
    for (const m of this.lines) m.resolution.set(w, h)
  }

  /** Around the occlusion pass: ghosts and the fat lines (whose quads GTAO would read as solid) cast none. */
  private showGhosts(on: boolean) {
    for (const g of this.ghosts) for (const m of g.m) m.group.visible = on && g.mat.opacity > 0.01
    for (const l of this.lineObjs) l.visible = on
    if (this.floor) this.floor.visible = on
  }
  private floor: THREE.Mesh | null = null

  private update(dt: number): boolean {
    const reduced = this.engine.reduced
    // reduced motion: hold the approach, the keyframes all ahead
    this.clock = reduced ? T.turn * 0.35 : (this.clock + dt) % T.end
    const t = this.clock
    const f = this.fig.fig
    let state = ''
    if (t < T.turn) {
      state = 'walk'
      f.pos.lerpVectors(A, B, t / T.turn)
      f.heading = AWAY
    } else if (t < T.sit) {
      state = 'stand'
      f.pos.copy(B)
      f.heading = lerpAngle(AWAY, 0, ease(clamp01((t - T.turn) / 0.6)))
    } else if (t < T.rise) {
      state = 'sit'
      f.heading = 0
      f.pos.set(B.x, 0, B.z + (SEAT_Z - B.z) * ease(clamp01((t - T.sit) / 0.9)))
    } else if (t < T.back) {
      state = 'stand2'
      f.pos.set(B.x, 0, SEAT_Z + (B.z - SEAT_Z) * ease(clamp01((t - T.rise) / 0.9)))
      f.heading = t < T.turnBack ? 0 : lerpAngle(0, BACK, ease(clamp01((t - T.turnBack) / 0.6)))
    } else if (t < T.turnOut) {
      state = 'walkBack'
      f.pos.lerpVectors(B, A, (t - T.back) / (T.turnOut - T.back))
      f.heading = BACK
    } else {
      state = 'stand3'
      f.pos.copy(A)
      f.heading = lerpAngle(BACK, AWAY, ease(clamp01((t - T.turnOut) / 0.7)))
    }
    if (state !== this.last) {
      this.last = state
      const pose = state === 'walk' || state === 'walkBack' ? 'walk' : state === 'sit' ? 'sit' : 'stand'
      this.fig.seated = false
      f.setPose(pose, pose === 'walk' ? 0 : 0.85)
      if (pose === 'walk') f.pace = 1
    }
    // perceiving while seated: the visor lights, the head looks about
    const seatedK = state === 'sit' ? clamp01((t - T.seated) / 0.5) : 0
    f.glow += (seatedK - f.glow) * Math.min(1, dt * 5 || 1)
    if (f.glow < 0.003) f.glow = 0
    f.look.yaw = state === 'sit' ? Math.sin((t - T.seated) * 0.9) * 0.6 * seatedK : 0
    f.look.pitch = 0
    f.tick(dt)
    this.fig.update()
    // the keyframes ahead show; each fades once reached, and all return as the loop starts again
    for (const g of this.ghosts) {
      const shown = t < g.until ? 1 : t < g.until + 0.6 ? 1 - (t - g.until) / 0.6 : t > T.end - 0.8 ? (t - (T.end - 0.8)) / 0.8 : 0
      g.mat.opacity = GHOST * shown
      for (const m of g.m) m.group.visible = shown > 0.03
    }
    return !reduced || this.view.dirty
  }
}

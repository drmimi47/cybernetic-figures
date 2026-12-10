import * as THREE from 'three'
import { Gumball as JointGumball } from '../pose/gumball'
import { DOT_JOINTS, dotOf, JointsOverlay } from '../pose/joints'
import type { Ring } from '../pose/moves'
import { BODIES, type BodyType } from '../three/body'
import { Crowd, type Figure } from '../three/crowd'
import { blankPose, evalPose, mixPose, type PoseSpec } from '../three/poses'
import type { Joint } from '../three/rig'
import { shadowFloor, STUDIO_DPR, studioLight } from '../three/studio'
import { pixelRatio } from '../zoom'
import type { DemoGL } from './gl'
import { angleNow, ringsOf, turnPerDegree, withAngle } from './poseEdit'

/** The demo window's pose view: the selected figure alone, the site's glazed lay figure in the studio light every scene
 *  shares (three/studio.ts) on a floor that shows only its shadow, turning slowly so its pose reads from every side,
 *  with its skeleton and a dot on every joint that can be posed (pose/joints.ts, the Pose window's). A joint clicked
 *  takes v1's posing gumball (pose/gumball.ts): dragging one of its rings bends the joint about that axis, within the
 *  rig's limits (poseEdit.ts), and the figure stops turning while it is posed (a drag off the figure turns it by hand).
 *  One body of each type is made (a crowd of five, three/crowd.ts) and only the selected one's shown. Drawn by the
 *  window's one renderer (gl.ts) into this view's own 2D canvas, a frame only while it changes: a pose easing in, a
 *  drag, the turn, a behaviour playing; never while asked for less motion and still.
 *  The Pose panel's player (DemoApp.tsx PosePanel, 2026-12-09) holds it still (`turning: false`) at three-quarters on
 *  and orbits it by hand (`orbit`: a drag turns the figure about its feet and tilts the camera over it, `resetView`
 *  back), in a taller frame (`halfH`, looking at `lookY`) its two bars lie over; the classic window keeps the slow turn. */

/** degrees: the lens */
const FOV = 24
/** m: the point looked at, and how much the picture takes in above and below it (an adult's raised hand, 2.1 m, in) */
const LOOK_AT = new THREE.Vector3(0, 0.95, 0)
const HALF_H = 1.25
/** radians a second the figure turns; and where it starts, three-quarters on */
const TURN = 0.22
const START = -0.6
/** radians the camera looks down from, and the least and most an orbit tilts it to */
const PITCH = 0.2
const PITCH_MIN = -0.05
const PITCH_MAX = 1.25
/** radians an orbit's CSS px turns and tilts */
const ORBIT_PER_PX = 0.01
/** px: how near the cursor must come to a joint's dot, or to a ring, to take it; the gumball's radius on screen */
const DOT_HIT = 12
const RING_HIT = 8
const RADIUS_PX = 46
/** s: easing into a pose picked from the list */
const EASE_S = 0.45

const TYPES: BodyType[] = ['child', 'teen', 'adult', 'elderly', 'wheelchair']
const AXIS: Record<Ring, THREE.Vector3> = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }

export class PoseView {
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 40)
  private readonly scene = new THREE.Scene()
  private readonly overlay = new THREE.Scene()
  private readonly ctx: CanvasRenderingContext2D
  private readonly crowd = new Crowd(TYPES.length, { detail: 1 })
  private readonly figs: Record<BodyType, Figure>
  private readonly light: ReturnType<typeof studioLight>
  private readonly joints = new Map<BodyType, JointsOverlay>()
  private readonly gumball = new JointGumball()
  private shown: Figure
  private spec: PoseSpec = {}
  private from = blankPose()
  private to = blankPose()
  private mixT = 1
  private turn = START
  /** turning by itself (until a joint is taken or the figure is turned by hand) */
  private spinning: boolean
  /** the camera's tilt down, radians, and the height it takes in above and below the point looked at (m) */
  private pitch = PITCH
  private readonly halfH: number
  private readonly look: THREE.Vector3
  private dirty = true
  private width = 1
  private height = 1
  /** the joint taken, the ring under the cursor or held, and the drag */
  joint: Joint | null = null
  private ring: Ring | null = null
  private drag: { ring: Ring; at: THREE.Vector3; axis: THREE.Vector3; per: number; angle: number; x: number; y: number } | null = null
  private readonly v = new THREE.Vector3()
  private readonly q = new THREE.Quaternion()

  constructor(
    readonly gl: DemoGL,
    readonly canvas: HTMLCanvasElement,
    { turning = true, halfH = HALF_H, lookY = LOOK_AT.y }: { turning?: boolean; halfH?: number; lookY?: number } = {},
  ) {
    this.spinning = turning
    this.halfH = halfH
    this.look = new THREE.Vector3(0, lookY, 0)
    this.ctx = canvas.getContext('2d')!
    // the window's environment, shared: this view's light does not dispose of it
    this.light = studioLight(this.scene, gl.renderer, 1.6, { texture: gl.env.texture, dispose: () => undefined })
    this.light.key.position.set(-2.4, 7, 4)
    this.light.key.target.position.set(0, 0, 0)
    this.scene.add(shadowFloor(10, 0.18))
    this.scene.add(this.crowd.group)
    this.overlay.add(this.gumball.root)
    this.figs = Object.fromEntries(
      TYPES.map((t) => {
        const f = this.crowd.add(BODIES[t])
        f.appear = 0
        f.dirty = true
        return [t, f]
      }),
    ) as Record<BodyType, Figure>
    this.shown = this.figs.adult
    this.shown.appear = 1
    this.crowd.sync(true)
  }

  /** Show a body of `type` posed by `spec`: the same body easing into it (`ease`), another at once. */
  show(type: BodyType, spec: PoseSpec, ease: boolean, still: boolean): void {
    const f = this.figs[type]
    if (f !== this.shown) {
      this.shown.appear = 0
      this.shown.dirty = true
      this.shown = f
      f.appear = 1
      ease = false
      this.joint = null
    }
    this.spec = spec
    f.setPose('stand', 0)
    f.walking = false
    f.pushing = false
    if (ease && !still) {
      copy(f.pose, this.from)
      evalPose(spec, f.rig, this.to)
      this.mixT = 0
    } else {
      evalPose(spec, f.rig, f.pose)
      this.mixT = 1
    }
    f.dirty = true
    this.dirty = true
  }

  resize(w: number, h: number): void {
    if (!w || !h) return
    this.width = w
    this.height = h
    const dpr = pixelRatio(STUDIO_DPR)
    this.canvas.width = Math.round(w * dpr)
    this.canvas.height = Math.round(h * dpr)
    this.dirty = true
  }

  /** the joints' overlay for the body shown (made the first time) */
  private jointsOf(type: BodyType): JointsOverlay {
    let j = this.joints.get(type)
    if (!j) {
      j = new JointsOverlay(this.figs[type].rig)
      this.joints.set(type, j)
    }
    return j
  }

  /** a world point on the canvas (CSS px) */
  private screen(p: THREE.Vector3): { x: number; y: number } {
    this.v.copy(p).project(this.camera)
    return { x: ((this.v.x + 1) / 2) * this.width, y: ((1 - this.v.y) / 2) * this.height }
  }

  /** m a CSS px, at a point */
  private perPx(p: THREE.Vector3): number {
    const d = this.camera.position.distanceTo(p)
    return (2 * d * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / this.height
  }

  /** the joint whose dot is under a point (CSS px), or null */
  jointAt(x: number, y: number): Joint | null {
    let best: Joint | null = null
    let d = DOT_HIT
    const rig = this.shown.rig
    for (const j of DOT_JOINTS) {
      const s = this.screen(rig.j[j].getWorldPosition(new THREE.Vector3()))
      const e = Math.hypot(s.x - x, s.y - y)
      if (e < d) {
        d = e
        best = j
      }
    }
    return best
  }

  /** the taken joint's ring under a point (CSS px), and the point of it there, or null */
  ringAt(x: number, y: number): { ring: Ring; at: THREE.Vector3 } | null {
    if (!this.joint) return null
    const node = this.shown.rig.j[this.joint]
    const o = node.getWorldPosition(new THREE.Vector3())
    const q = node.getWorldQuaternion(new THREE.Quaternion())
    const r = RADIUS_PX * this.perPx(o)
    let best: { ring: Ring; at: THREE.Vector3 } | null = null
    let d = RING_HIT
    for (const ring of ringsOf(this.joint)) {
      // the ring's circle, about its axis in the joint's frame
      const a = ring === 'x' ? AXIS.y : AXIS.x
      const b = ring === 'z' ? AXIS.y : AXIS.z
      for (let k = 0; k < 96; k++) {
        const t = (k / 96) * Math.PI * 2
        const p = new THREE.Vector3()
          .addScaledVector(a, Math.cos(t) * r)
          .addScaledVector(b, Math.sin(t) * r)
          .applyQuaternion(q)
          .add(o)
        const s = this.screen(p)
        const e = Math.hypot(s.x - x, s.y - y)
        if (e < d) {
          d = e
          best = { ring, at: p }
        }
      }
    }
    return best
  }

  /** A press at (x, y), CSS px: on a ring of the joint taken, a drag of it begins; on a joint's dot, that joint is
   *  taken; elsewhere, the joint is let go (and a drag turns the figure: `spin`). */
  press(x: number, y: number): 'ring' | 'joint' | 'none' {
    this.spinning = false
    const hit = this.ringAt(x, y)
    if (hit && this.joint) {
      const node = this.shown.rig.j[this.joint]
      const axis = AXIS[hit.ring].clone().applyQuaternion(node.getWorldQuaternion(this.q))
      const per = turnPerDegree(this.shown.body.type, this.spec, this.joint, hit.ring, this.shown.heading, axis)
      this.drag = { ring: hit.ring, at: hit.at, axis, per: Math.abs(per) < 0.05 ? 1 : per, angle: angleNow(this.spec, this.joint, hit.ring), x, y }
      this.ring = hit.ring
      this.dirty = true
      return 'ring'
    }
    const j = this.jointAt(x, y)
    this.joint = j
    this.ring = null
    this.dirty = true
    return j ? 'joint' : 'none'
  }

  /** The cursor moved to (x, y): a ring held turns its joint (the spec it gives, to be shown), else the ring under it
   *  lights. */
  move(x: number, y: number): PoseSpec | null {
    const d = this.drag
    if (!d || !this.joint) {
      const r = this.ringAt(x, y)?.ring ?? null
      if (r !== this.ring) {
        this.ring = r
        this.dirty = true
      }
      return null
    }
    // the turn the cursor's step makes about the ring's axis, by the ring's way round at the point held, on the screen
    const o = this.shown.rig.j[this.joint].getWorldPosition(new THREE.Vector3())
    const tangent = d.axis.clone().cross(d.at.clone().sub(o))
    const s0 = this.screen(d.at)
    const s1 = this.screen(d.at.clone().addScaledVector(tangent, 0.01))
    const tx = (s1.x - s0.x) / 0.01
    const ty = (s1.y - s0.y) / 0.01
    const len2 = tx * tx + ty * ty
    const dx = x - d.x
    const dy = y - d.y
    d.x = x
    d.y = y
    if (len2 < 1e-6) return null
    const turn = (dx * tx + dy * ty) / len2
    d.at.sub(o).applyAxisAngle(d.axis, turn).add(o)
    d.angle += THREE.MathUtils.radToDeg(turn) / d.per
    const spec = withAngle(this.spec, this.joint, d.ring, d.angle)
    this.spec = spec
    evalPose(spec, this.shown.rig, this.shown.pose)
    this.mixT = 1
    this.shown.dirty = true
    this.dirty = true
    return spec
  }

  /** The drag let go. */
  release(): void {
    this.drag = null
    this.dirty = true
  }

  /** turn the figure by hand, `dx` CSS px */
  spin(dx: number): void {
    this.spinning = false
    this.turn += dx * ORBIT_PER_PX
    this.dirty = true
  }

  /** orbit by hand, (`dx`, `dy`) CSS px: round the figure (it turns about its feet) and over it (the camera tilts) */
  orbit(dx: number, dy: number): void {
    this.spinning = false
    this.turn += dx * ORBIT_PER_PX
    this.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, this.pitch + dy * ORBIT_PER_PX))
    this.dirty = true
  }

  /** the view as it opened: three-quarters on, the camera at its tilt */
  resetView(): void {
    this.turn = START
    this.pitch = PITCH
    this.dirty = true
  }

  /** the joint taken let go (its rings gone), as a behaviour starts playing */
  letGo(): void {
    if (!this.joint && !this.drag) return
    this.joint = null
    this.ring = null
    this.drag = null
    this.dirty = true
  }

  /** One frame `dt` seconds on: drawn only if anything changed. */
  frame(dt: number, still: boolean): void {
    const f = this.shown
    if (this.spinning && !still) {
      this.turn += TURN * dt
      this.dirty = true
    }
    if (this.mixT < 1) {
      this.mixT = still ? 1 : Math.min(1, this.mixT + dt / EASE_S)
      const t = this.mixT
      mixPose(this.from, this.to, t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2, f.pose)
      f.dirty = true
    }
    if (f.dirty) this.dirty = true
    if (!this.dirty) return
    this.dirty = false
    f.heading = this.turn
    f.pos.set(0, 0, 0)
    f.dirty = true
    this.crowd.sync()
    const cam = this.camera
    cam.aspect = this.width / this.height
    // as far back as keeps `halfH` above and below the point looked at
    const d = this.halfH / Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    cam.position.set(0, this.look.y + Math.sin(this.pitch) * d, Math.cos(this.pitch) * d)
    cam.lookAt(this.look)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    // the skeleton, the joint taken's dot the stronger, and its gumball
    const dpr = this.canvas.width / this.width
    const joints = this.jointsOf(f.body.type)
    joints.size({ dot: 9 * dpr, trunk: 2.2 * dpr, limb: 1.4 * dpr })
    const lit = this.joint ? dotOf(this.joint) : null
    joints.update(f.rig, (j) => (j === lit ? 1 : 0))
    const layers = [this.scene, joints.scene]
    if (this.joint) {
      const node = f.rig.j[this.joint]
      node.getWorldPosition(this.v)
      node.getWorldQuaternion(this.q)
      this.gumball.setLine(RADIUS_PX * dpr)
      const all: Ring[] = ['x', 'y', 'z']
      const free = ringsOf(this.joint)
      this.gumball.place(this.v, this.q, RADIUS_PX * this.perPx(this.v), cam, {
        ring: this.drag?.ring ?? this.ring ?? 'x',
        lit: this.drag || this.ring ? 1 : 0,
        shown: 1,
        locked: all.filter((r) => !free.includes(r)),
      })
      layers.push(this.overlay)
    }
    const ctx = this.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    this.gl.draw(layers, cam, this.canvas.width, this.canvas.height, ctx, 0, 0, this.canvas.width, this.canvas.height)
  }

  dispose(): void {
    this.crowd.dispose()
    this.light.dispose()
    this.gumball.dispose()
    for (const j of this.joints.values()) j.dispose()
  }
}

function copy(src: ReturnType<typeof blankPose>, out: ReturnType<typeof blankPose>): void {
  for (const k of Object.keys(src.q) as (keyof typeof src.q)[]) out.q[k].copy(src.q[k])
  out.pelvisY = src.pelvisY
  out.lie = src.lie
  out.lieK = src.lieK
}

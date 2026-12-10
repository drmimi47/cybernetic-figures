import * as THREE from 'three'
import { BODIES, type BodyType } from '../three/body'
import { Crowd, CROWD_DETAIL, type Figure } from '../three/crowd'
import { evalPose, type PoseSpec } from '../three/poses'
import { studioLight } from '../three/studio'
import { Gumball } from '../walk/gumball'
import type { Handle } from '../walk/motion'
import type { DemoGL } from './gl'
import { MAX_PEOPLE } from './brief'

/** The plan's mannequins: the site's porcelain lay figure (three/crowd.ts) straight down through an orthographic camera,
 *  lit as the Render window lights its household from above (render/scene.ts: a key high over the plan, little fill,
 *  no shadows), one figure for each on the plan, each in its pose and the joints bent away from it; and the walk-through's
 *  gumball (walk/gumball.ts) on the selected one, its X along the screen's right. Drawn by the window's one renderer
 *  (gl.ts) into the plan's canvas, over its floor, field and walls (planCanvas.ts). */

/** m: how high over the floor the camera stands, and the gumball (drawn over all, so only its order counts) */
const CAMERA_Y = 30
const GUMBALL_Y = 2.6

/** the mannequins' glaze seen from above (render/scene.ts PORCELAIN, the Render window's household) */
const PORCELAIN = new THREE.Color('#d8d3ca')

const world = (x: number, y: number, out = new THREE.Vector3()) => out.set(x, 0, -y)

export interface FigureState {
  type: BodyType
  x: number
  y: number
  /** rad, ccw from +x */
  h: number
  /** the pose and the joints bent, as a spec */
  spec: PoseSpec
  /** 0 .. 1: its drop-in (full size when left out) */
  appear?: number
}

export class PlanFigures {
  readonly scene = new THREE.Scene()
  readonly over = new THREE.Scene()
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100)
  private readonly crowd = new Crowd(MAX_PEOPLE, { detail: CROWD_DETAIL })
  private readonly figs: Figure[] = []
  private readonly gumball = new Gumball()
  private readonly light: ReturnType<typeof studioLight>
  private readonly keys: string[] = []
  private readonly sizes: number[] = []
  /** bodies not on the plan now, to take again */
  private readonly pool: Figure[] = []

  constructor(readonly gl: DemoGL) {
    this.light = studioLight(this.scene, gl.renderer, 20, { texture: gl.env.texture, dispose: () => undefined })
    this.light.key.castShadow = false
    this.light.key.intensity = 3.1
    this.light.hemi.intensity = 0.3
    this.scene.environmentIntensity = 0.28
    this.scene.add(this.crowd.group)
    this.over.add(this.gumball.group)
  }

  /** The figures as they stand: one for each, a body of its type from those put by, or made the first time one is
   *  needed (the crowd holds MAX_PEOPLE; past that, the rest are not drawn). */
  set(list: readonly FigureState[]): void {
    const n = list.length
    // the figures no longer needed put by, hidden
    for (let i = n; i < this.figs.length; i++) this.putBy(this.figs[i])
    this.figs.length = Math.min(this.figs.length, n)
    for (let i = 0; i < n; i++) {
      const s = list[i]
      let f: Figure | undefined = this.figs[i]
      if (!f || f.body.type !== s.type) {
        if (f) this.putBy(f)
        f = this.take(s.type) ?? undefined
        if (!f) break
        this.figs[i] = f
        this.keys[i] = ''
      }
      const size = Math.max(0, Math.min(1, s.appear ?? 1))
      if (this.sizes[i] !== size || f.appear !== size) {
        this.sizes[i] = size
        f.appear = size
        f.dirty = true
      }
      const key = `${s.x}|${s.y}|${s.h}|${JSON.stringify(s.spec)}`
      if (this.keys[i] === key) continue
      this.keys[i] = key
      // out of its rest pose (an elderly body's has a cane, v1's none), into its own, held
      f.setPose('stand', 0)
      f.walking = false
      f.pushing = false
      evalPose(s.spec, f.rig, f.pose)
      world(s.x, s.y, f.pos)
      // the rig faces +z at 0; a plan heading counts from +x
      f.heading = s.h + Math.PI / 2
      f.dirty = true
    }
    this.keys.length = this.figs.length
    this.sizes.length = this.figs.length
    this.crowd.sync()
  }

  private putBy(f: Figure): void {
    f.appear = 0
    f.dirty = true
    if (!this.pool.includes(f)) this.pool.push(f)
  }

  /** a body of `type`: one put by, or a new one; null when the crowd is full */
  private take(type: BodyType): Figure | null {
    const k = this.pool.findIndex((f) => f.body.type === type)
    if (k >= 0) return this.pool.splice(k, 1)[0]
    if (this.crowd.figures.length >= MAX_PEOPLE) return null
    const f = this.crowd.add(BODIES[type])
    f.color.copy(PORCELAIN)
    return f
  }

  /** Only these figures shown (null: all of them), for a layer of the drawing. */
  only(show: ((i: number) => boolean) | null): void {
    this.figs.forEach((f, i) => {
      const want = this.keys[i] && (!show || show(i)) ? (this.sizes[i] ?? 1) : 0
      if (f.appear !== want) {
        f.appear = want
        f.dirty = true
      }
    })
    this.crowd.sync()
  }

  /** The camera over the plan: (`cx`, `cy`) at the middle of `w` x `h` CSS px, `s` px a metre, the plan turned `rot`
   *  (rad, ccw) on the screen. */
  look(cx: number, cy: number, s: number, rot: number, w: number, h: number): void {
    const cam = this.camera
    cam.left = -w / 2 / s
    cam.right = w / 2 / s
    cam.top = h / 2 / s
    cam.bottom = -h / 2 / s
    cam.position.set(cx, CAMERA_Y, -cy)
    // the screen's up: the plan's direction turned to it
    cam.up.set(Math.sin(rot), 0, -Math.cos(rot))
    cam.lookAt(cx, 0, -cy)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    const key = this.light.key
    key.target.position.set(cx, 0, -cy)
    key.position.copy(key.target.position).addScaledVector(new THREE.Vector3(-0.38, 0.86, 0.34).normalize(), 40)
    this.light.rim.position.copy(key.target.position).add(new THREE.Vector3(30, 20, -30))
  }

  /** The gumball on a figure at (x, y), `size` m an arrow, its X the screen's right (the plan turned `rot`), the Z arc
   *  turned `turn` further while dragged; `hot` the handle under the cursor or held, lit `lit`; hidden at `a` 0. */
  gumballAt(x: number, y: number, size: number, rot: number, turn: number, a: number, hot: Handle | null, lit: number): void {
    this.gumball.set(x, y, GUMBALL_Y, size, -rot, turn, a, hot, lit)
  }

  dispose(): void {
    this.crowd.dispose()
    this.gumball.dispose()
    this.light.dispose()
  }
}

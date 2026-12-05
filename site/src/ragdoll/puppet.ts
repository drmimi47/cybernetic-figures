import * as THREE from 'three'
import { applyPose, evalPose, type PoseSpec } from '../three/poses'
import { JOINTS, Rig, type Joint } from '../three/rig'
import { BIT, CLAMPED, clampPose, copyPose, fullSpec, readPose, writeJoint, type FullSpec } from './angles'
import { P, POINTS, RigMapper, pointsOf, type Point, type RagdollBody } from './body'
import { PHYSICS, Ragdoll, shapeOf, type Box } from './solver'
import { wavePose } from './wave'

/** The Posable window's figure taken hold of (scene.ts, mode `doll`): the ragdoll (solver.ts) with tone, so it never
 *  goes limp, and held to the rig's joint limits.
 *
 *  - **Held**, its trunk stays firm and its limbs loosen a little: each point is pulled toward a held pose (`HELD`) in
 *    the body's own frame, the trunk's points strongly, the limbs' gently.
 *  - **Let go** gently and near upright, it catches itself (`recover`): once a foot is on the floor its frame is stood
 *    upright over its feet, more each moment, and it is pulled into standing; settled, it stands as it waves
 *    (scene.ts). This is scripted, not balanced: no balance is simulated anywhere.
 *  - **Thrown** hard, or tipped too far, it goes down (`fall`) with its tone kept: the arms out in front to brace, the
 *    chin tucked, the knees drawn up (`BRACE`), never a rag's flop. On the floor it keeps some of that tone, so it lies
 *    braced, its head held, not lolling; the floor brakes it, it settles within a second and goes to sleep (solver.ts
 *    `sleep`), perfectly still; once it has lain asleep a moment (`REST_S`) it is at rest, and the scene fades it away
 *    and brings a fresh figure in (scene.ts, fade.ts). It never gets up.
 *  - Lying, the drawn pose never snaps: each joint's reading is kept near the last frame's (angles.ts `readPose`), no
 *    joint turns faster than `DOWN.turn` as drawn, and the joints are not pressed back into the body against the floor
 *    (`DOWN.press`).
 *  - After every frame's step the rig is posed to the points (body.ts `RigMapper`), its joint turns read back as angles
 *    (angles.ts `readPose`) and put inside the rig's limits (`clampPose`, after v1's poser); where a joint was outside
 *    them, the points are moved by as much as the clamp moved the rig, so the physics cannot drift past them. The
 *    pair-distance ranges of body.ts stay as a cheap first pass; the angles are the authority. */

export type Tone = 'held' | 'recover' | 'fall'

/** Held: the chest and the head a little forward, the arms a little out and bent, the knees soft and bent a little
 *  (pulled there gently, `RATES.held`, so lifted, the legs dangle and swing). */
export const HELD: PoseSpec = {
  spine: [6, 0, 0],
  neck: [4, 0, 0],
  head: [6, 0, 0],
  armL: { flex: 22, abd: 18, bend: 38, end: 4 },
  armR: { flex: 20, abd: 16, bend: 36, end: 4 },
  legL: { flex: 18, abd: 4, bend: 30, end: 0 },
  legR: { flex: 10, abd: 3, bend: 22, end: 0 },
}

/** Going down: the arms out in front to break the fall, the wrists back; the chin tucked, the head protected; the
 *  chest curled and the knees drawn up. */
export const BRACE: PoseSpec = {
  spine: [22, 0, 0],
  neck: [26, 0, 0],
  head: [20, 0, 0],
  armL: { flex: 64, abd: 26, bend: 58, twist: -20, end: -30 },
  armR: { flex: 60, abd: 30, bend: 62, twist: -20, end: -30 },
  legL: { flex: 44, abd: 8, bend: 60, end: 0 },
  legR: { flex: 32, abd: 6, bend: 48, end: 0 },
}

/** 1/s: how quickly each part is pulled to its pose (as a share each step, `1 - exp(-rate * step)`), in each state */
const RATES: Record<Tone, { trunk: number; head: number; arm: number; leg: number }> = {
  // the trunk firm, the limbs loose: a lifted figure's legs dangle and bend (the arms a touch looser undo the brace
  // a throw goes down in, tests/ragdoll.test.ts)
  held: { trunk: 14, head: 10, arm: 3, leg: 1.2 },
  // pulled together to stand
  recover: { trunk: 12, head: 10, arm: 6, leg: 10 },
  // braced: the head and the arms held, the legs a little softer
  fall: { trunk: 12, head: 14, arm: 9, leg: 6 },
}

const TRUNK: Point[] = ['pelvis', 'belly', 'spine', 'sternum', 'neck', 'shoulderL', 'shoulderR', 'hipL', 'hipR']
const HEAD: Point[] = ['head', 'skull']
const ARM: Point[] = ['elbowL', 'wristL', 'handL', 'elbowR', 'wristR', 'handR']
/** the points a foot stands on */
const SOLES = [P.heelL, P.toeL, P.heelR, P.toeR]

export const CATCH = {
  /** m/s: let go faster than this (the body's middle, at its fastest over the last moment), it goes down */
  throw: 1.8,
  /** s: how long a swing's speed is remembered */
  memory: 0.4,
  /** degrees: the trunk tipped further than this from upright, it goes down */
  tilt: 55,
  /** m: the pelvis lower than this, it goes down */
  low: 0.55,
  /** m: a foot this near the floor stands on it */
  floor: 0.035,
  /** s: from a foot on the floor to standing upright */
  ramp: 0.35,
  /** m/s: slower than this, every point, once upright, it has caught itself */
  settle: 0.3,
  /** s it stays settled before it stands as it waves */
  hold: 0.2,
  /** s: catching itself takes no longer than this */
  most: 2.4,
}

/** s it lies asleep on the floor before it is at rest (the scene then fades it away, fade.ts) */
export const REST_S = 1
/** Down on the floor (the pelvis lower than `CATCH.low`): it has landed braced, and its tone eases over `relax` s to
 *  `keep` times the brace's, part by part: the head keeps more than its own, the chin tucked, and the rest goes slack,
 *  so it lies where it landed, its head held (the full brace pulled against the floor would keep it rocking and
 *  creeping; none at all, and the head lolls, tests/ragdoll.test.ts). The floor brakes it meanwhile (`brake`, `hush`)
 *  and it goes to sleep, still, by `latest` s after it came down; left never coming down, it counts as at rest anyway
 *  after `most` s free.
 *
 *  Measured (tests/ragdoll.test.ts, ten hard throws at 60 and 144 frames/s): before, it never lay still, its points
 *  still moving up to 2.5 m/s and its drawn joints jumping up to 64 deg in a frame just before it faded, with some 350
 *  jumps over 6 deg a frame from a second after landing on; now, asleep about 0.9 s after landing, nothing moves at all
 *  from there until it fades, and no drawn jump over 6 deg from a second after landing. */
export const DOWN = {
  relax: 0.8,
  keep: { trunk: 0, head: 2, arm: 0, leg: 0 },
  most: 12,
  /** 1/s: how quickly the floor takes its speed off it once it is down, reached over `relax` s (solver.ts `brake`) */
  brake: 4,
  /** it goes to sleep (solver.ts `sleep`), every point held where it lies, once every point has been slower than
   *  `still` m/s for `calm` s, or at the latest `latest` s after it came down */
  still: 0.05,
  calm: 0.12,
  latest: 0.9,
  /** 1/s and s: how quickly the floor takes the last of its speed off it, over the last s before `latest` */
  hush: [80, 0.5] as [number, number],
  /** the joints pressed back into the body (`clamp`) only until it has been down this long (s): on the floor, the
   *  press and the floor's push back would keep it rocking */
  press: 0,
  /** deg/s: the fastest a joint turns as drawn while it is down (`ease`) */
  turn: 540,
}
type Part = keyof (typeof DOWN)['keep']

/** What the figure does next: stand as it waves (it caught itself), lie at rest on the floor (to fade away), or carry
 *  on. */
export type Next = 'stand' | 'rest' | null

export class Puppet {
  readonly doll: Ragdoll
  state: Tone = 'held'
  private readonly body: RagdollBody
  private readonly mapper: RigMapper
  private readonly shapes: Record<Tone, Float64Array>
  private readonly tones: Record<Tone, Float64Array>
  /** each point's part of the body (for `DOWN.keep`) */
  private readonly part: Part[]
  /** each joint's own turn on the rig it poses, by name */
  private readonly q: Record<Joint, THREE.Quaternion>
  private readonly spec = fullSpec()
  /** the pose as it was last drawn (clamped), which the next reading keeps near (angles.ts `readPose`), or null at the
   *  start */
  private drawn: FullSpec | null = null
  private readonly drawnSpec = fullSpec()
  private readonly before: Float64Array
  private readonly after: Float64Array
  /** the points as the last frame left them */
  private readonly last: Float64Array
  /** m: the pelvis's height standing */
  private readonly standY: number
  /** 0..1: how far it has stood itself upright, catching itself */
  private up = 0
  private anchored = false
  private settled = 0
  private t = 0
  /** s it has been down on the floor, and s it has lain still there */
  private down = 0
  private lying = 0
  /** s every point has been slower than `DOWN.still`, down */
  private calm = 0
  /** m/s: how hard it was swung lately, while held */
  private fling = 0
  /** each joint's turn as last drawn (`ease`), and a spare */
  private readonly turns = {} as Record<Joint, THREE.Quaternion>
  private readonly qt = new THREE.Quaternion()

  /** `rig`: the rig it poses (its joints' turns are read back off it) */
  constructor(body: RagdollBody, box: Box, rig: Rig) {
    this.body = body
    this.doll = new Ragdoll(body.def, box)
    this.mapper = new RigMapper(body.def.rest, rig)
    this.q = {} as Record<Joint, THREE.Quaternion>
    for (const j of JOINTS) this.q[j] = rig.j[j].quaternion
    for (const j of JOINTS) this.turns[j] = rig.j[j].quaternion.clone()
    const n = POINTS.length
    this.before = new Float64Array(n * 3)
    this.after = new Float64Array(n * 3)
    this.last = new Float64Array(n * 3)

    // the target shapes: a spare rig posed to each, its points read back in the body's own frame
    const spare = new Rig(rig.body)
    const pts = new Float64Array(n * 3)
    const shape = (spec: PoseSpec) => {
      applyPose(spare, evalPose(spec, spare))
      spare.update()
      pointsOf(spare, body.specs, pts)
      return shapeOf(body.def, pts, new Float64Array(n * 3))
    }
    const stand = wavePose(0)
    this.shapes = { held: shape(HELD), recover: shape(stand), fall: shape(BRACE) }
    applyPose(spare, evalPose(stand, spare))
    spare.update()
    this.standY = pointsOf(spare, body.specs, pts)[P.pelvis * 3 + 1]

    const share = (rate: number) => 1 - Math.exp(-rate * PHYSICS.step)
    this.part = POINTS.map((p): Part => (TRUNK.includes(p) ? 'trunk' : HEAD.includes(p) ? 'head' : ARM.includes(p) ? 'arm' : 'leg'))
    const tone = (r: (typeof RATES)[Tone]) => Float64Array.from(this.part, (k) => share(r[k]))
    this.tones = { held: tone(RATES.held), recover: tone(RATES.recover), fall: tone(RATES.fall) }
  }

  /** Start from `rig` as it is posed now (after `rig.update()`), in `state`. */
  start(rig: Rig, state: Tone): void {
    pointsOf(rig, this.body.specs, this.before)
    this.doll.setPositions(this.before)
    this.mapper.init(rig)
    this.drawn = null
    this.keepTurns(rig)
    this.set(state)
  }

  private set(state: Tone): void {
    this.state = state
    this.doll.setShape(this.shapes[state])
    this.doll.tone.set(this.tones[state])
    this.doll.upright = 0
    this.up = 0
    this.anchored = false
    this.settled = 0
    this.t = 0
    this.down = 0
    this.lying = 0
    this.calm = 0
    this.doll.brake = 0
    this.doll.wake()
  }

  grab(i: number): void {
    this.doll.grab(i)
    if (this.state !== 'held') this.set('held')
  }

  drag(x: number, y: number, z: number): void {
    this.doll.drag(x, y, z)
  }

  /** Let go: it catches itself, or, thrown hard or tipped too far, it goes down. */
  release(): void {
    const held = this.doll.grabbed >= 0
    this.doll.release()
    if (!held) return
    this.set(Math.max(this.fling, this.speed()) > CATCH.throw || this.tilt() > CATCH.tilt ? 'fall' : 'recover')
  }

  /** m/s: how fast the body's middle moves */
  speed(): number {
    const { pos, prev } = this.doll
    const mass = this.body.def.mass
    let x = 0
    let y = 0
    let z = 0
    let w = 0
    for (let i = 0; i < mass.length; i++) {
      x += (pos[i * 3] - prev[i * 3]) * mass[i]
      y += (pos[i * 3 + 1] - prev[i * 3 + 1]) * mass[i]
      z += (pos[i * 3 + 2] - prev[i * 3 + 2]) * mass[i]
      w += mass[i]
    }
    return Math.hypot(x, y, z) / w / PHYSICS.step
  }

  /** m: from the floor up to the lowest of the body's surface (0 or less: touching it) */
  clearance(): number {
    const p = this.doll.pos
    const r = this.body.def.radius
    let low = Infinity
    for (let i = 0; i < r.length; i++) low = Math.min(low, p[i * 3 + 1] - r[i])
    return low
  }

  /** degrees: the trunk (the pelvis to the neck) from upright */
  tilt(): number {
    const p = this.doll.pos
    const dx = p[P.neck * 3] - p[P.pelvis * 3]
    const dy = p[P.neck * 3 + 1] - p[P.pelvis * 3 + 1]
    const dz = p[P.neck * 3 + 2] - p[P.pelvis * 3 + 2]
    return (Math.acos(Math.max(-1, Math.min(1, dy / (Math.hypot(dx, dy, dz) || 1)))) * 180) / Math.PI
  }

  /** Move on by `dt` s and pose `rig` to the body, inside its limits. Returns what the figure does next. */
  update(dt: number, rig: Rig): Next {
    const d = this.doll
    const p = d.pos
    this.t += dt
    if (this.state === 'recover') {
      // a foot on the floor: from there it stands itself upright over its feet, more each moment
      const r = d.def.radius
      let low = Infinity
      for (const i of SOLES) low = Math.min(low, p[i * 3 + 1] - r[i])
      if (low < CATCH.floor) {
        if (!this.anchored) {
          this.anchored = true
          d.anchor[0] = (p[P.ankleL * 3] + p[P.ankleR * 3]) / 2
          d.anchor[1] = this.standY
          d.anchor[2] = (p[P.ankleL * 3 + 2] + p[P.ankleR * 3 + 2]) / 2
          // facing the way its hips face now, level
          const lx = p[P.hipL * 3] - p[P.hipR * 3]
          const lz = p[P.hipL * 3 + 2] - p[P.hipR * 3 + 2]
          const l = Math.hypot(lx, lz) || 1
          d.anchorLeft[0] = lx / l
          d.anchorLeft[1] = 0
          d.anchorLeft[2] = lz / l
        }
        this.up = Math.min(1, this.up + dt / CATCH.ramp)
      }
      d.upright = this.up * this.up * (3 - 2 * this.up)
      // tipped too far, or too low, before it has caught itself: it goes down after all
      if (this.up < 1 && (this.tilt() > CATCH.tilt + 10 || p[P.pelvis * 3 + 1] < CATCH.low)) this.set('fall')
    } else if (this.state === 'fall' && d.grabbed < 0 && p[P.pelvis * 3 + 1] < CATCH.low) {
      // down: the tone eases to a little of the brace's, so it comes to rest braced
      this.down += dt
      const k = Math.max(0, 1 - this.down / DOWN.relax)
      const full = this.tones.fall
      for (let i = 0; i < full.length; i++) {
        const keep = DOWN.keep[this.part[i]]
        d.tone[i] = full[i] * (keep + (1 - keep) * k)
      }
      // the floor takes its speed off it, more each moment, so it settles where it landed; and in the last moments before
      // it must be asleep (`DOWN.latest`), all of what is left, so it is still when it goes to sleep, not stopped
      const hush = smooth((this.down - DOWN.latest + DOWN.hush[1]) / DOWN.hush[1])
      d.brake = 1 - Math.exp(-(DOWN.brake * (1 - k) + DOWN.hush[0] * hush) * PHYSICS.step)
    }
    // asleep, it lies as it is: nothing moves, and the drawn pose is left as it was
    if (d.asleep) {
      d.update(dt)
      this.lying += dt
      return this.lying > REST_S ? 'rest' : null
    }
    this.last.set(p)
    d.update(dt)
    // how hard it is being swung: the body's speed, held a moment (a throw stopped by a wall is still a throw)
    this.fling = d.grabbed >= 0 ? Math.max(this.speed(), this.fling * Math.exp(-dt / CATCH.memory)) : 0
    this.mapper.apply(p, rig)
    // down on the floor, the drawn pose is kept inside the limits but no longer pressed back into the body: against the
    // floor, that press and the floor's push back would keep it rocking
    this.clamp(rig, !(this.state === 'fall' && this.down > DOWN.press))
    // and no joint turns faster than `DOWN.turn` as drawn: lying, the body's points may stray past what the rig allows,
    // and a joint clamped there can be read a little differently from one frame to the next; eased, that never shows
    // as a snap
    if (this.state === 'fall' && this.down > 0) this.ease(rig, dt)
    this.keepTurns(rig)
    if (this.state === 'recover') {
      this.settled = this.up >= 1 && d.speed < CATCH.settle ? this.settled + dt : 0
      if (this.settled > CATCH.hold || this.t > CATCH.most) return 'stand'
    } else if (this.state === 'fall' && d.grabbed < 0) {
      // settled (every point slow a moment, from frame to frame, as it is drawn), or down long enough: asleep, still
      // from here until it fades
      let fastest = 0
      for (let i = 0; i < p.length; i += 3) fastest = Math.max(fastest, Math.hypot(p[i] - this.last[i], p[i + 1] - this.last[i + 1], p[i + 2] - this.last[i + 2]))
      this.calm = this.down > 0 && dt > 0 && fastest / dt < DOWN.still ? this.calm + dt : 0
      if (this.down > 0 && (this.calm >= DOWN.calm || this.down >= DOWN.latest)) d.sleep()
      if (d.free > DOWN.most) return 'rest'
    }
    return null
  }

  /** Each joint of `rig` turned from where it was drawn a frame ago toward where it is now by at most `DOWN.turn` (deg/s)
   *  over `dt`, then put back inside the limits (the way between two turns inside them can stray a little past). */
  private ease(rig: Rig, dt: number): void {
    const most = ((DOWN.turn * Math.PI) / 180) * dt
    let eased = false
    for (const j of JOINTS) {
      if (j === 'root') continue
      const q = rig.j[j].quaternion
      const was = this.turns[j]
      if (q.angleTo(was) <= most) continue
      this.qt.copy(q)
      q.copy(was).rotateTowards(this.qt, most)
      eased = true
    }
    if (!eased) return
    rig.update()
    this.clamp(rig, false)
  }

  /** Each joint's turn as drawn this frame, for `ease` the next. */
  private keepTurns(rig: Rig): void {
    for (const j of JOINTS) this.turns[j].copy(rig.j[j].quaternion)
  }

  /** The rig's joint turns read back as angles and put inside its limits; where one was outside them, the rig is
   *  posed to the clamped angles and the points moved by as much as the clamp moved the rig (the held point aside:
   *  the pointer has it); `press` false, the rig alone. Returns the joints clamped (angles.ts `BIT`). */
  clamp(rig: Rig, press = true): number {
    readPose(this.q, this.spec, this.drawn)
    const mask = clampPose(this.spec)
    this.drawn = copyPose(this.spec, this.drawnSpec)
    if (!mask) return 0
    pointsOf(rig, this.body.specs, this.before)
    for (const j of CLAMPED) if (mask & BIT[j]!) writeJoint(this.spec, j, this.q[j])
    rig.update()
    if (!press) return mask
    pointsOf(rig, this.body.specs, this.after)
    const { pos, prev, box } = this.doll
    const r = this.body.def.radius
    const held = this.doll.grabbed
    const { after, before } = this
    for (let i = 0; i < POINTS.length; i++) {
      if (i === held) continue
      const o = i * 3
      const dx = after[o] - before[o]
      const dy = after[o + 1] - before[o + 1]
      const dz = after[o + 2] - before[o + 2]
      const dl = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (dl < 1e-9) continue
      // moved, its speed kept (a frame's correction made into speed would fling it), but none of it still heading
      // past the limit: an inelastic stop
      pos[o] += dx
      pos[o + 1] += dy
      pos[o + 2] += dz
      prev[o] += dx
      prev[o + 1] += dy
      prev[o + 2] += dz
      // never into the floor or a wall: the solver would put it back out within a step, and that step's move would be
      // its speed, a kick off the floor every frame the press reaches down into it (the twitching on the floor)
      for (let c = 0; c < 3; c++) {
        const lo = box.min[c] + r[i]
        const hi = box.max[c] - r[i]
        const out = pos[o + c] < lo ? lo - pos[o + c] : pos[o + c] > hi ? hi - pos[o + c] : 0
        pos[o + c] += out
        prev[o + c] += out
      }
      const vn = ((pos[o] - prev[o]) * dx + (pos[o + 1] - prev[o + 1]) * dy + (pos[o + 2] - prev[o + 2]) * dz) / dl
      if (vn < 0) {
        prev[o] += (dx / dl) * vn
        prev[o + 1] += (dy / dl) * vn
        prev[o + 2] += (dz / dl) * vn
      }
    }
    // the mapper carries each joint's turn from frame to frame: from the clamped rig
    this.mapper.init(rig)
    return mask
  }
}

const smooth = (t: number) => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t
  return c * c * (3 - 2 * c)
}

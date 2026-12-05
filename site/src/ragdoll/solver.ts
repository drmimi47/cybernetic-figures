/** A small ragdoll by position-based dynamics: points (the rig's joints and a few more), moved by Verlet integration at
 *  a fixed step, then pulled back into shape by links between them, a few rounds a step. Plain numbers only, no three.js,
 *  so it can be tested on its own (tests/ragdoll.test.ts); ragdoll/body.ts builds a body for it from a rig and turns its
 *  points back into the rig's joint turns.
 *
 *  - A **link** keeps two points between a least and a most distance: equal for a bone or a rigid part (the pelvis, the
 *    chest, a foot), apart for a joint's range (how far a knee or an elbow may fold, how far the chest may bend over the
 *    pelvis, the head over the chest).
 *  - A **hinge** lets a knee or an elbow fold one way only: the middle point is kept to one side of the line from the
 *    root to the end, the side its fold's axis sets. A knee's axis is the hips' left-to-right (a leg never swings out
 *    far enough to lie along it). An elbow's is its own fold, carried from step to step (an arm swings out along the
 *    shoulders' line, where their left-to-right says nothing), so it can never straighten past straight and fold back
 *    the other way.
 *  - The **box** holds every point inside it, a floor with friction under it and walls round it.
 *  - A **grab** pulls one point toward a target, spring-like, a share of the way each step; let go, it keeps the speed
 *    it was moving at, so a drag can throw it.
 *  - **Tone** (a powered ragdoll, as the grab's spring): each point is pulled a share of the way (its `tone`) toward
 *    where a target shape (`setShape`) puts it in its frame on the body (`RagdollDef.frames`), after the points have moved
 *    and before the links put them back in shape. In the body's frame alone (`upright` 0), the pulls add nothing to
 *    the body's momentum: it holds its shape and still falls, swings and is thrown. With `upright` toward 1, the frame
 *    is stood upright over `anchor`: the body is held up into the shape, standing (the scripted part of catching
 *    itself; nothing here balances), turned to face `anchorLeft`'s way. Each point's swing about the body's own
 *    motion is damped by its tone, so a toned limb does not ring (stood upright, the body's motion is damped too).
 *  - A **brake** (`brake`) takes a further share of every point's speed off each step (a body lying on the floor is let
 *    settle with it), and **sleep** (`sleep`) holds every point where it is until a grab, a push or new positions wake
 *    it (a body settled on the floor lies perfectly still). Both are off unless asked for.
 *
 *  Everything is deterministic: the same body, start and inputs give the same points at every step. */

export interface Link {
  a: number
  b: number
  /** m: the least and the most distance (equal for a bone) */
  min: number
  max: number
  /** 0..1: how much of the error one round takes back */
  k: number
}

export interface Hinge {
  /** hip or shoulder */
  root: number
  /** knee or elbow */
  mid: number
  /** ankle or wrist */
  end: number
  /** the body's left and right points, whose line gives its left-to-right */
  left: number
  right: number
  /** the fold's axis against the body's left-to-right: +1 a knee (the shin goes back), -1 an elbow (the forearm comes
   *  forward) */
  sign: 1 | -1
  /** the axis is the fold's own, carried from step to step (an elbow), not the body's left-to-right (a knee) */
  own: boolean
}

export interface RagdollDef {
  names: readonly string[]
  /** m: the points at rest, x y z each */
  rest: Float64Array
  /** m: each point's radius against the floor and the walls */
  radius: Float64Array
  /** each point's mass (relative) */
  mass: Float64Array
  links: Link[]
  hinges: Hinge[]
  /** the body's own frames for its tone (the first its root, the one `upright` stands up), and the frame each point's
   *  target is held in */
  frames?: { list: Frame[]; of: Uint8Array }
}

/** A frame on the body: the point at its origin, one above it (its up), and its left and right points (its
 *  left-to-right). */
export interface Frame {
  origin: number
  up: number
  left: number
  right: number
}

/** Frame `k` of `def`'s body in the points `p`: its origin (x y z) and its axes, left, up and forward (x y z each,
 *  unit), into `out` from `at` (12 numbers). */
export function frameOf(def: RagdollDef, p: ArrayLike<number>, k: number, out: Float64Array | number[], at = 0): void {
  const f = def.frames?.list[k]
  if (!f) throw new Error('the body has no such frame')
  const o = f.origin * 3
  let xx = p[f.left * 3] - p[f.right * 3]
  let xy = p[f.left * 3 + 1] - p[f.right * 3 + 1]
  let xz = p[f.left * 3 + 2] - p[f.right * 3 + 2]
  const xl = Math.sqrt(xx * xx + xy * xy + xz * xz) || 1
  xx /= xl
  xy /= xl
  xz /= xl
  let yx = p[f.up * 3] - p[o]
  let yy = p[f.up * 3 + 1] - p[o + 1]
  let yz = p[f.up * 3 + 2] - p[o + 2]
  const d = yx * xx + yy * xy + yz * xz
  yx -= xx * d
  yy -= xy * d
  yz -= xz * d
  const yl = Math.sqrt(yx * yx + yy * yy + yz * yz) || 1
  out[at] = p[o]
  out[at + 1] = p[o + 1]
  out[at + 2] = p[o + 2]
  out[at + 3] = xx
  out[at + 4] = xy
  out[at + 5] = xz
  yx /= yl
  yy /= yl
  yz /= yl
  out[at + 6] = yx
  out[at + 7] = yy
  out[at + 8] = yz
  // forward: left x up
  out[at + 9] = xy * yz - xz * yy
  out[at + 10] = xz * yx - xx * yz
  out[at + 11] = xx * yy - xy * yx
}

/** The points `p` each in its own frame on the body (`frameOf`), into `out`: a target shape for `Ragdoll.setShape`. */
export function shapeOf(def: RagdollDef, p: ArrayLike<number>, out: Float64Array): Float64Array {
  const fr = def.frames
  if (!fr) throw new Error('the body has no frames')
  const f = new Float64Array(12 * fr.list.length)
  for (let k = 0; k < fr.list.length; k++) frameOf(def, p, k, f, k * 12)
  for (let i = 0; i < def.names.length; i++) {
    const o = fr.of[i] * 12
    const dx = p[i * 3] - f[o]
    const dy = p[i * 3 + 1] - f[o + 1]
    const dz = p[i * 3 + 2] - f[o + 2]
    out[i * 3] = dx * f[o + 3] + dy * f[o + 4] + dz * f[o + 5]
    out[i * 3 + 1] = dx * f[o + 6] + dy * f[o + 7] + dz * f[o + 8]
    out[i * 3 + 2] = dx * f[o + 9] + dy * f[o + 10] + dz * f[o + 11]
  }
  return out
}

/** m: the box the points stay in; the floor is min[1] */
export interface Box {
  min: [number, number, number]
  max: [number, number, number]
}

export const PHYSICS = {
  /** s: one step of the simulation, whatever the screen's frame rate */
  step: 1 / 240,
  /** steps one frame may take at most (a slow frame drops the rest, rather than falling further behind) */
  maxSteps: 12,
  /** m/sÂ² */
  gravity: 9.81,
  /** share of a point's speed kept from one step to the next */
  damping: 0.996,
  /** rounds of the links, hinges and box each step */
  iterations: 16,
  /** share of a point's sliding the floor takes off each step it touches it */
  friction: 0.35,
  /** share of a point's speed into the floor or a wall it bounces back with */
  bounce: 0.12,
  wallBounce: 0.3,
  /** m/s: no point moves faster (a wild throw) */
  maxSpeed: 11,
  /** share of the way to its target a grabbed point goes each step */
  grab: 0.32,
  /** m/s: below this, every point, the body is still */
  restSpeed: 0.12,
  /** m: a knee or an elbow kept this far off straight, so it always folds the right way */
  hingeMargin: 0.003,
  /** a fold this clear (the sine of its angle) sets an elbow's axis; less, and the axis it had is kept */
  hingeClear: 0.15,
  /** m/s: a point on the floor sliding slower than this stops (the floor's grip) */
  grip: 0.08,
  /** share of a tone's pull that moves a point without speeding it up (the rest becomes its speed, spring-like) */
  toneKeep: 0.85,
  /** how strongly a point's tone damps its swing about the body's own motion (times its tone, each step) */
  toneDamp: 1.2,
}

const EPS = 1e-9

export class Ragdoll {
  readonly def: RagdollDef
  readonly n: number
  readonly pos: Float64Array
  readonly prev: Float64Array
  readonly box: Box
  /** s the body has been still (every point slower than `restSpeed`); 0 while it moves or is held */
  still = 0
  /** s since the body was last let go (or started) */
  free = 0
  /** the grabbed point, or -1 */
  grabbed = -1
  /** the fastest point at the last step (m/s) */
  speed = 0
  /** asleep (`sleep`): every point held where it is, no step moves it, until a grab, a push or new positions wake it */
  asleep = false
  /** 0..1: a share of every point's speed taken off each step, on top of `PHYSICS.damping` (0: none; a body lying on
   *  the floor is let settle with it, puppet.ts: its rocking, sliding and swaying die away). Braking a fall alone, or
   *  the floor's way alone, unbalances the links' pull on one another and can set a limb flailing (measured), so it
   *  takes the same share every way. */
  brake = 0
  /** each point's tone: the share of the way to its target it is pulled each step (0: limp, as with no shape) */
  readonly tone: Float64Array
  /** 0..1: how far the body's frame is stood upright over `anchor` for its tone (0: its own frame) */
  upright = 0
  /** m: where `upright` puts the frame's origin */
  readonly anchor = new Float64Array(3)
  /** the left-to-right `upright` turns the frame to (unit, level): the way it faces as it stands */
  readonly anchorLeft = new Float64Array([1, 0, 0])
  /** the target shape, in the body's own frame (`shapeOf`), or null: no tone */
  private shape: Float64Array | null = null
  /** the body's frames this step, 12 numbers each (`frameOf`) */
  private readonly frame: Float64Array
  private readonly pull: Float64Array
  /** the body's middle, and the turn its tone's pulls are evened out by (scratch, each step) */
  private readonly mid = new Float64Array(3)
  private readonly spin = new Float64Array(3)
  private readonly inv: Float64Array
  private readonly target = new Float64Array(3)
  /** each hinge's axis, x y z each (unit) */
  private readonly axes: Float64Array
  private acc = 0

  constructor(def: RagdollDef, box: Box) {
    this.def = def
    this.n = def.names.length
    this.pos = new Float64Array(def.rest)
    this.prev = new Float64Array(def.rest)
    this.inv = new Float64Array(this.n)
    for (let i = 0; i < this.n; i++) this.inv[i] = 1 / def.mass[i]
    this.box = { min: [...box.min], max: [...box.max] }
    this.axes = new Float64Array(def.hinges.length * 3)
    this.tone = new Float64Array(this.n)
    this.pull = new Float64Array(this.n * 3)
    this.frame = new Float64Array(12 * (def.frames?.list.length ?? 0))
    this.initAxes()
  }

  /** The shape the body's tone pulls toward (`shapeOf`; kept, not copied), or null for none. */
  setShape(shape: Float64Array | null): void {
    if (shape && !this.def.frames) throw new Error('the body has no frames')
    this.shape = shape
  }

  /** Put the points at `p` (x y z each), still unless `v` (m/s, x y z each) gives their speeds. */
  setPositions(p: ArrayLike<number>, v?: ArrayLike<number>): void {
    const dt = PHYSICS.step
    for (let i = 0; i < this.n * 3; i++) {
      this.pos[i] = p[i]
      this.prev[i] = p[i] - (v ? v[i] * dt : 0)
    }
    this.still = 0
    this.free = 0
    this.acc = 0
    this.asleep = false
    this.initAxes()
  }

  /** Hold every point where it is, its speed none, until woken (`wake`, or a grab, a push, new positions): a body that
   *  has settled lies perfectly still, rather than trembling by the solver's last fractions of a millimetre. */
  sleep(): void {
    this.prev.set(this.pos)
    this.speed = 0
    this.asleep = true
  }

  wake(): void {
    this.asleep = false
  }

  /** Hinge k's fold axis (unit), into `out` (x y z). */
  axis(k: number, out: number[]): number[] {
    out[0] = this.axes[k * 3]
    out[1] = this.axes[k * 3 + 1]
    out[2] = this.axes[k * 3 + 2]
    return out
  }

  /** Each hinge's axis from the points as they are: its fold's, if it is clearly folded, else the body's
   *  left-to-right. */
  private initAxes(): void {
    const { pos, axes } = this
    const hinges = this.def.hinges
    for (let k = 0; k < hinges.length; k++) {
      const h = hinges[k]
      const o = k * 3
      const sx = pos[h.left * 3] - pos[h.right * 3]
      const sy = pos[h.left * 3 + 1] - pos[h.right * 3 + 1]
      const sz = pos[h.left * 3 + 2] - pos[h.right * 3 + 2]
      const sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1
      axes[o] = (sx / sl) * h.sign
      axes[o + 1] = (sy / sl) * h.sign
      axes[o + 2] = (sz / sl) * h.sign
      if (h.own) this.followFold(k, true)
    }
  }

  /** An elbow's axis to its fold, if the fold is clear and the same way round (or, `any`, whichever way). */
  private followFold(k: number, any = false): void {
    const { pos, axes } = this
    const h = this.def.hinges[k]
    const r = h.root * 3
    const m = h.mid * 3
    const e = h.end * 3
    const ux = pos[m] - pos[r]
    const uy = pos[m + 1] - pos[r + 1]
    const uz = pos[m + 2] - pos[r + 2]
    const vx = pos[e] - pos[m]
    const vy = pos[e + 1] - pos[m + 1]
    const vz = pos[e + 2] - pos[m + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz)
    const ul = Math.sqrt(ux * ux + uy * uy + uz * uz)
    const vl = Math.sqrt(vx * vx + vy * vy + vz * vz)
    const o = k * 3
    if (nl > PHYSICS.hingeClear * ul * vl && (any || nx * axes[o] + ny * axes[o + 1] + nz * axes[o + 2] > 0)) {
      axes[o] = nx / nl
      axes[o + 1] = ny / nl
      axes[o + 2] = nz / nl
      return
    }
    // nearly straight: the axis it had, kept across the upper bone
    if (ul < EPS) return
    const d = (axes[o] * ux + axes[o + 1] * uy + axes[o + 2] * uz) / (ul * ul)
    const ax = axes[o] - ux * d
    const ay = axes[o + 1] - uy * d
    const az = axes[o + 2] - uz * d
    const al = Math.sqrt(ax * ax + ay * ay + az * az)
    if (al < 1e-6) return
    axes[o] = ax / al
    axes[o + 1] = ay / al
    axes[o + 2] = az / al
  }

  /** Add `v` (m/s) to point i's speed. */
  push(i: number, vx: number, vy: number, vz: number): void {
    const dt = PHYSICS.step
    this.prev[i * 3] -= vx * dt
    this.prev[i * 3 + 1] -= vy * dt
    this.prev[i * 3 + 2] -= vz * dt
    this.still = 0
    this.asleep = false
  }

  grab(i: number): void {
    this.asleep = false
    this.grabbed = i
    this.target[0] = this.pos[i * 3]
    this.target[1] = this.pos[i * 3 + 1]
    this.target[2] = this.pos[i * 3 + 2]
    this.still = 0
  }

  /** The grabbed point's target (m), kept inside the box. */
  drag(x: number, y: number, z: number): void {
    if (this.grabbed < 0) return
    const r = this.def.radius[this.grabbed]
    const { min, max } = this.box
    this.target[0] = clamp(x, min[0] + r, max[0] - r)
    this.target[1] = clamp(y, min[1] + r, max[1] - r)
    this.target[2] = clamp(z, min[2] + r, max[2] - r)
  }

  release(): void {
    this.grabbed = -1
    this.free = 0
    this.still = 0
  }

  /** Run the simulation on by `dt` s of the screen's time, in whole steps (the rest carried to the next call).
   *  Returns the steps taken. */
  update(dt: number): number {
    this.acc += Math.min(Math.max(dt, 0), 0.25)
    let n = 0
    while (this.acc >= PHYSICS.step && n < PHYSICS.maxSteps) {
      this.step()
      this.acc -= PHYSICS.step
      n++
    }
    if (n === PHYSICS.maxSteps) this.acc = 0
    return n
  }

  /** One step of `PHYSICS.step` s. */
  step(): void {
    const { pos, prev, inv, n } = this
    const dt = PHYSICS.step
    if (this.asleep) {
      // held where it lies: time passes, nothing moves
      this.speed = 0
      this.free += dt
      this.still += dt
      return
    }
    const g = PHYSICS.gravity * dt * dt
    const vmax = PHYSICS.maxSpeed * dt
    const damp = PHYSICS.damping * (1 - this.brake)
    const held = this.grabbed

    // integrate: each point carries on at its speed, and falls
    for (let i = 0; i < n; i++) {
      const o = i * 3
      if (i === held) {
        // the held point goes a share of the way to its target, spring-like; its last move is its speed when let go
        for (let c = 0; c < 3; c++) {
          prev[o + c] = pos[o + c]
          pos[o + c] += (this.target[c] - pos[o + c]) * PHYSICS.grab
        }
        continue
      }
      let vx = (pos[o] - prev[o]) * damp
      let vy = (pos[o + 1] - prev[o + 1]) * damp
      let vz = (pos[o + 2] - prev[o + 2]) * damp
      const v = Math.hypot(vx, vy, vz)
      if (v > vmax) {
        const s = vmax / v
        vx *= s
        vy *= s
        vz *= s
      }
      prev[o] = pos[o]
      prev[o + 1] = pos[o + 1]
      prev[o + 2] = pos[o + 2]
      pos[o] += vx
      pos[o + 1] += vy - g
      pos[o + 2] += vz
    }

    // the body's tone, toward its shape
    if (this.shape) this.drive()

    // the held point weighs nothing to the rest: it is not moved by them
    const heldInv = held >= 0 ? inv[held] : 0
    if (held >= 0) inv[held] = 0
    const { links, hinges } = this.def
    for (let it = 0; it < PHYSICS.iterations; it++) {
      for (let k = 0; k < links.length; k++) this.solveLink(links[k])
      for (let k = 0; k < hinges.length; k++) this.solveHinge(k)
      this.collide()
    }
    if (held >= 0) inv[held] = heldInv
    for (let k = 0; k < hinges.length; k++) if (hinges[k].own) this.followFold(k)

    // the floor's friction and bounce, the walls' bounce; how fast the fastest point goes
    const r = this.def.radius
    const { min, max } = this.box
    const grip = PHYSICS.grip * dt
    let fastest = 0
    for (let i = 0; i < n; i++) {
      const o = i * 3
      if (i !== held) {
        if (pos[o + 1] <= min[1] + r[i] + 1e-5) {
          // the floor's grip: a slow slide stops where it is; a faster one is slowed
          const sx = pos[o] - prev[o]
          const sz = pos[o + 2] - prev[o + 2]
          if (sx * sx + sz * sz < grip * grip) {
            pos[o] = prev[o]
            pos[o + 2] = prev[o + 2]
          } else {
            prev[o] += sx * PHYSICS.friction
            prev[o + 2] += sz * PHYSICS.friction
          }
          const vy = pos[o + 1] - prev[o + 1]
          if (vy < 0) prev[o + 1] = pos[o + 1] + vy * PHYSICS.bounce
        }
        for (let c = 0; c <= 2; c += 2) {
          const v = pos[o + c] - prev[o + c]
          if ((v < 0 && pos[o + c] <= min[c] + r[i] + 1e-5) || (v > 0 && pos[o + c] >= max[c] - r[i] - 1e-5)) {
            prev[o + c] = pos[o + c] + v * PHYSICS.wallBounce
          }
        }
        const vy = pos[o + 1] - prev[o + 1]
        if (vy > 0 && pos[o + 1] >= max[1] - r[i] - 1e-5) prev[o + 1] = pos[o + 1] + vy * PHYSICS.wallBounce
      }
      const s = Math.hypot(pos[o] - prev[o], pos[o + 1] - prev[o + 1], pos[o + 2] - prev[o + 2]) / dt
      if (s > fastest) fastest = s
    }
    this.speed = fastest
    this.free += dt
    this.still = held < 0 && fastest < PHYSICS.restSpeed ? this.still + dt : 0
  }

  /** Each point a share of the way (its tone) toward where the shape puts it in its frame on the body, the root frame
   *  stood upright over `anchor` as far as `upright` says. In its own frames the pulls are evened out across the
   *  body's mass (they move and turn none of it as a whole); each point's swing about the body's mean motion is damped
   *  by its tone. */
  private drive(): void {
    const { pos, prev, n, tone, frame: f, pull } = this
    const shape = this.shape!
    const mass = this.def.mass
    const held = this.grabbed
    const frames = this.def.frames!
    for (let k = 0; k < frames.list.length; k++) frameOf(this.def, pos, k, f, k * 12)
    const u = this.upright
    if (u > 0) {
      // up toward the world's up, left across it, forward from the two
      let yx = f[6] * (1 - u)
      let yy = f[7] * (1 - u) + u
      let yz = f[8] * (1 - u)
      const yl = Math.sqrt(yx * yx + yy * yy + yz * yz) || 1
      yx /= yl
      yy /= yl
      yz /= yl
      // left toward the way it is to face, then square to up
      const al = this.anchorLeft
      let xx = f[3] + (al[0] - f[3]) * u
      let xy = f[4] + (al[1] - f[4]) * u
      let xz = f[5] + (al[2] - f[5]) * u
      const d = xx * yx + xy * yy + xz * yz
      xx -= yx * d
      xy -= yy * d
      xz -= yz * d
      const xl = Math.sqrt(xx * xx + xy * xy + xz * xz)
      if (xl > 1e-6) {
        xx /= xl
        xy /= xl
        xz /= xl
        f[3] = xx
        f[4] = xy
        f[5] = xz
        f[6] = yx
        f[7] = yy
        f[8] = yz
        f[9] = xy * yz - xz * yy
        f[10] = xz * yx - xx * yz
        f[11] = xx * yy - xy * yx
      }
      for (let c = 0; c < 3; c++) f[c] += (this.anchor[c] - f[c]) * u
    }
    // each point's pull, and the body's mean pull and speed
    let mx = 0
    let my = 0
    let mz = 0
    let vx = 0
    let vy = 0
    let vz = 0
    let mw = 0
    for (let i = 0; i < n; i++) {
      const o = i * 3
      if (i === held) {
        pull[o] = pull[o + 1] = pull[o + 2] = 0
        continue
      }
      const lx = shape[o]
      const ly = shape[o + 1]
      const lz = shape[o + 2]
      const k = tone[i]
      const a = frames.of[i] * 12
      pull[o] = (f[a] + f[a + 3] * lx + f[a + 6] * ly + f[a + 9] * lz - pos[o]) * k
      pull[o + 1] = (f[a + 1] + f[a + 4] * lx + f[a + 7] * ly + f[a + 10] * lz - pos[o + 1]) * k
      pull[o + 2] = (f[a + 2] + f[a + 5] * lx + f[a + 8] * ly + f[a + 11] * lz - pos[o + 2]) * k
      const w = mass[i]
      mx += pull[o] * w
      my += pull[o + 1] * w
      mz += pull[o + 2] * w
      vx += (pos[o] - prev[o]) * w
      vy += (pos[o + 1] - prev[o + 1]) * w
      vz += (pos[o + 2] - prev[o + 2]) * w
      mw += w
    }
    if (mw <= 0) return
    // in its own frame the body's tone moves none of it as a whole, and turns none of it: the pulls' mean, and their
    // turn about the body's middle, taken out; stood upright, it holds it up
    const even = (1 - u) / mw
    mx *= even
    my *= even
    mz *= even
    // the swing damped about the body's own motion; stood upright, the body's motion too
    vx *= even
    vy *= even
    vz *= even
    const w = this.spin
    w[0] = w[1] = w[2] = 0
    if (u < 1) this.turnOf(mx, my, mz, 1 - u)
    const cx = this.mid[0]
    const cy = this.mid[1]
    const cz = this.mid[2]
    const keep = PHYSICS.toneKeep
    for (let i = 0; i < n; i++) {
      if (i === held) continue
      const o = i * 3
      const rx = pos[o] - cx
      const ry = pos[o + 1] - cy
      const rz = pos[o + 2] - cz
      const px = pull[o] - mx - (w[1] * rz - w[2] * ry)
      const py = pull[o + 1] - my - (w[2] * rx - w[0] * rz)
      const pz = pull[o + 2] - mz - (w[0] * ry - w[1] * rx)
      pos[o] += px
      pos[o + 1] += py
      pos[o + 2] += pz
      prev[o] += px * keep
      prev[o + 1] += py * keep
      prev[o + 2] += pz * keep
      const c = Math.min(1, PHYSICS.toneDamp * tone[i])
      prev[o] += (pos[o] - prev[o] - vx) * c
      prev[o + 1] += (pos[o + 1] - prev[o + 1] - vy) * c
      prev[o + 2] += (pos[o + 2] - prev[o + 2] - vz) * c
    }
  }

  /** The turn (a small rotation, x y z, into `spin`) the pulls less their mean `m` give the body about its middle (into
   *  `mid`), times `k`: their angular impulse over the body's inertia. */
  private turnOf(mx: number, my: number, mz: number, k: number): void {
    const { pos, pull, n, mid, spin } = this
    const mass = this.def.mass
    const held = this.grabbed
    let cx = 0
    let cy = 0
    let cz = 0
    let mw = 0
    for (let i = 0; i < n; i++) {
      if (i === held) continue
      cx += pos[i * 3] * mass[i]
      cy += pos[i * 3 + 1] * mass[i]
      cz += pos[i * 3 + 2] * mass[i]
      mw += mass[i]
    }
    cx /= mw
    cy /= mw
    cz /= mw
    mid[0] = cx
    mid[1] = cy
    mid[2] = cz
    // the angular impulse L, and the inertia I (symmetric: xx yy zz xy xz yz)
    let lx = 0
    let ly = 0
    let lz = 0
    let ixx = 0
    let iyy = 0
    let izz = 0
    let ixy = 0
    let ixz = 0
    let iyz = 0
    for (let i = 0; i < n; i++) {
      if (i === held) continue
      const o = i * 3
      const m = mass[i]
      const rx = pos[o] - cx
      const ry = pos[o + 1] - cy
      const rz = pos[o + 2] - cz
      const dx = pull[o] - mx
      const dy = pull[o + 1] - my
      const dz = pull[o + 2] - mz
      lx += m * (ry * dz - rz * dy)
      ly += m * (rz * dx - rx * dz)
      lz += m * (rx * dy - ry * dx)
      ixx += m * (ry * ry + rz * rz)
      iyy += m * (rx * rx + rz * rz)
      izz += m * (rx * rx + ry * ry)
      ixy -= m * rx * ry
      ixz -= m * rx * rz
      iyz -= m * ry * rz
    }
    // I^-1 L, by the adjugate
    const a = iyy * izz - iyz * iyz
    const b = ixz * iyz - ixy * izz
    const c = ixy * iyz - ixz * iyy
    const det = ixx * a + ixy * b + ixz * c
    if (Math.abs(det) < 1e-12) return
    const d = ixx * izz - ixz * ixz
    const e = ixy * ixz - ixx * iyz
    const f = ixx * iyy - ixy * ixy
    const s = k / det
    spin[0] = (a * lx + b * ly + c * lz) * s
    spin[1] = (b * lx + d * ly + e * lz) * s
    spin[2] = (c * lx + e * ly + f * lz) * s
  }

  private solveLink(l: Link): void {
    const { pos, inv } = this
    const wa = inv[l.a]
    const wb = inv[l.b]
    const w = wa + wb
    if (w <= 0) return
    const a = l.a * 3
    const b = l.b * 3
    const dx = pos[b] - pos[a]
    const dy = pos[b + 1] - pos[a + 1]
    const dz = pos[b + 2] - pos[a + 2]
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz)
    if (d < EPS) return
    const to = d < l.min ? l.min : d > l.max ? l.max : d
    if (to === d) return
    const s = ((d - to) / (d * w)) * l.k
    pos[a] += dx * s * wa
    pos[a + 1] += dy * s * wa
    pos[a + 2] += dz * s * wa
    pos[b] -= dx * s * wb
    pos[b + 1] -= dy * s * wb
    pos[b + 2] -= dz * s * wb
  }

  private solveHinge(k: number): void {
    const { pos, inv, axes } = this
    const h = this.def.hinges[k]
    const r = h.root * 3
    const m = h.mid * 3
    const e = h.end * 3
    // the line from the root to the end, and the fold's axis
    const dx = pos[e] - pos[r]
    const dy = pos[e + 1] - pos[r + 1]
    const dz = pos[e + 2] - pos[r + 2]
    let ax: number
    let ay: number
    let az: number
    if (h.own) {
      ax = axes[k * 3]
      ay = axes[k * 3 + 1]
      az = axes[k * 3 + 2]
    } else {
      ax = (pos[h.left * 3] - pos[h.right * 3]) * h.sign
      ay = (pos[h.left * 3 + 1] - pos[h.right * 3 + 1]) * h.sign
      az = (pos[h.left * 3 + 2] - pos[h.right * 3 + 2]) * h.sign
    }
    // the side the middle point keeps to: line x axis
    let fx = dy * az - dz * ay
    let fy = dz * ax - dx * az
    let fz = dx * ay - dy * ax
    const fl = Math.sqrt(fx * fx + fy * fy + fz * fz)
    const dl2 = dx * dx + dy * dy + dz * dz
    // the line along the axis: no side to keep to
    if (dl2 < EPS || fl < 0.05 * Math.sqrt(dl2 * (ax * ax + ay * ay + az * az))) return
    fx /= fl
    fy /= fl
    fz /= fl
    // the middle point off the line
    const kx = pos[m] - pos[r]
    const ky = pos[m + 1] - pos[r + 1]
    const kz = pos[m + 2] - pos[r + 2]
    const t = (kx * dx + ky * dy + kz * dz) / dl2
    const side = (kx - dx * t) * fx + (ky - dy * t) * fy + (kz - dz * t) * fz
    const need = PHYSICS.hingeMargin - side
    if (need <= 0) return
    // move the middle point over, and the two ends the other way, by their weights
    const wm = inv[h.mid]
    const we = (inv[h.root] + inv[h.end]) * 0.5
    const w = wm + we
    if (w <= 0) return
    const cx = fx * need
    const cy = fy * need
    const cz = fz * need
    const km = wm / w
    const ke = we / w
    pos[m] += cx * km
    pos[m + 1] += cy * km
    pos[m + 2] += cz * km
    const kr = inv[h.root] > 0 ? ke : 0
    const kd = inv[h.end] > 0 ? ke : 0
    pos[r] -= cx * kr
    pos[r + 1] -= cy * kr
    pos[r + 2] -= cz * kr
    pos[e] -= cx * kd
    pos[e + 1] -= cy * kd
    pos[e + 2] -= cz * kd
  }

  private collide(): void {
    const { pos, inv, n } = this
    const r = this.def.radius
    const { min, max } = this.box
    for (let i = 0; i < n; i++) {
      if (inv[i] === 0) continue
      const o = i * 3
      for (let c = 0; c < 3; c++) {
        const lo = min[c] + r[i]
        const hi = max[c] - r[i]
        if (pos[o + c] < lo) pos[o + c] = lo
        else if (pos[o + c] > hi) pos[o + c] = hi
      }
    }
  }
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

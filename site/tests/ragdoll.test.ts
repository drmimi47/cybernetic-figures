import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { solveLegs } from '../src/pose/moves'
import { BIT, CLAMPED, clampPose, fullSpec, readPose, writeJoint, type FullSpec } from '../src/ragdoll/angles'
import { P, POINTS, RigMapper, pointsOf, ragdollBody } from '../src/ragdoll/body'
import { AIR_CLEAR, FADE, HOLD_AIR_S, canPress, dollStep, fadeOut, fadeState, stepAir, stepFade } from '../src/ragdoll/fade'
import { classifyPress, PRESS } from '../src/ragdoll/press'
import { BRACE, CATCH, HELD, Puppet, REST_S } from '../src/ragdoll/puppet'
import {
  IDLE_S,
  KICK_S,
  MOOD,
  PERK_S,
  ROCK,
  SAD_IN_S,
  clipAt,
  flightAt,
  idleState,
  kickPlan,
  leave,
  planKick,
  rockAt,
  rockAt0,
  rockLocal,
  stepIdle,
  wake,
  type ClipAt,
  type Flight,
  type IdleInput,
  type World,
} from '../src/ragdoll/idle'
import { REACTIONS, STAND, STANCE, bake, lengthOf, reactionAt, reactionFor, sample } from '../src/ragdoll/react'
import { rayToSegment, spotOf } from '../src/ragdoll/spot'
import { rockGeometry } from '../src/ragdoll/rock'
import { KICK, KICK_CONTACT, MOOD_CLIPS, PERK, SAD, SAD_IN, SIGH } from '../src/ragdoll/sad'
import { PHYSICS, Ragdoll, shapeOf, type Box } from '../src/ragdoll/solver'
import * as WAVE_MODULE from '../src/ragdoll/wave'
import { LOOK, STILL_T, TURN, WAVE, facing, handUp, lookInto, wavePose } from '../src/ragdoll/wave'
import { POSABLE_COPY } from '../src/sections/posableCopy'
import { BODIES } from '../src/three/body'
import { LIMITS, POSES, applyPose, blankPose, evalPose, outOfLimits, type PoseSpec, type Range } from '../src/three/poses'
import { JOINTS, Rig } from '../src/three/rig'

/** The Posable section's ragdoll (src/ragdoll/): the lay figure's points held in shape by links and hinges, a floor
 *  and walls round it, a grab that pulls one point and throws it when let go; the points mapped back onto the rig; the
 *  wave it greets the reader with; its joint turns read back as angles and held to the rig's limits; its tone (a
 *  powered ragdoll); the fade that takes a figure lying still (or held up too long) away and brings a fresh one; the
 *  reactions a click plays; and a click told from a drag. */

const BOX: Box = { min: [-0.95, 0, -0.8], max: [0.95, 2.0, 0.8] }
const body = ragdollBody(BODIES.adult)
const { def } = body
const n = POINTS.length

const dist = (p: Float64Array, a: number, b: number) =>
  Math.hypot(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2])

/** steps of the simulation for `s` seconds, `each` called after every one */
function run(d: Ragdoll, s: number, each?: (d: Ragdoll) => void) {
  const steps = Math.round(s / PHYSICS.step)
  for (let i = 0; i < steps; i++) {
    d.step()
    each?.(d)
  }
}

/** A fling: grab the head, haul it up and across, let go at speed. */
function fling(d: Ragdoll, dir: [number, number, number] = [1, 0.4, 0.3], each?: (d: Ragdoll) => void) {
  d.grab(P.skull)
  const p0 = [d.pos[P.skull * 3], d.pos[P.skull * 3 + 1], d.pos[P.skull * 3 + 2]]
  // over half a second, speeding up all the way, as a hand flings
  const steps = Math.round(0.5 / PHYSICS.step)
  for (let i = 1; i <= steps; i++) {
    const k = i / steps
    d.drag(p0[0] + dir[0] * 1.6 * k * k, p0[1] + dir[1] * 1.6 * k * k, p0[2] + dir[2] * 1.6 * k * k)
    d.step()
    each?.(d)
  }
  d.release()
}

const standing = () => new Ragdoll(def, BOX)

describe('the ragdoll body', () => {
  it('stands inside the box at rest, on the floor', () => {
    let low = Infinity
    for (let i = 0; i < n; i++) low = Math.min(low, def.rest[i * 3 + 1] - def.radius[i])
    expect(low).toBeGreaterThan(-0.03)
    expect(low).toBeLessThan(0.03)
  })

  it('has every range wide enough for its rest', () => {
    for (const l of def.links) {
      const d = dist(def.rest, l.a, l.b)
      expect(d).toBeGreaterThanOrEqual(l.min - 1e-9)
      expect(d).toBeLessThanOrEqual(l.max + 1e-9)
    }
  })
})

describe('the solver', () => {
  it('holds the bones and rigid parts at their lengths through a fling and after it', () => {
    const d = standing()
    let worst = 0
    const check = (x: Ragdoll) => {
      for (const l of def.links) {
        if (l.min !== l.max) continue
        worst = Math.max(worst, Math.abs(dist(x.pos, l.a, l.b) - l.min) / l.min)
      }
    }
    fling(d, [1, 0.5, 0.4], check)
    run(d, 4, check)
    // within 4% while it is hauled and thrown, within 1% once it has landed
    expect(worst).toBeLessThan(0.04)
    worst = 0
    run(d, 2, check)
    expect(worst).toBeLessThan(0.01)
  })

  it('comes to rest on the floor and does not sink into it', () => {
    const d = standing()
    // a nudge at the chest: it falls over
    d.push(P.sternum, 0.6, 0, 0.3)
    let deepest = Infinity
    run(d, 9, (x) => {
      for (let i = 0; i < n; i++) deepest = Math.min(deepest, x.pos[i * 3 + 1] - def.radius[i])
    })
    expect(deepest).toBeGreaterThanOrEqual(-1e-9)
    expect(d.still).toBeGreaterThan(3)
    // lying, not standing
    expect(d.pos[P.skull * 3 + 1]).toBeLessThan(0.5)
  })

  it('keeps the joints in their limits: knees and elbows fold one way, no joint past its range', () => {
    const d = standing()
    let worstRange = 0
    let worstHinge = 0
    let worstBend = 0
    const check = (x: Ragdoll) => {
      for (const l of def.links) {
        if (l.min === l.max) continue
        const dd = dist(x.pos, l.a, l.b)
        worstRange = Math.max(worstRange, (l.min - dd) / l.min, (dd - l.max) / l.max)
      }
      def.hinges.forEach((h, k) => {
        const p = x.pos
        const v = (i: number) => new THREE.Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
        const r = v(h.root)
        const m = v(h.mid)
        const e = v(h.end)
        const line = e.clone().sub(r)
        // the fold's axis: a knee's the hips' left-to-right, an elbow's its own fold, carried from step to step
        const axis = h.own ? new THREE.Vector3().fromArray(x.axis(k, [0, 0, 0])) : v(h.left).sub(v(h.right)).multiplyScalar(h.sign)
        const f = line.clone().cross(axis)
        if (f.length() < 0.05 * line.length() * axis.length()) return
        f.normalize()
        const off = m.clone().sub(r)
        off.addScaledVector(line, -off.dot(line) / line.lengthSq())
        worstHinge = Math.max(worstHinge, -off.dot(f))
        // the fold itself: never past 150 degrees (the rig's limit)
        const bend = m.clone().sub(r).angleTo(e.clone().sub(m))
        worstBend = Math.max(worstBend, THREE.MathUtils.radToDeg(bend))
      })
    }
    fling(d, [1, 0.6, 0.2], check)
    run(d, 1.5, check)
    fling(d, [-1, 0.3, -0.5], check)
    run(d, 1.5, check)
    d.grab(P.ankleL)
    d.drag(0.4, 1.9, 0.2)
    run(d, 1.5, check)
    d.release()
    run(d, 2, check)
    expect(worstRange).toBeLessThan(0.05)
    expect(worstHinge).toBeLessThan(0.012)
    expect(worstBend).toBeLessThan(156)
  })

  it('is the same every time for the same inputs at its fixed step', () => {
    const go = () => {
      const d = standing()
      fling(d, [0.8, 0.5, -0.6])
      d.update(1.3)
      d.update(0.016)
      d.update(0.05)
      run(d, 2)
      return Array.from(d.pos)
    }
    expect(go()).toEqual(go())
  })

  it('takes whole steps whatever the frame time, carrying the rest', () => {
    const d = standing()
    expect(d.update(PHYSICS.step * 0.6)).toBe(0)
    expect(d.update(PHYSICS.step * 0.6)).toBe(1)
    expect(d.update(1)).toBe(PHYSICS.maxSteps)
  })

  it('stays inside the box however hard it is thrown', () => {
    for (const dir of [
      [1, 0.2, 0],
      [-1, 0.2, 0],
      [0, 0.2, 1],
      [0, 0.2, -1],
      [0, 1, 0],
      [0.7, -0.4, 0.7],
    ] as [number, number, number][]) {
      const d = standing()
      let out = 0
      const check = (x: Ragdoll) => {
        for (let i = 0; i < n; i++) {
          const r = def.radius[i]
          for (let c = 0; c < 3; c++) {
            const v = x.pos[i * 3 + c]
            out = Math.max(out, BOX.min[c] + r - v, v - (BOX.max[c] - r))
          }
        }
      }
      fling(d, dir, check)
      run(d, 3, check)
      expect(out).toBeLessThan(1e-9)
    }
  })

  it('carries a throw on after it is let go', () => {
    const d = standing()
    const middle = () => {
      let x = 0
      for (let i = 0; i < n; i++) x += d.pos[i * 3] * def.mass[i]
      return x / def.mass.reduce((a, b) => a + b, 0)
    }
    // a short, quick haul by the chest, well clear of the walls, let go at speed
    d.grab(P.sternum)
    const x = d.pos[P.sternum * 3]
    const y = d.pos[P.sternum * 3 + 1]
    const steps = Math.round(0.25 / PHYSICS.step)
    for (let i = 1; i <= steps; i++) {
      d.drag(x - 0.6 + 0.9 * (i / steps) ** 2, y + 0.1, 0)
      d.step()
    }
    d.release()
    const x0 = middle()
    run(d, 0.1)
    // the body's middle flies on the way it was thrown
    expect(middle() - x0).toBeGreaterThan(0.08)
  })
})

describe('the points back on the rig', () => {
  it('poses the rig to the points it was read from', () => {
    const rig = new Rig(BODIES.adult)
    rig.j.root.position.set(0.2, 0, -0.1)
    rig.j.root.rotation.y = 0.6
    applyPose(rig, evalPose(wavePose(1.1), rig))
    rig.update()
    const pts = pointsOf(rig, body.specs, new Float64Array(n * 3))
    const want = POINTS.map((_, i) => new THREE.Vector3(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]))
    const mapper = new RigMapper(def.rest, rig)
    mapper.init(rig)
    mapper.apply(pts, rig)
    const got = pointsOf(rig, body.specs, new Float64Array(n * 3))
    want.forEach((w, i) => {
      expect(w.distanceTo(new THREE.Vector3(got[i * 3], got[i * 3 + 1], got[i * 3 + 2]))).toBeLessThan(0.01)
    })
  })

  it('follows a flung body, limb by limb, without flipping a limb round', () => {
    const rig = new Rig(BODIES.adult)
    rig.update()
    const mapper = new RigMapper(def.rest, rig)
    mapper.init(rig)
    const d = standing()
    const got = new Float64Array(n * 3)
    let worst = 0
    const check = (x: Ragdoll) => {
      mapper.apply(x.pos, rig)
      pointsOf(rig, body.specs, got)
      // the rig's elbows, wrists, knees and ankles where the points are (bones as the rig has them, so within a few cm)
      for (const p of ['elbowL', 'wristR', 'kneeL', 'ankleR', 'skull'] as const) {
        const i = P[p]
        worst = Math.max(worst, Math.hypot(got[i * 3] - x.pos[i * 3], got[i * 3 + 1] - x.pos[i * 3 + 1], got[i * 3 + 2] - x.pos[i * 3 + 2]))
      }
    }
    fling(d, [1, 0.4, 0.3], check)
    run(d, 3, check)
    expect(worst).toBeLessThan(0.06)
  })
})

describe('the wave', () => {
  it('waves inside the rig limits, all through its loop', () => {
    for (let t = 0; t < WAVE.loop; t += 0.05) expect(outOfLimits(wavePose(t))).toEqual([])
  })

  it('loops without a jump, the hand up mid-wave in the still', () => {
    expect(handUp(0)).toBe(0)
    expect(handUp(WAVE.loop - 1e-6)).toBeCloseTo(0, 6)
    expect(handUp(STILL_T)).toBe(1)
    for (let t = 0; t < WAVE.loop * 2; t += 0.01) {
      const a = wavePose(t)
      const b = wavePose(t + 0.01)
      expect(Math.abs(a.armL.bend - b.armL.bend)).toBeLessThan(4)
      expect(Math.abs(a.armL.abd - b.armL.abd)).toBeLessThan(4)
    }
  })

  it('raises the near hand above the shoulder to wave', () => {
    const rig = new Rig(BODIES.adult)
    applyPose(rig, evalPose(wavePose(STILL_T), rig))
    rig.update()
    const wrist = rig.j.wristL.getWorldPosition(new THREE.Vector3())
    const shoulder = rig.j.shoulderL.getWorldPosition(new THREE.Vector3())
    expect(wrist.y).toBeGreaterThan(shoulder.y + 0.1)
    // the left: the side the camera is on
    expect(wrist.x).toBeGreaterThan(0)
  })

  it('stands three-quarters on to the camera', () => {
    expect(facing(0, 0, 0, 5)).toBeCloseTo(-TURN, 9)
    expect(facing(0, 0, 5, 0)).toBeCloseTo(Math.PI / 2 - TURN, 9)
  })
})

describe('the head following the pointer', () => {
  it('keeps every angle inside the limits, however far the pointer is', () => {
    for (let t = 0; t < WAVE.loop; t += 0.1) {
      for (const y of [-3, LOOK.yaw[0], -0.4, 0, 0.5, LOOK.yaw[1], 3]) {
        for (const p of [-2, LOOK.pitch[0], 0, LOOK.pitch[1], 2]) expect(outOfLimits(lookInto(wavePose(t), y, p))).toEqual([])
      }
    }
  })

  it('turns the head the way the pointer is, the head the most and the chest the least', () => {
    const a = lookInto(wavePose(0), 0.5, 0.2)
    const b = wavePose(0)
    expect(a.head[2] - b.head[2]).toBeGreaterThan(a.neck[2] - b.neck[2])
    expect(a.neck[2] - b.neck[2]).toBeGreaterThan(a.spine[2] - b.spine[2])
    expect(a.spine[2] - b.spine[2]).toBeGreaterThan(0)
    expect(a.head[0]).toBeGreaterThan(b.head[0])
  })
})

/** a fixed, well-mixed sequence in [0, 1) (mulberry32) */
function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** a pose with every angle in its limits widened by `wide` degrees each way, kept clear of the exact gimbal angles */
function randomPose(rnd: () => number, wide = 0): FullSpec {
  const pick = ([lo, hi]: Range) => lo - wide + (hi - lo + 2 * wide) * rnd()
  const three = (r: Range[]) => [pick(r[0]), pick(r[1]), pick(r[2])] as [number, number, number]
  const limb = (l: Record<string, Range>) => ({ flex: pick(l.flex), abd: pick(l.abd), twist: pick(l.twist), bend: pick(l.bend), end: pick(l.end) })
  return {
    pelvis: three([
      [-40, 40],
      [-30, 30],
      [-180, 180],
    ]),
    spine: three(LIMITS.spine),
    neck: three(LIMITS.neck),
    head: three(LIMITS.head),
    armL: limb(LIMITS.arm),
    armR: limb(LIMITS.arm),
    legL: limb(LIMITS.leg),
    legR: limb(LIMITS.leg),
  }
}

const qOf = (spec: PoseSpec, rig: Rig) => evalPose(spec, rig, blankPose()).q

describe('the joint turns read back as angles', () => {
  const rig = new Rig(BODIES.adult)

  it('writes each joint as evalPose builds it', () => {
    const rnd = random(7)
    for (let k = 0; k < 50; k++) {
      const spec = randomPose(rnd)
      const q = qOf(spec, rig)
      const got = new THREE.Quaternion()
      for (const j of JOINTS) {
        writeJoint(spec, j, got)
        expect(got.angleTo(q[j])).toBeLessThan(1e-6)
      }
    }
  })

  it('reads every pose inside the limits back to the turns evalPose built (a round trip)', () => {
    const rnd = random(11)
    const got = new THREE.Quaternion()
    for (let k = 0; k < 400; k++) {
      const spec = randomPose(rnd)
      const read = readPose(qOf(spec, rig))
      // the same turns
      const q = qOf(spec, rig)
      for (const j of JOINTS) {
        writeJoint(read, j, got)
        expect(got.angleTo(q[j])).toBeLessThan(1e-5)
      }
      // and, the turns being inside the limits, a reading inside them too
      expect(outOfLimits(read, 1e-4)).toEqual([])
    }
  })

  it('reads the context poses and the wave back to their own angles', () => {
    const poses: PoseSpec[] = [...Object.values(POSES).filter((p) => !('seat' in p) && !('lie' in p)), wavePose(STILL_T), wavePose(0.4)]
    for (const spec of poses) {
      const read = readPose(qOf(spec, rig))
      const full = evalSpec(spec)
      for (const part of ['spine', 'neck', 'head'] as const) for (let i = 0; i < 3; i++) expect(read[part][i]).toBeCloseTo(full[part][i], 6)
      for (const limb of ['armL', 'armR', 'legL', 'legR'] as const) {
        for (const k of ['flex', 'abd', 'twist', 'bend', 'end'] as const) expect(read[limb][k]).toBeCloseTo(full[limb][k], 6)
      }
    }
  })

  it('puts any pose back inside the limits, the nearest angles inside them', () => {
    const rnd = random(13)
    for (let k = 0; k < 300; k++) {
      const spec = randomPose(rnd, 60)
      const q = qOf(spec, rig)
      const read = readPose(q)
      const mask = clampPose(read)
      expect(outOfLimits(read)).toEqual([])
      // the clamped joints turned to the clamped angles read back inside the limits
      for (const j of CLAMPED) if (mask & BIT[j]!) writeJoint(read, j, q[j])
      expect(outOfLimits(readPose(q), 1e-4)).toEqual([])
      // a joint inside its limits is left as it was
      const inside = randomPose(rnd)
      const r2 = readPose(qOf(inside, rig))
      expect(clampPose(r2)).toBe(0)
    }
  })
})

/** a spec with every angle evalPose would read for it (its defaults filled in) */
function evalSpec(spec: PoseSpec): FullSpec {
  const out = fullSpec()
  for (const part of ['pelvis', 'spine', 'neck', 'head'] as const) out[part] = [...(spec[part] ?? [0, 0, 0])] as [number, number, number]
  const arm = { flex: 4, abd: 7, twist: 0, bend: 10, end: 4 }
  const leg = { flex: 0, abd: 2, twist: 4, bend: 2, end: 0 }
  out.armL = { ...arm, ...spec.armL }
  out.armR = { ...arm, ...spec.armR }
  out.legL = { ...leg, ...spec.legL }
  out.legR = { ...leg, ...spec.legR }
  return out
}

/** A rig at the room's middle, posed as the wave stands, and a puppet started from it. */
function puppetAt(state: 'held' | 'recover' | 'fall') {
  const rig = new Rig(BODIES.adult)
  applyPose(rig, evalPose(wavePose(0), rig))
  rig.update()
  const puppet = new Puppet(body, BOX, rig)
  puppet.start(rig, state)
  return { rig, puppet }
}

/** a puppet flung by its head, frame by frame at 60 frames a second, and let go */
function flingPuppet(puppet: Puppet, rig: Rig, dir: [number, number, number], each?: () => void) {
  const d = puppet.doll
  puppet.grab(P.skull)
  const p0 = [d.pos[P.skull * 3], d.pos[P.skull * 3 + 1], d.pos[P.skull * 3 + 2]]
  const frames = 30
  for (let i = 1; i <= frames; i++) {
    const k = i / frames
    puppet.drag(p0[0] + dir[0] * 1.6 * k * k, p0[1] + dir[1] * 1.6 * k * k, p0[2] + dir[2] * 1.6 * k * k)
    puppet.update(1 / 60, rig)
    each?.()
  }
  puppet.release()
}

const rigQ = (rig: Rig) => Object.fromEntries(JOINTS.map((j) => [j, rig.j[j].quaternion])) as Record<(typeof JOINTS)[number], THREE.Quaternion>

describe('the powered doll', () => {
  it('has its held and braced poses inside the limits', () => {
    expect(outOfLimits(HELD)).toEqual([])
    expect(outOfLimits(BRACE)).toEqual([])
  })

  it('returns toward its target after a disturbance, where a limp doll falls', () => {
    const { rig, puppet } = puppetAt('recover')
    const d = puppet.doll
    // its target: standing as the wave stands, where it stands
    const target = new Float64Array(d.pos)
    const err = () => {
      let s = 0
      for (let i = 0; i < POINTS.length; i++) s += Math.hypot(d.pos[i * 3] - target[i * 3], d.pos[i * 3 + 1] - target[i * 3 + 1], d.pos[i * 3 + 2] - target[i * 3 + 2])
      return s / POINTS.length
    }
    // stood upright over its feet: the error left is its settling into the shape
    for (let i = 0; i < 40; i++) puppet.update(1 / 60, rig)
    const settled = err()
    // knocked 20 degrees over to its side, about its feet, and moving that way
    const tipped = new Float64Array(d.pos)
    const a = THREE.MathUtils.degToRad(20)
    for (let i = 0; i < POINTS.length; i++) {
      const x = tipped[i * 3]
      const y = tipped[i * 3 + 1]
      tipped[i * 3] = x * Math.cos(a) + y * Math.sin(a)
      tipped[i * 3 + 1] = -x * Math.sin(a) + y * Math.cos(a) + 0.03
    }
    const v = Float64Array.from(tipped, (_, i) => (i % 3 === 0 ? 0.5 : 0))
    d.setPositions(tipped, v)
    const knocked = err()
    expect(puppet.tilt()).toBeGreaterThan(15)
    for (let i = 0; i < 180; i++) puppet.update(1 / 60, rig)
    expect(knocked - settled).toBeGreaterThan(0.1)
    expect(err() - settled).toBeLessThan((knocked - settled) * 0.25)
    expect(puppet.tilt()).toBeLessThan(6)
    expect(d.pos[P.skull * 3 + 1]).toBeGreaterThan(1.5)
    // the same knock on a limp doll: it falls
    const limp = standing()
    limp.setPositions(tipped, v)
    run(limp, 3)
    expect(limp.pos[P.skull * 3 + 1]).toBeLessThan(1)
  })

  it('catches itself when let go gently near upright', () => {
    const { rig, puppet } = puppetAt('held')
    const d = puppet.doll
    // taken by the chest, lifted a little and set down
    puppet.grab(P.sternum)
    const y = d.pos[P.sternum * 3 + 1]
    for (let i = 1; i <= 30; i++) {
      puppet.drag(d.pos[P.sternum * 3], y + 0.12 * Math.sin((Math.PI * i) / 30), d.pos[P.sternum * 3 + 2])
      puppet.update(1 / 60, rig)
    }
    puppet.release()
    expect(puppet.state).toBe('recover')
    let next = null
    for (let i = 0; i < 180 && next === null; i++) next = puppet.update(1 / 60, rig)
    expect(next).toBe('stand')
    expect(d.pos[P.skull * 3 + 1]).toBeGreaterThan(1.5)
  })

  it('never leaves the joint limits, however hard it is thrown, and goes down braced, not limp', () => {
    for (const dir of [
      [1, 0.4, 0.3],
      [-1, 0.6, -0.4],
      [0.2, 1, 0.9],
      [0.6, -0.5, -0.8],
    ] as [number, number, number][]) {
      const { rig, puppet } = puppetAt('held')
      const q = rigQ(rig)
      const bad: string[] = []
      const check = () => bad.push(...outOfLimits(readPose(q), 1e-3))
      flingPuppet(puppet, rig, dir, check)
      let next = null
      // as it falls (going down, its pelvis still clear of the floor, a tenth of a second on, once its tone has taken
      // hold): how it holds its arms on average, and how far it tucks its chin (a hard throw can leave the neck bent
      // back at its limit for a moment)
      const fell = { n: 0, bend: 0, chin: -Infinity }
      let falling = 0
      for (let frames = 0; frames < 60 * 14 && next === null; frames++) {
        next = puppet.update(1 / 60, rig)
        check()
        if (puppet.state === 'fall') falling++
        if (falling > 6 && puppet.doll.pos[P.pelvis * 3 + 1] >= CATCH.low) {
          const read = readPose(q)
          fell.n++
          fell.bend += (read.armL.bend + read.armR.bend) / 2
          fell.chin = Math.max(fell.chin, read.neck[0] + read.head[0])
        }
      }
      expect(bad).toEqual([])
      // it either caught itself or went down and lies at rest
      expect(next === 'stand' || next === 'rest').toBe(true)
      if (next === 'rest' && fell.n > 0) {
        // it went down braced, not limp: the elbows bent, the chin tucked
        expect(fell.bend / fell.n).toBeGreaterThan(25)
        expect(fell.chin).toBeGreaterThan(12)
      }
    }
  })

  it('goes down when thrown hard, catches itself when set down', () => {
    // a quick swing by the chest, let go mid-swing, well clear of the walls
    const { rig, puppet } = puppetAt('held')
    const d = puppet.doll
    puppet.grab(P.sternum)
    const x = d.pos[P.sternum * 3]
    const y = d.pos[P.sternum * 3 + 1]
    for (let i = 1; i <= 12; i++) {
      puppet.drag(x - 0.3 + 0.8 * (i / 12) ** 2, y + 0.15 * (i / 12), 0)
      puppet.update(1 / 60, rig)
    }
    puppet.release()
    expect(puppet.state).toBe('fall')
    let next = null
    // it comes to rest on the floor within a few seconds, not after tumbling on
    for (let i = 0; i < 60 * 4.5 && next === null; i++) next = puppet.update(1 / 60, rig)
    expect(next).toBe('rest')
    expect(d.pos[P.skull * 3 + 1]).toBeLessThan(0.8)
  })

  it('is the same every time for the same inputs', () => {
    const go = () => {
      const { rig, puppet } = puppetAt('held')
      flingPuppet(puppet, rig, [0.8, 0.5, -0.6])
      for (let i = 0; i < 90; i++) puppet.update(1 / 60, rig)
      return Array.from(puppet.doll.pos)
    }
    expect(go()).toEqual(go())
  })

  it('pulls nothing without a shape, and keeps its shape in its own frame', () => {
    const rig = new Rig(BODIES.adult)
    applyPose(rig, evalPose(HELD, rig))
    rig.update()
    const pts = pointsOf(rig, body.specs, new Float64Array(n * 3))
    const local = shapeOf(def, pts, new Float64Array(n * 3))
    // the shape of a body turned and moved is the same shape
    rig.j.root.position.set(0.3, 0.2, -0.1)
    rig.j.root.rotation.set(0.4, 1.1, -0.2)
    rig.update()
    const moved = shapeOf(def, pointsOf(rig, body.specs, new Float64Array(n * 3)), new Float64Array(n * 3))
    for (let i = 0; i < local.length; i++) expect(moved[i]).toBeCloseTo(local[i], 9)
  })
})

/** frames at 60 a second until `done` (at most `s` seconds); returns the frames run */
function frames(s: number, each: (i: number) => boolean | void): number {
  let i = 0
  for (; i < Math.round(s * 60); i++) if (each(i)) return i + 1
  return i
}

describe('the fade, in place of getting up', () => {
  it('lies still braced, its head held, then fades away, and a fresh figure fades in to be taken hold of', () => {
    for (const dir of [
      [1, 0.4, 0.3],
      [-1, 0.6, -0.4],
      [0.2, 1, 0.9],
      [0.6, -0.5, -0.8],
    ] as [number, number, number][]) {
      const { rig, puppet } = puppetAt('held')
      const fade = fadeState()
      flingPuppet(puppet, rig, dir)
      const q = rigQ(rig)
      // the head's nod and turn (the neck's and the head's together), frame by frame
      const head: [number, number][] = []
      let step = null
      frames(14, () => {
        step = dollStep(fade, 1 / 60, puppet.update(1 / 60, rig), false, puppet.clearance())
        const r = readPose(q)
        head.push([r.neck[0] + r.head[0], r.neck[2] + r.head[2]])
        return step !== null
      })
      if (step === 'settle') continue
      expect(step).toBe('go')
      expect(puppet.state).toBe('fall')
      // on the floor, still, and it has been for REST_S
      expect(puppet.doll.pos[P.pelvis * 3 + 1]).toBeLessThan(CATCH.low)
      // braced to the end: the chin still tucked, the head not lolling in the last moment before it goes
      const last = head.slice(-Math.round(REST_S * 60))
      const range = (k: 0 | 1) => Math.max(...last.map((h) => h[k])) - Math.min(...last.map((h) => h[k]))
      expect(last[last.length - 1][0]).toBeGreaterThan(25)
      // (limp, as it was, the head could swing 40 to 100 degrees round its last moments)
      expect(range(0)).toBeLessThan(30)
      expect(range(1)).toBeLessThan(30)

      // it fades away: presses pass through it all the way, and it is gone after FADE.out
      expect(fadeOut(fade)).toBe(true)
      expect(fadeOut(fade)).toBe(false)
      let vis = fade.vis
      let swaps = 0
      const out = frames(2, () => {
        expect(canPress(fade)).toBe(false)
        // still fading, the doll asks for nothing more
        expect(dollStep(fade, 1 / 60, puppet.update(1 / 60, rig), false, puppet.clearance())).toBe(null)
        const s = stepFade(fade, 1 / 60, false)
        expect(fade.vis).toBeLessThanOrEqual(vis)
        vis = fade.vis
        if (s === 'swap') swaps++
        return s === 'swap'
      })
      expect(swaps).toBe(1)
      expect(out / 60).toBeCloseTo(FADE.out, 1)
      expect(fade.vis).toBe(0)
      // the fresh figure (the scene puts it at the room's middle, waving) fades in; it can be taken hold of once it is
      // half there, and is whole after FADE.in
      expect(fade.phase).toBe('in')
      expect(canPress(fade)).toBe(false)
      let pressFrom = -1
      const back = frames(2, (i) => {
        stepFade(fade, 1 / 60, false)
        if (pressFrom < 0 && canPress(fade)) pressFrom = i
        expect(canPress(fade)).toBe(fade.vis >= FADE.press)
        return fade.phase === 'shown'
      })
      expect(back / 60).toBeCloseTo(FADE.in, 1)
      expect(pressFrom).toBeGreaterThan(0)
      expect(fade.vis).toBe(1)
      expect(canPress(fade)).toBe(true)
    }
  })

  it('settles within a second of landing a hard throw, then lies perfectly still, drawn and all, until it fades', () => {
    // (before, its limbs kept twitching on the floor: points moving up to 2.5 m/s and drawn joints jumping up to 64
    // degrees in a frame in the half second before it faded)
    const wq = new THREE.Quaternion()
    let rests = 0
    for (const fps of [60, 144]) {
      for (const dir of [
        [1, 0.4, 0.3],
        [-1, 0.6, -0.4],
        [0.6, -0.5, -0.8],
        [-0.7, 0.3, 0.7],
        [1, 0.1, -0.2],
        [-0.3, 0.5, -1],
        [0.2, 0.3, 1],
        [0, 0.8, -1],
      ] as [number, number, number][]) {
        const { rig, puppet } = puppetAt('held')
        const fade = fadeState()
        flingPuppet(puppet, rig, dir)
        const d = puppet.doll
        const dt = 1 / fps
        const was = JOINTS.map((j) => rig.j[j].getWorldQuaternion(new THREE.Quaternion()))
        // each frame: every point's move, summed (m), and the most any drawn joint turned (degrees)
        const moved: number[] = []
        const turned: number[] = []
        let landed = -1
        let asleep = -1
        let step = null
        let t = 0
        for (let f = 0; f < 14 * fps && step === null; f++) {
          const before = Float64Array.from(d.pos)
          step = dollStep(fade, dt, puppet.update(dt, rig), false, puppet.clearance())
          t += dt
          let sum = 0
          for (let i = 0; i < before.length; i += 3) sum += Math.hypot(d.pos[i] - before[i], d.pos[i + 1] - before[i + 1], d.pos[i + 2] - before[i + 2])
          let most = 0
          JOINTS.forEach((j, k) => {
            rig.j[j].getWorldQuaternion(wq)
            most = Math.max(most, THREE.MathUtils.radToDeg(wq.angleTo(was[k])))
            was[k].copy(wq)
          })
          moved.push(sum)
          turned.push(most)
          if (landed < 0 && d.pos[P.pelvis * 3 + 1] < CATCH.low) landed = t
          if (asleep < 0 && d.asleep) asleep = t
        }
        if (step !== 'go') continue
        rests++
        // settled within about a second of landing
        expect(asleep - landed).toBeLessThanOrEqual(1.05)
        // and over the last half second before the fade: not a point moved, not a joint turned as drawn
        const last = Math.round(0.5 * fps)
        expect(moved.slice(-last).reduce((a, b) => a + b, 0)).toBeLessThan(0.001)
        expect(Math.max(...turned.slice(-last))).toBeLessThan(0.1)
      }
    }
    expect(rests).toBeGreaterThanOrEqual(12)
  })

  it('swaps all but at once for a reader who asks for less motion', () => {
    const fade = fadeState()
    fadeOut(fade)
    const out = frames(1, () => stepFade(fade, 1 / 60, true) === 'swap')
    const back = frames(1, () => {
      stepFade(fade, 1 / 60, true)
      return fade.phase === 'shown'
    })
    expect((out + back) / 60).toBeLessThanOrEqual(2 * FADE.still + 2 / 60)
  })

  it('fades a figure held up in the air past the limit, in the grip, and not one held on the floor', () => {
    // held up by the head, its feet off the floor
    {
      const { rig, puppet } = puppetAt('held')
      const fade = fadeState()
      const d = puppet.doll
      puppet.grab(P.skull)
      const [x, y, z] = [d.pos[P.skull * 3], d.pos[P.skull * 3 + 1], d.pos[P.skull * 3 + 2]]
      let step = null
      const n = frames(HOLD_AIR_S + 2, (i) => {
        puppet.drag(x, y + Math.min(0.4, i * 0.02), z)
        step = dollStep(fade, 1 / 60, puppet.update(1 / 60, rig), true, puppet.clearance())
        return step !== null
      })
      expect(step).toBe('go')
      expect(puppet.clearance()).toBeGreaterThan(AIR_CLEAR)
      // past the limit, but not by much (the lift takes a moment to clear the floor)
      expect(n / 60).toBeGreaterThan(HOLD_AIR_S)
      expect(n / 60).toBeLessThan(HOLD_AIR_S + 0.6)
      // it fades where it hangs, the grip still on it (the scene ends the reader's drag)
      fadeOut(fade)
      expect(d.grabbed).toBe(P.skull)
    }
    // held by the chest at its own height, dragged to and fro along the floor: its feet on it, never in the air
    {
      const { rig, puppet } = puppetAt('held')
      const fade = fadeState()
      const d = puppet.doll
      puppet.grab(P.sternum)
      const [x, y, z] = [d.pos[P.sternum * 3], d.pos[P.sternum * 3 + 1], d.pos[P.sternum * 3 + 2]]
      let step = null
      let lowest = Infinity
      frames(HOLD_AIR_S * 2.5, (i) => {
        puppet.drag(x + 0.25 * Math.sin(i / 50), y - 0.05, z)
        step = dollStep(fade, 1 / 60, puppet.update(1 / 60, rig), true, puppet.clearance())
        lowest = Math.min(lowest, puppet.clearance())
        return step !== null
      })
      expect(step).toBe(null)
      expect(fade.air).toBeLessThan(HOLD_AIR_S)
    }
  })

  it('counts only unbroken time in the air, while held', () => {
    const fade = fadeState()
    frames(HOLD_AIR_S - 0.5, () => void stepAir(fade, 1 / 60, true, 0.3))
    // a touch of the floor: from nothing again
    stepAir(fade, 1 / 60, true, 0)
    expect(fade.air).toBe(0)
    frames(HOLD_AIR_S - 0.5, () => void stepAir(fade, 1 / 60, true, 0.3))
    // let go: from nothing again
    expect(stepAir(fade, 1 / 60, false, 0.3)).toBe(false)
    expect(fade.air).toBe(0)
    expect(frames(HOLD_AIR_S + 1, () => stepAir(fade, 1 / 60, true, 0.3)) / 60).toBeGreaterThan(HOLD_AIR_S)
  })

  it('leaves no way of getting up', () => {
    expect(Object.keys(WAVE_MODULE)).not.toContain('GETUP')
    expect(Object.keys(WAVE_MODULE)).not.toContain('RISE')
    expect(Object.keys(WAVE_MODULE)).not.toContain('riseAt')
    for (const f of ['scene.ts', 'puppet.ts', 'wave.ts', 'fade.ts']) {
      const src = readFileSync(new URL(`../src/ragdoll/${f}`, import.meta.url), 'utf8')
      expect(src, f).not.toMatch(/'rise'|\briseAt\b|\bGETUP\b|\bRISE\b|startRise|poseRise/)
    }
  })
})

describe('the reactions to a click', () => {
  const rig = new Rig(BODIES.adult)

  it('keeps every keyframe, and every moment between, inside the limits', () => {
    for (const r of REACTIONS) {
      for (const m of [{ key: r.start }, ...r.moves]) {
        const s = solveLegs(rig, { upper: m.key.upper, stance: m.key.stance, lift: { L: 0, R: 0 } })
        expect(outOfLimits(s.spec), `${r.name} ${m.key.name}`).toEqual([])
      }
      const len = lengthOf(r)
      for (let t = 0; t <= len; t += 0.01) {
        const s = solveLegs(rig, reactionAt(r, t))
        expect(outOfLimits(s.spec), `${r.name} at ${t.toFixed(2)} s`).toEqual([])
      }
    }
  })

  it('starts and ends standing as the wave stands, looking at the reader', () => {
    const stand = wavePose(0)
    for (const r of REACTIONS) {
      expect(r.start).toBe(STAND)
      const last = r.moves[r.moves.length - 1].key
      expect(last.stance).toEqual(STANCE)
      expect(last.upper.head).toEqual(stand.head)
      expect(last.upper.neck).toEqual(stand.neck)
      expect(last.upper.armL).toEqual(stand.armL)
      // the end of its baked frames is the standing key, its legs solved
      const b = bake(r, rig)
      const end = blankPose()
      const z = sample(b, b.s + 1, end)
      const want = evalPose(solveLegs(rig, { upper: STAND.upper, stance: STANCE, lift: { L: 0, R: 0 } }).spec, rig)
      expect(z).toBeCloseTo(0, 9)
      for (const j of JOINTS) expect(end.q[j].angleTo(want.q[j])).toBeLessThan(1e-6)
      expect(end.pelvisY).toBeCloseTo(want.pelvisY, 6)
    }
  })

  it('stumbles back a step and catches itself; flinches small; waves high', () => {
    const [stumble, flinch, wave] = REACTIONS
    const step = stumble.moves.find((m) => m.key.name === 'step back')!.key
    expect(step.stance.R.z).toBeLessThan(-0.25)
    expect(step.upper.spine![0]).toBeLessThan(-10)
    expect(step.upper.armL!.flex).toBeGreaterThan(45)
    const shrink = flinch.moves[0].key
    expect(shrink.upper.neck![0]).toBeGreaterThan(10)
    expect(lengthOf(flinch)).toBeLessThan(lengthOf(stumble))
    // the wave back's hand higher than the wave's
    const waveRig = new Rig(BODIES.adult)
    applyPose(waveRig, evalPose(solveLegs(waveRig, reactionAt(wave, 0.34)).spec, waveRig))
    waveRig.update()
    const high = waveRig.j.wristL.getWorldPosition(new THREE.Vector3()).y
    applyPose(waveRig, evalPose(wavePose(STILL_T), waveRig))
    waveRig.update()
    expect(high).toBeGreaterThan(waveRig.j.wristL.getWorldPosition(new THREE.Vector3()).y + 0.1)
  })

  it('bakes the same frames every time', () => {
    const a = bake(REACTIONS[0], rig)
    const b = bake(REACTIONS[0], rig)
    expect(a.frames.length).toBe(b.frames.length)
    a.frames.forEach((f, i) => JOINTS.forEach((j) => expect(f.q[j].equals(b.frames[i].q[j])).toBe(true)))
    expect(Array.from(a.z)).toEqual(Array.from(b.z))
  })
})

describe('a click on the face, the chest or the body', () => {
  it('flinches for the face, stumbles back for the chest or a shoulder, and waves back anywhere else', () => {
    expect(reactionFor('face')).toBe('flinch')
    expect(reactionFor('chest')).toBe('stumble')
    expect(reactionFor('body')).toBe('wave')
    for (const s of ['face', 'chest', 'body'] as const) expect(REACTIONS.some((r) => r.name === reactionFor(s))).toBe(true)
  })

  // the figure standing as the wave stands, three-quarters on, and a ray from a camera in front of it to a point on it
  const rig = new Rig(BODIES.adult)
  applyPose(rig, evalPose(wavePose(0), rig))
  rig.update()
  const pts = pointsOf(rig, body.specs, new Float64Array(n * 3))
  const at = (i: number) => new THREE.Vector3(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2])
  const cam = new THREE.Vector3(0.35, 1.25, 3.4)
  const rayTo = (p: THREE.Vector3) => {
    const d = p.clone().sub(cam).normalize()
    return { o: cam.toArray(), d: d.toArray() }
  }
  const spotAt = (p: THREE.Vector3, slack = 1.15) => {
    const { o, d } = rayTo(p)
    return spotOf(o, d, pts, slack)
  }
  const mid = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k)

  it('reads the chest and both shoulders as the chest', () => {
    expect(spotAt(at(P.sternum))).toBe('chest')
    expect(spotAt(mid(at(P.spine), at(P.neck), 0.6))).toBe('chest')
    for (const x of ['L', 'R'] as const) {
      expect(spotAt(at(P[`shoulder${x}`]))).toBe('chest')
      // just down the upper arm from the shoulder
      expect(spotAt(mid(at(P[`shoulder${x}`]), at(P[`elbow${x}`]), 0.15))).toBe('chest')
    }
  })

  it('reads the head as the face, and the belly, the hips, the legs, the feet and the hands as the body', () => {
    expect(spotAt(at(P.skull))).toBe('face')
    for (const p of ['belly', 'pelvis', 'kneeL', 'kneeR', 'ankleL', 'ankleR', 'toeL', 'toeR', 'handL', 'handR'] as const)
      expect(spotAt(at(P[p])), p).toBe('body')
    // halfway down the upper arms, and the elbows
    for (const x of ['L', 'R'] as const) {
      expect(spotAt(at(P[`elbow${x}`])), `elbow${x}`).toBe('body')
    }
  })

  it('finds the nearest approach of a ray to a part', () => {
    const near = { gap: 0, t: 0, s: 0 }
    const line = new Float64Array([0, 0, 0, 0, 2, 0])
    rayToSegment([1, 1, -5], [0, 0, 1], line, 0, 1, 0, near)
    expect(near.gap).toBeCloseTo(1, 9)
    expect(near.t).toBeCloseTo(0.5, 9)
    expect(near.s).toBeCloseTo(5, 9)
    // from halfway on, the low end is not part of it
    rayToSegment([0.2, 0.2, -5], [0, 0, 1], line, 0, 1, 0.5, near)
    expect(near.t).toBeCloseTo(0.5, 9)
    expect(near.gap).toBeCloseTo(Math.hypot(0.2, 0.8), 9)
  })
})

describe('the mood when left alone', () => {
  const rig = new Rig(BODIES.adult)
  const clips = Object.values(MOOD_CLIPS)

  it('keeps every sad, kick and perk keyframe, and every moment between, inside the limits', () => {
    for (const r of clips) {
      for (const m of [{ key: r.start }, ...r.moves]) {
        const s = solveLegs(rig, { upper: m.key.upper, stance: m.key.stance, lift: { L: 0, R: 0 } })
        expect(outOfLimits(s.spec), `${r.name} ${m.key.name}`).toEqual([])
      }
      for (let t = 0; t <= lengthOf(r); t += 0.01) {
        const s = solveLegs(rig, reactionAt(r, t))
        expect(outOfLimits(s.spec), `${r.name} at ${t.toFixed(2)} s`).toEqual([])
      }
    }
  })

  it('is sad with the head down, the shoulders forward and the arms hanging; the sigh loops; the perk ends standing', () => {
    const neck = SAD.upper.neck![0] + SAD.upper.head![0]
    expect(neck).toBeGreaterThan(30)
    expect(SAD.upper.spine![0]).toBeGreaterThan(10)
    expect(SAD.upper.armL!.abd).toBeLessThan(10)
    expect(SAD_IN.start).toBe(STAND)
    expect(SAD_IN.moves[SAD_IN.moves.length - 1].key).toBe(SAD)
    expect(SIGH.start).toBe(SAD)
    expect(SIGH.moves[SIGH.moves.length - 1].key).toBe(SAD)
    expect(KICK.start).toBe(SAD)
    expect(KICK.moves[KICK.moves.length - 1].key).toBe(SAD)
    expect(PERK.moves[PERK.moves.length - 1].key).toBe(STAND)
    // the perk looks up at the reader, the wave's head
    expect(PERK.moves[0].key.upper.head![0]).toBeLessThan(0)
  })

  it('swings the right foot back, then forward past where it stood, meeting the stone at its fastest', () => {
    const footZ = (t: number) => reactionAt(KICK, t).stance.R.z
    expect(Math.min(...[0.2, 0.3, 0.42].map(footZ))).toBeLessThan(-0.15)
    expect(footZ(KICK_CONTACT + 0.2)).toBeGreaterThan(0.3)
    const speed = (t: number) => (footZ(t + 0.005) - footZ(t - 0.005)) / 0.01
    expect(speed(KICK_CONTACT - 0.006)).toBeGreaterThan(speed(KICK_CONTACT - 0.1))
    // the left foot stays where it stands
    for (let t = 0; t <= KICK_S; t += 0.05) expect(reactionAt(KICK, t).stance.L).toEqual({ z: 0, y: 0, pitch: 0 })
  })

  it('rests the stone just ahead of the right toe as the kick meets it, clear of the standing figure', () => {
    const local = rockLocal(new Rig(BODIES.adult))
    // in front of it, on its right
    expect(local.z).toBeGreaterThan(0.15)
    expect(local.z).toBeLessThan(0.5)
    expect(local.x).toBeLessThan(-0.03)
    // standing sad, every point of the body clear of the stone
    const r2 = new Rig(BODIES.adult)
    const sad = solveLegs(r2, { upper: SAD.upper, stance: SAD.stance, lift: { L: 0, R: 0 } })
    applyPose(r2, evalPose(sad.spec, r2))
    r2.update()
    const pts = pointsOf(r2, body.specs, new Float64Array(n * 3))
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(pts[i * 3] - local.x, pts[i * 3 + 1] - ROCK.r, pts[i * 3 + 2] + sad.z - local.z)
      expect(d, POINTS[i]).toBeGreaterThan(ROCK.r + def.radius[i])
    }
  })

  const world: World = { x: 0.05, z: -0.1, heading: facing(0.05, -0.1, 0, 6), out: 1.4, local: { x: -0.1, z: 0.3 } }
  const still: IdleInput = { standing: true, seen: true, ready: true, still: false }
  const run = (s: ReturnType<typeof idleState>, sec: number, input: IdleInput, plan = kickPlan(), w = world) => {
    for (let t = 0; t < sec; t += 1 / 60) stepIdle(s, 1 / 60, input, plan, w)
    return plan
  }

  it('goes sad after it has been left alone long enough, on screen, standing, its hand down', () => {
    const s = idleState()
    const plan = kickPlan()
    run(s, IDLE_S - 0.5, still, plan)
    expect(s.phase).toBe('rest')
    run(s, 1, still, plan)
    expect(s.phase).toBe('sad')
    // off screen, the timer waits
    const off = idleState()
    run(off, IDLE_S + 2, { ...still, seen: false })
    expect(off.phase).toBe('rest')
    expect(off.idle).toBe(0)
    // the hand up, it waits for it to come down
    const up = idleState()
    run(up, IDLE_S + 2, { ...still, ready: false })
    expect(up.phase).toBe('rest')
    run(up, 0.1, still)
    expect(up.phase).toBe('sad')
  })

  it('starts the timer again when the reader hovers over it, or when it is anything but standing', () => {
    const s = idleState()
    run(s, IDLE_S - 1, still)
    wake(s)
    expect(s.idle).toBe(0)
    run(s, IDLE_S - 1, still)
    expect(s.phase).toBe('rest')
    run(s, 0.5, { ...still, standing: false })
    expect(s.idle).toBe(0)
    run(s, IDLE_S - 1, still)
    expect(s.phase).toBe('rest')
  })

  it('goes from sad to the kick loop, cycle after cycle, and perks up when the reader comes back', () => {
    const s = idleState()
    const plan = run(s, IDLE_S + 0.1, still)
    expect(s.phase).toBe('sad')
    run(s, SAD_IN_S + MOOD.beat, still, plan)
    expect(s.phase).toBe('kick')
    const first = plan.len
    run(s, first + 0.05, still, plan)
    expect(s.phase).toBe('kick')
    expect(s.cycle).toBe(1)
    run(s, plan.len * 2, still, plan)
    expect(s.cycle).toBeGreaterThanOrEqual(2)
    // the reader is back
    expect(wake(s)).toBe(true)
    expect(s.phase).toBe('perk')
    expect(s.wakeFrom).toBe('kick')
    run(s, PERK_S + 0.05, still, plan)
    expect(s.phase).toBe('rest')
    expect(s.idle).toBeLessThan(0.1)
    // taken hold of, sad: straight back to rest, no stone
    const t = idleState()
    run(t, IDLE_S + 0.1, still)
    leave(t)
    expect(t.phase).toBe('rest')
    expect(rockAt(t, plan, false, rockAt0()).shown).toBe(false)
  })

  it('plays the sad clips in order, a new key for each, the kick between the stone resting and gone', () => {
    const s = idleState()
    const plan = run(s, IDLE_S + 0.1, still)
    const c: ClipAt = { clip: 'sigh', t: 0, key: -1 }
    expect(clipAt(s, plan, false, c).clip).toBe('sadIn')
    run(s, SAD_IN_S + MOOD.beat + 0.1, still, plan)
    const keys = new Set<number>()
    const seen: string[] = []
    expect(s.phase).toBe('kick')
    for (let i = 0; i < Math.round(plan.len * 60) && s.cycle === 0; i++) {
      clipAt(s, plan, false, c)
      if (!keys.has(c.key)) {
        keys.add(c.key)
        seen.push(c.clip)
      }
      stepIdle(s, 1 / 60, still, plan, world)
    }
    expect(seen).toEqual(['sigh', 'kick', 'sigh'])
    expect(plan.kickAt).toBeGreaterThanOrEqual(MOOD.appear)
    expect(plan.contact).toBeCloseTo(plan.kickAt + KICK_CONTACT / plan.rate, 9)
  })

  it('fades the first stone in at the foot, flies it out of the window and rolls it back in from that side to the foot', () => {
    // where it really rests, in front of the right foot
    const w: World = { ...world, local: rockLocal(new Rig(BODIES.adult)) }
    const s = idleState()
    const plan = run(s, IDLE_S + SAD_IN_S + MOOD.beat + 0.2, still, kickPlan(), w)
    expect(s.phase).toBe('kick')
    expect(s.cycle).toBe(0)
    expect(plan.first).toBe(true)
    const r = rockAt0()
    const at = (t: number) => ({ ...rockAt({ ...s, t }, plan, false, r) })
    // the first: no roll-in, it fades in where it rests, over MOOD.appear
    expect(at(0).shown).toBe(false)
    for (const t of [0.01, MOOD.appear * 0.5, MOOD.appear, plan.contact - 0.01]) {
      const p = at(t)
      expect(p.shown).toBe(true)
      expect(p.x).toBeCloseTo(plan.restX, 9)
      expect(p.z).toBeCloseTo(plan.restZ, 9)
      expect(p.roll).toBe(0)
    }
    expect(at(MOOD.appear * 0.5).opacity).toBeCloseTo(0.5, 6)
    expect(at(MOOD.appear).opacity).toBe(1)
    expect(plan.kickAt).toBeGreaterThan(MOOD.appear)
    // flying, above the floor all the way, bouncing at least once, then out past the edge and gone
    let high = 0
    let low = Infinity
    for (let t = plan.contact; t < plan.contact + plan.fly; t += 0.005) {
      const p = at(t)
      high = Math.max(high, p.y)
      low = Math.min(low, p.y)
      expect(p.shown).toBe(true)
      expect(p.opacity).toBe(1)
    }
    expect(high).toBeGreaterThan(0.15)
    expect(low).toBeGreaterThanOrEqual(ROCK.r - 1e-9)
    const f: Flight = { x: 0, y: 0, z: 0, spin: 0, bounces: 0 }
    flightAt(plan.launch, plan.fly, f)
    expect(Math.abs(f.x)).toBeGreaterThan(w.out)
    expect(plan.fly).toBeLessThan(ROCK.most)
    expect(at(plan.contact + plan.fly + 0.01).shown).toBe(false)

    // the standing sad figure's points, in its own frame, and the stone in that frame
    const r2 = new Rig(BODIES.adult)
    const sad = solveLegs(r2, { upper: SAD.upper, stance: SAD.stance, lift: { L: 0, R: 0 } })
    applyPose(r2, evalPose(sad.spec, r2))
    r2.update()
    const pts = pointsOf(r2, body.specs, new Float64Array(n * 3))
    const ch = Math.cos(w.heading)
    const sh = Math.sin(w.heading)
    const clear = (p: { x: number; y: number; z: number }, label: string) => {
      const lx = (p.x - w.x) * ch - (p.z - w.z) * sh
      const lz = (p.x - w.x) * sh + (p.z - w.z) * ch
      for (let i = 0; i < n; i++) {
        const d = Math.hypot(pts[i * 3] - lx, pts[i * 3 + 1] - p.y, pts[i * 3 + 2] + sad.z - lz)
        expect(d, `${label} ${POINTS[i]}`).toBeGreaterThan(ROCK.r + def.radius[i])
      }
    }
    for (let t = 0.01; t < plan.contact; t += 0.05) clear(at(t), `first at ${t.toFixed(2)} s`)

    // cycle after cycle: a pause, then it rolls back in from the side it left by, slowing, turning as far as it rolls,
    // and comes to rest at the foot, clear of the figure all the way, to be kicked again
    for (let c = 1; c <= 6; c++) {
      const gone = flightAt(plan.launch, plan.fly, { x: 0, y: 0, z: 0, spin: 0, bounces: 0 })
      expect(plan.len - (plan.contact + plan.fly)).toBeGreaterThanOrEqual(MOOD.pause - 1e-9)
      run(s, plan.len - s.t + 1e-4, still, plan, w)
      expect(s.cycle).toBe(c)
      expect(plan.first).toBe(false)
      const start = at(0)
      expect(start.shown).toBe(true)
      expect(start.opacity).toBe(1)
      expect(Math.abs(start.x)).toBeGreaterThan(w.out)
      expect(Math.sign(start.x - w.x)).toBe(Math.sign(gone.x - w.x))
      let was = start
      let step = Infinity
      for (let t = 0.02; t <= MOOD.arrive + 1e-9; t += 0.02) {
        const p = at(t)
        expect(p.y).toBe(ROCK.r)
        const moved = Math.hypot(p.x - was.x, p.z - was.z)
        // slowing all the way, never past the foot
        expect(moved).toBeLessThanOrEqual(step + 1e-9)
        expect(Math.hypot(p.x - plan.restX, p.z - plan.restZ)).toBeLessThan(Math.hypot(was.x - plan.restX, was.z - plan.restZ) + 1e-9)
        // turned as far as it rolled
        expect((p.roll - was.roll) * ROCK.r).toBeCloseTo(moved, 9)
        if (Math.abs(p.x) < w.out - ROCK.r) clear(p, `cycle ${c} rolling at ${t.toFixed(2)} s`)
        step = moved
        was = p
      }
      const rest = at(plan.contact - 0.01)
      expect(rest.x).toBeCloseTo(plan.restX, 9)
      expect(rest.z).toBeCloseTo(plan.restZ, 9)
      clear(rest, `cycle ${c} at rest`)
    }
  })

  it('flies every kick out of the window in the next few cycles, each a little different', () => {
    const plan = kickPlan()
    const ways = new Set<string>()
    for (let c = 0; c < 12; c++) {
      planKick(plan, c, world)
      expect(plan.fly).toBeLessThan(4)
      const f = flightAt(plan.launch, plan.fly, { x: 0, y: 0, z: 0, spin: 0, bounces: 0 })
      expect(f.x).toBeLessThan(-world.out)
      ways.add(`${plan.launch.vx.toFixed(3)} ${plan.launch.vy.toFixed(3)}`)
    }
    expect(ways.size).toBe(12)
  })

  it('is the same every time', () => {
    const go = () => {
      const s = idleState()
      const plan = kickPlan()
      const out: number[] = []
      const r = rockAt0()
      for (let i = 0; i < 60 * 40; i++) {
        stepIdle(s, 1 / 60, still, plan, world)
        rockAt(s, plan, false, r)
        out.push(s.t, r.x, r.y, r.z, r.spin)
      }
      return out
    }
    expect(go()).toEqual(go())
  })

  it('shows a still sad stance with the stone resting by its feet to a reader who asks for less motion', () => {
    const s = idleState()
    const calm = { ...still, still: true }
    const plan = run(s, IDLE_S + 10, calm)
    expect(s.phase).toBe('sad')
    const c = clipAt(s, plan, true, { clip: 'sigh', t: 0, key: -1 })
    expect(c.clip).toBe('sadIn')
    expect(c.t).toBe(SAD_IN_S)
    const r = rockAt(s, plan, true, rockAt0())
    expect(r.shown).toBe(true)
    expect(r.opacity).toBe(1)
    expect(r.x).toBeCloseTo(plan.restX, 9)
    expect(r.z).toBeCloseTo(plan.restZ, 9)
    // and it never kicks
    run(s, 30, calm, plan)
    expect(s.phase).toBe('sad')
  })

  it('perks up from flying: the stone flies on as it fades', () => {
    const s = idleState()
    const plan = run(s, IDLE_S + SAD_IN_S + MOOD.beat + 0.2, still)
    run(s, plan.contact - s.t + 0.1, still, plan)
    const before = { ...rockAt(s, plan, false, rockAt0()) }
    wake(s)
    run(s, 0.1, still, plan)
    const after = rockAt(s, plan, false, rockAt0())
    expect(after.x).toBeLessThan(before.x)
    expect(after.opacity).toBeLessThan(1)
    run(s, MOOD.fade, still, plan)
    expect(rockAt(s, plan, false, rockAt0()).shown).toBe(false)
    // and from fading in, or rolling back in: it fades where it is, from as opaque as it was
    const u = idleState()
    const p2 = run(u, IDLE_S + SAD_IN_S + MOOD.beat + 0.05 + MOOD.appear * 0.5, still)
    const half = { ...rockAt(u, p2, false, rockAt0()) }
    expect(half.opacity).toBeGreaterThan(0.2)
    expect(half.opacity).toBeLessThan(0.8)
    wake(u)
    run(u, 0.1, still, p2)
    const later = rockAt(u, p2, false, rockAt0())
    expect(later.x).toBeCloseTo(half.x, 9)
    expect(later.opacity).toBeLessThan(half.opacity)
    const v = idleState()
    const p3 = run(v, IDLE_S + SAD_IN_S + MOOD.beat + 0.2, still)
    run(v, p3.len - v.t + MOOD.arrive * 0.4, still, p3)
    expect(v.cycle).toBe(1)
    const rolling = { ...rockAt(v, p3, false, rockAt0()) }
    wake(v)
    run(v, 0.2, still, p3)
    const stopped = rockAt(v, p3, false, rockAt0())
    expect(stopped.x).toBeCloseTo(rolling.x, 9)
    expect(stopped.z).toBeCloseTo(rolling.z, 9)
    expect(stopped.opacity).toBeLessThan(1)
  })

  it('makes a small stone, a few hundred triangles at most', () => {
    const g = rockGeometry(ROCK.r)
    const tris = (g.index ? g.index.count : g.getAttribute('position').count) / 3
    expect(tris).toBeLessThanOrEqual(300)
    g.computeBoundingBox()
    const b = g.boundingBox!
    expect(b.max.y - b.min.y).toBeLessThan(2.4 * ROCK.r)
    expect(b.max.x - b.min.x).toBeGreaterThan(b.max.y - b.min.y)
    // the same every time
    expect(Array.from(rockGeometry(ROCK.r).getAttribute('position').array)).toEqual(Array.from(g.getAttribute('position').array))
  })
})

describe('a press on the figure', () => {
  it('is a click if it comes up before it moves or is held, else a drag', () => {
    expect(classifyPress(0, 120, true)).toBe('click')
    expect(classifyPress(PRESS.mouse - 1, 200, true)).toBe('click')
    expect(classifyPress(0, 120, false)).toBe('pending')
    expect(classifyPress(PRESS.mouse + 1, 40, false)).toBe('drag')
    // a finger may move a little further
    expect(classifyPress(PRESS.mouse + 1, 40, false, true)).toBe('pending')
    expect(classifyPress(PRESS.touch + 1, 40, false, true)).toBe('drag')
    // held still a moment: taken hold of
    expect(classifyPress(0, PRESS.holdMs, false)).toBe('drag')
    expect(classifyPress(0, PRESS.holdMs + 50, true)).toBe('drag')
  })
})

describe('the copy', () => {
  it('says what the page may say', () => {
    const all = Object.values(POSABLE_COPY).join(' ')
    // the author's words since 2026-12-08 ("Yes, each figure is fully posable." until then)
    expect(POSABLE_COPY.title).toBe('Parametric to the bone.')
    expect(POSABLE_COPY.body).toMatch(/^Every figure is its own jointed body\./)
    expect(POSABLE_COPY.body).toMatch(/stays exactly as it was\.$/)
    // its last line after a line break (2026-12-09)
    expect(POSABLE_COPY.end).toBe('No re-rendering the whole image again.')
    for (const w of [/tracked/i, /detected/i, /estimated/i, /exact match/i, /centred/i, /in the project's style/i, /\brain\b/i, /mediapipe/i, /yolo/i, /\b(built|tested|proposed)\b/i]) {
      expect(all).not.toMatch(w)
    }
  })
})

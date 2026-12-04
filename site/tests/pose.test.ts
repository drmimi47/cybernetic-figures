import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { DOT_JOINTS, BONES, dotKind, dotOf } from '../src/pose/joints'
import {
  BLOCKS,
  GONE_AT,
  KEYS,
  MOVES,
  POSE_HOLD,
  POSE_S,
  RETURN_AT,
  SEAT,
  STEP,
  STILL_T,
  TURN_S,
  angleOf,
  gumballAt,
  poseAt,
  solveLegs,
  solvedAt,
  turnAt,
  viewAt,
  type Block,
} from '../src/pose/moves'
import { BODIES } from '../src/three/body'
import { kitAt, placePart } from '../src/three/kit'
import { LIMITS, applyPose, evalPose, outOfLimits } from '../src/three/poses'
import { JOINTS, Rig } from '../src/three/rig'

/** The Pose window's loop (src/pose/moves.ts): v1's gumball going from joint to joint over one porcelain mannequin,
 *  which sits and steps on two plinth blocks; and the skeleton drawn through it (src/pose/joints.ts). */

const rig = new Rig(BODIES.adult)
const times = (to: number, n = 600) => Array.from({ length: n + 1 }, (_, i) => (i / n) * to)
const angle = (t: number, i: number) => angleOf(solvedAt(t, rig).spec, MOVES[i].joint, MOVES[i].ring)
/** s: a move's turn ends */
const done = (i: number) => turnAt(i) + TURN_S

describe('the gumball’s timeline', () => {
  it('is one pass of 18 s, the tab’s hold: seven moves after four reference poses', () => {
    expect(POSE_HOLD).toBe(POSE_S)
    expect(POSE_S).toBeCloseTo(18, 9)
    expect(MOVES).toHaveLength(KEYS.length - 1)
    expect(MOVES).toHaveLength(7)
  })

  it('goes from joint to joint, each move on its own ring, held while its joint turns', () => {
    expect(MOVES.map((m) => `${m.joint}.${m.ring}`)).toEqual(['shoulderR.z', 'shoulderL.z', 'kneeR.x', 'spine.x', 'hipR.x', 'kneeL.x', 'hipL.x'])
    for (let i = 0; i < MOVES.length; i++) {
      const at = turnAt(i)
      // the moves follow one another, each unhurried
      if (i > 0) expect(at - turnAt(i - 1)).toBeGreaterThan(2)
      for (const t of [at, at + TURN_S / 2, at + TURN_S]) {
        const g = gumballAt(t)
        expect(g.move).toBe(i)
        expect(g.joint).toBe(MOVES[i].joint)
        expect(g.ring).toBe(MOVES[i].ring)
        expect(g.glide).toBe(1)
        expect(g.shown).toBe(1)
        expect(g.lit).toBe(1)
      }
      expect(gumballAt(at).turn).toBeCloseTo(0, 9)
      expect(gumballAt(at + TURN_S / 2).turn).toBeCloseTo(0.5, 9)
      expect(gumballAt(at + TURN_S).turn).toBe(1)
      // the ring lights before the turn and goes back to how it was after it
      expect(gumballAt(at - 0.31).lit).toBe(0)
      expect(gumballAt(at + TURN_S + 0.31).lit).toBe(0)
    }
    // between two joints it glides from one to the other, no ring held
    const mid = (turnAt(1) - 0.3 + done(0) + 0.3) / 2
    const g = gumballAt(mid)
    expect(g.from).toBe('shoulderR')
    expect(g.joint).toBe('shoulderL')
    expect(g.glide).toBeGreaterThan(0)
    expect(g.glide).toBeLessThan(1)
    expect(g.lit).toBe(0)
  })

  it('appears on the first joint, and goes once the last pose is reached, which holds before the figure steps down', () => {
    expect(gumballAt(0).shown).toBe(0)
    expect(gumballAt(0.25).shown).toBeGreaterThan(0)
    expect(gumballAt(0.25).shown).toBeLessThan(1)
    expect(GONE_AT).toBeGreaterThan(done(MOVES.length - 1))
    expect(RETURN_AT - GONE_AT).toBeGreaterThanOrEqual(0.4)
    expect(gumballAt(GONE_AT + 0.4).move).toBe(-1)
    expect(gumballAt(GONE_AT + 0.4).shown).toBe(0)
    expect(gumballAt(POSE_S - 0.01).shown).toBe(0)
    // the last pose held, the gumball gone
    const a = poseAt(done(MOVES.length - 1)).stance
    const b = poseAt(RETURN_AT).stance
    expect(b.L.y).toBeCloseTo(a.L.y, 9)
    expect(b.L.z).toBeCloseTo(a.L.z, 9)
  })

  it('turns the active joint along its ring, and only during its move', () => {
    // degrees each move turns its joint: each arm out to the side; the knee bends to sit; the spine leans forward; the
    // right hip raises the leg; the left knee straightens to stand; the left hip lifts the foot onto the step
    const want = [
      [6, 90],
      [7, 90],
      [8.3, 99.6],
      [2, 30],
      [99.7, 121.3],
      [102.1, 8.3],
      [4.2, 112.1],
    ]
    for (let i = 0; i < MOVES.length; i++) {
      const at = turnAt(i)
      const a = angle(at, i)
      const b = angle(at + TURN_S, i)
      expect(a, `${MOVES[i].joint} from`).toBeCloseTo(want[i][0], -0.5)
      expect(b, `${MOVES[i].joint} to`).toBeCloseTo(want[i][1], -0.5)
      // steadily, from one to the other
      const dir = Math.sign(b - a)
      let last = a
      for (const t of times(TURN_S, 40)) {
        const v = angle(at + t, i)
        expect(dir * (v - last), `${MOVES[i].joint} at ${t}`).toBeGreaterThan(-1)
        last = v
      }
      // held still just before its move
      expect(angle(at - 0.3, i)).toBeCloseTo(a, 6)
    }
  })

  it('holds, for less motion, the figure seated with the gumball on the right hip, the leg on its way up', () => {
    const g = gumballAt(STILL_T)
    expect(g.joint).toBe('hipR')
    expect(g.lit).toBe(1)
    expect(g.turn).toBeGreaterThan(0.5)
    expect(g.turn).toBeLessThan(0.9)
    expect(angle(STILL_T, 4)).toBeGreaterThan(110)
    expect(angle(STILL_T, 4)).toBeLessThan(126)
  })

  it('is periodic: the gumball, the pose and the camera', () => {
    // off the moments a move starts, where rounding could put t + POSE_S a hair either side of it
    for (const t of times(POSE_S, 300).map((t) => t + 0.0123)) {
      for (const k of [1, 3]) {
        const a = gumballAt(t)
        const b = gumballAt(t + k * POSE_S)
        expect(b.joint).toBe(a.joint)
        expect(b.ring).toBe(a.ring)
        expect(b.lit).toBeCloseTo(a.lit, 9)
        expect(b.shown).toBeCloseTo(a.shown, 9)
        expect(viewAt(t + k * POSE_S).az).toBeCloseTo(viewAt(t).az, 9)
        expect(viewAt(t + k * POSE_S).el).toBeCloseTo(viewAt(t).el, 9)
        const p = poseAt(t)
        const q = poseAt(t + k * POSE_S)
        expect(q.stance.z).toBeCloseTo(p.stance.z, 9)
        expect(q.upper.armR?.flex).toBeCloseTo(p.upper.armR?.flex ?? 0, 9)
      }
    }
    // it ends standing, as it began, and holds still a moment there
    const a = solvedAt(0, rig).spec
    const b = solvedAt(POSE_S - 1e-6, rig).spec
    for (const n of ['legL', 'legR', 'armL', 'armR'] as const) {
      for (const k of ['flex', 'abd', 'twist', 'bend', 'end'] as const) expect(b[n]?.[k] ?? 0).toBeCloseTo(a[n]?.[k] ?? 0, 4)
    }
    expect(b.bob).toBeCloseTo(a.bob ?? 0, 6)
  })

  it('drifts the camera slowly round the figure, from its front', () => {
    for (const t of times(POSE_S)) {
      const v = viewAt(t)
      expect(v.az).toBeGreaterThanOrEqual(-50)
      expect(v.az).toBeLessThanOrEqual(-18)
      expect(v.el).toBeGreaterThan(3)
      expect(v.el).toBeLessThan(10)
      // under 7 degrees a second
      expect(Math.abs(viewAt(t + 0.01).az - v.az) / 0.01).toBeLessThan(7)
    }
  })
})

describe('the poses, on the rig and the blocks', () => {
  const kit = kitAt(1)
  const FOOT = kit.parts.foot.getAttribute('position')
  const v = new THREE.Vector3()
  const M = new THREE.Matrix4()
  const S = new THREE.Matrix4()
  const pose = (t: number) => {
    const s = solvedAt(t, rig)
    rig.j.root.position.set(0, 0, s.z)
    applyPose(rig, evalPose(s.spec, rig))
    rig.update()
    return s
  }
  const at = (j: (typeof JOINTS)[number]) => rig.j[j].getWorldPosition(new THREE.Vector3())
  /** m: the lowest point of a foot's mesh */
  const low = (side: 'L' | 'R') => {
    const sc = rig.scale.foot
    M.multiplyMatrices(rig.j[`ankle${side}`].matrixWorld, S.makeScale(sc.x, sc.y, sc.z))
    let lo = Infinity
    for (let i = 0; i < FOOT.count; i++) lo = Math.min(lo, v.set(FOOT.getX(i), FOOT.getY(i), FOOT.getZ(i)).applyMatrix4(M).y)
    return lo
  }
  /** the middle of a foot's toe round, where it stays while the foot is planted */
  const toe = (side: 'L' | 'R') =>
    new THREE.Vector3(0, rig.sole.round.y, rig.sole.round.z).applyMatrix4(rig.j[`ankle${side}`].matrixWorld)
  /** each body part's mesh as posed (every `skip`th vertex), the visor's glass and glow left out */
  const body = (skip: number, each: (p: THREE.Vector3) => void) => {
    for (const a of kit.attach) {
      if (a.part === 'glow' || a.part === 'visor') continue
      const g = kit.parts[a.part].getAttribute('position')
      placePart(kit.style, rig, a, M)
      for (let i = 0; i < g.count; i += skip) each(v.set(g.getX(i), g.getY(i), g.getZ(i)).applyMatrix4(M))
    }
  }
  const over = (b: Block, p: THREE.Vector3) => p.x > b.x[0] && p.x < b.x[1] && p.z > b.z[0] && p.z < b.z[1]

  /** where each foot is free to leave where it stands: the right foot rises in the hip's move and comes down as the
   *  left knee stands the figure up; the left steps up onto the step and back down to the floor */
  const freeR = (t: number) => t > turnAt(4) && t < done(5)
  const raisedR = (t: number) => t >= done(4) && t <= turnAt(5)
  const freeL = (t: number) => (t > turnAt(6) && t < done(6)) || t > RETURN_AT
  const onStep = (t: number) => t >= done(6) && t <= RETURN_AT
  /** seated: from the end of the sit to the start of the stand */
  const seated = (t: number) => t >= done(2) && t <= turnAt(5)

  it('keeps every angle within the rig’s joint limits, through the whole loop', () => {
    for (const k of KEYS) {
      const s = solveLegs(rig, { upper: k.upper, stance: k.stance, lift: { L: 0, R: 0 } })
      expect(outOfLimits(s.spec), k.name).toEqual([])
    }
    for (const t of times(POSE_S)) expect(outOfLimits(solvedAt(t, rig).spec), `at ${t}`).toEqual([])
  })

  it('reads its limits from a table of the rig’s joints', () => {
    // a knee bends one way only; an ankle a little either way
    expect(LIMITS.leg.bend[0]).toBe(0)
    expect(LIMITS.leg.end[1]).toBeLessThan(40)
    expect(outOfLimits({ legR: { bend: -5 } })).toHaveLength(1)
    expect(outOfLimits({ spine: [0, 40, 0] })).toHaveLength(1)
  })

  it('keeps the feet where they stand: on the floor, or the left one flat on the step, each leaving only in its move', () => {
    pose(0)
    const home = { L: toe('L'), R: toe('R') }
    let landed: THREE.Vector3 | null = null
    for (const t of times(POSE_S)) {
      pose(t)
      for (const side of ['L', 'R'] as const) {
        // never into the floor
        expect(low(side), `${side} at ${t}`).toBeGreaterThan(-0.002)
        if (side === 'R' && raisedR(t)) expect(low('R'), `R raised at ${t}`).toBeGreaterThan(0.3)
        if (side === 'L' ? freeL(t) : freeR(t)) continue
        if (side === 'L' && onStep(t)) {
          // on the step's top, flat, and where it was put down
          expect(low('L'), `L at ${t}`).toBeCloseTo(STEP.top, 2)
          expect(Math.abs(low('L') - STEP.top), `L at ${t}`).toBeLessThan(0.002)
          const ahead = new THREE.Vector3(0, 0, 1).transformDirection(rig.j.ankleL.matrixWorld)
          expect(Math.abs(ahead.y), `L flat at ${t}`).toBeLessThan(0.02)
          const p = toe('L')
          expect(over(STEP, p), `L over the step at ${t}`).toBe(true)
          expect(p.distanceTo((landed ??= p.clone())), `L at ${t}`).toBeLessThan(0.002)
          continue
        }
        // on the floor, where it stands
        expect(low(side), `${side} at ${t}`).toBeLessThan(0.002)
        expect(toe(side).distanceTo(home[side]), `${side} at ${t}`).toBeLessThan(0.002)
      }
    }
    expect(landed).not.toBeNull()
    // on its way up the foot clears the step's edge
    pose(turnAt(6) + TURN_S * 0.55)
    expect(low('L')).toBeGreaterThan(STEP.top)
  })

  it('sits on the seat block: the pelvis resting on its top while the figure is seated', () => {
    let n = 0
    for (const t of times(POSE_S, 240)) {
      if (!seated(t)) continue
      pose(t)
      let lo = Infinity
      body(2, (p) => {
        if (over(SEAT, p)) lo = Math.min(lo, p.y)
      })
      expect(lo - SEAT.top, `at ${t}`).toBeGreaterThan(-0.003)
      expect(lo - SEAT.top, `at ${t}`).toBeLessThan(0.015)
      n++
    }
    expect(n).toBeGreaterThan(40)
    // standing, it is clear of the block
    pose(0)
    let lo = Infinity
    body(2, (p) => {
      if (over(SEAT, p)) lo = Math.min(lo, p.y)
    })
    expect(lo).toBeGreaterThan(SEAT.top + 0.2)
  })

  it('never passes through a block', () => {
    for (const t of times(POSE_S, 180)) {
      pose(t)
      let deep = 0
      body(3, (p) => {
        for (const b of BLOCKS) {
          if (!over(b, p) || p.y >= b.top) continue
          deep = Math.max(deep, Math.min(b.top - p.y, p.x - b.x[0], b.x[1] - p.x, p.z - b.z[0], b.z[1] - p.z))
        }
      })
      expect(deep, `at ${t}`).toBeLessThan(0.003)
    }
  })

  it('takes the reference’s poses: a T-pose, seated leaning forward, a leg raised, a foot up on the step', () => {
    // T-pose: the arms level, out to the sides
    pose(done(1))
    expect(Math.abs(at('wristL').y - at('shoulderL').y)).toBeLessThan(0.06)
    expect(Math.abs(at('wristR').y - at('shoulderR').y)).toBeLessThan(0.06)
    expect(at('wristL').x - at('wristR').x).toBeGreaterThan(1.1)
    // seated, leaning forward: the head well ahead of the waist, the hands together between the knees
    pose(done(3))
    expect(at('head').z - at('spine').z).toBeGreaterThan(0.2)
    expect(at('wristL').distanceTo(at('wristR'))).toBeLessThan(0.1)
    expect(Math.abs(at('wristL').x)).toBeLessThan(Math.abs(at('kneeL').x))
    // a leg raised: the right foot forward and up, its hand on the knee
    pose(done(4))
    expect(at('ankleR').y - at('ankleL').y).toBeGreaterThan(0.35)
    expect(at('ankleR').z).toBeGreaterThan(at('kneeR').z + 0.2)
    expect(at('wristR').distanceTo(at('kneeR'))).toBeLessThan(0.12)
    // the left foot up on the step, the left elbow on that knee, the right hand at the chin
    pose(RETURN_AT - 0.01)
    expect(at('elbowL').distanceTo(at('kneeL'))).toBeLessThan(0.13)
    expect(at('elbowL').y).toBeGreaterThan(at('kneeL').y)
    expect(at('wristR').distanceTo(at('head'))).toBeLessThan(0.16)
    expect(at('wristR').y).toBeLessThan(at('head').y)
  })
})

describe('the skeleton drawn through it', () => {
  it('puts a dot on every joint the rig turns, the pelvis sharing the waist’s', () => {
    const turned = JOINTS.filter((j) => j !== 'root' && j !== 'pelvis')
    expect([...DOT_JOINTS].sort()).toEqual([...turned].sort())
    expect(dotOf('pelvis')).toBe('spine')
    for (const m of MOVES) expect(dotOf(m.joint)).toBe(m.joint)
  })

  it('tells the sides by fill: the left filled, the right hollow, the middle a ring round a dot', () => {
    for (const j of DOT_JOINTS) {
      const k = dotKind(j)
      if (j.endsWith('L')) expect(k).toBe('filled')
      else if (j.endsWith('R')) expect(k).toBe('hollow')
      else expect(k).toBe('centre')
    }
    expect(DOT_JOINTS.filter((j) => dotKind(j) === 'centre')).toEqual(['spine', 'neck', 'head'])
  })

  it('joins them by bones, the trunk’s apart from the limbs’', () => {
    const trunk = BONES.filter((b) => b.trunk)
    // the trunk: down the middle, and out to the hips and shoulders
    expect(trunk.every((b) => !/[LR]$/.test(b.from))).toBe(true)
    // every dotted joint is on a bone
    for (const j of DOT_JOINTS) expect(BONES.some((b) => b.from === j || b.to === j), j).toBe(true)
  })
})

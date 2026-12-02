import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { BODIES, type BodyType } from '../src/three/body'
import { Gait } from '../src/three/gait'
import { KP, KP_COUNT, writeKeypoints } from '../src/three/keypoints'
import { applyPose, evalPose, type PoseSpec } from '../src/three/poses'
import { Rig } from '../src/three/rig'

/** Walk a body straight ahead (+z) at `v` and record its left heel and toe through one cycle. */
function walk(type: BodyType, v: number, steps = 240) {
  const rig = new Rig(BODIES[type])
  const gait = new Gait(rig, v)
  const { freq } = gait.setSpeed(v)
  const kp = new Float32Array(KP_COUNT * 3)
  const out: { u: number; heel: THREE.Vector3; toe: THREE.Vector3; over: number; bob: number }[] = []
  for (let i = 0; i < steps; i++) {
    const u = i / steps
    const t = u / freq
    const spec: PoseSpec = {}
    gait.legs(u, spec)
    rig.j.root.position.set(0, 0, v * t)
    applyPose(rig, evalPose(spec, rig))
    rig.update()
    writeKeypoints(rig, kp)
    out.push({
      u,
      heel: new THREE.Vector3().fromArray(kp, KP.heelL * 3),
      toe: new THREE.Vector3().fromArray(kp, KP.toeL * 3),
      over: gait.overreach,
      bob: spec.bob ?? 0,
    })
  }
  return out
}

const spread = (pts: THREE.Vector3[]) => {
  const zs = pts.map((p) => p.z)
  return Math.max(...zs) - Math.min(...zs)
}

describe('gait', () => {
  const cases: [BodyType, number][] = [
    ['adult', 1.25],
    ['adult', 1.4],
    ['teen', 1.3],
    ['child', 1.0],
    ['elderly', 0.7],
  ]

  for (const [type, v] of cases) {
    it(`keeps the ${type}'s planted foot in place at ${v} m/s`, () => {
      const rec = walk(type, v)
      // the pelvis rises and dips a few centimetres, as a walker's does
      const bobs = rec.map((r) => r.bob)
      expect(Math.min(...bobs)).toBeGreaterThan(-0.07)
      expect(Math.max(...bobs) - Math.min(...bobs)).toBeLessThan(0.06)
      // the legs reach every foot they are given
      expect(Math.max(...rec.map((r) => r.over))).toBeLessThan(1e-3)
      // flat on the floor (the middle of the stance): heel and toe both still, and on the floor
      const flat = rec.filter((r) => r.u > 0.62 * 0.16 && r.u < 0.62 * 0.54)
      expect(spread(flat.map((r) => r.heel))).toBeLessThan(0.01)
      expect(spread(flat.map((r) => r.toe))).toBeLessThan(0.01)
      for (const r of flat) expect(Math.abs(r.heel.y - r.toe.y)).toBeLessThan(0.01)
      // landing on the heel, the heel stays; rising onto the toe, the toe stays
      expect(spread(rec.filter((r) => r.u < 0.62 * 0.14).map((r) => r.heel))).toBeLessThan(0.012)
      expect(spread(rec.filter((r) => r.u > 0.62 * 0.58 && r.u < 0.62).map((r) => r.toe))).toBeLessThan(0.012)
    })
  }

  it('takes shorter steps when slower, and steps faster when quicker', () => {
    const rig = new Rig(BODIES.adult)
    const g = new Gait(rig)
    const slow = g.setSpeed(0.7)
    const fast = g.setSpeed(1.4)
    expect(slow.stride).toBeLessThan(fast.stride)
    expect(slow.freq).toBeLessThan(fast.freq)
    // an adult at 1.25 m/s: 1.6 to 2.2 steps a second
    const norm = g.setSpeed(1.25)
    expect(norm.freq * 2).toBeGreaterThan(1.6)
    expect(norm.freq * 2).toBeLessThan(2.2)
  })
})

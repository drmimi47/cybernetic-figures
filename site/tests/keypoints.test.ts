import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { BODIES, type BodyType } from '../src/three/body'
import { BONES, KEYPOINTS, KP, KP_COUNT, writeKeypoints } from '../src/three/keypoints'
import { applyPose, evalPose, POSES } from '../src/three/poses'
import { Rig } from '../src/three/rig'

function posed(type: BodyType, pose: keyof typeof POSES = 'stand') {
  const rig = new Rig(BODIES[type])
  applyPose(rig, evalPose(POSES[pose], rig))
  rig.update()
  const kp = new Float32Array(KP_COUNT * 3)
  writeKeypoints(rig, kp)
  const at = (k: (typeof KEYPOINTS)[number]) => new THREE.Vector3().fromArray(kp, KP[k] * 3)
  return { rig, at }
}

describe('keypoints', () => {
  it('are the head and the neck, the body in COCO’s order, then a heel and a toe on each foot', () => {
    expect(KEYPOINTS.slice(0, 4)).toEqual(['head', 'neck', 'shoulderL', 'shoulderR'])
    expect(KEYPOINTS[13]).toBe('ankleR')
    expect(KP_COUNT).toBe(18)
    // one head line, COCO's 12 body lines and three on each foot, each joining two different keypoints
    expect(BONES).toHaveLength(19)
    for (const [a, b] of BONES) expect(a).not.toBe(b)
    // the head is one point, joined to the body only through the neck
    expect(BONES.filter(([a, b]) => a === 'head' || b === 'head')).toEqual([['head', 'neck', 'face']])
  })

  it('put the figure’s left at +x, as COCO does', () => {
    const { at } = posed('adult')
    for (const j of ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle', 'heel', 'toe'] as const) {
      expect(at(`${j}L`).x).toBeGreaterThan(0)
      expect(at(`${j}R`).x).toBeLessThan(0)
    }
  })

  it('draw the head at the eye height Perceive uses, inside the head', () => {
    for (const type of Object.keys(BODIES) as BodyType[]) {
      const { rig, at } = posed(type, 'stand')
      const eye = rig.eyeWorld()
      // set back from the face, the point drops a millimetre or two when the head tilts
      expect(Math.abs(at('head').y - eye.y)).toBeLessThan(0.005)
      expect(at('head').distanceTo(eye)).toBeLessThan(0.06)
    }
  })

  it('put the neck midway between the shoulders, below the head, however the figure is posed', () => {
    for (const pose of ['stand', 'sit', 'reach', 'lie'] as const) {
      const { at } = posed('adult', pose)
      const mid = at('shoulderL').add(at('shoulderR')).multiplyScalar(0.5)
      expect(at('neck').distanceTo(mid)).toBeLessThan(1e-5)
      if (pose !== 'lie') expect(at('head').y).toBeGreaterThan(at('neck').y + 0.1)
    }
  })

  it('stand the heels and toes on the floor, the toes ahead of the heels', () => {
    const { at } = posed('adult')
    for (const s of ['L', 'R'] as const) {
      expect(Math.abs(at(`heel${s}`).y)).toBeLessThan(0.04)
      expect(Math.abs(at(`toe${s}`).y)).toBeLessThan(0.04)
      expect(at(`toe${s}`).z).toBeGreaterThan(at(`heel${s}`).z + 0.15)
    }
  })

  it('follow the body: the head above the shoulders, the shoulders above the hips', () => {
    const { at } = posed('child')
    expect(at('head').y).toBeGreaterThan(at('shoulderL').y)
    expect(at('shoulderL').y).toBeGreaterThan(at('hipL').y)
    expect(at('hipL').y).toBeGreaterThan(at('kneeL').y)
  })
})

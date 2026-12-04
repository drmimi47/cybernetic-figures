import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { bindPose, BONE, BONES, buildHuman, buildOf, humanAt, humanReady, MORPH_ATTRIBUTES, packHuman, unpackHuman } from '../src/three/anatomy'
import { BODIES, type BodyType } from '../src/three/body'
import { CROWD_DETAIL, Crowd } from '../src/three/crowd'
import { KEYPOINTS, KP_COUNT, writeKeypoints } from '../src/three/keypoints'
import { applyPose, evalPose, POSES, walkPose, type PoseName, type PoseSpec } from '../src/three/poses'
import { Rig, type Joint } from '../src/three/rig'
import { sculptedBody, triangles } from '../src/three/sculpt'
import { skinOnCpu } from '../src/three/skin'

/** The human body (docs/v2/mannequin-body.md, three/anatomy.ts) against the classic one it can replace: it builds at
 *  every detail level the site draws, costs no more triangles, is weighted soundly, and sits on the same rig as the
 *  classic body: feet on the floor, seated on the seat, the skeleton inside it. */

/** the detail levels the site draws: close-ups, crowds, the park's far figures (opening/park.ts FAR_DETAIL) */
const DETAILS = [1, CROWD_DETAIL, 0.14]
const PAIRED = new Set(['upperArm', 'forearm', 'hand', 'thigh', 'shin', 'foot'])

function classicTriangles(detail: number): number {
  const c = sculptedBody(detail)
  // a figure's parts, its arms' and legs' twice; the glow shows only while perceiving
  return triangles(
    Object.entries(c)
      .filter(([k]) => k !== 'glow')
      .map(([k, g]) => ({ g, times: PAIRED.has(k) ? 2 : 1 })),
  )
}

function posed(type: BodyType, spec: PoseSpec): Rig {
  const rig = new Rig(BODIES[type])
  applyPose(rig, evalPose(spec, rig))
  rig.update()
  return rig
}

/** One figure posed in a crowd of each body: the box of the classic body's parts as drawn (their instance matrices),
 *  and the human body's skin posed on the CPU by the same rig. */
function bounds(type: BodyType, pose: PoseName): { classic: THREE.Box3; human: THREE.Box3 } {
  const crowd = new Crowd(1, { detail: CROWD_DETAIL, body: 'classic' })
  const f = crowd.add(type)
  f.setPose(pose, 0)
  crowd.sync(true)
  const classic = new THREE.Box3()
  const m = new THREE.Matrix4()
  const v = new THREE.Vector3()
  for (const o of crowd.group.children) {
    // the body's parts (props and the head's glass and glow aside)
    if (!o.name || o.name === 'glow' || o.name === 'visor' || !(o instanceof THREE.InstancedMesh)) continue
    const pos = o.geometry.getAttribute('position')
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m)
      if (m.determinant() === 0) continue
      for (let k = 0; k < pos.count; k++) classic.expandByPoint(v.fromBufferAttribute(pos, k).applyMatrix4(m))
    }
  }
  const out = skinOnCpu(humanAt(CROWD_DETAIL), f.rig)
  const human = new THREE.Box3()
  for (let i = 0; i < out.length; i += 3) human.expandByPoint(v.set(out[i], out[i + 1], out[i + 2]))
  crowd.dispose()
  return { classic, human }
}

const LIMB_JOINTS: Record<string, Joint[]> = {
  armL: ['shoulderL', 'elbowL', 'wristL'],
  armR: ['shoulderR', 'elbowR', 'wristR'],
  legL: ['hipL', 'kneeL', 'ankleL'],
  legR: ['hipR', 'kneeR', 'ankleR'],
}

/** Is `p` inside the closed mesh (positions `pos`, triangles `index`)? Rays in three directions, each counting the
 *  surface crossed (odd: inside); the majority answers, so a ray grazing an edge cannot decide alone. */
function inside(pos: Float32Array, index: ArrayLike<number>, p: THREE.Vector3): boolean {
  const dirs = [new THREE.Vector3(1, 0.13, 0.07).normalize(), new THREE.Vector3(-0.11, 1, 0.17).normalize(), new THREE.Vector3(0.09, -0.21, -1).normalize()]
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const ray = new THREE.Ray()
  const hit = new THREE.Vector3()
  let votes = 0
  for (const d of dirs) {
    ray.set(p, d)
    let n = 0
    for (let t = 0; t < index.length; t += 3) {
      a.fromArray(pos, index[t] * 3)
      b.fromArray(pos, index[t + 1] * 3)
      c.fromArray(pos, index[t + 2] * 3)
      if (ray.intersectTriangle(a, b, c, false, hit)) n++
    }
    if (n % 2 === 1) votes++
  }
  return votes >= 2
}

describe('the human body', () => {
  it('builds at every detail level, in no more triangles than the classic body', () => {
    for (const d of DETAILS) {
      const human = buildHuman(d)
      const tris = human.body.index!.count / 3
      expect(tris).toBeGreaterThan(1000)
      expect(tris).toBeLessThanOrEqual(classicTriangles(d))
      expect(human.inverseBind).toHaveLength(BONES)
      expect(human.glow.getAttribute('position').count).toBeGreaterThan(0)
    }
  })

  it('weights each vertex to at most four joints, summing to one, never two limbs at once but in the crotch', () => {
    const human = humanAt(CROWD_DETAIL)
    const rest = human.body.getAttribute('position').array as Float32Array
    const hipY = bindPose().j.hipL.getWorldPosition(new THREE.Vector3()).y
    const jb = human.body.getAttribute('keBone').array as Uint8Array
    const jw = human.body.getAttribute('keWeight').array as Uint8Array
    const limbOf = new Map<number, string>()
    for (const [limb, joints] of Object.entries(LIMB_JOINTS)) for (const j of joints) limbOf.set(BONE[j], limb)
    for (let i = 0; i < jb.length / 4; i++) {
      let sum = 0
      const limbs = new Set<string>()
      for (let k = 0; k < 4; k++) {
        const b = jb[i * 4 + k]
        const w = jw[i * 4 + k]
        expect(b).toBeLessThan(BONES)
        sum += w
        if (w > 0 && limbOf.has(b)) limbs.add(limbOf.get(b)!)
      }
      // the weights are bytes, normalised: 255 is one
      expect(sum).toBe(255)
      if (limbs.size < 2) continue
      // the two thighs meet only in the crotch, where the skin runs from one to the other
      expect([...limbs].sort()).toEqual(['legL', 'legR'])
      expect(Math.abs(rest[i * 3])).toBeLessThan(0.08)
      expect(rest[i * 3 + 1]).toBeGreaterThan(hipY - 0.15)
    }
  })

  it('is its own shape in the bind pose: skinning there moves nothing', () => {
    const human = humanAt(CROWD_DETAIL)
    const rest = human.body.getAttribute('position').array as Float32Array
    const out = skinOnCpu(human, bindPose())
    let worst = 0
    for (let i = 0; i < rest.length; i++) worst = Math.max(worst, Math.abs(out[i] - rest[i]))
    expect(worst).toBeLessThan(1e-4)
  })

  it('stands, sits and wheels where the classic body does: the same floor contact and the same crown, every type', () => {
    // what the loft's silhouettes are registered to (opening/house.ts), and every drawing's feet and seats
    const cases: [BodyType, PoseName][] = [
      ['child', 'stand'],
      ['teen', 'stand'],
      ['adult', 'stand'],
      ['elderly', 'cane'],
      ['adult', 'sit'],
      ['adult', 'lie'],
      ['wheelchair', 'wheel'],
    ]
    for (const [type, pose] of cases) {
      const c = bounds(type, pose)
      // lying, the back of the head is the lowest point of both; the human head is a real head's depth (0.196 m), so
      // it rests up to 2 cm further into its pillow
      expect(Math.abs(c.human.min.y - c.classic.min.y), `${type} ${pose} lowest`).toBeLessThan(pose === 'lie' ? 0.02 : 0.01)
      expect(Math.abs(c.human.max.y - c.classic.max.y), `${type} ${pose} highest`).toBeLessThan(0.015)
    }
  })

  it('sits on the seat as deep as the classic body does', () => {
    const human = humanAt(CROWD_DETAIL)
    for (const name of ['sit', 'sitRead'] as const) {
      const spec = POSES[name] as PoseSpec
      const rig = posed('adult', spec)
      const out = skinOnCpu(human, rig)
      // the lowest flesh under the hips (between the knees' and the waist's depths, above the knees' height)
      const hip = rig.j.hipL.getWorldPosition(new THREE.Vector3())
      const knee = rig.j.kneeL.getWorldPosition(new THREE.Vector3())
      let lo = Infinity
      for (let i = 0; i < out.length; i += 3) {
        const z = out[i + 2]
        if (z < hip.z - 0.2 || z > (hip.z + knee.z) / 2 || out[i + 1] > hip.y + 0.1) continue
        lo = Math.min(lo, out[i + 1])
      }
      // the classic body sits 3 cm into the seat's top (its pelvis, poses.ts `seat`): the human body's buttock no
      // deeper, and on it
      expect(lo).toBeGreaterThan(spec.seat! - 0.035)
      expect(lo).toBeLessThan(spec.seat! + 0.01)
    }
  })

  it('keeps its skeleton inside it, standing, seated, reaching and walking', () => {
    const human = humanAt(CROWD_DETAIL)
    const index = human.body.index!.array
    const kp = new Float32Array(KP_COUNT * 3)
    const p = new THREE.Vector3()
    const poses: [string, PoseSpec][] = [
      ['stand', POSES.stand],
      ['sit', POSES.sit],
      ['reach', POSES.reach],
      ['walk', walkPose(0.25)],
      ['walk', walkPose(0.75)],
    ]
    const outside: string[] = []
    for (const [name, spec] of poses) {
      const rig = posed('adult', spec)
      const out = skinOnCpu(human, rig)
      writeKeypoints(rig, kp)
      KEYPOINTS.forEach((k, i) => {
        if (!inside(out, index, p.fromArray(kp, i * 3))) outside.push(`${name} ${k}`)
      })
    }
    expect(outside).toEqual([])
  })

  it('gives the child and the elderly their own build, a few centimetres from the neutral body at most', () => {
    // the adult, the teen and the wheelchair user take the neutral body as it is; the child and the elderly each their own
    expect(buildOf('adult')).toEqual([0, 0])
    expect(buildOf('teen')).toEqual([0, 0])
    expect(buildOf('wheelchair')).toEqual([0, 0])
    expect(buildOf('child')).toEqual([1, 0])
    expect(buildOf('elderly')).toEqual([0, 1])
    const human = humanAt(CROWD_DETAIL)
    for (const [morph] of MORPH_ATTRIBUTES) {
      const d = human.body.getAttribute(morph).array as Float32Array
      let most = 0
      for (let i = 0; i < d.length; i += 3) most = Math.max(most, Math.hypot(d[i], d[i + 1], d[i + 2]))
      // it moves the surface (a rounder belly or back, softer muscles), and never far
      expect(most).toBeGreaterThan(0.004)
      expect(most).toBeLessThan(0.04)
    }
  })

  it('comes back from the worker as it was built', () => {
    const built = buildHuman(0.14)
    const back = unpackHuman(packHuman(0.14, built).packed)
    for (const name of ['position', 'normal', 'keBone', 'keWeight', ...MORPH_ATTRIBUTES.flat()]) {
      expect(Array.from(back.body.getAttribute(name).array)).toEqual(Array.from(built.body.getAttribute(name).array))
    }
    expect(back.body.getAttribute('keWeight').normalized).toBe(true)
    expect(Array.from(back.body.index!.array)).toEqual(Array.from(built.body.index!.array))
    expect(back.glow.getAttribute('position').count).toBe(built.glow.getAttribute('position').count)
    // the joints' matrices pass as 32-bit floats, as the GPU takes them
    back.inverseBind.forEach((m, i) => m.elements.forEach((v, k) => expect(v).toBeCloseTo(built.inverseBind[i].elements[k], 5)))
  })

  it('is ready to be waited for: from a worker, here without one, here again if the worker fails', async () => {
    // without workers (as in these tests) it is built here, once, and shared
    await humanReady([0.14])
    const here = humanAt(0.14)
    await humanReady([0.14])
    expect(humanAt(0.14)).toBe(here)
    // a worker that fails to start: the levels it was asked for are built here, and the wait still ends
    class Failing {
      onmessage: ((e: MessageEvent) => void) | null = null
      onerror: ((e: Event) => void) | null = null
      onmessageerror: ((e: Event) => void) | null = null
      postMessage() {
        setTimeout(() => this.onerror?.(new Event('error')), 0)
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', Failing)
    try {
      await humanReady([0.12])
      expect(humanAt(0.12).body.getAttribute('position').count).toBeGreaterThan(1000)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('draws in a crowd, either body, at every detail level', () => {
    for (const body of ['classic', 'human'] as const) {
      for (const d of DETAILS) {
        const crowd = new Crowd(3, { detail: d, body })
        expect(crowd.body).toBe(body)
        for (const t of ['adult', 'elderly', 'wheelchair'] as BodyType[]) crowd.add(t).setPose(t === 'wheelchair' ? 'wheel' : 'stand', 0)
        crowd.sync(true)
        const named = crowd.group.children.filter((o) => o.name).map((o) => o.name)
        if (body === 'human') expect(named).toContain('body')
        else expect(named).toContain('chest')
        crowd.dispose()
      }
    }
  })
})

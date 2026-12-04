import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Crowd, CROWD_DETAIL } from '../src/three/crowd'
import { skeletonStrength } from '../src/three/skeleton'

/** The skeleton under the glaze (three/skeleton.ts, crowd.ts `setXray`): it fades with its own strength, every bone
 *  alike, not only as the body covers it. Until 2026-12-04 it showed whole until the body was solid, and the torso's
 *  sides, which run outside the lay figure's narrow waist where no body covers them, stayed after every other bone
 *  had gone (and came first the other way). */

/** a crowd of one adult, its body's opacity and its skeleton's materials at x-ray `k` */
function glazed() {
  const crowd = new Crowd(1, { detail: CROWD_DETAIL })
  crowd.add('adult')
  const body = (crowd.group.getObjectByName('chest') as THREE.Mesh).material as THREE.MeshPhysicalMaterial
  const at = (k: number) => {
    crowd.setXray(k)
    // the skeleton's group: the one child not a part or a prop, added the first time it is asked for
    const group = crowd.group.children.find((c) => c instanceof THREE.Group) as THREE.Group | undefined
    const [lines, dots] = (group?.children ?? []) as THREE.Mesh[]
    const line = lines?.material as THREE.ShaderMaterial | undefined
    const dot = dots?.material as THREE.ShaderMaterial | undefined
    return {
      body: body.opacity,
      shown: !!group?.visible,
      line: line?.uniforms.opacity.value as number | undefined,
      dot: dot?.uniforms.uAlpha.value as number | undefined,
      depthWrite: [line?.depthWrite, dot?.depthWrite],
      line0: line,
      dot0: dot,
    }
  }
  return { crowd, at }
}

describe('the skeleton under the glaze', () => {
  it('is whole when glazed, gone when porcelain, and fades between without a step', () => {
    expect(skeletonStrength(1)).toBe(1)
    expect(skeletonStrength(0)).toBe(0)
    let prev = 0
    for (let i = 0; i <= 1000; i++) {
      const s = skeletonStrength(i / 1000)
      expect(s).toBeGreaterThanOrEqual(prev)
      // no switch: a thousandth of the x-ray moves it by little
      expect(s - prev).toBeLessThan(0.003)
      prev = s
    }
    // out of range, held at the ends
    expect(skeletonStrength(-1)).toBe(0)
    expect(skeletonStrength(2)).toBe(1)
  })

  it('fades every bone and dot alike, and is gone while the body is still mostly glazed', () => {
    const { crowd, at } = glazed()
    for (let i = 1; i <= 100; i++) {
      const k = i / 100
      const s = at(k)
      expect(s.line).toBeCloseTo(skeletonStrength(k), 9)
      expect(s.dot).toBeCloseTo(skeletonStrength(k), 9)
      expect(s.shown).toBe(skeletonStrength(k) > 0)
      // a body more than four fifths solid shows no skeleton at all, covered or not
      if (s.body > 0.815) expect(s.shown).toBe(false)
    }
    crowd.dispose()
  })

  it('at full x-ray draws as it always has: opaque, writing depth; faded, blended and writing none', () => {
    const { crowd, at } = glazed()
    const whole = at(1)
    expect(whole.shown).toBe(true)
    expect(whole.line).toBe(1)
    expect(whole.dot).toBe(1)
    expect(whole.depthWrite).toEqual([true, true])
    // drawn with the opaque things, before the translucent bodies, so a body still lies over the bones inside it
    expect(whole.line0!.transparent).toBe(false)
    expect(whole.dot0!.transparent).toBe(false)
    for (const m of [whole.line0!, whole.dot0!]) {
      expect(m.blending).toBe(THREE.CustomBlending)
      expect([m.blendSrc, m.blendDst]).toEqual([THREE.SrcAlphaFactor, THREE.OneMinusSrcAlphaFactor])
    }
    const half = at(0.6)
    expect(half.shown).toBe(true)
    expect(half.depthWrite).toEqual([false, false])
    // porcelain again: none
    expect(at(0).shown).toBe(false)
    crowd.dispose()
  })
})

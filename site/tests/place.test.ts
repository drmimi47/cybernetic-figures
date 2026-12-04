/// <reference types="node" />
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { Clinic } from '../src/data'
import { buildCast } from '../src/story/cast'
import {
  DROP,
  dropAt,
  dropStyle,
  FLAIL,
  fallHeight,
  fallSpec,
  flailSpecs,
  landing,
  letGo,
  mirror,
  onFeet,
  PLAIN,
  RAIN_LAW,
  rainOrder,
  shadowAt,
  stepDrop,
} from '../src/story/rain'
import { CHAPTERS, PLACE, stateAt, type StoryState } from '../src/story/script'
import { BODIES, type BodyType } from '../src/three/body'
import { applyPose, evalPose, outOfLimits, POSES, type PoseName, type PoseSpec } from '../src/three/poses'
import { Rig } from '../src/three/rig'
import { kitAt } from '../src/three/kit'

/** The Place chapter (script.ts, chapter 10; rain.ts): Populate's figures dropped onto their spots, the likeliest
 *  floor first, arms up, landing in their own poses. */

const clinic = JSON.parse(readFileSync(new URL('../public/data/clinic.json', import.meta.url), 'utf8')) as Clinic
const cast = buildCast(clinic)
const FORBIDDEN = ['tracked', 'detected', 'estimated', 'exact match', 'centred', "in the project's style", 'mediapipe', 'yolo']

/** the pose a placed figure stands in (crowd.ts: a wheelchair user's body stays seated, `wheel`) */
const ownPose = (p: { type: BodyType; context: PoseName }): PoseName => (p.type === 'wheelchair' ? 'wheel' : p.context)

const FOOT = kitAt(1).parts.foot.getAttribute('position')
/** m: the lowest point of a posed body's feet (as drawings.test.ts measures it) */
function soleOf(rig: Rig): number {
  rig.update()
  const v = new THREE.Vector3()
  const size = new THREE.Matrix4().makeScale(rig.scale.foot.x, rig.scale.foot.y, rig.scale.foot.z)
  let lo = Infinity
  for (const side of ['L', 'R'] as const) {
    const M = new THREE.Matrix4().multiplyMatrices(rig.j[`ankle${side}`].matrixWorld, size)
    for (let i = 0; i < FOOT.count; i++) lo = Math.min(lo, v.set(FOOT.getX(i), FOOT.getY(i), FOOT.getZ(i)).applyMatrix4(M).y)
  }
  return lo
}
function posed(type: BodyType, spec: PoseSpec): Rig {
  const rig = new Rig(BODIES[type])
  applyPose(rig, evalPose(spec, rig))
  rig.update()
  return rig
}
const y = (rig: Rig, joint: keyof Rig['j']) => rig.j[joint].getWorldPosition(new THREE.Vector3()).y

describe('the Place chapter', () => {
  it('drops each figure onto the spot Populate placed it on, with the value the field gave it there', () => {
    // the cast stages v1's placements one for one, in their order, each moved only clear of the furniture
    expect(cast.placed).toHaveLength(clinic.population.length)
    expect(cast.placed).toHaveLength(clinic.cast.placed.length)
    cast.placed.forEach((p, i) => {
      const staged = clinic.cast.placed[i]
      const v1 = clinic.population[i]
      expect([p.x, p.y]).toEqual([staged.x, staged.y])
      expect(p.value).toBe(staged.value)
      expect(p.value).toBe(v1.value)
      expect(Math.hypot(p.x - v1.x, p.y - v1.y)).toBeLessThan(1.75)
    })
    // and every drop comes to rest on that spot, as it stands there, upright, its own size and in its own pose (arms 1:
    // its own pose whatever its flailing), whatever its style
    const rest = { y: 0, appear: 1, size: 1, stretch: 1, arms: 1, turn: 0, dot: 1, shadow: 1 }
    for (let i = 0; i < cast.placed.length; i++) {
      for (const give of [1, 0.4]) {
        expect(dropAt(DROP.end, give, give === 1, dropStyle(i))).toMatchObject(rest)
        expect(dropAt(DROP.end + 3, give, give === 1, dropStyle(i))).toMatchObject({ ...rest, landed: DROP.end + 3 - DROP.fall })
      }
    }
  })

  it('lets the figures go in the field order, a few and then more and more, all within the drop', () => {
    const values = cast.placed.map((p) => p.value)
    const at = rainOrder(values)
    const n = at.length
    for (const a of at) {
      expect(a).toBeGreaterThan(0)
      expect(a).toBeLessThanOrEqual(1)
    }
    expect(new Set(at).size).toBe(n)
    // the higher the value at its spot, the sooner it falls
    const order = at.map((_, i) => i).sort((a, b) => at[a] - at[b])
    for (let k = 1; k < n; k++) expect(values[order[k]]).toBeLessThanOrEqual(values[order[k - 1]])
    expect(values[order[0]]).toBe(Math.max(...values))
    // its law: N r^LAW let go by the rain's progress r, so the moments between drops shrink
    for (const r of [0.1, 0.25, 0.5, 0.75, 1]) {
      const gone = at.filter((a) => letGo(r, a)).length
      expect(Math.abs(gone - n * Math.pow(r, RAIN_LAW))).toBeLessThanOrEqual(1)
    }
    const gaps = order.slice(1).map((i, k) => at[i] - at[order[k]])
    for (let k = 1; k < gaps.length; k++) expect(gaps[k]).toBeLessThanOrEqual(gaps[k - 1] + 1e-12)
    expect(at.every((a) => !letGo(0, a))).toBe(true)
    expect(at.every((a) => letGo(1, a))).toBe(true)
  })

  it('moves every track of the chapter one way only, on a camera that holds still', () => {
    const steps = Array.from({ length: 400 }, (_, i) => CHAPTERS.length - 1 + i / 400)
    expect(CHAPTERS[CHAPTERS.length - 1].id).toBe('place')
    const states = steps.map((p) => stateAt(p))
    const cam = states[0].cam
    for (const s of states) expect(s.cam).toEqual(cam)
    expect(stateAt(9.9).cam).toEqual(cam)
    for (const k of Object.keys(states[0]) as (keyof StoryState)[]) {
      if (k === 'cam') continue
      const vs = states.map((s) => s[k] as number)
      // (to within rounding: a track eased onto its last key may come to it from 1e-16 the other side)
      const up = vs.every((v, i) => i === 0 || v >= vs[i - 1] - 1e-9)
      const down = vs.every((v, i) => i === 0 || v <= vs[i - 1] + 1e-9)
      expect(up || down, k).toBe(true)
    }
    expect(stateAt(PLACE.rain[0]).rain).toBe(0)
    expect(stateAt(PLACE.rain[1]).rain).toBe(1)
    // the field stays full while the first figures land on its strongest floor, then fades to a trace under them
    expect(stateAt(PLACE.fade[0]).field).toBe(1)
    expect(stateAt(PLACE.fade[1]).field).toBeCloseTo(PLACE.trace, 9)
  })

  it('plays each drop forward to rest and back up out of sight, never below the floor, with no jump anywhere', () => {
    let u = 0
    for (let i = 0; i < 200; i++) u = stepDrop(u, true, 1 / 60)
    expect(u).toBe(DROP.end)
    let steps = 0
    while (u > 0) {
      u = stepDrop(u, false, 1 / 60)
      steps++
    }
    expect(steps).toBe(Math.ceil((DROP.end * 60) / DROP.back))
    // every figure's drop, both kinds of landing, a 240th of a second at a time: what each value reaches and its
    // largest step, gathered and checked once (an expect a step made it the suite's slowest test, 7.5 s)
    const dt = 1 / 240
    const lo = { y: Infinity, appear: Infinity, size: Infinity, stretch: Infinity }
    const hi = { appear: -Infinity, stretch: -Infinity, flail: 0, landedY: 0, landedSize: 1, fallingArms: 0 }
    const step = { stretch: 0, size: 0, y: 0, arms: 0, turn: 0 }
    for (let i = 0; i < cast.placed.length; i++) {
      const style = dropStyle(i)
      for (const [give, hops] of [[1, true], [0.4, false]] as const) {
        let last = dropAt(dt, give, hops, style)
        for (let k = 2; k * dt <= DROP.end + 0.2; k++) {
          const t = k * dt
          const d = dropAt(t, give, hops, style)
          lo.y = Math.min(lo.y, d.y)
          lo.appear = Math.min(lo.appear, d.appear)
          lo.size = Math.min(lo.size, d.size)
          lo.stretch = Math.min(lo.stretch, d.stretch)
          hi.appear = Math.max(hi.appear, d.appear)
          hi.stretch = Math.max(hi.stretch, d.stretch)
          hi.flail = Math.max(hi.flail, Math.abs(d.flail))
          if (t >= DROP.fall) hi.landedY = Math.max(hi.landedY, d.y - (hops ? DROP.hop : 0))
          if (t >= DROP.fall) hi.landedSize = Math.max(hi.landedSize, d.size)
          if (t < DROP.fall) hi.fallingArms = Math.max(hi.fallingArms, Math.abs(d.arms))
          for (const key of ['stretch', 'size', 'y', 'arms', 'turn'] as const) step[key] = Math.max(step[key], Math.abs(d[key] - last[key]))
          last = d
        }
      }
    }
    expect(lo.y).toBeGreaterThanOrEqual(0)
    expect(lo.appear).toBeGreaterThanOrEqual(0)
    expect(hi.appear).toBeLessThan(1.15)
    expect(lo.size).toBeGreaterThanOrEqual(1)
    expect(lo.stretch).toBeGreaterThan(0.4)
    expect(hi.stretch).toBeLessThan(1.8)
    expect(hi.flail).toBeLessThanOrEqual(1)
    // landed: no higher than its hop, its own size; falling: its arms up
    expect(hi.landedY).toBeLessThanOrEqual(0)
    expect(hi.landedSize).toBe(1)
    expect(hi.fallingArms).toBe(0)
    // no step from one 240th of a second to the next: the landing's squash is eased in, not snapped (the fall's speed
    // is the largest change, about 44 m/s at the floor)
    expect(step.stretch).toBeLessThan(0.15)
    expect(step.size).toBeLessThan(0.05)
    expect(step.y).toBeLessThan(0.25)
    expect(step.arms).toBeLessThan(0.05)
    expect(step.turn).toBeLessThan(0.05)
    expect(fallHeight(0)).toBe(DROP.height)
    expect(fallHeight(DROP.fall)).toBe(0)
  })

  it('draws each figure large in the air, tall and thin as it speeds up, short and wide as it lands, then springing back', () => {
    // large as it is let go, its own size at the floor
    expect(dropAt(1e-6).size).toBeCloseTo(DROP.size, 3)
    expect(dropAt(DROP.fall - 1e-6).size).toBeCloseTo(1, 6)
    // stretched by its speed, meeting the landing where it touches
    const top = 1 + DROP.stretch
    expect(dropAt(DROP.fall - 1e-6).stretch).toBeCloseTo(top, 4)
    expect(landing(0)).toBeCloseTo(top, 9)
    // flattest an eased moment later, then back up past its height, then settled
    const curve = Array.from({ length: 1001 }, (_, k) => landing((k / 1000) * (DROP.end - DROP.fall)))
    const low = Math.min(...curve)
    expect(low).toBeCloseTo(1 - DROP.squash, 4)
    expect(Math.abs(curve.indexOf(low) - (DROP.squashIn / (DROP.end - DROP.fall)) * 1000)).toBeLessThanOrEqual(1)
    const after = curve.slice(curve.indexOf(low))
    expect(Math.max(...after)).toBeGreaterThan(1.1)
    expect(dropAt(DROP.end - 1e-6).stretch).toBeCloseTo(1, 3)
  })

  it('makes no two figures fall alike, and each the same every time', () => {
    const styles = cast.placed.map((_, i) => dropStyle(i))
    expect(cast.placed.map((_, i) => dropStyle(i))).toEqual(styles)
    for (const k of ['size', 'rate', 'phase', 'flail', 'give', 'spin'] as const) {
      expect(new Set(styles.map((s) => s[k].toFixed(4))).size, k).toBeGreaterThan(cast.placed.length * 0.9)
    }
    for (const s of styles) {
      expect(s.size).toBeGreaterThanOrEqual(0.85)
      expect(s.size).toBeLessThanOrEqual(1.15)
      expect(s.flail).toBeLessThan(1)
      expect(Math.abs(s.spin)).toBeLessThanOrEqual(1.4)
    }
    expect(styles.some((s) => s.spin < 0) && styles.some((s) => s.spin > 0)).toBe(true)
    expect(PLAIN.size).toBe(1)
  })

  it('shows a still with every figure placed when asked for less motion', () => {
    const at = rainOrder(cast.placed.map((p) => p.value))
    const rain = stateAt(PLACE.rain[0] + 0.001).rain
    expect(rain).toBeGreaterThan(0)
    for (const a of at) {
      expect(letGo(rain, a, true)).toBe(true)
      // straight to rest, whatever the clock showed, and straight back before the rain
      expect(stepDrop(0, true, 1 / 60, true)).toBe(DROP.end)
      expect(stepDrop(DROP.end, letGo(0, a, true), 1 / 60, true)).toBe(0)
    }
    // its shadow its own, none hanging in the air
    expect(dropAt(DROP.end)).toMatchObject({ y: 0, appear: 1, stretch: 1, arms: 1, shadow: 1 })
    expect(dropAt(0).shadow).toBe(0)
  })

  it('casts no shadow while a figure is in the air, its shadow coming in as it lands', () => {
    const dt = 1 / 240
    let last = 0
    let biggest = 0
    for (let k = 0; k * dt <= DROP.end + 0.2; k++) {
      const u = k * dt
      for (const [give, hops] of [[1, true], [0.4, false]] as const) {
        const d = dropAt(u, give, hops, dropStyle(k))
        expect(d.shadow).toBeGreaterThanOrEqual(0)
        expect(d.shadow).toBeLessThanOrEqual(1)
        // none from the let-go until it touches the floor
        if (u < DROP.fall) expect(d.shadow, `u ${u}`).toBe(0)
        // its own once the squash is over, hopping or not
        if (u >= DROP.fall + DROP.shade) expect(d.shadow, `u ${u}`).toBe(1)
      }
      const s = shadowAt(u)
      // eased in, never back out while it stands, and no pop: its largest step a few hundredths
      expect(s).toBeGreaterThanOrEqual(last)
      biggest = Math.max(biggest, s - last)
      last = s
    }
    expect(biggest).toBeLessThan(0.05)
    // a drop played back (the scroll taking it up) loses its shadow as it leaves the floor
    expect(shadowAt(DROP.fall - 1e-6)).toBe(0)
    expect(shadowAt(DROP.fall + DROP.shade / 2)).toBeCloseTo(0.5, 9)
  })

  it('puts the arms up within the rig limits, hands over the head, feet where they stand', () => {
    expect(outOfLimits(POSES.armsUp)).toEqual([])
    for (const type of Object.keys(BODIES) as BodyType[]) {
      if (type === 'wheelchair') continue
      const rig = posed(type, POSES.armsUp)
      expect(y(rig, 'wristL'), type).toBeGreaterThan(y(rig, 'head') + 0.1)
      expect(y(rig, 'wristR'), type).toBeGreaterThan(y(rig, 'head') + 0.1)
      expect(Math.abs(soleOf(posed(type, POSES.armsUp)) - soleOf(posed(type, POSES.stand))), type).toBeLessThan(0.01)
    }
    // every figure in the cast falls in a pose within the limits, hands over its head; those seated or lying keep
    // their seat or their back, so they land on it
    const owns = new Map(cast.placed.map((p) => [`${p.type} ${ownPose(p)}`, p]))
    for (const p of owns.values()) {
      const own = ownPose(p)
      const spec = fallSpec(own)
      expect(outOfLimits(spec), own).toEqual([])
      const rig = posed(p.type, spec)
      expect(y(rig, 'wristL'), `${p.type} ${own}`).toBeGreaterThan(y(rig, 'head'))
      expect(y(rig, 'wristR'), `${p.type} ${own}`).toBeGreaterThan(y(rig, 'head'))
      const mine = POSES[own as keyof typeof POSES] as PoseSpec
      if (mine.seat !== undefined || mine.lie !== undefined) {
        expect(onFeet(own)).toBe(false)
        expect({ ...spec, armL: mine.armL, armR: mine.armR }).toEqual(mine)
      } else expect(onFeet(own)).toBe(true)
      // and flails within the limits too, its hands still up; seated or lying, on its seat or its back
      for (const flail of flailSpecs(own)) {
        expect(outOfLimits(flail), `${own} flailing`).toEqual([])
        const r = posed(p.type, flail)
        expect(Math.max(y(r, 'wristL'), y(r, 'wristR')), `${p.type} ${own} flailing`).toBeGreaterThan(y(r, 'head'))
        expect(flail.seat).toBe(spec.seat)
        expect(flail.lie).toBe(spec.lie)
      }
    }
    expect(mirror(mirror(FLAIL))).toEqual(FLAIL)
  })

  it('says nothing the drawing does not support', () => {
    const story = readFileSync(new URL('../src/story/Story.tsx', import.meta.url), 'utf8')
    const chapter = /<Chapter i=\{10\} id="place">([\s\S]*?)<\/Chapter>/.exec(story)?.[1]
    expect(chapter).toBeTruthy()
    const text = chapter!.toLowerCase()
    for (const w of FORBIDDEN) expect(text).not.toContain(w)
    // and never calls the drop rain (the author's ask, 2026-12-03), here or anywhere in the story's copy
    expect(story.toLowerCase()).not.toMatch(/\brain/)
    expect(text).toContain('fall into place')
  })
})

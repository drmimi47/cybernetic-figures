/// <reference types="node" />
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { Clinic } from '../src/data'
import { buildCast } from '../src/story/cast'
import {
  CASCADE,
  CASCADE_END,
  cascadeRate,
  cascadeStart,
  DROP,
  dropAt,
  dropClock,
  dropStyle,
  FLAIL,
  fallHeight,
  fallSpec,
  figureClock,
  flailSpecs,
  inSight,
  landing,
  LEAVE,
  LEAVE_END,
  leaveDelay,
  leaveShare,
  leaveSize,
  leaveStretch,
  mirror,
  onFeet,
  PLAIN,
  releaseRanks,
  releaseTimes,
  shadowAt,
  stepCascade,
  type Cascade,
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

  it('lets the figures go in the field order, in one even cascade with no bursts and no gaps', () => {
    const values = cast.placed.map((p) => p.value)
    const at = releaseTimes(values)
    const n = at.length
    for (const a of at) {
      expect(a).toBeGreaterThanOrEqual(0)
      expect(a).toBeLessThanOrEqual(CASCADE.window)
    }
    expect(new Set(at).size).toBe(n)
    // the higher the value at its spot, the sooner it falls
    const order = at.map((_, i) => i).sort((a, b) => at[a] - at[b])
    for (let k = 1; k < n; k++) expect(values[order[k]]).toBeLessThanOrEqual(values[order[k - 1]])
    expect(values[order[0]]).toBe(Math.max(...values))
    // the whole window used: the first goes at once, the last near its end
    const sorted = order.map((i) => at[i])
    expect(sorted[0]).toBeLessThan(0.1)
    expect(sorted[n - 1]).toBeGreaterThan(CASCADE.window * 0.95)
    // even: every 0.1 s of the cascade lets some go and none lets a crowd go at once (the steady stream is about 6)
    const buckets = Array.from({ length: Math.ceil(CASCADE.window / 0.1) }, () => 0)
    for (const t of sorted) buckets[Math.min(buckets.length - 1, Math.floor(t / 0.1))]++
    for (const b of buckets) {
      expect(b).toBeGreaterThanOrEqual(1)
      expect(b).toBeLessThanOrEqual(9)
    }
    // and no gap between one let-go and the next is long: the longest, as it begins, under a seventh of a second,
    // through the middle a fifth of that
    const gaps = sorted.slice(1).map((t, k) => t - sorted[k])
    expect(Math.max(...gaps)).toBeLessThan(0.14)
    expect(Math.max(...gaps.slice(Math.floor(n * 0.3), Math.floor(n * 0.8)))).toBeLessThan(0.03)
    // a few at first, rising to a steady stream, easing off at its end
    expect(cascadeRate(0)).toBeCloseTo(CASCADE.from, 9)
    expect(cascadeRate(0.5)).toBe(1)
    expect(cascadeRate(1)).toBeCloseTo(CASCADE.to, 9)
  })

  it('lands every figure on the same rest however the scroll goes, and none stays in the air', () => {
    const at = releaseTimes(cast.placed.map((p) => p.value))
    const n = at.length
    const landedAt = (c: Cascade) => at.filter((t) => figureClock(c, t) >= DROP.fall).length
    // three readers: a steady 60 frames a second, a jittery 25 to 50, and one who scrolls back above the chapter
    // halfway through and down again; each then stops scrolling, anywhere in the chapter (the cascade runs on)
    const rand = (k: number) => (Math.sin(k * 91.7) * 43758.5453) % 1
    const readers: ((k: number) => { dt: number; go: boolean })[] = [
      () => ({ dt: 1 / 60, go: true }),
      (k) => ({ dt: 0.02 + 0.02 * Math.abs(rand(k)), go: true }),
      (k) => ({ dt: 1 / 60, go: k < 50 || k > 80 }),
    ]
    for (const reader of readers) {
      let c = cascadeStart()
      let wrong = 0
      for (let k = 0; k < 600; k++) {
        const { dt, go } = reader(k)
        const was = c
        c = stepCascade(c, go, dt)
        // in the chapter, no figure goes back up (but on the frame it starts again from the top)
        if (go && was.leave < 0) for (const t of at) if (figureClock(c, t) < figureClock(was, t)) wrong++
      }
      expect(wrong).toBe(0)
      expect(c).toEqual({ clock: CASCADE_END, leave: -1, cut: 0 })
      for (const t of at) expect(figureClock(c, t)).toBe(DROP.end)
      expect(landedAt(c)).toBe(n)
    }
    // steadily, all have landed 2.7 s on (the last let go plus its fall), counted up with no jump of more than a few
    let c = cascadeStart()
    let last = 0
    let most = 0
    for (let k = 0; k < Math.ceil((CASCADE.window + DROP.fall) * 60) + 1; k++) {
      c = stepCascade(c, true, 1 / 60)
      most = Math.max(most, landedAt(c) - last)
      last = landedAt(c)
    }
    expect(last).toBe(n)
    expect(most).toBeLessThanOrEqual(3)
  })

  /** A reader's frames through the cascade, each figure's clock and how far it has gone as the stage reads them
   *  (stage.ts `rainClocks`), and its size drawn (`leaveSize`, times its drop's). */
  function play(at: number[], frames: { dt: number; go: boolean }[], c = cascadeStart()) {
    const rank = releaseRanks(at)
    const out = { c, u: at.map(() => 0), gone: at.map(() => 0), size: at.map(() => 0), seen: at.map(() => [] as number[]) }
    for (const { dt, go } of frames) {
      stepCascade(c, go, dt, false, c)
      const m = c.leave >= 0 ? inSight(c, at) : 0
      at.forEach((t, i) => {
        const u = figureClock(c, t)
        const gone = c.leave >= 0 && u > 0 ? leaveShare(c.leave - leaveDelay(m - 1 - rank[i], m)) : 0
        out.u[i] = u
        out.gone[i] = gone
        out.size[i] = u > 0 ? dropAt(u, 1, true, dropStyle(i)).appear * dropAt(u, 1, true, dropStyle(i)).size * leaveSize(gone) : 0
        out.seen[i].push(out.size[i])
      })
    }
    return out
  }
  const frames = (s: number, go: boolean, dt = 1 / 60) => Array.from({ length: Math.ceil(s / dt) }, () => ({ dt, go }))

  it('shrinks every figure away where it stands when the reader scrolls back, the last let go first', () => {
    const at = releaseTimes(cast.placed.map((p) => p.value))
    const n = at.length
    // all landed, then the reader leaves: none rises, every one swells a little and shrinks to nothing where it stands
    const landed = play(at, frames(CASCADE_END + 0.1, true))
    expect(landed.c).toEqual({ clock: CASCADE_END, leave: -1, cut: 0 })
    const going = play(at, frames(LEAVE_END - 0.05, false), { ...landed.c })
    for (let i = 0; i < n; i++) {
      expect(going.u[i]).toBe(DROP.end)
      expect(dropAt(going.u[i]).y).toBe(0)
    }
    // the first to go is the last let go, the last to go the first; starts one after another over the stagger
    const delays = releaseRanks(at).map((r) => leaveDelay(n - 1 - r, n))
    const order = at.map((_, i) => i).sort((a, b) => at[b] - at[a])
    expect(delays[order[0]]).toBeLessThan(0.02)
    expect(delays[order[n - 1]]).toBeGreaterThan(LEAVE.stagger * 0.95)
    const starts = [...delays].sort((a, b) => a - b)
    const gaps = starts.slice(1).map((t, k) => t - starts[k])
    // a few start together, never a crowd at once nor a pause: every 60th of a second (a frame) starts about as many
    // as any other (the 110 figures, some 6 a frame)
    const buckets = Array.from({ length: Math.floor(LEAVE.stagger * 60) }, () => 0)
    for (const t of starts) buckets[Math.min(buckets.length - 1, Math.floor(t * 60))]++
    const even = n / buckets.length
    for (const b of buckets.slice(0, -1)) {
      expect(b).toBeGreaterThanOrEqual(even * 0.6)
      expect(b).toBeLessThanOrEqual(even * 1.4)
    }
    expect(Math.max(...gaps)).toBeLessThan((2 * LEAVE.stagger) / n)
    // all in well under a second, and then back at the start: none in sight, none let go
    expect(LEAVE_END).toBeGreaterThanOrEqual(0.4)
    expect(LEAVE_END).toBeLessThanOrEqual(0.7)
    const gone = play(at, frames(0.1, false), going.c)
    expect(gone.c).toEqual(cascadeStart())
    for (let i = 0; i < n; i++) {
      expect(gone.u[i]).toBe(0)
      expect(gone.size[i]).toBe(0)
      // its size on its way: never more than a little past its own, then down to nothing, never back up
      const seen = [...going.seen[i], ...gone.seen[i]]
      const peak = seen.indexOf(Math.max(...seen))
      expect(seen[peak]).toBeLessThanOrEqual(1 + LEAVE.pop + 1e-9)
      for (let k = peak + 1; k < seen.length; k++) expect(seen[k]).toBeLessThanOrEqual(seen[k - 1])
    }
  })

  it('swells a little past its size and shrinks to nothing, its height never far from its own', () => {
    expect(leaveSize(0)).toBe(1)
    expect(leaveSize(1)).toBe(0)
    expect(leaveSize(2)).toBe(0)
    expect(leaveStretch(0)).toBe(1)
    expect(leaveStretch(1)).toBe(1)
    const curve = Array.from({ length: 1001 }, (_, k) => leaveSize(k / 1000))
    const top = Math.max(...curve)
    expect(top).toBeCloseTo(1 + LEAVE.pop, 9)
    expect(top).toBeLessThan(1.2)
    expect(curve.indexOf(top) / 1000).toBeCloseTo(LEAVE.swell, 2)
    for (const v of curve) expect(v).toBeGreaterThanOrEqual(0)
    // no jump: a thousandth of the way at a time, its largest step a hundredth of its size (the last, quickest)
    const steps = curve.slice(1).map((v, k) => Math.abs(v - curve[k]))
    expect(Math.max(...steps)).toBeLessThan(0.01)
    for (let k = 0; k <= 1000; k++) {
      const s = leaveStretch(k / 1000)
      expect(s).toBeGreaterThanOrEqual(1 - LEAVE.squash - 1e-9)
      expect(s).toBeLessThanOrEqual(1 + LEAVE.squash + 1e-9)
    }
    expect(leaveShare(-1)).toBe(0)
    expect(leaveShare(LEAVE.shrink)).toBe(1)
  })

  it('shrinks one still falling away in the air, and lets none go after the reader has left', () => {
    const at = releaseTimes(cast.placed.map((p) => p.value))
    const n = at.length
    // the reader leaves 0.6 s into the cascade: some landed, some in the air, most not yet let go
    const half = play(at, frames(0.6, true))
    const air = at.map((_, i) => i).filter((i) => half.u[i] > 0 && half.u[i] < DROP.fall)
    const waiting = at.map((_, i) => i).filter((i) => half.u[i] === 0)
    expect(air.length).toBeGreaterThan(0)
    expect(waiting.length).toBeGreaterThan(n / 2)
    const going = play(at, frames(LEAVE_END / 2, false), { ...half.c })
    // those in the air are still there, shrinking, above the floor; those not let go never are
    for (const i of air) {
      expect(going.u[i]).toBeGreaterThan(half.u[i])
      expect(Math.min(...going.seen[i])).toBeGreaterThanOrEqual(0)
    }
    for (const i of waiting) expect(Math.max(...going.seen[i])).toBe(0)
    const gone = play(at, frames(LEAVE_END, false), going.c)
    expect(gone.c).toEqual(cascadeStart())
    for (let i = 0; i < n; i++) expect(gone.size[i]).toBe(0)
  })

  it('starts the drop again from the top when the reader comes back into the chapter', () => {
    const at = releaseTimes(cast.placed.map((p) => p.value))
    const fresh = play(at, frames(0.5, true))
    // in the chapter, out (some gone, some still going), and back in: the same as one who never left
    for (const out of [0.05, 0.2, LEAVE_END - 0.02, 1]) {
      const c = play(at, frames(CASCADE_END, true)).c
      play(at, frames(out, false), c)
      const back = play(at, frames(0.5, true), c)
      expect(back.c.clock).toBeCloseTo(fresh.c.clock, 9)
      expect(back.c.leave).toBe(-1)
      for (let i = 0; i < at.length; i++) {
        expect(back.u[i]).toBeCloseTo(fresh.u[i], 9)
        expect(back.size[i]).toBeCloseTo(fresh.size[i], 9)
        expect(back.gone[i]).toBe(0)
      }
    }
  })

  it('always ends the same for a jittery reader: in the chapter all landed at full size, above it none in sight', () => {
    const at = releaseTimes(cast.placed.map((p) => p.value))
    const n = at.length
    const rand = (k: number) => {
      const x = Math.sin(k * 12.9898 + 4.1) * 43758.5453
      return x - Math.floor(x)
    }
    for (let reader = 0; reader < 12; reader++) {
      // a reader flicking in and out of the chapter, a few frames at a time, at 25 to 144 frames a second
      const jitter: { dt: number; go: boolean }[] = []
      let go = rand(reader * 1000) < 0.5
      for (let k = 0; k < 400; k++) {
        if (rand(reader * 1000 + k + 1) < 0.15) go = !go
        jitter.push({ dt: 1 / 144 + (1 / 25 - 1 / 144) * rand(reader * 7000 + k), go })
      }
      for (const end of [true, false]) {
        const c = cascadeStart()
        const mid = play(at, jitter, c)
        // in the chapter on its last frame, none is going (all were reset and the drop runs fresh)
        if (jitter[jitter.length - 1].go) for (let i = 0; i < n; i++) expect(mid.gone[i]).toBe(0)
        const last = play(at, frames(end ? CASCADE_END + 0.05 : LEAVE_END + 0.05, end), c)
        if (end) {
          expect(last.c).toEqual({ clock: CASCADE_END, leave: -1, cut: 0 })
          for (let i = 0; i < n; i++) {
            expect(last.u[i]).toBe(DROP.end)
            expect(last.gone[i]).toBe(0)
            expect(last.size[i]).toBe(1)
          }
        } else {
          expect(last.c).toEqual(cascadeStart())
          for (let i = 0; i < n; i++) {
            expect(last.u[i]).toBe(0)
            expect(last.size[i]).toBe(0)
          }
        }
      }
    }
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

  it('plays each drop forward to rest, never below the floor, with no jump anywhere', () => {
    expect(dropClock(-1, 0)).toBe(0)
    expect(dropClock(CASCADE_END, CASCADE.window)).toBe(DROP.end)
    // and one written into the stage's own object is the same as a new one
    const out = dropAt(0)
    for (const u of [0, 0.1, 0.5, DROP.fall, 1.3, DROP.end]) {
      expect(dropAt(u, 0.4, false, dropStyle(3), out)).toBe(out)
      expect({ ...out }).toEqual(dropAt(u, 0.4, false, dropStyle(3)))
    }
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
    const at = releaseTimes(cast.placed.map((p) => p.value))
    const rain = stateAt(PLACE.rain[0] + 0.001).rain
    expect(rain).toBeGreaterThan(0)
    // straight to rest on the chapter's first frame, every figure, and gone at once before it, none shrinking
    const c = stepCascade(cascadeStart(), rain > 0, 1 / 60, true)
    expect(c).toEqual({ clock: CASCADE_END, leave: -1, cut: 0 })
    for (const t of at) expect(figureClock(c, t)).toBe(DROP.end)
    expect(stepCascade(c, false, 1 / 60, true)).toEqual(cascadeStart())
    // and so even from the middle of a going
    const going = stepCascade(stepCascade(c, false, 1 / 60), false, 0.1)
    expect(going.leave).toBeGreaterThan(0)
    expect(stepCascade(going, false, 1 / 60, true)).toEqual(cascadeStart())
    expect(stepCascade(going, true, 1 / 60, true)).toEqual({ clock: CASCADE_END, leave: -1, cut: 0 })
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
    // none the moment before it touches, half of it halfway through coming in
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

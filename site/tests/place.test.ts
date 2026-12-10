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
  catchUp,
  LANDED_CLOCK,
  type Cascade,
} from '../src/story/rain'
import {
  CHAPTER_VH,
  chapterSpan,
  CHAPTERS,
  landAt,
  PLACE,
  placeShot,
  playedAt,
  pushAt,
  scriptAt,
  scriptIndex,
  stateAt,
  STORY_CHAPTERS,
  storySpan,
  unpinnedAt,
  type StoryState,
} from '../src/story/script'
import { withoutOutside } from '../src/data'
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

  it('moves every track of the chapter one way only', () => {
    const steps = Array.from({ length: 400 }, (_, i) => CHAPTERS.length - 1 + i / 400)
    expect(CHAPTERS[CHAPTERS.length - 1].id).toBe('place')
    const states = steps.map((p) => stateAt(p))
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
    // Populate's trips and Exterior Visibility's heatmap full as the first figures are let go, then gone together
    for (const k of ['flows', 'viewLayer'] as const) {
      expect(stateAt(PLACE.fade[0])[k], k).toBe(1)
      expect(stateAt(PLACE.fade[1])[k], k).toBe(0)
    }
  })

  it('moves the camera in from the whole floor to Central Waiting, one way, and creeps on to the chapter’s end', () => {
    const place = scriptIndex('place')
    const whole = stateAt(place - 0.5).cam
    const close = placeShot(1)
    const narrowOf = (c: StoryState['cam']) => c.narrow ?? whole
    // Populate's whole floor, held up to the chapter, where the move starts from on any screen
    expect(stateAt(PLACE.push[0]).cam).toEqual(whole)
    const start = placeShot(0)
    for (const k of ['x', 'y', 'dist', 'az', 'el'] as const) {
      expect(start[k], k).toBeCloseTo(whole[k], 9)
      expect(start.narrow![k], k).toBeCloseTo(whole[k], 9)
    }
    expect(pushAt(place)).toBe(0)
    // one way in, never back and never past the close shot, on a wide screen and a narrow one, and no jump from one
    // thousandth of the chapter (its held close-up included: chapterSpan) to the next
    const span = chapterSpan('place')
    let last = stateAt(place).cam
    for (let i = 1; i <= 1000; i++) {
      const c = stateAt(place + (i / 1000) * span).cam
      const [n, ln] = [narrowOf(c), narrowOf(last)]
      for (const v of [c.x, c.y, c.dist, c.az, c.el, c.shift, c.lift, n.x, n.y, n.dist, n.az, n.el]) expect(Number.isFinite(v)).toBe(true)
      expect(c.dist).toBeLessThanOrEqual(last.dist + 1e-9)
      expect(n.dist).toBeLessThanOrEqual(ln.dist + 1e-9)
      expect(c.dist).toBeGreaterThanOrEqual(close.dist - 1e-9)
      expect(n.dist).toBeGreaterThanOrEqual(close.narrow!.dist - 1e-9)
      for (const [a, b] of [
        [c, last],
        [n, ln],
      ] as const) {
        expect(Math.abs(a.dist - b.dist)).toBeLessThan(1.5)
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.25)
        expect(Math.abs(a.az - b.az)).toBeLessThan(0.75)
        expect(Math.abs(a.el - b.el)).toBeLessThan(0.25)
      }
      last = c
    }
    // most of the way in by the end of the move, the close shot by the chapter's end; still creeping on through the
    // held close-up, never frozen (each tenth of the hold moves it on)
    expect(pushAt(PLACE.push[1])).toBeGreaterThan(0.85)
    const unpin = scriptAt(unpinnedAt())
    for (let k = 0; k < 10; k++) {
      const a = PLACE.land[1] + ((unpin - PLACE.land[1]) * k) / 10
      const b = PLACE.land[1] + ((unpin - PLACE.land[1]) * (k + 1)) / 10
      expect(pushAt(b) - pushAt(a), String(a)).toBeGreaterThan(1e-3)
    }
    const end = stateAt(place + span).cam
    for (const k of ['x', 'y', 'dist', 'az', 'el'] as const) {
      expect(end[k], k).toBeCloseTo(close[k], 9)
      expect(end.narrow![k], k).toBeCloseTo(close.narrow![k], 9)
    }
    // the drop let go a moment into the move, and the trips and the heatmap fading with it
    expect(PLACE.rain[0]).toBeGreaterThan(PLACE.push[0])
    expect(PLACE.rain[0]).toBeLessThan(PLACE.push[1])
  })

  it('frames the close shot on Central Waiting, where the first figures land, at real size and legible', () => {
    // the figures the stage drops (the clinic as loaded: data.ts loadClinic)
    const dropped = buildCast(withoutOutside(clinic)).placed
    const close = placeShot(1)
    const whole = stateAt(scriptIndex('place') - 0.5).cam
    const room = clinic.graph.nodes.find((n) => n.name === 'CENTRAL WAITING')!
    expect(Math.hypot(close.x - room.x, close.y - room.y)).toBeLessThan(8)
    expect(Math.hypot(close.narrow!.x - room.x, close.narrow!.y - room.y)).toBeLessThan(8)
    // most of the first quarter let go stand around it, among them a wheelchair user and a child
    const at = releaseTimes(dropped.map((p) => p.value))
    const first = dropped
      .map((p, i) => ({ p, t: at[i] }))
      .sort((a, b) => a.t - b.t)
      .slice(0, Math.round(dropped.length / 4))
      .map(({ p }) => p)
    const near = first.filter((p) => Math.hypot(p.x - close.x, p.y - close.y) < 13)
    expect(near.length / first.length).toBeGreaterThan(0.75)
    const types = new Set(near.map((p) => p.type))
    for (const t of ['wheelchair', 'child', 'elderly', 'adult'] as const) expect(types, t).toContain(t)
    // px per m at the point looked at on a 1440 x 900 screen (the stage's 20 degrees top to bottom, fitted as is):
    // about three times Populate's, an adult standing (1.7 m, seen at the shot's tilt) over 40 px tall
    const HALF = Math.tan((10 * Math.PI) / 180)
    const pxPerM = (c: { dist: number }) => 900 / (2 * HALF * c.dist)
    const tall = (c: { dist: number; el: number }) => 1.7 * Math.cos((c.el * Math.PI) / 180) * pxPerM(c)
    expect(pxPerM(close) / pxPerM(whole)).toBeGreaterThan(2.8)
    expect(tall(whole)).toBeLessThan(20)
    expect(tall(close)).toBeGreaterThan(40)
    // a phone (390 x 844), stood back as the stage stands every narrow screen back (stage.ts placeCamera), alike
    const fit = Math.pow(1.5 / (390 / 844), 0.82)
    expect(tall({ dist: close.narrow!.dist * fit, el: close.narrow!.el }) * (844 / 900)).toBeGreaterThan(35)
    // real size: nothing here scales a figure (a landed figure is its own size: rain.ts `dropAt`)
    expect(dropAt(DROP.end).size).toBe(1)
  })

  it('cuts, with less motion, from the whole floor to the close shot as the figures appear, and holds it', () => {
    const P0 = STORY_CHAPTERS.indexOf('place')
    expect(P0).toBe(STORY_CHAPTERS.length - 1)
    const whole = stateAt(scriptIndex('place') - 0.5).cam
    const close = placeShot(1)
    for (let i = 0; i <= 400; i++) {
      const P = P0 + (i / 400) * 0.999
      const p = scriptAt(P)
      const s = playedAt(P, STORY_CHAPTERS, true)
      if (p < PLACE.rain[0]) {
        expect(s.rain).toBe(0)
        for (const k of ['x', 'y', 'dist', 'az', 'el'] as const) expect(s.cam[k], k).toBeCloseTo(whole[k], 9)
      } else {
        expect(s.cam, String(P)).toEqual(close)
        // the drop's clock straight to its end (rain.ts stepCascade, reduced): every figure landed as the cut comes
        expect(s.rain).toBeGreaterThan(0)
      }
    }
  })

  it('counts every figure landed, on the whole floor, not only those in the close shot', () => {
    const dropped = buildCast(withoutOutside(clinic)).placed
    const at = releaseTimes(dropped.map((p) => p.value))
    const c = stepCascade(cascadeStart(), true, CASCADE_END + 1)
    expect(at.filter((t) => figureClock(c, t) >= DROP.fall)).toHaveLength(dropped.length)
    // so the stage counts them (stage.ts `rainClocks`: each of its placed figures, nothing about the camera), and the
    // chapter's stat shows that count
    const stage = readFileSync(new URL('../src/story/stage.ts', import.meta.url), 'utf8')
    const body = stage.slice(stage.indexOf('private rainClocks('), stage.indexOf('private rainFigures('))
    expect(body).toMatch(/for \(let i = 0; i < this\.placed\.length; i\+\+\)/)
    expect(body).toMatch(/this\.landed = landed/)
    expect(body).not.toMatch(/camera|frustum|project/)
    const story = readFileSync(new URL('../src/story/Story.tsx', import.meta.url), 'utf8')
    expect(story).toMatch(/String\(stage!\.landed\)/)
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

  /** A reader scrolling through the chapter at `v` script positions a second from `from` to `to` (60 frames a second;
   *  `v` below 0 scrolls back up), the stage's cascade stepped as stage.ts `rainClocks` steps it: going while the
   *  scroll is past the drop's start, held to the scroll's catch-up. Each frame's position, clock and landed count. */
  function scrollThrough(at: number[], from: number, to: number, v: number, c = cascadeStart(), dt = 1 / 60) {
    const log: { p: number; clock: number; landed: number; leave: number; u: number[] }[] = []
    let p = from
    for (let k = 0; k < 100000; k++) {
      const s = stateAt(p)
      stepCascade(c, s.rain > 0, dt, false, c, catchUp(s.land ?? 0))
      const u = at.map((t) => figureClock(c, t))
      log.push({ p, clock: c.clock, landed: u.filter((x) => x >= DROP.fall).length, leave: c.leave, u })
      if ((v > 0 && p >= to) || (v < 0 && p <= to)) break
      p = v > 0 ? Math.min(to, p + v * dt) : Math.max(to, p + v * dt)
    }
    return { c, log }
  }

  it('catches up with a fast reader: every figure landed by the catch-up’s end, however little time has passed', () => {
    const dropped = buildCast(withoutOutside(clinic)).placed
    const at = releaseTimes(dropped.map((p) => p.value))
    const n = at.length
    // the scroll's own share: none at the drop's start, all landed at the catch-up's end, eased in between
    expect(PLACE.land[0]).toBe(PLACE.rain[0])
    expect(catchUp(landAt(PLACE.land[0]))).toBe(0)
    expect(catchUp(landAt(PLACE.land[1]))).toBe(LANDED_CLOCK)
    expect(LANDED_CLOCK).toBeCloseTo(CASCADE.window + DROP.fall, 9)
    for (const t of at) expect(LANDED_CLOCK - t).toBeGreaterThanOrEqual(DROP.fall)
    // straight there in one frame (a jump down the page) or flicked through at 3, 10 and 40 chapters a second (about
    // 3000, 10000 and 40000 px a second on a 960 px screen): at the catch-up's end, every figure on the floor
    for (const c of [stepCascade(cascadeStart(), true, 1 / 60, false, undefined, catchUp(landAt(PLACE.land[1])))]) {
      for (const t of at) expect(figureClock(c, t)).toBeGreaterThanOrEqual(DROP.fall)
    }
    for (const v of [3, 10, 40]) {
      const { log } = scrollThrough(at, PLACE.push[0], PLACE.land[1], v)
      const end = log[log.length - 1]
      expect(end.p).toBe(PLACE.land[1])
      expect(end.landed, `${v}/s`).toBe(n)
      // the count only ever goes up on the way, and the clock never back
      for (let k = 1; k < log.length; k++) {
        expect(log[k].landed).toBeGreaterThanOrEqual(log[k - 1].landed)
        expect(log[k].clock).toBeGreaterThanOrEqual(log[k - 1].clock)
      }
    }
  })

  it('leaves a slow reader the cascade on its own clock, and lands it all before the hold', () => {
    const at = releaseTimes(cast.placed.map((p) => p.value))
    const n = at.length
    // 0.15 positions a second (about 160 px a second on a 960 px screen): the scroll never runs ahead of the clock,
    // which counts the time since the drop's start, frame for frame, to the cascade's end
    const dt = 1 / 60
    const { log } = scrollThrough(at, PLACE.push[0], PLACE.push[0] + 0.15 * (CASCADE_END + 1), 0.15)
    const started = log.findIndex((f) => f.clock > 0)
    expect(started).toBeGreaterThan(0)
    for (let k = started; k < log.length; k++) {
      expect(log[k].clock, String(log[k].p)).toBeCloseTo(Math.min(CASCADE_END, (k - started + 1) * dt), 9)
    }
    expect(log[log.length - 1].landed).toBe(n)
    // a reader at any steady pace has every figure landed by the catch-up's end, before the hold
    for (const v of [0.05, 0.15, 0.4, 1, 2.84]) {
      const { log: l } = scrollThrough(at, PLACE.push[0], PLACE.land[1], v)
      expect(l[l.length - 1].landed, `${v}/s`).toBe(n)
    }
  })

  it('holds the landed close-up pinned at least 50 vh, with the count done before it', () => {
    // the stage leaves with the story's end: its box past the screen's middle by half the stage (Story.tsx)
    const unpin = scriptAt(unpinnedAt())
    expect(unpinnedAt()).toBeCloseTo(storySpan() - 50 / CHAPTER_VH, 9)
    const hold = (unpin - PLACE.land[1]) * CHAPTER_VH
    expect(hold).toBeGreaterThanOrEqual(50)
    expect(hold).toBeLessThanOrEqual(80)
    // the camera's move over well before, the catch-up's end inside the chapter and before the stage leaves
    expect(PLACE.push[1]).toBeLessThan(PLACE.land[1])
    expect(PLACE.land[1]).toBeLessThan(unpin)
    expect(chapterSpan('place')).toBeCloseTo(1 + PLACE.hold, 9)
    // the "5 body types" counted up and done before the hold (Story.tsx: its at + its 0.3 dur)
    const story = readFileSync(new URL('../src/story/Story.tsx', import.meta.url), 'utf8')
    const chapter = /<Chapter id="place">([\s\S]*?)<\/Chapter>/.exec(story)![1]
    for (const m of chapter.matchAll(/<Stat [^>]*at=\{([\d.]+)\}/g)) expect(Number(m[1]) + 0.3).toBeLessThanOrEqual(PLACE.land[1])
    // the stage reads the catch-up from the scroll itself, not the eased position that trails a fast reader
    expect(story).toMatch(/s\.land = Math\.max\(s\.land \?\? 0, landAt\(scriptAt\(P\)\)\)/)
    const stage = readFileSync(new URL('../src/story/stage.ts', import.meta.url), 'utf8')
    expect(stage).toMatch(/stepCascade\(C, go, dt, snap \|\| this\.reducedMotion, C, catchUp\(s\.land \?\? 0\)\)/)
  })

  it('scrolled back up, keeps every figure where it is through the chapter, then goes cleanly and replays fresh', () => {
    const at = releaseTimes(cast.placed.map((p) => p.value))
    const n = at.length
    // in fast to the hold (all landed, caught up), then back up at a steady pace past the drop's start
    const down = scrollThrough(at, PLACE.push[0], scriptAt(unpinnedAt()), 3)
    expect(down.log[down.log.length - 1].landed).toBe(n)
    const up = scrollThrough(at, scriptAt(unpinnedAt()), PLACE.push[0] - 0.05, -0.6, down.c)
    let leaving = false
    for (let k = 1; k < up.log.length; k++) {
      const [a, b] = [up.log[k - 1], up.log[k]]
      if (b.p >= PLACE.rain[0] + 1e-9) {
        // inside the chapter the catch-up falls back as the scroll does, and nothing moves back with it: no figure's
        // clock goes down, none lifts off its spot
        expect(b.leave).toBe(-1)
        for (let i = 0; i < n; i++) expect(b.u[i]).toBeGreaterThanOrEqual(a.u[i])
        expect(b.landed).toBe(n)
      } else if (b.leave >= 0) leaving = true
    }
    // above the drop's start the figures go where they stand and the cascade is back at its start, none stuck
    expect(leaving).toBe(true)
    const rest = scrollThrough(at, PLACE.push[0] - 0.05, PLACE.push[0] - 0.05 + 1e-9, 1, up.c)
    for (let k = 0; k < 60; k++) stepCascade(rest.c, false, 1 / 60, false, rest.c, 0)
    expect(rest.c).toEqual(cascadeStart())
    // and back in at a reading pace the drop replays as one who never left sees it, from its first figure
    const again = scrollThrough(at, PLACE.push[0], PLACE.push[0] + 0.3, 0.15, rest.c)
    const fresh = scrollThrough(at, PLACE.push[0], PLACE.push[0] + 0.3, 0.15)
    expect(again.c).toEqual(fresh.c)
    // with no jump: from one frame to the next, the clock moves on by at most a few frames' time
    for (let k = 1; k < again.log.length; k++) expect(again.log[k].clock - again.log[k - 1].clock).toBeLessThan(0.05)
  })

  it('says nothing the drawing does not support', () => {
    const story = readFileSync(new URL('../src/story/Story.tsx', import.meta.url), 'utf8')
    const chapter = /<Chapter id="place">([\s\S]*?)<\/Chapter>/.exec(story)?.[1]
    expect(chapter).toBeTruthy()
    const text = chapter!.toLowerCase()
    for (const w of FORBIDDEN) expect(text).not.toContain(w)
    // and never calls the drop rain (the author's ask, 2026-12-03), here or anywhere in the story's copy
    expect(story.toLowerCase()).not.toMatch(/\brain/)
    // the author's caption since 2026-12-09 ("Then they fall into place." until then)
    expect(text).toContain('describe your entourage in a prompt.')
  })
})

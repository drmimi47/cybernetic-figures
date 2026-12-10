import { POSES, type PoseName, type PoseSpec } from '../three/poses'

/** The Place chapter's drop (script.ts, chapter 10; the module keeps its first name, rain): every figure v1's Populate
 *  placed on the clinic falls from above onto the spot it was placed on, arms up, and lands in its own pose. Nothing
 *  here places anyone: the spots are Populate's (cast.ts, from the export's staging of v1's placements), and all the
 *  drop reads from the field is its order: each spot's value, the likeliest floor first.
 *
 *  The scroll only starts the drop: once the reader reaches the chapter (its `rain` above 0), one clock runs in real
 *  time (`stepCascade`), and every figure is let go at its own moment on it (`releaseTimes`), the likeliest first, in
 *  one even cascade: a few, rising to a steady stream, easing off at the end, each moment a little off an even spacing
 *  so it reads as a crowd and not a metronome. Each drop is drawn from that one clock alone (`dropClock`, `dropAt`).
 *  So how the reader scrolls never bunches the figures into bursts, none stops in mid-air when the scroll stops, every
 *  one lands however far into the chapter the reader stops, and the rest is always the same. A reader scrolling faster
 *  than the clock runs is caught up with: the scroll holds the clock to at least its own share of the chapter's
 *  catch-up (`catchUp`, script.ts `PLACE.land`), so every figure has landed before the stage scrolls away, and the
 *  clock runs on from there (since 2026-12-08). Scrolling back above the
 *  chapter, the figures go where they are, standing or still falling: each swells a little past its size and shrinks to
 *  nothing about its feet, the last let go first, one after another over a quarter of a second (`LEAVE`, `leaveSize`);
 *  scrolled back into it, the drop starts again from the top. (Until 2026-12-04 the scroll let each figure go at its
 *  own share of the chapter, so a flick dropped them all at once, a wheel in bursts, a pause left the rest unfallen;
 *  and scrolling back ran the clock backwards, the drops flying back up.) Asking for less motion, every figure stands
 *  placed from the chapter's first moment and is gone the moment the reader leaves it: a still.
 *
 *  A figure is drawn large as it is let go, as one falling from near the eye would be, and comes down to its own size
 *  on the floor; tall and thin as it speeds up, short and wide as it lands, its volume kept, then springing back up past
 *  its height and settling; flailing its arms and swaying as it falls, each figure at its own pace (`dropStyle`). It
 *  casts no shadow in the air, where its shadow would lie on the floor away from its spot, and its shadow comes in as it
 *  lands (`shadowAt`). */

export const DROP = {
  /** m above its spot a figure is let go from */
  height: 22,
  /** s from let go to the floor */
  fall: 0.9,
  /** the share of the fall's speed it has as it is let go (the rest is gravity's) */
  launch: 0.2,
  /** s it takes to pop into sight at the top (a little past its size, and back) */
  pop: 0.24,
  /** how many times its own size it is drawn as it is let go (times its style's `size`), coming down to its own size
   *  as it reaches the floor */
  size: 3.2,
  /** how much taller it is drawn as it reaches the floor, stretched by its speed */
  stretch: 0.55,
  /** a jiggle in its height as it falls (share of it), fading out by the floor; twice as fast as it flails */
  jiggle: 0.07,
  /** s from touching the floor to its flattest; how much shorter it is then */
  squashIn: 0.09,
  squash: 0.45,
  /** s: the spring it comes back up on, past its height and back: its decay and its period */
  decay: 0.13,
  period: 0.3,
  /** m: a hop on its first rebound, from and to (s after landing) */
  hop: 0.45,
  hopFrom: 0.12,
  hopTo: 0.4,
  /** s after landing the arms stay up; then the s they take to come down into its own pose */
  hold: 0.12,
  arms: 0.5,
  /** rad: the turn it makes as it falls (times its style's `spin`), undone by the time it lands */
  spin: 1.0,
  /** s from touching the floor over which its shadow comes in (none while it is in the air): about its squash and the
   *  spring's first swing back up */
  shade: 0.22,
  /** s from let go until it stands settled in its own pose, the ripple under it run out */
  end: 2.0,
} as const

/** The cascade the figures are let go in, on one clock started by the scroll. */
export const CASCADE = {
  /** s from the first figure let go to the last: short enough to read as one gesture, long enough to see each fall */
  window: 1.8,
  /** the rate figures are let go at as it begins, a share of its full rate, and the share of the window it rises over */
  from: 0.25,
  rise: 0.35,
  /** the rate it eases down to by its end (share of its full rate), over the window's last `tail` */
  to: 0.55,
  tail: 0.25,
  /** how far a figure's moment strays from an even spacing, a share of one spacing (half of it either way at most, so
   *  the order holds): a golden-ratio sequence, never two neighbours bunched or a gap left */
  jitter: 0.7,
} as const

/** s on the cascade's clock by which every figure has been let go and has come to rest */
export const CASCADE_END = CASCADE.window + DROP.end

/** s on the cascade's clock by which every figure has landed: the last let go (before the window's end) plus its fall */
export const LANDED_CLOCK = CASCADE.window + DROP.fall

/** The cascade's clock the scroll holds it to, `k` (0..1) of the way through the Place chapter's catch-up (script.ts
 *  `PLACE.land`): eased in, so a reader scrolling slowly stays on the clock's own pace through most of it (the time
 *  runs ahead of it), and at its end every figure landed (`LANDED_CLOCK`), however fast the reader came. The clock
 *  never stops there: it runs on in real time from wherever the scroll put it (`stepCascade`'s `floor`). Decided
 *  2026-12-08 (the author's ask: a fast scroll reached the next section before the figures had landed). */
export const catchUp = (k: number) => LANDED_CLOCK * clamp01(k) * clamp01(k)

/** How the figures go when the scroll takes the reader back above the chapter: each where it is, one after another,
 *  swelling a little past its size and shrinking to nothing about its feet. */
export const LEAVE = {
  /** s from the first figure starting to go to the last: the last let go goes first */
  stagger: 0.28,
  /** s one figure takes, from its size to nothing */
  shrink: 0.38,
  /** the share of that it swells over, and how far past its size (a share of it) */
  swell: 0.3,
  pop: 0.14,
  /** how much shorter and wider it is as it swells, and taller and thinner as it goes (a share of its height) */
  squash: 0.12,
  /** how far a figure's start strays from an even spacing, a share of one spacing (a golden-ratio sequence) */
  jitter: 0.8,
} as const

/** s from the reader leaving until every figure has gone */
export const LEAVE_END = LEAVE.stagger + LEAVE.shrink

/** The cascade's state: its clock, and whether the figures are going. */
export interface Cascade {
  /** s on the cascade's clock (it runs on while the figures go, so one still falling goes on falling) */
  clock: number
  /** s since the reader left the chapter while figures were in sight, or -1: none going */
  leave: number
  /** the clock as the reader left: only those let go before it are in sight to go, none is let go after */
  cut: number
}

export const cascadeStart = (): Cascade => ({ clock: 0, leave: -1, cut: 0 })

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
/** the golden ratio's fraction: a sequence of its multiples strays from an even spacing without ever bunching */
const GOLDEN = (Math.sqrt(5) - 1) / 2
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}

/** The cascade's rate at `x` (0..1 of its window), a share of its full rate: rising from `from`, full through the
 *  middle, easing to `to` at the end. */
export function cascadeRate(x: number): number {
  const up = CASCADE.from + (1 - CASCADE.from) * smooth(x / CASCADE.rise)
  const down = 1 - (1 - CASCADE.to) * smooth((x - (1 - CASCADE.tail)) / CASCADE.tail)
  return up * down
}

/** samples of the cascade's cumulative rate, 0 at its start and 1 at its end (made once) */
const CUMULATIVE = (() => {
  const n = 512
  const c = new Float64Array(n + 1)
  for (let k = 0; k < n; k++) c[k + 1] = c[k] + (cascadeRate(k / n) + cascadeRate((k + 1) / n)) / 2
  for (let k = 0; k <= n; k++) c[k] /= c[n]
  return c
})()

/** 0..1 of the window by which the share `q` of the figures has been let go (the cumulative rate's inverse) */
function cascadeAt(q: number): number {
  const c = CUMULATIVE
  const n = c.length - 1
  let lo = 0
  let hi = n
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (c[mid] <= q) lo = mid
    else hi = mid
  }
  return (lo + (q - c[lo]) / Math.max(1e-12, c[hi] - c[lo])) / n
}

/** Each figure's moment on the cascade's clock (s from its start), from the field's value at its spot: the likeliest
 *  first (ties in the cast's order), each a share of the way through the figures, a little off its even spacing, timed
 *  by the cascade's rate. Every moment is in 0..CASCADE.window, so every figure has landed and settled by CASCADE_END. */
export function releaseTimes(values: number[]): number[] {
  const n = values.length
  const rank = values.map((_, i) => i).sort((a, b) => values[b] - values[a] || a - b)
  const at = Array.from({ length: n }, () => 0)
  rank.forEach((i, k) => {
    const j = ((k + 1) * GOLDEN) % 1
    at[i] = CASCADE.window * cascadeAt((k + 0.5 + CASCADE.jitter * (j - 0.5)) / n)
  })
  return at
}

/** The cascade `dt` s on. While the scroll has the reader in the chapter (`go`), its clock runs forward to
 *  CASCADE_END, never behind `floor` (s: the scroll's catch-up, `catchUp`), and on in real time from wherever that put
 *  it, so it never stops; scrolled back in while the figures were going, it starts again from 0, fresh (or from the
 *  floor). Once the reader leaves, the figures in sight go (`leave` counts up from 0) and, all gone by LEAVE_END, the
 *  cascade is back at its start; the floor counts only in the chapter. Asking for less motion (or snapped, the
 *  stage's first frame), straight to either end, none going. Written into `out` when given (the stage's own, which may
 *  be `c`), so a frame makes no new objects. */
export function stepCascade(c: Cascade, go: boolean, dt: number, reduced = false, out?: Cascade, floor = 0): Cascade {
  const o = out ?? cascadeStart()
  const { clock, leave, cut } = c
  if (reduced) {
    o.clock = go ? CASCADE_END : 0
    o.leave = -1
    o.cut = 0
  } else if (go) {
    o.clock = Math.min(CASCADE_END, Math.max((leave >= 0 ? 0 : clock) + dt, floor))
    o.leave = -1
    o.cut = 0
  } else if (leave < 0 && clock <= 0) {
    o.clock = 0
    o.leave = -1
    o.cut = 0
  } else if (leave < 0) {
    // the reader has just left: the figures in sight start to go
    o.clock = clock
    o.leave = 0
    o.cut = clock
  } else if (leave + dt >= LEAVE_END) {
    // all gone: back at the start
    o.clock = 0
    o.leave = -1
    o.cut = 0
  } else {
    o.clock = Math.min(CASCADE_END, clock + dt)
    o.leave = leave + dt
    o.cut = cut
  }
  return o
}

/** One figure's drop clock (s, `dropAt`) when the cascade's is at `c` and the figure is let go at `t` on it; at the
 *  cascade's end, every one exactly at the drop's (not a rounding short of it), so the rest is always the same. */
export const dropClock = (c: number, t: number) => (c >= CASCADE_END ? DROP.end : Math.max(0, Math.min(DROP.end, c - t)))

/** A figure's drop clock on the cascade `c` (`dropClock`), let go at `t`: none for one not let go before the reader
 *  left (it never is, while the others go). */
export const figureClock = (c: Cascade, t: number) => (c.leave >= 0 && t >= c.cut ? 0 : dropClock(c.clock, t))

/** How many of the figures let go at `at` are in sight to go on the cascade `c` (those let go before the reader left). */
export function inSight(c: Cascade, at: ArrayLike<number>): number {
  let m = 0
  for (let i = 0; i < at.length; i++) if (at[i] < c.cut) m++
  return m
}

/** Each figure's place in the cascade (0 the first let go), from its moment on it (`releaseTimes`). */
export function releaseRanks(at: number[]): number[] {
  const rank = Array.from({ length: at.length }, () => 0)
  at.map((_, i) => i)
    .sort((a, b) => at[a] - at[b] || a - b)
    .forEach((i, k) => (rank[i] = k))
  return rank
}

/** s after the reader leaves that a figure starts to go, `k` the figures let go after it (0: the last let go, which
 *  goes first) of the `m` in sight: one after another over LEAVE.stagger, each a little off an even spacing, so a few
 *  start together and never in batches. */
export function leaveDelay(k: number, m: number): number {
  if (m <= 1) return 0
  const j = ((k + 1) * GOLDEN) % 1
  return LEAVE.stagger * clamp01((k + LEAVE.jitter * (j - 0.5)) / (m - 1))
}

/** 0..1: how far a figure has gone `s` s after it started to go (0 not yet, 1 gone). */
export const leaveShare = (s: number) => clamp01(s / LEAVE.shrink)

/** A figure's size against its own `k` (leaveShare) of the way through going: swelling a little past it (eased out to
 *  1 + LEAVE.pop), then shrinking to nothing, quicker and quicker. 1 before, 0 after. */
export function leaveSize(k: number): number {
  if (k <= 0) return 1
  if (k >= 1) return 0
  if (k < LEAVE.swell) {
    const v = 1 - k / LEAVE.swell
    return 1 + LEAVE.pop * (1 - v * v)
  }
  const v = (k - LEAVE.swell) / (1 - LEAVE.swell)
  return (1 + LEAVE.pop) * (1 - v * v)
}

/** A figure's height drawn against its own (its volume kept, as `DropAt.stretch`) `k` of the way through going: short
 *  and wide as it swells, tall and thin as it goes. 1 before and after. */
export const leaveStretch = (k: number) => (k <= 0 || k >= 1 ? 1 : 1 - LEAVE.squash * Math.sin(2 * Math.PI * k))
/** 0..1, overshooting by about `c` / 8 before it settles (c = 1.2: the arms swinging down past their pose and back;
 *  1.7: a figure popping into sight a little larger than it is) */
const settle = (t: number, c = 1.2) => {
  const u = clamp01(t) - 1
  return 1 + (c + 1) * u * u * u + c * u * u
}

/** How one figure falls, so that no two fall alike. */
export interface DropStyle {
  /** times DROP.size */
  size: number
  /** Hz: how fast it flails and sways */
  rate: number
  /** rad: where in its flailing it is let go */
  phase: number
  /** 0..1: how far it flails toward either side (`flailSpecs`) */
  flail: number
  /** times DROP.stretch, DROP.squash and DROP.jiggle */
  give: number
  /** times DROP.spin, and which way it turns */
  spin: number
}

/** the middle of every style: the tests' figure */
export const PLAIN: DropStyle = { size: 1, rate: 2.7, phase: 0, flail: 0.75, give: 1, spin: 1 }

/** 0..1 from a figure's index and a key, the same every time */
const hash = (i: number, k: number) => {
  const x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453
  return x - Math.floor(x)
}

/** The `i`th figure's style: within 15% of PLAIN's size and give, 2.2 to 3.3 flails a second from anywhere in one,
 *  flailing 55% to 95% of the way, turning either way. */
export function dropStyle(i: number): DropStyle {
  return {
    size: 0.85 + 0.3 * hash(i, 1),
    rate: 2.2 + 1.1 * hash(i, 2),
    phase: 2 * Math.PI * hash(i, 3),
    flail: 0.55 + 0.4 * hash(i, 4),
    give: 0.85 + 0.3 * hash(i, 5),
    spin: (hash(i, 6) < 0.5 ? -1 : 1) * (0.6 + 0.8 * hash(i, 7)),
  }
}

export interface DropAt {
  /** m above its spot */
  y: number
  /** 0 out of sight .. 1 in sight (a little past 1 as it pops in) */
  appear: number
  /** times its own size: DROP.size (times its style's) as it is let go, 1 from the floor on */
  size: number
  /** its height drawn against its own, its volume kept (crowd.ts `Figure.stretch`) */
  stretch: number
  /** 0 the arms up, as it falls .. 1 its own pose (a little past it, as the arms come down) */
  arms: number
  /** -1..1: how far toward its flailing to one side (+) or the other (-) */
  flail: number
  /** rad: the turn it has still to undo */
  turn: number
  /** 0..1: the mark on its spot, growing as it comes down */
  dot: number
  /** s since it landed (its ripple's age), or -1 */
  landed: number
  /** 0..1: the shadow it casts (crowd.ts `Figure.shadow`): none in the air, so none lies on the floor away from its
   *  spot; coming in as it lands, its own by the end of the squash */
  shadow: number
}

/** 0..1: a figure's shadow `u` s on its clock: none until it touches the floor, then eased in over DROP.shade. */
export const shadowAt = (u: number) => (u < DROP.fall ? 0 : smooth((u - DROP.fall) / DROP.shade))

/** A drop at `u` s on its clock. `give` scales its stretch and squash (seated and lying figures land softer, on their
 *  seat or table), `hops` whether it hops once it has landed (only those who land on their feet), `style` its own;
 *  written into `out` when given (the stage's, so a frame makes no new objects). */
export function dropAt(u: number, give = 1, hops = true, style: DropStyle = PLAIN, out?: DropAt): DropAt {
  const o = out ?? ({} as DropAt)
  if (u <= 0) {
    o.y = DROP.height
    o.appear = 0
    o.size = DROP.size * style.size
    o.stretch = 1
    o.arms = 0
    o.flail = 0
    o.turn = DROP.spin * style.spin
    o.dot = 0
    o.landed = -1
    o.shadow = 0
    return o
  }
  const g = give * style.give
  o.flail = style.flail * Math.sin(2 * Math.PI * style.rate * u + style.phase)
  if (u < DROP.fall) {
    const t = u / DROP.fall
    const shown = settle(u / DROP.pop, 1.7)
    // the jiggle fades out by the floor, so its height runs straight into the landing
    const jiggle = DROP.jiggle * g * Math.sin(4 * Math.PI * style.rate * u + style.phase) * (1 - t)
    o.y = fallHeight(u)
    o.appear = shown
    // its size comes down to its own, and stops changing, as it reaches the floor
    o.size = 1 + (DROP.size * style.size - 1) * (1 - t) * (1 - t)
    o.stretch = 1 + DROP.stretch * g * t * t + jiggle
    o.arms = 0
    o.turn = DROP.spin * style.spin * (1 - t) * (1 - t)
    o.dot = Math.min(1, shown) * (0.25 + 0.75 * t * t)
    o.landed = -1
    o.shadow = 0
    return o
  }
  const s = u - DROP.fall
  // everything comes to rest exactly at the drop's end
  const rest = 1 - smooth(s / (DROP.end - DROP.fall))
  const hop = hops && s > DROP.hopFrom && s < DROP.hopTo ? Math.sin((Math.PI * (s - DROP.hopFrom)) / (DROP.hopTo - DROP.hopFrom)) : 0
  o.y = DROP.hop * hop * rest
  o.appear = 1
  o.size = 1
  o.stretch = 1 + (landing(s, g) - 1) * rest
  o.arms = u >= DROP.end ? 1 : settle((s - DROP.hold) / DROP.arms)
  o.turn = 0
  o.dot = 1
  o.landed = s
  o.shadow = shadowAt(u)
  return o
}

/** A figure's height against its own `s` s after it touches the floor (before the drop's end eases it to rest): from
 *  as stretched as it fell, eased down to its flattest, then a spring back up past its height and down, smaller each
 *  time; `g` its give. No step anywhere: it meets the fall where it touches, and the spring starts at rest. */
export function landing(s: number, g = 1): number {
  const top = 1 + DROP.stretch * g
  const low = 1 - DROP.squash * g
  if (s < DROP.squashIn) {
    const k = 1 - s / DROP.squashIn
    return low + (top - low) * k * k
  }
  const x = s - DROP.squashIn
  const w = (2 * Math.PI) / DROP.period
  return 1 - (1 - low) * Math.exp(-x / DROP.decay) * (Math.cos(w * x) + Math.sin(w * x) / (w * DROP.decay))
}

/** m above its spot, a drop's height `u` s on its clock while it falls (DROP.height at 0, 0 on landing and after). */
export function fallHeight(u: number): number {
  if (u <= 0) return DROP.height
  if (u >= DROP.fall) return 0
  const t = u / DROP.fall
  return DROP.height * (1 - (DROP.launch * t + (1 - DROP.launch) * t * t))
}

/** The pose a figure falls in: arms up. One that stands, leans, crouches or walks in its own pose falls standing
 *  (`armsUp`); one seated or lying keeps its seat or its back and puts its arms up, so it lands on its bench, its
 *  wheelchair or its exam table. */
export function fallSpec(own: PoseName): PoseSpec {
  const spec: PoseSpec | undefined = own === 'walk' ? undefined : POSES[own]
  if (!spec || (spec.seat === undefined && spec.lie === undefined)) return POSES.armsUp
  return { ...spec, armL: POSES.armsUp.armL, armR: POSES.armsUp.armR }
}

/** Whether a figure in its own pose lands on its feet (and so hops and squashes in full). */
export const onFeet = (own: PoseName) => fallSpec(own) === POSES.armsUp

/** A figure on its feet flailing to one side as it falls: leaning that way, its knee kicked up, one arm flung out and
 *  bent, the other straight up (the other side is its mirror). */
export const FLAIL: PoseSpec = {
  pelvis: [0, 12, 0],
  spine: [-6, -10, 8],
  neck: [-4, -6, 0],
  head: [-12, -10, 6],
  armL: { flex: 140, abd: 70, bend: 42, end: 20 },
  armR: { flex: 175, abd: 12, bend: 8, end: -8 },
  legL: { flex: 32, abd: 14, bend: 58 },
  legR: { flex: -8, abd: 6, bend: 8 },
}

/** `spec` to the other side: the limbs swapped, the trunk's, the neck's and the head's side bends and turns reversed. */
export function mirror(spec: PoseSpec): PoseSpec {
  const flip = (a?: [number, number, number]): [number, number, number] | undefined => (a ? [a[0], -a[1], -a[2]] : undefined)
  return {
    ...spec,
    pelvis: flip(spec.pelvis),
    spine: flip(spec.spine),
    neck: flip(spec.neck),
    head: flip(spec.head),
    armL: spec.armR,
    armR: spec.armL,
    legL: spec.legR,
    legR: spec.legL,
  }
}

/** The arms a seated or lying figure waves as it falls, its body keeping its seat or its back: lifted less far past
 *  its head than a standing one's, so that lying on its back its hands still rise above it (the lay figure's arms are
 *  short: flung straight back past its head, they lie level with it) */
const WAVE: Required<Pick<PoseSpec, 'armL' | 'armR'>> = {
  armL: { flex: 140, abd: 58, bend: 38, end: 18 },
  armR: { flex: 156, abd: 14, bend: 12, end: -8 },
}

/** The two poses a figure flails between as it falls (`DropAt.flail` + and -), about the one it falls in (`fallSpec`):
 *  one on its feet sways, kicks and waves with its whole body; one seated or lying only waves its arms (`WAVE`),
 *  keeping its seat or its back. */
export function flailSpecs(own: PoseName): [PoseSpec, PoseSpec] {
  const fall = fallSpec(own)
  if (fall === POSES.armsUp) return [FLAIL, mirror(FLAIL)]
  return [
    { ...fall, armL: WAVE.armL, armR: WAVE.armR },
    { ...fall, armL: WAVE.armR, armR: WAVE.armL },
  ]
}

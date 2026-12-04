import { POSES, type PoseName, type PoseSpec } from '../three/poses'

/** The Place chapter's drop (script.ts, chapter 10; the module keeps its first name, rain): every figure v1's Populate
 *  placed on the clinic falls from above onto the spot it was placed on, arms up, and lands in its own pose. Nothing
 *  here places anyone: the spots are Populate's (cast.ts, from the export's staging of v1's placements), and all the
 *  drop reads from the field is its order: each spot's value, the likeliest floor first.
 *
 *  The scroll lets each figure go (`letGo`, from the chapter's `rain`, pure in the scroll). Its drop then plays in real
 *  time on its own clock (`stepDrop`): forward once it is let go, back and faster once it is not; and it is drawn from
 *  that clock alone (`dropAt`). So no figure ever stops in mid-air when the reader stops scrolling, and scrolling back
 *  plays each drop backwards, up out of sight. Asking for less motion, every figure stands placed from the chapter's
 *  first moment: a still.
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
  /** a drop plays back this many times faster than forward, when the scroll takes it back */
  back: 2.6,
} as const

/** the order's law: by the chapter's progress r, N r^LAW of the N figures are let go (a few, then more and more) */
export const RAIN_LAW = 1.8

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
/** 0..1, overshooting by about `c` / 8 before it settles (c = 1.2: the arms swinging down past their pose and back;
 *  1.7: a figure popping into sight a little larger than it is) */
const settle = (t: number, c = 1.2) => {
  const u = clamp01(t) - 1
  return 1 + (c + 1) * u * u * u + c * u * u
}

/** Each figure's moment in the drop (0..1 of the chapter's `rain`), from the field's value at its spot: the likeliest
 *  first (ties in the cast's order), a few at first and then more and more. Every moment is above 0 and at most 1, so
 *  no one falls before the chapter's drop begins and everyone has fallen by its end. */
export function rainOrder(values: number[]): number[] {
  const n = values.length
  const rank = values.map((_, i) => i).sort((a, b) => values[b] - values[a] || a - b)
  const at = Array.from({ length: n }, () => 1)
  rank.forEach((i, k) => (at[i] = Math.pow((k + 0.5) / n, 1 / RAIN_LAW)))
  return at
}

/** Whether a figure whose moment is `at` has been let go at the drop's progress `rain`; asking for less motion, every
 *  figure is, from its first moment. */
export const letGo = (rain: number, at: number, reduced = false) => rain > 0 && (reduced || rain >= at)

/** A drop's clock (s) `dt` s on: forward to its end once let go, back to 0 (faster) once not; asking for less motion,
 *  straight to either end. */
export function stepDrop(u: number, go: boolean, dt: number, reduced = false): number {
  if (reduced) return go ? DROP.end : 0
  return go ? Math.min(DROP.end, u + dt) : Math.max(0, u - dt * DROP.back)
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
 *  seat or table), `hops` whether it hops once it has landed (only those who land on their feet), `style` its own. */
export function dropAt(u: number, give = 1, hops = true, style: DropStyle = PLAIN): DropAt {
  if (u <= 0) {
    return { y: DROP.height, appear: 0, size: DROP.size * style.size, stretch: 1, arms: 0, flail: 0, turn: DROP.spin * style.spin, dot: 0, landed: -1, shadow: 0 }
  }
  const g = give * style.give
  const flail = style.flail * Math.sin(2 * Math.PI * style.rate * u + style.phase)
  if (u < DROP.fall) {
    const t = u / DROP.fall
    const shown = settle(u / DROP.pop, 1.7)
    // the jiggle fades out by the floor, so its height runs straight into the landing
    const jiggle = DROP.jiggle * g * Math.sin(4 * Math.PI * style.rate * u + style.phase) * (1 - t)
    return {
      y: fallHeight(u),
      appear: shown,
      // its size comes down to its own, and stops changing, as it reaches the floor
      size: 1 + (DROP.size * style.size - 1) * (1 - t) * (1 - t),
      stretch: 1 + DROP.stretch * g * t * t + jiggle,
      arms: 0,
      flail,
      turn: DROP.spin * style.spin * (1 - t) * (1 - t),
      dot: Math.min(1, shown) * (0.25 + 0.75 * t * t),
      landed: -1,
      shadow: 0,
    }
  }
  const s = u - DROP.fall
  // everything comes to rest exactly at the drop's end
  const rest = 1 - smooth(s / (DROP.end - DROP.fall))
  const hop = hops && s > DROP.hopFrom && s < DROP.hopTo ? Math.sin((Math.PI * (s - DROP.hopFrom)) / (DROP.hopTo - DROP.hopFrom)) : 0
  return {
    y: DROP.hop * hop * rest,
    appear: 1,
    size: 1,
    stretch: 1 + (landing(s, g) - 1) * rest,
    arms: u >= DROP.end ? 1 : settle((s - DROP.hold) / DROP.arms),
    flail,
    turn: 0,
    dot: 1,
    landed: s,
    shadow: shadowAt(u),
  }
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

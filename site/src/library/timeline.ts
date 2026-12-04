/** The library section's scroll (sections/Library.tsx), as one pure function of the scroll's progress through it, p
 *  0..1 (`libraryAt`). It is pinned for its whole length, as Elephant's chapters are:
 *
 *  1. the library: close on the middle of the library, empty; the figure at the middle comes in first, alone a moment
 *     (cells.ts middleFigure, ALONE); then people come into it one by one, then more and more of
 *     them, faster and faster, as the view pulls out over every way people are drawn into drawings, the count rolling
 *     up to the 25,000 the library holds (cells.ts LIBRARY_FIGURES), until it is a texture of people that runs off
 *     every side of the stage (its edge is never seen: cells.ts, `maxSpan`); the problem's lines over it, the figures
 *     under them quietened (scene.ts `hush`);
 *  2. it clears: the night goes up off the stage in one piece, the library on it, cut by its straight foot, as the
 *     night came up over the story's paper when the section scrolled in; under it is the paper, a drawing, a stair,
 *     drawn on over the whole picture from the moment the night starts to go (until 2026-12-03 the library faded out
 *     from the middle in a soft ring and the night faded through grey to paper);
 *  3. the answer: its line comes in, then one figure, the site's own mannequin, sits on the stair; and as the drawing
 *     changes round it, a bench, a desk, a rail, a doorway, it stays where it is and poses itself to each, after the
 *     drawing has changed (the poses solved for each drawing, scripts/export_library.mjs).
 *
 *  (Until 2026-12-03 a hunt came between 1 and 2: the stair docked beside the library and four figures pulled out and
 *  tried on it. Taken out at the author's ask.)
 *
 *  Asking for less motion, the section shows one composed still instead (`libraryStill`). */

/** the drawings, in the order the figure takes them */
export const SCENES = ['stair', 'bench', 'desk', 'rail', 'door'] as const
export type SceneId = (typeof SCENES)[number]

type Key = [number, number]

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
export const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
const span = (p: number, a: number, b: number) => clamp01((p - a) / (b - a))

/** A value along the scroll: keys of [p, value], eased between, held beyond the ends. */
export function track(keys: Key[]) {
  return (p: number) => {
    if (p <= keys[0][0]) return keys[0][1]
    for (let i = 1; i < keys.length; i++) {
      const [p1, v1] = keys[i]
      if (p <= p1) {
        const [p0, v0] = keys[i - 1]
        return v0 + (v1 - v0) * smooth(p1 > p0 ? (p - p0) / (p1 - p0) : 1)
      }
    }
    return keys[keys.length - 1][1]
  }
}

/** vh of scroll the section takes (pinned for all of it) */
export const LIBRARY_VH = 560

/** p at `vh` of the section's scroll: the keys below are written in vh, so each part keeps its length */
const v = (vh: number) => vh / LIBRARY_VH

/** LU: the library's view, across the stage's shorter side, as it opens on the figure at its middle (cells.ts
 *  middleFigure): about twice that figure's height (420 until 2026-12-03, a little closer since) */
export const START_SPAN = 300

/** The view pulling out: 0 at START_SPAN .. 1 at the widest the stage allows (`maxSpan`), in the span's log so the
 *  pull feels even; a beat held on the middle first, slow at its ends. */
const zoom = track([
  [0, 0],
  [v(14), 0],
  [v(205), 0.93],
  [v(250), 1],
])

/** People coming in: 0 only those the view has taken in, 1 the whole library (the rest of it, past the stage's edges,
 *  counted as it comes) */
const rest = track([
  [v(196), 0],
  [v(250), 1],
])

export interface LibState {
  /** the library's camera: the view's pull 0..1 (START_SPAN to the widest), and 0..1 centred on the stage's part
   *  beside the docked drawing (the still) rather than the whole stage */
  cam: { zoom: number; free: number }
  /** 0..1: beyond the view's own pull, how far the rest of the library has come in */
  rest: number
  /** 0..1: the library shown */
  library: number
  /** 0 none of it cleared .. 1 all of it: how far the night, the library on it, has gone up off the stage, as a share
   *  of the stage's height (`liftAt`), at an even pace with the scroll; the paper under it */
  clear: number
  /** 1 the stage all night .. 0 all paper: the share of it the night still covers (1 - clear) */
  dark: number
  /** the count's label shown */
  countOn: number
  /** the drawing's sheet: 1 docked beside the library (the still), 2 the whole stage */
  sheet: number
  /** each drawing's lines, drawn on 0..1, and its poché, shown 0..1 (the new one's comes before the old one's goes, so
   *  the floor they share never dips) */
  draw: Record<SceneId, number>
  cut: Record<SceneId, number>
  /** the figure: shown 0..1, settling into its first pose 0..1, and posed between two drawings */
  figure: number
  settle: number
  pose: { from: SceneId; to: SceneId; k: number }
  /** the two lines: the problem's two clauses and the answer */
  problem: [number, number]
  answer: number
}

/** vh: the night going up off the stage, from the moment its lines and the count are all but gone (the lines at the
 *  stage's top, the last it uncovers) to just before the answer's line comes in */
export const NIGHT_OFF: [number, number] = [264, 298]
/** even, as the scroll is: no easing in or out of a page going up */
const clear = (p: number) => span(p, v(NIGHT_OFF[0]), v(NIGHT_OFF[1]))

/** px the night has gone up by, a share `clear` of the stage's height `h`: whole px, so the night's foot and the
 *  library cut at it meet on the same line */
export const liftAt = (clear: number, h: number) => Math.round(clamp01(clear) * h)

/** vh: the stair drawn on, its lines from the moment the night starts to go up (on the paper under its foot), its poché
 *  a little after; done as the answer comes (decided 2026-12-03: until then from 284 to 318, after a blank pause) */
export const STAIR_ON: [number, number] = [NIGHT_OFF[0], 306]
const countOn = track([
  [v(8), 0],
  [v(20), 1],
  [v(250), 1],
  [v(266), 0],
])
const problemA = track([
  [v(4), 0],
  [v(20), 1],
  [v(250), 1],
  [v(268), 0],
])
const problemB = track([
  [v(168), 0],
  [v(198), 1],
  [v(250), 1],
  [v(268), 0],
])
/** the answer's line: all in before the figure comes */
const answer = track([
  [v(300), 0],
  [v(326), 1],
])
const figure = track([
  [v(331), 0],
  [v(350), 1],
])
const settle = track([
  [v(333), 0],
  [v(364), 1],
])

/** p: each turn to the next drawing (the stair's is drawn on as the paper comes) */
export const TURNS: { at: number; to: SceneId }[] = [
  { at: v(377), to: 'bench' },
  { at: v(422), to: 'desk' },
  { at: v(466), to: 'rail' },
  { at: v(511), to: 'door' },
]
/** p a turn takes */
export const TURN = v(32)
/** Inside a turn (shares of TURN): the old drawing's lines go, the new poché comes before the old goes (so the floor
 *  they share never dips) and the new lines draw on; then, the drawing changed, the figure answers it. */
const PHASE = { linesOff: [0, 0.35], cutOn: [0.1, 0.4], cutOff: [0.35, 0.55], linesOn: [0.2, 0.6], pose: [0.45, 1] } as const
const inTurn = (p: number, at: number, [a, b]: readonly [number, number]) => smooth(span(p, at + TURN * a, at + TURN * b))

/** The section's state at p (0..1). Pure. */
export function libraryAt(p: number): LibState {
  const draw = {} as Record<SceneId, number>
  const cut = {} as Record<SceneId, number>
  draw.stair = smooth(span(p, v(STAIR_ON[0]), v(STAIR_ON[1]))) * (1 - inTurn(p, TURNS[0].at, PHASE.linesOff))
  cut.stair = smooth(span(p, v(STAIR_ON[0] + 6), v(STAIR_ON[1]))) * (1 - inTurn(p, TURNS[0].at, PHASE.cutOff))
  let from: SceneId = 'stair'
  let to: SceneId = 'stair'
  let k = 0
  TURNS.forEach((turn, i) => {
    const next = TURNS[i + 1]
    draw[turn.to] = inTurn(p, turn.at, PHASE.linesOn) * (next ? 1 - inTurn(p, next.at, PHASE.linesOff) : 1)
    cut[turn.to] = inTurn(p, turn.at, PHASE.cutOn) * (next ? 1 - inTurn(p, next.at, PHASE.cutOff) : 1)
    if (p >= turn.at) {
      from = i === 0 ? 'stair' : TURNS[i - 1].to
      to = turn.to
      k = inTurn(p, turn.at, PHASE.pose)
    }
  })
  const off = clear(p)
  return {
    cam: { zoom: zoom(p), free: 0 },
    rest: rest(p),
    // the library goes with the night, drawn until the night is off the stage
    library: off < 1 ? 1 : 0,
    clear: off,
    dark: 1 - off,
    countOn: countOn(p),
    sheet: 2,
    draw,
    cut,
    figure: figure(p),
    settle: settle(p),
    pose: { from, to, k },
    problem: [problemA(p), problemB(p)],
    answer: answer(p),
  }
}

/** Asking for less motion: one composed still, the whole library beside the drawing, the figure on the stair, both
 *  lines. */
export function libraryStill(): LibState {
  return {
    cam: { zoom: 0.72, free: 1 },
    rest: 1,
    library: 1,
    clear: 0,
    dark: 1,
    countOn: 0,
    sheet: 1,
    draw: { stair: 1, bench: 0, desk: 0, rail: 0, door: 0 },
    cut: { stair: 1, bench: 0, desk: 0, rail: 0, door: 0 },
    figure: 1,
    settle: 1,
    pose: { from: 'stair', to: 'stair', k: 0 },
    problem: [1, 1],
    answer: 1,
  }
}

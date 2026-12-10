import { FILM_COPY } from './copy'
import { ease, lineShown, wordsOf, type Cue } from './titles'

/** The film's library act (sections/Library.tsx `Stacks`, library/scene.ts), shots 2 to 5 of the storyboard of
 *  2026-12-09, as one pure function of the film's time, s (`libraryAt`; the library's layer starts with the film):
 *
 *  2. on the night, a cut-out from the library standing alone in the site's line (paint.ts `paintAlone`), the caption
 *     under it; a match dissolve to the site's own mannequin in the same pose, at the same place and size, the second
 *     caption under it (an homage to Magritte's line, not his picture);
 *  3. a match dissolve from the mannequin to the library's middle figure, where it stood and as tall; the view pulls out
 *     over the whole library, 25,000 of them (cells.ts LIBRARY_FIGURES), its two lines over it, the crowd under them
 *     quietened (scene.ts `hush`);
 *  4. the view pushes back in on the middle figure, and a cross-dissolve to the mannequin, a body already, seated where
 *     the figure stood; the night lifts to the paper as the stair is drawn on round it and the view settles to the whole
 *     drawing; the hero's line comes in, and as the drawing changes (a bench, a desk, a rail, a doorway) the figure
 *     poses itself to each and the line's last word flips with it (FlipLine.tsx);
 *  5. the camera dollies in to the head as the drawing fades to the paper; the question comes in; the figure's
 *     sightlines are drawn on from its face (three/sightlines.ts), and the camera orbits the head, a turntable's turn.
 *
 *  Re-cut 2026-12-09 (the author's storyboard): until then the act opened on the library under the mark, its lines gave
 *  the 25,000 and the survey's 13 of 20, and the mannequin came in a flat cut-out filling out into a body (`flat`). That
 *  film is kept at git ref refs/saved/library-film-classic-20261209. */

/** the drawings, in the order the figure takes them */
export const SCENES = ['stair', 'bench', 'desk', 'rail', 'door'] as const
export type SceneId = (typeof SCENES)[number]
/** a pose of the figure: one of the drawings', or standing alone (shot 2) */
export type PoseId = SceneId | 'stand'

type Key = [number, number]

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
export const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
const span = (p: number, a: number, b: number) => clamp01((p - a) / (b - a))

/** A value along the time: keys of [s, value], eased between (`smooth`, or `ease` for the camera's moves), held beyond
 *  the ends. */
export function track(keys: Key[], curve: (v: number) => number = smooth) {
  return (p: number) => {
    if (p <= keys[0][0]) return keys[0][1]
    for (let i = 1; i < keys.length; i++) {
      const [p1, v1] = keys[i]
      if (p <= p1) {
        const [p0, v0] = keys[i - 1]
        return v0 + (v1 - v0) * curve(p1 > p0 ? (p - p0) / (p1 - p0) : 1)
      }
    }
    return keys[keys.length - 1][1]
  }
}

/** s: the act's end on the film (the loop's wipe has crossed the frame: reel.ts LAYER_IN.loop) */
export const LIBRARY_S = 41.6

/** LU: the library's view across the stage's shorter side at its start (cells.ts middleFigure): about twice that
 *  figure's height */
export const START_SPAN = 300

/** log-span past START_SPAN the view stands at when it is close on the middle figure: the figure in and still alone
 *  (cells.ts FIRST_AFTER, ALONE), as large as the stage's figure stands in its place (scene.ts NEAR_FIGURE). The pull
 *  starts here and the push ends here, so the library's figure matches the mannequin's size both ways. */
export const PUSH_FLOOR = 0.1

/** s on the film: the moments of the act (see the module's note) */
export const LIB_T = {
  /** 2: the cut-out comes in over the glyph's going, then the match dissolve to the standing mannequin */
  cutout: [5.0, 5.7] as const,
  match: [7.9, 8.8] as const,
  /** 3: the match dissolve to the library's middle figure; the pull out over it, slow at its ends, in the span's log */
  through: [10.9, 11.7] as const,
  pull: [11.6, 17.4] as const,
  /** 4: the push back in; the cross-dissolve to the seated mannequin; the night lifting to the paper; the stair drawn
   *  on round it; the view settling to the whole drawing */
  push: [19.0, 21.6] as const,
  dissolve: [21.0, 22.0] as const,
  paper: [21.0, 22.2] as const,
  stair: [21.8, 23.4] as const,
  settle: [22.0, 24.4] as const,
  /** 5: the dolly in to the head; the drawing fading to the paper; the sightlines starting; the orbit */
  dolly: [31.4, 33.8] as const,
  fade: [31.6, 33.2] as const,
  sight: 34.0,
  orbit: [35.4, 39.6] as const,
}

/** rad the camera orbits the head by, about the up axis (a product film's turntable: under half a turn) */
export const ORBIT = (-150 * Math.PI) / 180

/** The act's lines, each on the film's clock (titles.ts): the two captions (2), the library's two (3), the hero's (4)
 *  and the question and its answer (5) */
export const LIB_CUES = {
  // the second caption only once the first is wholly gone (titles.ts LINE_OUT): until 2026-12-10 the two overlapped
  // for half a second mid-swap
  magritteA: { in: 5.5, out: 7.95 },
  magritteB: { in: 8.45, out: 11.25 },
  libraryA: { in: 12.2, out: 19.0 },
  libraryB: { in: 14.6, out: 19.0 },
  posed: { in: 23.0, out: 31.4 },
  see: { in: 33.0, out: 40.4 },
  eyes: { in: 36.6, out: 40.4 },
} satisfies Record<string, Cue>

/** s: each turn to the next drawing (the stair's is drawn round the figure as it comes) */
export const TURNS: { at: number; to: SceneId }[] = [
  { at: 24.9, to: 'bench' },
  { at: 26.4, to: 'desk' },
  { at: 27.9, to: 'rail' },
  { at: 29.4, to: 'door' },
]
/** s a turn takes */
export const TURN = 1.3
/** Inside a turn (shares of TURN): the old drawing's lines go, the new poché comes before the old goes (so the floor
 *  they share never dips) and the new lines draw on; then, the drawing changed, the figure answers it. */
const PHASE = { linesOff: [0, 0.35], cutOn: [0.1, 0.4], cutOff: [0.35, 0.55], linesOn: [0.2, 0.6], pose: [0.42, 1] } as const
const inTurn = (p: number, at: number, [a, b]: readonly [number, number]) => smooth(span(p, at + TURN * a, at + TURN * b))

/** s on the film: when each drawing's word starts in on the hero's line (the stair's is the line's own last word),
 *  as the new drawing's lines draw on */
export const FLIP_AT: readonly number[] = [LIB_CUES.posed.in, ...TURNS.map((t) => t.at + TURN * PHASE.linesOn[0])]

/** The pull out, 0 at the floor (the middle figure close) .. 1 at the widest the stage allows (`maxSpan`), then pushed
 *  back in to the floor */
const zoom = track(
  [
    [LIB_T.pull[0], 0],
    [LIB_T.pull[1], 0.95],
    [LIB_T.pull[1] + 1.2, 1],
    [LIB_T.push[0], 1],
    [LIB_T.push[1], 0],
  ],
  ease,
)

export interface LibState {
  /** the library's camera: its pull 0..1 from `floor` (log-span past START_SPAN) to the widest, and 0..1 centred on the
   *  stage's part beside a docked drawing (always 0 in the film) */
  cam: { zoom: number; free: number; floor: number }
  /** 0..1: beyond the view's own pull, how far the rest of the library has come in (always 0 in the film) */
  rest: number
  /** 0..1: the library shown, and whether its close figures are kept painted (it is still to come, or to come back) */
  library: number
  keepNear: boolean
  /** 0 the night .. 1 the paper */
  paper: number
  /** the drawing's sheet: 2, the whole stage */
  sheet: number
  /** 1 the view close on `focus` .. 0 the whole drawing */
  near: number
  focus: 'stand' | 'stair' | 'eye'
  /** the figure: 0 hidden .. 1 shown (its size), and 0..1 its opacity (a dissolve) */
  figure: number
  figO: number
  /** 0..1: the cut-out (shot 2) shown */
  cutout: number
  /** 0..1: the drawing shown (it fades to the paper as the camera goes in to the head) */
  drawO: number
  /** each drawing's lines, drawn on 0..1, and its poché, shown 0..1 */
  draw: Record<SceneId, number>
  cut: Record<SceneId, number>
  /** the figure posed between two poses */
  pose: { from: PoseId; to: PoseId; k: number }
  /** rad the camera has orbited the head by */
  orbit: number
  /** s since the sightlines started drawing on, and how far they show */
  sight: { t: number; o: number }
  /** 0..1 each: the library's two lines shown (what quietens the crowd under them) */
  problem: [number, number]
}

const n = (s: string) => wordsOf(s).length
const WORDS = { libraryA: n(FILM_COPY.library[0]), libraryB: n(FILM_COPY.library[1]) }

/** The act's state at `t` s on the film. Pure. */
export function libraryAt(t: number): LibState {
  const draw = {} as Record<SceneId, number>
  const cut = {} as Record<SceneId, number>
  // the stair drawn round the figure as it comes; its poché a moment behind its lines
  const stairIn = smooth(span(t, LIB_T.stair[0], LIB_T.stair[1]))
  draw.stair = stairIn * (1 - inTurn(t, TURNS[0].at, PHASE.linesOff))
  cut.stair = smooth(span(t, LIB_T.stair[0] + 0.4, LIB_T.stair[1])) * (1 - inTurn(t, TURNS[0].at, PHASE.cutOff))
  const seated = t >= LIB_T.dissolve[0]
  let from: PoseId = seated ? 'stair' : 'stand'
  let to: PoseId = from
  let k = 0
  TURNS.forEach((turn, i) => {
    const next = TURNS[i + 1]
    draw[turn.to] = inTurn(t, turn.at, PHASE.linesOn) * (next ? 1 - inTurn(t, next.at, PHASE.linesOff) : 1)
    cut[turn.to] = inTurn(t, turn.at, PHASE.cutOn) * (next ? 1 - inTurn(t, next.at, PHASE.cutOff) : 1)
    if (t >= turn.at) {
      from = i === 0 ? 'stair' : TURNS[i - 1].to
      to = turn.to
      k = inTurn(t, turn.at, PHASE.pose)
    }
  })
  // the figure: standing (2), gone under the library (3), seated and on through the drawings (4, 5)
  const standO = smooth(span(t, LIB_T.match[0], LIB_T.match[1])) * (1 - smooth(span(t, LIB_T.through[0], LIB_T.through[1])))
  const seatO = smooth(span(t, LIB_T.dissolve[0], LIB_T.dissolve[1]))
  const figO = seated ? seatO : standO
  // the library: in over the mannequin, out under the seated one
  const library = smooth(span(t, LIB_T.through[0], LIB_T.through[1])) * (1 - smooth(span(t, LIB_T.dissolve[0], LIB_T.dissolve[1])))
  const dolly = ease(span(t, LIB_T.dolly[0], LIB_T.dolly[1]))
  const settle = ease(span(t, LIB_T.settle[0], LIB_T.settle[1]))
  const orbit = ease(span(t, LIB_T.orbit[0], LIB_T.orbit[1]))
  return {
    cam: { zoom: zoom(t), free: 0, floor: PUSH_FLOOR },
    rest: 0,
    library,
    keepNear: t < LIB_T.dissolve[1],
    paper: smooth(span(t, LIB_T.paper[0], LIB_T.paper[1])),
    sheet: 2,
    near: !seated ? 1 : t < LIB_T.dolly[0] ? 1 - settle : dolly,
    focus: !seated ? 'stand' : t < LIB_T.dolly[0] ? 'stair' : 'eye',
    figure: figO > 0.001 ? 1 : 0,
    figO,
    cutout: smooth(span(t, LIB_T.cutout[0], LIB_T.cutout[1])) * (1 - smooth(span(t, LIB_T.match[0], LIB_T.match[1]))),
    drawO: 1 - smooth(span(t, LIB_T.fade[0], LIB_T.fade[1])),
    draw,
    cut,
    pose: { from, to, k },
    orbit: orbit > 0 ? ORBIT * orbit : 0,
    sight: { t: t - LIB_T.sight, o: t >= LIB_T.sight ? 1 : 0 },
    problem: [lineShown(t, LIB_CUES.libraryA, WORDS.libraryA), lineShown(t, LIB_CUES.libraryB, WORDS.libraryB)],
  }
}

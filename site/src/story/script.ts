/** The home page's opening and its story: the chapters in order, and what the stage shows at every point. It opens on
 *  the product's biggest promise and works back to how it is done. The script keeps every chapter below; the page's
 *  story plays only those in `STORY_CHAPTERS` (Read, Populate and Place since 2026-12-07), the rest left out for now.
 *
 *  The opening fills the head of the page on its own stage (Opening.tsx, `openingAt`), looped like a video and
 *  scrolled away like one: the clinic as a flat drawing, straight down on its middle; a brief is typed at the foot of
 *  the screen (already written the first time, as the page loads: `OPENING_LOAD`) and the plan fills with figures
 *  popping up in a wave out from its middle while the camera pulls up to the whole floor. Then two more drawings in
 *  turn, each with its own brief (`DRAWINGS`, `TIMING`): a loft's section
 *  and a riverfront's master plan (opening/). The title follows it, on a band of its own.
 *
 *  0 Open      the story comes up after the title: Central Waiting as a drawing, close and straight down, its figures
 *              placed and marked; then the drawing tilts, the walls rise,
 *  1 Pose      and the figures seen from above are bodies: porcelain, then the skeletons that pose them.
 *  2 Question  big type: what if your entourage could help you make better decisions? The clinic empties to the
 *              nurse example.
 *  3 Perceive  the nurse's view from the front desk, and the patient's routes it takes in.
 *  4 Revise    the wall comes out for a counter: the routes seen again.
 *  5 Animate   a day in the clinic, its people coming and going.
 *  6 Render    photoreal people laid on the plan.
 *  7 Problem   every other drawing gets the same people: grey cut-outs, the survey's number.
 *  8 Read      how: the plan as read, the whole floor tilted as Populate sees it.
 *  9 Populate  and where the figures go: Path Activity's trips and heatmap, Exterior Visibility's, the field they make.
 *  10 Place    the figures v1's Populate placed fall onto the field, large, arms up, the likeliest floor first, and land
 *              in their own poses, each on its spot; the field fades back under them (`PLACE`, rain.ts).
 *
 *  Both are pure: `stateAt(p)` gives the story's state at the scroll position p (chapter index + progress through it),
 *  whichever way the reader scrolls; `openingAt(intro)` the card's at the opening's progress (0..1, played by time). */

export const CHAPTERS = [
  { id: 'open', label: 'Figurant' },
  { id: 'pose', label: 'Pose' },
  { id: 'question', label: 'The question' },
  { id: 'perceive', label: 'Perceive' },
  { id: 'revise', label: 'Revise' },
  { id: 'animate', label: 'Animate' },
  { id: 'render', label: 'Render' },
  { id: 'problem', label: 'The problem' },
  { id: 'read', label: 'Read' },
  { id: 'populate', label: 'Populate' },
  { id: 'place', label: 'Place' },
] as const

export type ChapterId = (typeof CHAPTERS)[number]['id']

/** The chapters the home page's story plays, in the script's order: the one list to change to bring one back or leave
 *  one out. Since 2026-12-07 (the author's board) the story is only how it is done (after How it works since that
 *  evening, after Values until then): Read, Populate, Place. Left out for now, and kept whole (their copy in
 *  Story.tsx, their tracks and shots here, their loops): Figurant (open), Pose, The question (a stand-alone banner since: sections/QuestionBanner.tsx), Perceive, Revise,
 *  Animate, Render, The problem.
 *
 *  Every chapter keeps its place in CHAPTERS, so its tracks, shots, `PLACE` and the copy's `data-at` stay keyed to
 *  the script's own positions; the story maps its scroll onto them (`scriptAt`). To bring a chapter back, add its id
 *  here (tests/story.test.ts holds the list to the script's order). Where that leaves a played chapter after one left
 *  out, it starts on its own first shot (`playedAt`); anything else it would inherit from the chapter left out before
 *  it is the script's state there, worth a look on the page. */
export const STORY_CHAPTERS: readonly ChapterId[] = ['read', 'populate', 'place']

/** The story's chapters as it plays them, with their ids and labels (the ruler's, Story.tsx's). */
export const PLAYED = STORY_CHAPTERS.map((id) => CHAPTERS.find((c) => c.id === id)!)

/** Where a chapter stands in the script (its index in CHAPTERS). */
export const scriptIndex = (id: ChapterId): number => CHAPTERS.findIndex((c) => c.id === id)

/** The script's position for a position P through the played chapters (0 to their count): the chapter P is in, at
 *  the same share through it. Pure. */
export function scriptAt(P: number, played: readonly ChapterId[] = STORY_CHAPTERS): number {
  const n = played.length
  const i = Math.max(0, Math.min(n - 1, Math.floor(P)))
  const f = Math.max(0, Math.min(1, P - i))
  return scriptIndex(played[i]) + f
}

/** The question the story once set in big type, now a banner of its own (sections/QuestionBanner.tsx), and the word
 *  its answer starts on: from there on, its words run through the inks. */
export const QUESTION = 'What if your entourage could help you make better decisions?'
export const QUESTION_INK_FROM = 6

export interface Shot {
  /** plan point looked at (m) */
  x: number
  y: number
  /** m from it */
  dist: number
  /** degrees: round the target (0 from the south) and above the floor */
  az: number
  el: number
  /** share of the screen's width the picture is shifted right, to clear the copy on the left */
  shift: number
  /** share of the screen's height the picture is shifted down */
  lift: number
  /** the opening's (`openShot`) on a screen taller than it is wide, a phone: the floor's width and height, each over
   *  the distance of the shot that shows it whole, so the stage can stand every shot back alike until the whole floor
   *  fills the screen's width (`fillFit`) */
  wide?: number
  tall?: number
}

export interface StoryState {
  cam: Shot
  wallH: number
  rooms: number
  sweep: number
  doors: number
  /** the windows marked on the flat plan (Read) */
  windows: number
  /** v1's Parse results named on the flat plan: a room, a door, a window, the entrance (Read) */
  parse: number
  /** the access graph's spaces (Read): shown, and grown out from the main entrance (0..1 of its depth) */
  graphOn: number
  graph: number
  /** circulation (Populate): Path Activity's trips drawn (0..1), and shown */
  trips: number
  flows: number
  /** v1's two layers, each a heatmap under the lines it is computed from (Populate), before the field combines them */
  pathLayer: number
  viewLayer: number
  field: number
  fieldReveal: number
  /** the generic cut-outs (the problem): dropped in, then gone */
  cut: number
  cutGone: number
  walkers: number
  placed: number
  beds: number
  example: number
  /** everyone but the example's three (the nurse, the patient, the person with them): 0 while the nurse looks */
  others: number
  glow: number
  fov: number
  routes: number
  seen: number
  revise: number
  day: number
  render: number
  tags: number
  poseTags: number
  /** 1 while the figures' bodies fade to show the skeletons they are posed by (the Pose chapter) */
  xray: number
  /** arrivals ordered out from the plan's middle (1) instead of each body's own order (0) */
  radial: number
  /** arrivals pop up, overshooting a little, without rising out of the floor (1), or ease in (0) */
  pop: number
  /** the arrivals marked on the floor, so they read from far above: a dot under each body, a ripple as it lands */
  marks: number
  /** the Place chapter's rain, 0..1: above 0, the reader has reached it and the drop's cascade runs, on its own clock
   *  (rain.ts) */
  rain: number
}

export type Key = [number, number]

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
const span = (k: number, [a, b]: readonly [number, number]) => clamp01((k - a) / (b - a))

/** A value through the scroll: keys of [P, value], eased between, held beyond the ends. */
export function track(keys: Key[]) {
  return (p: number) => {
    if (p <= keys[0][0]) return keys[0][1]
    for (let i = 1; i < keys.length; i++) {
      const [p1, v1] = keys[i]
      if (p <= p1) {
        const [p0, v0] = keys[i - 1]
        const t = p1 > p0 ? (p - p0) / (p1 - p0) : 1
        return v0 + (v1 - v0) * smooth(t)
      }
    }
    return keys[keys.length - 1][1]
  }
}

/** s: how long each of the opening's drawings plays, from the empty drawing to the populated one; the same for all
 *  three, so that with the same hold each is on screen as long as the others (decided 2026-12-02: 15 s each, about
 *  12 s of it from the typing to the populated drawing; until then the clinic played 10.5 s and held 7 s) */
export const INTRO_S = 12.5

/** The clinic's opening, as shares of `intro`: the brief typed, its button pressed, the button let go (the brief sent;
 *  the box stays where it is, at the picture's foot), the figures' wave, the camera's pull up to the whole floor,
 *  which ends just before the hold. */
export const OPEN = {
  type: [0.04, 0.3] as const,
  press: [0.308, 0.36] as const,
  away: [0.36, 0.42] as const,
  wave: [0.368, 0.85] as const,
  pull: [0.336, 0.98] as const,
}

/** The opening loops like a video (Cascadeur's and Snaptrude's heroes): each drawing plays, holds full of people and
 *  fades out as it stands into the next, for as long as it is on screen. Brought back into view while it holds, it
 *  holds only a moment more before it moves on. */
export const LOOP = {
  /** s each drawing holds, populated, before it fades to the next */
  hold: 2.5,
  /** s of that hold left when the opening comes back into view */
  back: 1.6,
  /** s to rewind from the full floor to the typing, when the box is taken back or the reader's brief is sent */
  rewind: 2.4,
}

/** The drawings the opening plays in turn: the clinic's plan (v1's own), a loft's section close, then a riverfront's
 *  master plan, the largest (both drawn for the page: opening/; decided 2026-12-03, until then the riverfront came
 *  second). Each types its own brief, presses, populates, holds and fades into the next. */
export const DRAWINGS = ['clinic', 'house', 'park'] as const
export type DrawingId = (typeof DRAWINGS)[number]

/** One drawing's run: `intro` s from the empty drawing to the populated one, its moments as shares of that (as `OPEN`
 *  is the clinic's), then `hold` s on it and `rewind` s back to its typing. */
export interface Timing {
  intro: number
  open: {
    type: readonly [number, number]
    press: readonly [number, number]
    /** the button let go, the brief sent */
    away: readonly [number, number]
    /** the figures arriving */
    wave: readonly [number, number]
    /** the camera's move */
    pull: readonly [number, number]
  }
  hold: number
  rewind: number
}

export const TIMING: Record<DrawingId, Timing> = {
  clinic: { intro: INTRO_S, open: OPEN, hold: LOOP.hold, rewind: LOOP.rewind },
  // the riverfront: a drone's flight, low and tilted up the road bridge, its people popping up as the camera comes to
  // them, then climbing and turning straight down, and up to the whole riverfront as a plan as the rest arrive, out
  // from where it flew (opening/park.ts `DRONE`, `arrivalOf`; decided 2026-12-04: until then the camera pulled up from
  // the seating steps to the whole of it, held, and came down along the road bridge at the end)
  park: {
    intro: INTRO_S,
    open: { type: [0.04, 0.3], press: [0.308, 0.352], away: [0.352, 0.405], wave: [0.352, 0.985], pull: [0.326, 1] },
    hold: LOOP.hold,
    rewind: 2,
  },
  // the loft: close on where its figures will be, a longer brief, the three figures one after another as porcelain,
  // close on them as they turn into flat cutouts with their skeletons and then, still close, as real people's
  // silhouettes fill them up in poché; only then the pull out to the whole section (opening/house.ts, its LOOKS;
  // decided 2026-12-03, the typing 0.4 s shorter to make room: until then the pull came before the fill, and the fill
  // was seen only from afar; 2026-12-02: until then it opened whole and pushed in)
  house: {
    intro: INTRO_S,
    open: { type: [0.04, 0.45], press: [0.46, 0.5], away: [0.5, 0.55], wave: [0.51, 0.61], pull: [0.86, 1] },
    hold: LOOP.hold,
    rewind: 2,
  },
}

/** s: going from one drawing to the next, it fades to the paper where it ends, as it is (never rewound; decided
 *  2026-12-02), and the next fades in */
export const FADE_S = 0.5
/** s each drawing is shown, populated and still, when the reader asks for less motion */
export const STILL_S = 8

export interface Opening {
  /** the drawing on screen: its index in DRAWINGS */
  drawing: number
  /** its progress, 0..1 */
  intro: number
  /** 'out': fading to the paper after its hold, as it stands, before the next drawing; 'rewind': back to its own
   *  typing, only when the box is taken back or the reader's brief is sent */
  phase: 'play' | 'hold' | 'out' | 'rewind'
  /** s held on it so far (in 'out', s faded so far) */
  held: number
  /** fading out after its hold, to go on to the next drawing */
  leave: boolean
  /** s since this drawing came on */
  since: number
  /** its brief stands written in the box from the start, not typed: the first play after the page loads */
  typed?: boolean
}

/** The opening at the start of a drawing's typing, the box empty (as every drawing comes on). */
export const OPENING_START: Opening = { drawing: 0, intro: 0, phase: 'play', held: 0, leave: false, since: FADE_S }

/** s from the page's first frame of the opening, its brief already written, to the button pressed: a beat to see it
 *  is a brief, as the drawing fades in (the canvas's 0.5 s, story.css) */
export const LOAD_BEAT = 0.6

/** The opening as the page loads: the clinic's brief already written in the box, so no one waits on its typing, a
 *  beat before it is sent (`LOAD_BEAT`); everything after plays as it always does. Only this first play skips the
 *  typing: the next drawings, and the clinic when the loop comes round, type theirs (decided 2026-12-04; until then
 *  the page opened on the empty box and typed the clinic's brief, 3.75 s before the button). */
export const OPENING_LOAD: Opening = { ...OPENING_START, intro: OPEN.press[0] - LOAD_BEAT / INTRO_S, typed: true }

/** The share of the drawing's brief shown in the box: all of it when it stands written (`typed`), else as far as its
 *  typing has come. Pure. */
export function typedShare(o: Pick<Opening, 'drawing' | 'intro' | 'typed'>): number {
  return o.typed ? 1 : span(o.intro, timingOf(o).open.type)
}

/** s the brief's box fades in over as the opening first shows, with the drawing's canvas (story.css) */
export const BOX_IN_S = 0.5

/** The brief's box's opacity `age` s after the opening's first frame: it fades in once, with the drawing, and never
 *  moves; at once with less motion, as the canvas does (base.css). Until 2026-12-04 it faded in over the start of the
 *  clinic's typing, which the first play now skips. Pure. */
export function boxShown(age: number, still = false): number {
  return still ? 1 : smooth(age / BOX_IN_S)
}

/** Reduced motion: the first drawing, populated and still. */
export const OPENING_STILL: Opening = { drawing: 0, intro: 1, phase: 'hold', held: 0, leave: false, since: FADE_S }

export const timingOf = (o: Pick<Opening, 'drawing'>): Timing => TIMING[DRAWINGS[o.drawing]]

/** The opening `dt` seconds on. Pure. */
export function nextOpening(o: Opening, dt: number): Opening {
  const T = timingOf(o)
  const since = o.since + dt
  if (o.phase === 'play') {
    const intro = Math.min(1, o.intro + dt / T.intro)
    return intro >= 1 ? { ...o, intro: 1, phase: 'hold', held: 0, since } : { ...o, intro, since }
  }
  if (o.phase === 'hold') {
    const held = o.held + dt
    return held >= T.hold ? { ...o, intro: 1, phase: 'out', held: 0, leave: true, since } : { ...o, held, since }
  }
  if (o.phase === 'out') {
    // faded out where it ended, the next drawing comes on at its typing
    const held = o.held + dt
    if (held < FADE_S) return { ...o, held, since }
    const drawing = (o.drawing + 1) % DRAWINGS.length
    return { drawing, intro: TIMING[DRAWINGS[drawing]].open.type[0], phase: 'play', held: 0, leave: false, since: 0 }
  }
  // rewinding (the box taken back): back at the start of the typing, this drawing plays again, typing its brief
  const start = T.open.type[0]
  const intro = o.intro - (dt / T.rewind) * (1 - start)
  if (intro > start) return { ...o, intro, since, typed: false }
  return { ...o, intro: start, phase: 'play', held: 0, leave: false, since, typed: false }
}

/** Reduced motion `dt` seconds on: each drawing populated and still for `STILL_S`, then the next. Pure. */
export function nextStill(o: Opening, dt: number): Opening {
  const held = o.held + dt
  const since = o.since + dt
  if (held < STILL_S) return { ...o, intro: 1, phase: 'hold', held, since }
  return { ...OPENING_STILL, drawing: (o.drawing + 1) % DRAWINGS.length, since: 0 }
}

/** 0 the paper .. 1 the drawing: the drawing fades in as it comes on, and out where it ended, after its hold (or,
 *  still, over the end of its time on screen). */
export function openingShown(o: Opening, still = false): number {
  const fadeIn = clamp01(o.since / FADE_S)
  let left = Infinity
  if (still) left = STILL_S - o.held
  else if (o.phase === 'out') left = FADE_S - o.held
  return Math.min(fadeIn, clamp01(left / FADE_S))
}

/** The reader starts writing while a drawing fades out: it stays, fading back in, and holds a moment more. */
export function stayOn(o: Opening): Opening {
  if (o.phase !== 'out') return o
  return { ...o, phase: 'hold', held: Math.max(0, timingOf(o).hold - LOOP.back), leave: false, since: FADE_S * openingShown(o) }
}

/** The opening brought back into view: holding, only a moment of its hold is left. */
export function backInView(o: Opening): Opening {
  return o.phase === 'hold' ? { ...o, held: Math.max(o.held, timingOf(o).hold - LOOP.back) } : o
}

/** The opening `dt` seconds on toward a brief the reader has just sent: back, at the rewind's pace, to the plain
 *  drawing with the brief written and not yet sent (the end of its typing, before the camera moves), from where
 *  `nextOpening` plays it as its own: the button pressed, the figures arriving. The drawing on screen plays it, with
 *  its own figures. Pure. */
export function toBrief(o: Opening, dt: number): Opening {
  const T = timingOf(o)
  const at = T.open.type[1]
  // a rewind that was fading out to the next drawing stays on this one, fading back in from where it was
  const since = (o.leave ? FADE_S * openingShown(o) : o.since) + dt
  const shown = { ...o, leave: false, since, typed: false }
  const intro = o.intro - (dt / T.rewind) * (1 - T.open.type[0])
  return intro <= at ? { ...shown, intro: at, phase: 'play', held: 0 } : { ...shown, intro, phase: 'rewind', held: 0 }
}

// camera shots in the clinic's plan metres (x -53..0.5, y -9..56; the main entrance on the east at (0.3, 31.7)),
// held through the middle of each chapter and moved between them
const S = {
  // the opening: straight down on the central hall (Waiting / Activity Area, its walls at y 28.0..28.7 and 34.8..35.4)
  // at the drawing's middle across, close enough to read it, both its walls in the shot; then the whole floor, in the
  // middle of the screen (the plan's bounds without the yard, data.ts OUTSIDE: x -52.3..0.4, y -0.4..56.5). The pull
  // is a zoom about one point that holds still on the screen (`openShot`), in the hall, never sliding across. Decided
  // 2026-12-04: the camera starts on the hall in the middle of the drawing (that morning on the floor's middle, y 28.07,
  // the hall's south wall, so only that wall showed). Before, on 2026-12-03, in turn: the close shot was on Central
  // Waiting (x -10.5) and the floor slid across to the middle as the pull zoomed out; then on the hall (x -25.95,
  // y 31.6); then on Central Waiting again (x -11, y 31.5), which started the pull at the east wall.
  openNear: { x: -25.95, y: 31.7, dist: 34, az: 0, el: 90, shift: 0, lift: 0 },
  openFar: { x: -25.95, y: 28.07, dist: 212, az: 0, el: 90, shift: 0, lift: 0 },
  // the story's first shot, after the title: Central Waiting again, straight down, now full of people
  flat: { x: -10.5, y: 31.6, dist: 40, az: 0, el: 90, shift: 0, lift: 0 },
  // the drawing tipped up, close over Central Waiting: its walls risen, the marks on the floor are people standing;
  // then drifting round the same bodies while their skeletons come through
  tilt: { x: -10, y: 31.2, dist: 30, az: -26, el: 34, shift: 0.19, lift: 0 },
  tiltOn: { x: -11.5, y: 31, dist: 33, az: -14, el: 40, shift: 0.19, lift: 0 },
  // the interaction station's counter, an exam room beside it and the south corridor; then north over the activity
  // area to the benches of Waiting & Activity
  poseA: { x: -29, y: 21.5, dist: 25, az: -18, el: 50, shift: 0.19, lift: 0 },
  poseB: { x: -31, y: 35.5, dist: 25, az: -22, el: 52, shift: 0.19, lift: 0 },
  // the question: drifting toward the front desk behind the big type
  question: { x: -10, y: 31, dist: 70, az: -12, el: 58, shift: 0.05, lift: 0 },
  // the front desk, Central Waiting and the patient's three routes (to the pharmacy, blood draw, the activity area)
  perceive: { x: -9.5, y: 31, dist: 54, az: -6, el: 62, shift: 0.19, lift: 0 },
  revise: { x: -9, y: 30.5, dist: 52, az: 6, el: 60, shift: 0.19, lift: 0 },
  animate: { x: -20, y: 31, dist: 62, az: -36, el: 40, shift: 0.18, lift: 0 },
  render: { x: -6, y: 31.2, dist: 22, az: 0, el: 89, shift: 0.19, lift: 0 },
  problem: { x: -10.5, y: 32, dist: 44, az: -12, el: 30, shift: 0.18, lift: 0.02 },
  // the whole floor tilted, its walls standing: from the problem straight to it, held still through Read and Populate
  // to the story's end while the plan is read and the layers and the figures arrive. (Until 2026-12-02 Read was seen
  // straight down, north up, the walls laid flat: x -26.3, y 24.5, dist 222.)
  populate: { x: -26.3, y: 25.5, dist: 205, az: -20, el: 48, shift: 0.19, lift: 0 },
} satisfies Record<string, Shot>

/** The two ends of the Pose chapter's glide: its tags name the counter and the exam table nearest the first, the
 *  bench nearest the second. */
export const POSE_A = { x: S.poseA.x, y: S.poseA.y }
export const POSE_B = { x: S.poseB.x, y: S.poseB.y }

/** The opening's first shot on a wide screen (1880 x 822 px above the brief's box; the stage's camera sees 20 degrees
 *  top to bottom, stage.ts), plan m: the point it looks at, and how far it reaches to either side (w) and up and down
 *  (h). The opening's cast is balanced across it (cast.ts `openingCast`). */
const FIRST_HALF = Math.tan((10 * Math.PI) / 180) * S.openNear.dist
export const OPEN_FIRST = { x: S.openNear.x, y: S.openNear.y, w: FIRST_HALF * (1880 / 822), h: FIRST_HALF }

/** Where the opening's figures' wave starts from (stage.ts): the middle of the close shot, on the central hall at the
 *  drawing's middle across, so they pop up there first and out from it as the camera pulls up (decided 2026-12-04;
 *  on 2026-12-03 it was the front desk, 13 m east, where the nurse stands, and for a while that day the floor's
 *  middle). */
export const OPEN_FROM = { x: -25.95, y: 31.7 }

/** the clinic's floor as drawn (data.ts OUTSIDE: x -52.3..0.4, y -0.4..56.5), m: its width and height */
const FLOOR = { w: 52.7, h: 56.9 }
/** On a phone the opening's whole floor fills this share of the screen's width, the rest its margins (decided
 *  2026-12-03: until then a phone fitted it as a wide screen steps back, and it took 56% of the width) */
export const FLOOR_FILL = 0.9

/** The opening's camera on a screen taller than it is wide (a phone): the share of its shots' distances it stands at,
 *  as far as shows the whole floor across FLOOR_FILL of the screen's width and its height inside `clear` of the
 *  screen's usable height (clear of the header), whichever stands further back; null for any other shot or screen.
 *  `aspect` is the screen's width over its usable height (above the brief's box), `k` the camera's 2 tan(fov / 2).
 *  Every shot of the opening takes the same share, so the pull stays one zoom. Pure. */
export function fillFit(c: Pick<Shot, 'wide' | 'tall'>, aspect: number, clear: number, k: number): number | null {
  if (!c.wide || aspect >= 1) return null
  return Math.max(c.wide / (k * aspect), (c.tall ?? 0) / (k * Math.max(0.2, clear)))
}

const SHOTS: [number, Shot][] = [
  [0, S.flat],
  [0.55, S.flat],
  [1.08, S.tilt],
  [1.36, S.tiltOn],
  [1.56, S.poseA],
  [1.62, S.poseA],
  [1.88, S.poseB],
  [2.2, S.question],
  [2.7, S.question],
  [3.2, S.perceive],
  [3.9, S.perceive],
  [4.3, S.revise],
  [4.85, S.revise],
  [5.25, S.animate],
  [5.9, S.animate],
  [6.3, S.render],
  [6.8, S.render],
  [7.2, S.problem],
  [7.75, S.problem],
  [8.15, S.populate],
]

/** The Place chapter (10), on Populate's shot, the camera still. The drop starts as the reader reaches it (`rain` above
 *  0) and plays on its own clock, every figure landed about 2.7 s on, however the reader scrolls (rain.ts `CASCADE`;
 *  decided 2026-12-04: until then the scroll let each figure go at its own share of `rain`, over the chapter's first
 *  0.45, so a flick dropped them all at once, a wheel in bursts, and a pause left the rest in the sky; until 2026-12-03
 *  that ran to 10.5 and the last were still landing as the stage went up at 10.62). The field fades back to a trace
 *  under them as the reader goes on into the chapter. Until 2026-12-03 the story ended on
 *  Populate's figures easing in where they stand (P 9.5 to 9.9) with the furniture's own occupants and the nurse
 *  example; now only Populate's own come back, and only in the rain. */
export const PLACE = {
  rain: [10, 10.45] as const,
  fade: [10.25, 10.55] as const,
  /** the field's strength left under the figures */
  trace: 0.45,
}

const shotKeys = (k: Exclude<keyof Shot, 'wide' | 'tall'>) => track(SHOTS.map(([p, s]) => [p, s[k]]))
const cam = {
  x: shotKeys('x'),
  y: shotKeys('y'),
  dist: shotKeys('dist'),
  az: shotKeys('az'),
  el: shotKeys('el'),
  shift: shotKeys('shift'),
  lift: shotKeys('lift'),
}

/** the rooms' kinds, faint, outside Read: the floors are steps of grey (kinds.ts), as faint as the pale tints they
 *  replaced were at 0.45 (decided 2026-12-03 with them, so only Read changes) */
const ROOMS_FAINT = 0.12

const T = {
  // the opening's drawing is flat and plain; the tilt raises its walls and tints its rooms; they stand from there on
  wallH: track([
    [0.6, 0.004],
    [1.05, 1.35],
  ]),
  rooms: track([
    [0.7, 0],
    [1.05, ROOMS_FAINT],
    [1.95, ROOMS_FAINT],
    [2.15, 0],
    [4.95, 0],
    [5.1, ROOMS_FAINT],
    [6.9, ROOMS_FAINT],
    [7.05, 0],
    [8.12, 0],
    [8.2, 1],
    [9.1, 1],
    [9.3, ROOMS_FAINT],
  ]),
  // Read: the rooms take their kinds' colours, and each its dot, a door at a time out from the main entrance; its
  // windows and doors are marked and v1's Parse results named (a room, a door, a window, the entrance)
  sweep: track([
    [7.9, 1],
    [7.95, 0],
    [8.24, 0],
    [8.58, 1],
  ]),
  // door swings: a drawing's, in the opening; fainter once the walls stand; stronger while the plan is read
  doors: track([
    [0, 0.5],
    [0.7, 0.5],
    [1.0, 0.35],
    [8.05, 0.35],
    [8.3, 0.6],
    [8.9, 0.6],
    [9.15, 0.35],
  ]),
  windows: track([
    [8.1, 0],
    [8.25, 1],
    [8.5, 1],
    [8.65, 0],
  ]),
  parse: track([
    [8.16, 0],
    [8.24, 1],
    [8.5, 1],
    [8.58, 0],
  ]),
  graphOn: track([
    [8.18, 0],
    [8.26, 1],
    [8.88, 1],
    [9.04, 0],
  ]),
  graph: track([
    [8.24, 0],
    [8.58, 1],
  ]),
  // Populate: Path Activity's trips walked one by one leave its heatmap where they gather; Exterior Visibility's
  // heatmap follows, brightest by the windows; the two make the field, its likeliest floor first; the figures come in
  // the next chapter, Place
  flows: track([
    [9.02, 0],
    [9.08, 1],
    [9.5, 1],
    [9.66, 0],
  ]),
  trips: track([
    [9.05, 0],
    [9.36, 1],
  ]),
  pathLayer: track([
    [9.12, 0],
    [9.36, 1],
    [9.44, 1],
    [9.56, 0],
  ]),
  viewLayer: track([
    [9.22, 0],
    [9.4, 1],
    [9.44, 1],
    [9.56, 0],
  ]),
  // the field, held under the rain while the first figures fall on its strongest floor, then a trace under them
  field: track([
    [9.44, 0],
    [9.56, 1],
    [PLACE.fade[0], 1],
    [PLACE.fade[1], PLACE.trace],
  ]),
  fieldReveal: track([
    [9.44, 0],
    [9.7, 1],
  ]),
  // the problem's cut-outs: dropped in grey, then gone as the plan is read
  cut: track([
    [7.0, 0],
    [7.35, 1],
  ]),
  cutGone: track([
    [7.75, 0],
    [8.0, 1],
  ]),
  // everyone, from the opening on, until the problem clears the floor; Populate's own come back in Place's rain
  // (`rain`), the furniture's occupants and the example not at all (until 2026-12-03 all eased back in at P 9.5-9.9)
  placed: track([
    [6.9, 1],
    [7.0, 0],
  ]),
  beds: track([
    [6.9, 1],
    [7.0, 0],
  ]),
  example: track([
    [6.9, 1],
    [7.0, 0],
  ]),
  walkers: track([
    [1.95, 1],
    [2.2, 0],
    [4.95, 0],
    [5.05, 1],
    [6.1, 1],
    [6.25, 0],
  ]),
  // the question clears the clinic for the nurse example; the day brings everyone back
  others: track([
    [2.1, 1],
    [2.4, 0],
    [4.9, 0],
    [5.05, 1],
  ]),
  // porcelain first, then the skeletons under it, over the bodies the tilt showed
  xray: track([
    [1.18, 0],
    [1.32, 1],
    [1.85, 1],
    [1.97, 0],
  ]),
  poseTags: track([
    [1.52, 0],
    [1.62, 1],
    [1.88, 1],
    [1.98, 0],
  ]),
  glow: track([
    [3.15, 0],
    [3.3, 1],
    [4.95, 1],
    [5.1, 0],
  ]),
  fov: track([
    [3.25, 0],
    [3.6, 1],
    [4.95, 1],
    [5.08, 0],
  ]),
  routes: track([
    [3.45, 0],
    [3.75, 1],
    [4.95, 1],
    [5.08, 0],
  ]),
  seen: track([
    [3.7, 0],
    [3.85, 1],
  ]),
  // the wall comes out, and is put back unseen between the renders and the problem
  revise: track([
    [4.15, 0],
    [4.55, 1],
    [6.85, 1],
    [7.0, 0],
  ]),
  tags: track([
    [3.3, 0],
    [3.45, 1],
    [4.9, 1],
    [5.0, 0],
  ]),
  day: track([
    [5.1, 0],
    [5.95, 1],
  ]),
  render: track([
    [6.25, 0],
    [6.55, 1],
    [6.85, 1],
    [7.0, 0],
  ]),
  // the arrivals' marks: while the drawing is seen straight down; gone as it tilts and the bodies stand
  marks: track([
    [0.6, 1],
    [0.92, 0],
  ]),
}

/** The opening's camera: straight down on the central hall in the middle of the drawing, pulled up to the whole floor
 *  as the figures arrive. The distance is eased in its ratio, so the pull feels even from near to far, and the point
 *  looked at moves as the distance does (as the park's: opening/park.ts `mixShot`), so the pull is a zoom about one
 *  point of the floor that holds still on the screen, never sliding across: in the hall, on the drawing's middle
 *  across, a little north of the close shot's middle (decided 2026-12-04; on 2026-12-03 it was east of Central Waiting,
 *  x -8.1, and before that the point looked at moved with the pull's progress while the distance moved in its ratio,
 *  so the point that held still slid across the floor). On a phone every distance is stood back alike to fill its
 *  width (`wide`, `tall`: `fillFit`). */
function openShot(intro: number): Shot {
  const k = smooth(span(intro, OPEN.pull))
  const near = S.openNear
  const far = S.openFar
  const dist = near.dist * Math.pow(far.dist / near.dist, k)
  const c = far.dist === near.dist ? k : (dist - near.dist) / (far.dist - near.dist)
  return {
    x: near.x + (far.x - near.x) * c,
    y: near.y + (far.y - near.y) * c,
    dist,
    az: 0,
    el: 90,
    shift: 0,
    lift: 0,
    wide: FLOOR.w / FLOOR_FILL / far.dist,
    tall: FLOOR.h / far.dist,
  }
}

/** The opening's state: the story's first moment (the plain drawing, walls flat, no tints), seen by the opening's
 *  camera, its figures arriving in a wave out from the front desk (`OPEN_FROM`), popping up. */
export function openingAt(intro: number): StoryState {
  const s = stateAt(0)
  const wave = span(intro, OPEN.wave)
  return {
    ...s,
    cam: openShot(intro),
    walkers: s.walkers * wave,
    placed: s.placed * wave,
    beds: s.beds * wave,
    example: s.example * wave,
    radial: 1,
    pop: intro < 1 ? 1 : 0,
  }
}

export function stateAt(p: number): StoryState {
  return {
    cam: camAt(p),
    wallH: T.wallH(p),
    rooms: T.rooms(p),
    sweep: T.sweep(p),
    doors: T.doors(p),
    windows: T.windows(p),
    parse: T.parse(p),
    graphOn: T.graphOn(p),
    graph: T.graph(p),
    trips: T.trips(p),
    flows: T.flows(p),
    pathLayer: T.pathLayer(p),
    viewLayer: T.viewLayer(p),
    field: T.field(p),
    fieldReveal: T.fieldReveal(p),
    cut: T.cut(p),
    cutGone: T.cutGone(p),
    walkers: T.walkers(p),
    placed: T.placed(p),
    beds: T.beds(p),
    example: T.example(p),
    others: T.others(p),
    glow: T.glow(p),
    fov: T.fov(p),
    routes: T.routes(p),
    seen: T.seen(p),
    revise: T.revise(p),
    day: p >= 5.05 && p < 6.15 ? T.day(p) : -1,
    render: T.render(p),
    tags: T.tags(p),
    poseTags: T.poseTags(p),
    xray: T.xray(p),
    // arrivals ease in, each in its own order (the opening's pop up in a wave)
    radial: 0,
    pop: 0,
    marks: T.marks(p),
    // even through the chapter's start: above 0, the drop's cascade runs on its own clock (rain.ts `stepCascade`)
    rain: clamp01((p - PLACE.rain[0]) / (PLACE.rain[1] - PLACE.rain[0])),
  }
}

/** The story's state at P through the chapters it plays (`STORY_CHAPTERS`): the script's at the same point
 *  (`scriptAt`). A chapter the script reaches from one the story leaves out (the first played, Read, as the page
 *  stands) starts on its own first shot, the first of SHOTS at or after its start, and holds it until the script's
 *  camera gets there: it never comes in half way through a move from a chapter the reader has not seen (Read would
 *  swing in from the problem's close-up). Everything else is the script's at that point: as the page stands, Read
 *  opens on the whole floor tilted, the walls standing, no one on it (the problem cleared it), no overlay. Pure. */
export function playedAt(P: number, played: readonly ChapterId[] = STORY_CHAPTERS): StoryState {
  const p = scriptAt(P, played)
  const s = stateAt(p)
  const i = Math.max(0, Math.min(played.length - 1, Math.floor(P)))
  const c = scriptIndex(played[i])
  const afterCut = i === 0 ? c > 0 : scriptIndex(played[i - 1]) !== c - 1
  if (!afterCut) return s
  const settle = SHOTS.find(([k]) => k >= c)?.[0]
  if (settle === undefined || p >= settle) return s
  return { ...s, cam: camAt(settle) }
}

/** The script's camera at p. */
function camAt(p: number): Shot {
  return { x: cam.x(p), y: cam.y(p), dist: cam.dist(p), az: cam.az(p), el: cam.el(p), shift: cam.shift(p), lift: cam.lift(p) }
}

/** The hour shown for a day position (0..1): 06:00 to midnight. */
export const hourOf = (day: number) => 6 + day * 18

export const DAY_MOMENTS = [
  { at: 7, label: 'Staff arrive' },
  { at: 9, label: 'Morning clinic' },
  { at: 12.3, label: 'Lunch' },
  { at: 14, label: 'Afternoon clinic' },
  { at: 17.5, label: 'Closing' },
  { at: 20.5, label: 'After hours' },
]

/** The home page's story: its chapters in order, and what the stage shows at every point of the scroll. `stateAt`
 *  is pure: the scroll position P (chapter index + progress through it) gives one state, whichever way the reader
 *  scrolls. */

export const CHAPTERS = [
  { id: 'hero', label: 'Figurant' },
  { id: 'problem', label: 'The problem' },
  { id: 'turn', label: 'The turn' },
  { id: 'read', label: 'Read' },
  { id: 'populate', label: 'Populate' },
  { id: 'pose', label: 'Pose' },
  { id: 'perceive', label: 'Perceive' },
  { id: 'revise', label: 'Revise' },
  { id: 'animate', label: 'Animate' },
  { id: 'render', label: 'Render' },
] as const

export type ChapterId = (typeof CHAPTERS)[number]['id']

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
  labels: number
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
  cut: number
  inflate: number
  cutGone: number
  walkers: number
  placed: number
  pose: number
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
  /** 1 while the copy sits at the top of a narrow screen (the hero), 0 when it sits at the bottom */
  top: number
  /** arrivals ordered out from the plan's middle (1) instead of each body's own order (0) */
  radial: number
  /** arrivals pop up, overshooting a little, without rising out of the floor (1), or ease in (0) */
  pop: number
  /** the arrivals marked on the floor, so they read from far above: a dot under each body, a ripple as it lands */
  marks: number
}

export type Key = [number, number]

const smooth = (t: number) => t * t * (3 - 2 * t)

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

// camera shots in the clinic's plan metres (x -53..0.5, y -9..56; the main entrance on the east at (0.3, 31.7)),
// held through the middle of each chapter and moved between them
const S = {
  // Central Waiting from the south-west: its benches, the front desk's wall, the way in
  hero: { x: -9.5, y: 31.4, dist: 24, az: -26, el: 32, shift: 0.24, lift: 0.05 },
  problem: { x: -10.5, y: 32, dist: 44, az: -12, el: 30, shift: 0.18, lift: 0.02 },
  turn: { x: -10.5, y: 32, dist: 40, az: 14, el: 34, shift: 0.17, lift: 0.04 },
  // the whole floor as a drawing: straight down, north up
  read: { x: -26.3, y: 24.5, dist: 222, az: 0, el: 90, shift: 0.19, lift: 0 },
  populate: { x: -26.3, y: 25.5, dist: 205, az: -20, el: 48, shift: 0.19, lift: 0 },
  populateClose: { x: -22, y: 31, dist: 74, az: -26, el: 42, shift: 0.19, lift: 0 },
  // the interaction station's counter, an exam room beside it and the south corridor; then north over the activity
  // area to the benches of Waiting & Activity
  poseA: { x: -29, y: 21.5, dist: 25, az: -18, el: 50, shift: 0.19, lift: 0 },
  poseB: { x: -31, y: 35.5, dist: 25, az: -22, el: 52, shift: 0.19, lift: 0 },
  // the front desk, Central Waiting and the patient's three routes (to the pharmacy, blood draw, the activity area)
  perceive: { x: -9.5, y: 31, dist: 54, az: -6, el: 62, shift: 0.19, lift: 0 },
  revise: { x: -9, y: 30.5, dist: 52, az: 6, el: 60, shift: 0.19, lift: 0 },
  animate: { x: -20, y: 31, dist: 62, az: -36, el: 40, shift: 0.18, lift: 0 },
  render: { x: -6, y: 31.2, dist: 22, az: 0, el: 89, shift: 0.19, lift: 0 },
} satisfies Record<string, Shot>

/** The shots, for the other order of the story (scriptNext.ts) */
export const SHOT = S

/** The two ends of the Pose chapter's glide: its tags name the counter and the exam table nearest the first, the
 *  bench nearest the second. */
export const POSE_A = { x: S.poseA.x, y: S.poseA.y }
export const POSE_B = { x: S.poseB.x, y: S.poseB.y }

const SHOTS: [number, Shot][] = [
  [0, S.hero],
  [0.55, S.hero],
  [1.2, S.problem],
  [1.75, S.problem],
  [2.25, S.turn],
  [2.75, S.turn],
  [3.15, S.read],
  [3.9, S.read],
  [4.2, S.populate],
  [4.6, S.populate],
  [5.0, S.populateClose],
  [5.3, S.poseA],
  [5.42, S.poseA],
  [5.82, S.poseB],
  [6.25, S.perceive],
  [6.9, S.perceive],
  [7.3, S.revise],
  [7.85, S.revise],
  [8.25, S.animate],
  [8.9, S.animate],
  [9.3, S.render],
  [10, S.render],
]

const shotKeys = (k: keyof Shot) => track(SHOTS.map(([p, s]) => [p, s[k]] as Key))
const cam = {
  x: shotKeys('x'),
  y: shotKeys('y'),
  dist: shotKeys('dist'),
  az: shotKeys('az'),
  el: shotKeys('el'),
  shift: shotKeys('shift'),
  lift: shotKeys('lift'),
}

const T = {
  // Read: the walls sink into a flat drawing, seen straight down; its windows and doors are marked and v1's Parse
  // results named (a room, a door, a window, the entrance); its rooms take their kinds' colours, and each its dot, a
  // door at a time out from the main entrance; then the walls rise again
  wallH: track([
    [2.85, 1.35],
    [3.05, 0.004],
    [3.98, 0.004],
    [4.25, 1.35],
  ]),
  rooms: track([
    [3.12, 0],
    [3.2, 1],
    [4.1, 1],
    [4.3, 0.45],
    [5.9, 0.45],
    [6.05, 0],
    [8.0, 0],
    [8.15, 0.45],
  ]),
  sweep: track([
    [3.24, 0],
    [3.58, 1],
  ]),
  doors: track([
    [3.05, 0],
    [3.3, 0.6],
    [3.9, 0.6],
    [4.15, 0.35],
  ]),
  windows: track([
    [3.1, 0],
    [3.25, 1],
    [3.5, 1],
    [3.65, 0],
  ]),
  parse: track([
    [3.16, 0],
    [3.24, 1],
    [3.5, 1],
    [3.58, 0],
  ]),
  labels: track([
    [3.58, 0],
    [3.68, 1],
    [3.9, 1],
    [4.02, 0],
  ]),
  graphOn: track([
    [3.18, 0],
    [3.26, 1],
    [3.88, 1],
    [4.04, 0],
  ]),
  graph: track([
    [3.24, 0],
    [3.58, 1],
  ]),
  // Populate: Path Activity's trips walked one by one leave its heatmap where they gather; Exterior Visibility's
  // heatmap follows, brightest by the windows; the two make the field, its likeliest floor first; then the figures
  // arrive
  flows: track([
    [4.02, 0],
    [4.08, 1],
    [4.55, 1],
    [4.72, 0],
  ]),
  trips: track([
    [4.05, 0],
    [4.4, 1],
  ]),
  pathLayer: track([
    [4.14, 0],
    [4.4, 1],
    [4.5, 1],
    [4.62, 0],
  ]),
  viewLayer: track([
    [4.26, 0],
    [4.44, 1],
    [4.5, 1],
    [4.62, 0],
  ]),
  field: track([
    [4.5, 0],
    [4.62, 1],
    [5.0, 1],
    [5.25, 0],
  ]),
  fieldReveal: track([
    [4.5, 0],
    [4.78, 1],
  ]),
  cut: track([
    [0.95, 0],
    [1.3, 1],
  ]),
  inflate: track([
    [2.1, 0],
    [2.5, 1],
  ]),
  cutGone: track([
    [2.75, 0],
    [3.0, 1],
  ]),
  walkers: track([
    [0, 1],
    [0.7, 1],
    [0.95, 0],
    [5.2, 0],
    [5.45, 1],
    [5.95, 1],
    [6.1, 0],
    [8.0, 0],
    [8.1, 1],
    [9.1, 1],
    [9.25, 0],
  ]),
  // the hero shows the finished clinic; the problem clears it, and the story builds it again
  placed: track([
    [0, 1],
    [0.72, 1],
    [0.98, 0],
    [4.6, 0],
    [5.0, 1],
  ]),
  pose: track([
    [0, 1],
    [0.98, 1],
    [1.0, 0],
    [5.0, 0],
    [5.5, 1],
  ]),
  beds: track([
    [0, 1],
    [0.72, 1],
    [0.95, 0],
    [5.05, 0],
    [5.4, 1],
  ]),
  example: track([
    [0, 1],
    [0.72, 1],
    [0.95, 0],
    [5.0, 0],
    [5.3, 1],
  ]),
  // while the nurse looks (Perceive, Revise), the clinic empties to the example's three; everyone is back for the day
  others: track([
    [5.95, 1],
    [6.15, 0],
    [7.95, 0],
    [8.1, 1],
  ]),
  glow: track([
    [6.15, 0],
    [6.3, 1],
    [7.95, 1],
    [8.1, 0],
  ]),
  fov: track([
    [6.25, 0],
    [6.6, 1],
    [7.95, 1],
    [8.08, 0],
  ]),
  routes: track([
    [6.45, 0],
    [6.75, 1],
    [7.95, 1],
    [8.08, 0],
  ]),
  seen: track([
    [6.7, 0],
    [6.85, 1],
  ]),
  revise: track([
    [7.15, 0],
    [7.55, 1],
  ]),
  tags: track([
    [6.3, 0],
    [6.45, 1],
    [7.9, 1],
    [8.0, 0],
  ]),
  top: track([
    [0.55, 1],
    [1.0, 0],
  ]),
  poseTags: track([
    [5.3, 0],
    [5.48, 1],
    [5.85, 1],
    [6.0, 0],
  ]),
  // while the figures take their poses, their bodies fade and the skeletons that pose them show through
  xray: track([
    [5.05, 0],
    [5.25, 1],
    [5.75, 1],
    [5.95, 0],
  ]),
  day: track([
    [8.1, 0],
    [8.95, 1],
  ]),
  render: track([
    [9.25, 0],
    [9.55, 1],
  ]),
}

export function stateAt(p: number): StoryState {
  return {
    cam: { x: cam.x(p), y: cam.y(p), dist: cam.dist(p), az: cam.az(p), el: cam.el(p), shift: cam.shift(p), lift: cam.lift(p) },
    wallH: T.wallH(p),
    rooms: T.rooms(p),
    sweep: T.sweep(p),
    doors: T.doors(p),
    windows: T.windows(p),
    parse: T.parse(p),
    labels: T.labels(p),
    graphOn: T.graphOn(p),
    graph: T.graph(p),
    trips: T.trips(p),
    flows: T.flows(p),
    pathLayer: T.pathLayer(p),
    viewLayer: T.viewLayer(p),
    field: T.field(p),
    fieldReveal: T.fieldReveal(p),
    cut: T.cut(p),
    inflate: T.inflate(p),
    cutGone: T.cutGone(p),
    walkers: T.walkers(p),
    placed: T.placed(p),
    pose: T.pose(p),
    beds: T.beds(p),
    example: T.example(p),
    others: T.others(p),
    glow: T.glow(p),
    fov: T.fov(p),
    routes: T.routes(p),
    seen: T.seen(p),
    revise: T.revise(p),
    day: p >= 8.05 && p < 9.15 ? T.day(p) : -1,
    render: T.render(p),
    tags: T.tags(p),
    poseTags: T.poseTags(p),
    xray: T.xray(p),
    top: T.top(p),
    radial: 0,
    pop: 0,
    marks: 0,
  }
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

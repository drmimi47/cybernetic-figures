/** The home page's story in another order, to try out (/next): it opens on the product's biggest promise and works
 *  back to how it is done.
 *
 *  0 Open      plays by itself on arrival: the clinic as a flat drawing, straight down; a brief is typed in the middle
 *              of the screen and the plan fills with figures popping up in a wave from the front desk while the camera
 *              pulls up to the whole floor. Then the title.
 *  1 Pose      scrolled: the drawing tilts, the walls rise, and the figures seen from above are bodies: porcelain, then
 *              the skeletons that pose them.
 *  2 Question  big type: what if your entourage could help you make better decisions? The clinic empties to the
 *              nurse example.
 *  3 Perceive, 4 Revise, 5 Animate, 6 Render: as in the first order.
 *  7 Problem   every other drawing gets the same people: grey cut-outs, the survey's number.
 *  8 Read      how: the plan as read, as in the first order.
 *  9 Populate  and where the figures go: the layers, the field, the figures arriving again.
 *
 *  `stateAt(p, intro)` is pure: the scroll position p and the opening's progress `intro` (0..1, played by time,
 *  hurried on by the scroll) give one state. */

import { SHOT as S, track, type Shot, type StoryState } from './script'

export const CHAPTERS_NEXT = [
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
] as const

/** s: how long the opening plays */
export const INTRO_S = 10.5

/** The opening, as shares of `intro`: the brief typed, its button pressed, the brief away, the figures' wave, the
 *  camera's pull, the title. */
export const OPEN = {
  type: [0.05, 0.36] as const,
  press: [0.37, 0.43] as const,
  away: [0.43, 0.5] as const,
  wave: [0.44, 0.9] as const,
  pull: [0.4, 0.98] as const,
  title: [0.84, 1] as const,
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
const span = (k: number, [a, b]: readonly [number, number]) => clamp01((k - a) / (b - a))

const N = {
  // straight down on Central Waiting, close enough to read the drawing; then the whole floor, right of the title
  openNear: { x: -10.5, y: 31.6, dist: 34, az: 0, el: 90, shift: 0, lift: 0 },
  openFar: { x: -26.3, y: 24.5, dist: 205, az: 0, el: 90, shift: 0.19, lift: 0 },
  // the drawing tipped up, close over Central Waiting: its walls risen, the marks on the floor are people standing
  tilt: { x: -10, y: 31.2, dist: 30, az: -26, el: 34, shift: 0.19, lift: 0 },
  // drifting round the same bodies while their skeletons come through
  tiltOn: { x: -11.5, y: 31, dist: 33, az: -14, el: 40, shift: 0.19, lift: 0 },
  // the question: drifting toward the front desk behind the big type
  question: { x: -10, y: 31, dist: 70, az: -12, el: 58, shift: 0.05, lift: 0 },
} satisfies Record<string, Shot>

const SHOTS: [number, Shot][] = [
  [0, N.openFar],
  [0.55, N.openFar],
  [1.08, N.tilt],
  [1.36, N.tiltOn],
  [1.56, S.poseA],
  [1.62, S.poseA],
  [1.88, S.poseB],
  [2.2, N.question],
  [2.7, N.question],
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
  [8.15, S.read],
  [8.9, S.read],
  [9.2, S.populate],
  [9.5, S.populate],
  [9.95, S.populateClose],
]

const shotKeys = (k: keyof Shot) => track(SHOTS.map(([p, s]) => [p, s[k]]))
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
  // the opening's drawing is flat and plain; the tilt raises its walls and tints its rooms; Read lays them down again
  wallH: track([
    [0.6, 0.004],
    [1.05, 1.35],
    [7.85, 1.35],
    [8.05, 0.004],
    [8.98, 0.004],
    [9.25, 1.35],
  ]),
  rooms: track([
    [0.7, 0],
    [1.05, 0.45],
    [1.95, 0.45],
    [2.15, 0],
    [4.95, 0],
    [5.1, 0.45],
    [6.9, 0.45],
    [7.05, 0],
    [8.12, 0],
    [8.2, 1],
    [9.1, 1],
    [9.3, 0.45],
  ]),
  // the rooms' tints arrive a door at a time in Read; everywhere else they are all there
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
  labels: track([
    [8.58, 0],
    [8.68, 1],
    [8.9, 1],
    [9.02, 0],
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
  field: track([
    [9.44, 0],
    [9.56, 1],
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
  // everyone, from the opening on, until the problem clears the floor; back at the very end, posed where they stand
  placed: track([
    [6.9, 1],
    [7.0, 0],
    [9.5, 0],
    [9.9, 1],
  ]),
  beds: track([
    [6.9, 1],
    [7.0, 0],
    [9.55, 0],
    [9.92, 1],
  ]),
  example: track([
    [6.9, 1],
    [7.0, 0],
    [9.5, 0],
    [9.85, 1],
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
  top: track([
    [0.55, 1],
    [1.0, 0],
  ]),
  // the arrivals' marks: while the drawing is seen straight down; gone as it tilts and the bodies stand
  marks: track([
    [0.6, 1],
    [0.92, 0],
  ]),
}

/** The opening's camera: straight down on Central Waiting, pulled up to the whole floor as the figures arrive. */
function openShot(intro: number): Shot {
  const k = smooth(span(intro, OPEN.pull))
  // eased in the distance's ratio, so the pull feels even from near to far
  const near = N.openNear
  const far = N.openFar
  const mix = (a: number, b: number) => a + (b - a) * k
  return {
    x: mix(near.x, far.x),
    y: mix(near.y, far.y),
    dist: near.dist * Math.pow(far.dist / near.dist, k),
    az: 0,
    el: 90,
    shift: mix(near.shift, far.shift),
    lift: 0,
  }
}

export function stateAtNext(p: number, intro: number): StoryState {
  // the opening's wave of arrivals; once it has played, the scroll's own tracks hold
  const wave = span(intro, OPEN.wave)
  const scrolled: Shot = { x: cam.x(p), y: cam.y(p), dist: cam.dist(p), az: cam.az(p), el: cam.el(p), shift: cam.shift(p), lift: cam.lift(p) }
  // the opening's camera leads at the top of the page (pulled all the way up, it is the scroll's first shot); the
  // scroll's shots take over from it
  const o = openShot(intro)
  const w = 1 - smooth((p - 0.5) / 0.15)
  const shot: Shot = {
    x: scrolled.x + (o.x - scrolled.x) * w,
    y: scrolled.y + (o.y - scrolled.y) * w,
    dist: scrolled.dist + (o.dist - scrolled.dist) * w,
    az: scrolled.az + (o.az - scrolled.az) * w,
    el: scrolled.el + (o.el - scrolled.el) * w,
    shift: scrolled.shift + (o.shift - scrolled.shift) * w,
    lift: 0,
  }
  return {
    cam: shot,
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
    inflate: 0,
    cutGone: T.cutGone(p),
    walkers: T.walkers(p) * wave,
    placed: T.placed(p) * wave,
    pose: 1,
    beds: T.beds(p) * wave,
    example: T.example(p) * wave,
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
    top: T.top(p),
    // the opening's figures arrive in a wave from the front desk, popping up; the end's ease in
    radial: p < 2 ? 1 : 0,
    pop: p < 2 && intro < 1 ? 1 : 0,
    marks: T.marks(p),
  }
}

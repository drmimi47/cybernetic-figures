import type { Clinic, Pt, View } from '../data'
import { stateAt, type Shot, type StoryState } from '../story/script'
import type { Sight } from '../three/sightlines'
import { ease, smooth, type Cue } from './titles'

/** The film's second act (sections/ReelClinic.tsx), on the story's own stage (story/stage.ts) and in its own states
 *  (story/script.ts `StoryState`), played by the film's clock as one continuous shot, never cut:
 *
 *  1. populate: straight down, close, on the clinic's empty plan; a brief is typed into a box at the foot of the frame
 *     and sent, and the plan fills with figures popping up out from the middle (the opening's wave: `radial`, `pop`)
 *     while the camera pulls up, then tips into 3D as the walls rise;
 *  2. perceive: everyone but the nurse, the patient and the person with them steps out as the camera comes round to the
 *     front desk; the nurse lit, her sightlines shoot from her eyes to what she sees (the wall a metre in front of her,
 *     the reception's corners: three/sightlines.ts), the patient's routes drawn, none of them in her view, 0%;
 *  3. revise: the wall between reception and the waiting room comes out and a counter goes in, the camera turning a
 *     little; from the counter her lines reach across the waiting room, its benches, the stair and the far door, and
 *     the share counts up to 45%;
 *  4. render: everyone back, the camera down close and straight, the figures drawn as people (the story's renders).
 *
 *  Written 2026-12-08 for the film (the author's ask: one short pitch); until then the reel played the story's Perceive
 *  and Revise chapters alone, its own script positions (`CLINIC_KEYS`), the nurse's view the cone v1 draws. */

/** s into the act: each beat's moments */
export const CLINIC_T = {
  /** the brief's box comes in, its words typed, its button pressed, and the box gone */
  box: [0.4, 0.9] as const,
  type: [0.9, 2.9] as const,
  press: [3.0, 3.3] as const,
  boxOut: [3.6, 4.2] as const,
  /** the figures arriving, out from the plan's middle, and their marks on the floor going as it tips up */
  wave: [3.3, 6.4] as const,
  marks: [6.2, 7.0] as const,
  /** the walls rising as the camera tips the plan into 3D */
  walls: [6.4, 8.8] as const,
  /** perceive: everyone else stepping out, the nurse lit, her tag, her lines from the desk, the routes, seen */
  clear: [8.6, 9.6] as const,
  glow: [9.8, 10.3] as const,
  tags: [10.0, 10.4] as const,
  desk: 10.6,
  routes: [11.2, 12.2] as const,
  seen: [12.2, 12.6] as const,
  /** revise: her desk's lines going, the wall out and the counter in, the share counted up, her lines from the counter */
  deskOff: [15.8, 16.3] as const,
  revise: [16.0, 17.6] as const,
  count: [16.6, 17.8] as const,
  counter: 17.4,
  /** render: the example's marks going, everyone back, the renders laid in */
  done: [21.0, 21.6] as const,
  back: [21.2, 22.2] as const,
  render: [22.8, 23.9] as const,
}

/** s: the act's length on the film, to where the film's mark comes up over it (reel.ts) */
export const CLINIC_S = 26.8

/** The act's words, s into it (titles.ts) */
export const CLINIC_CUES = {
  populate: { in: 1.0, out: 8.6 },
  sight: { in: 9.4, out: 15.4 },
  revise: { in: 15.6, out: 21.0 },
  render: { in: 21.8, out: 26.6 },
} satisfies Record<string, Cue>

/** The camera's shots, s into the act, in the clinic's plan metres (as script.ts's): close straight down on the
 *  central hall where the wave starts; up over the floor; tipped into 3D; round to the front desk (perceive); turned a
 *  little as the wall comes out (revise); down close over Central Waiting's rendered people, near enough that an adult
 *  is some 130 px tall on a 1440 screen, pushing in gently until the mark (render; until 2026-12-08 it stood at 23 to 25
 *  m and the renders read as specks). Each holds a slow creep
 *  to the next key, so the picture never stands frozen. `shift` moves the picture right of the words' column. */
/** s into the act the camera is down over the renders */
const RENDER_AT = 23.6

export const CLINIC_SHOTS: [number, Shot][] = [
  [0, { x: -25.95, y: 31.7, dist: 42, az: 0, el: 90, shift: 0, lift: 0 }],
  [3.0, { x: -25.6, y: 31.5, dist: 46, az: 0, el: 90, shift: 0, lift: 0 }],
  [6.8, { x: -22.5, y: 30.2, dist: 118, az: 0, el: 90, shift: 0.1, lift: 0 }],
  [8.8, { x: -16, y: 31, dist: 80, az: -22, el: 46, shift: 0.14, lift: 0 }],
  [11.0, { x: -10.6, y: 30.2, dist: 44, az: -8, el: 60, shift: 0.27, lift: 0 }],
  [15.4, { x: -10.5, y: 30.3, dist: 42, az: -4, el: 60, shift: 0.27, lift: 0 }],
  [18.0, { x: -10.6, y: 30.6, dist: 42, az: 8, el: 58, shift: 0.27, lift: 0 }],
  [21.0, { x: -10.6, y: 30.6, dist: 41, az: 11, el: 58, shift: 0.27, lift: 0 }],
  [RENDER_AT, { x: -6, y: 31.2, dist: 15.5, az: 0, el: 86, shift: 0.16, lift: 0.07 }],
  [CLINIC_S + 1, { x: -6, y: 31.2, dist: 13.4, az: 0, el: 86, shift: 0.16, lift: 0.07 }],
]

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const span = (t: number, [a, b]: readonly [number, number]) => clamp01((t - a) / (b - a))
const up = (t: number, r: readonly [number, number]) => smooth(span(t, r))

/** The camera `t` s into the act: between its two keys, eased in and out, its distance eased in its ratio and the rest
 *  moving as the distance does, so a pull or a push reads as one move on the spot it ends on. Pure. */
export function clinicCam(t: number): Shot {
  const k = CLINIC_SHOTS
  if (t <= k[0][0]) return k[0][1]
  let i = 1
  while (i < k.length - 1 && t > k[i][0]) i++
  const [t0, a] = k[i - 1]
  const [t1, b] = k[i]
  const q = ease((t - t0) / (t1 - t0))
  const dist = a.dist * Math.pow(b.dist / a.dist, q)
  const c = b.dist === a.dist ? q : (dist - a.dist) / (b.dist - a.dist)
  // a pull straight up keeps its spot still on the screen; a turn or a tilt moves evenly with the time
  const m = a.el === 90 && b.el === 90 ? c : q
  const mix = (u: number, v: number) => u + (v - u) * m
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), dist, az: mix(a.az, b.az), el: mix(a.el, b.el), shift: mix(a.shift, b.shift), lift: mix(a.lift, b.lift) }
}

export interface ClinicFilm {
  /** the stage's state */
  s: StoryState
  /** the brief's box shown, the share of its words typed, its button pressed (0..1 each) */
  box: number
  typed: number
  press: number
  /** the nurse's sightlines: each set's time since it started drawing (s) and its strength */
  desk: { t: number; o: number }
  counter: { t: number; o: number }
  /** the shares: from the desk shown, from the counter shown, and the % the counter's counts at */
  deskShare: number
  counterShare: number
  pct: number
  /** on a phone: the camera's distance against the wide frame's, and how far the picture is moved down (of the frame's
   *  height), the renders framed larger and clear of the words over them */
  narrow: { dist: number; lift: number }
}

/** a phone's camera: stood back this much further than the wide frame's for the plan, this much less for the renders
 *  (their group fitted to its width), and lowered this far for them, under its taller block of words */
const NARROW_DIST = 1.08
const NARROW_RENDER_DIST = 0.8
const NARROW_RENDER_LIFT = 0.1

const ROOMS_FAINT = 0.12

/** Everything the act shows `t` s in, `desk` and `counter` the nurse's shares of the routes (%). Pure. */
export function clinicFilmAt(t: number, desk: number, counter: number): ClinicFilm {
  const base = stateAt(0)
  const wave = span(t, CLINIC_T.wave)
  const out = up(t, CLINIC_T.clear) * (1 - up(t, CLINIC_T.back))
  const ex = up(t, CLINIC_T.done)
  const walls = up(t, CLINIC_T.walls)
  const s: StoryState = {
    ...base,
    cam: clinicCam(t),
    wallH: 0.004 + (1.35 - 0.004) * walls,
    rooms: ROOMS_FAINT * walls,
    doors: 0.5 - 0.15 * walls,
    sweep: 1,
    windows: 0,
    parse: 0,
    graphOn: 0,
    graph: 0,
    trips: 0,
    flows: 0,
    pathLayer: 0,
    viewLayer: 0,
    field: 0,
    fieldReveal: 0,
    cut: 0,
    cutGone: 0,
    // the walkers gone for the renders (the stage hides everyone else for them, not those on the move)
    walkers: wave * (1 - out) * (1 - ex),
    placed: wave,
    beds: wave,
    example: wave,
    others: 1 - out,
    glow: up(t, CLINIC_T.glow) * (1 - ex),
    // the nurse's view is drawn as her sightlines (three/sightlines.ts), not v1's filled cone
    fov: 0,
    routes: up(t, CLINIC_T.routes) * (1 - ex),
    seen: up(t, CLINIC_T.seen),
    revise: up(t, CLINIC_T.revise),
    day: -1,
    render: up(t, CLINIC_T.render),
    tags: up(t, CLINIC_T.tags) * (1 - ex),
    poseTags: 0,
    xray: 0,
    radial: 1,
    pop: wave < 1 ? 1 : 0,
    marks: 1 - up(t, CLINIC_T.marks),
    rain: 0,
  }
  const deskOn = t >= CLINIC_T.desk ? 1 - up(t, CLINIC_T.deskOff) : 0
  const counterOn = t >= CLINIC_T.counter ? 1 - ex : 0
  return {
    s,
    box: up(t, CLINIC_T.box) * (1 - up(t, CLINIC_T.boxOut)),
    typed: span(t, CLINIC_T.type),
    press: up(t, CLINIC_T.press),
    desk: { t: Math.max(0, t - CLINIC_T.desk), o: deskOn },
    counter: { t: Math.max(0, t - CLINIC_T.counter), o: counterOn },
    deskShare: up(t, [CLINIC_T.seen[0], CLINIC_T.seen[1] + 0.1]) * (1 - up(t, [CLINIC_CUES.sight.out, CLINIC_CUES.sight.out + 0.45])),
    counterShare: up(t, [CLINIC_CUES.revise.in + 0.3, CLINIC_CUES.revise.in + 0.9]) * (1 - up(t, CLINIC_T.done)),
    pct: Math.round(desk + (counter - desk) * up(t, CLINIC_T.count)),
    narrow: {
      dist: NARROW_DIST + (NARROW_RENDER_DIST - NARROW_DIST) * up(t, [CLINIC_T.done[0], RENDER_AT]),
      lift: NARROW_RENDER_LIFT * up(t, [CLINIC_T.done[0], RENDER_AT]),
    },
  }
}

// ---- the nurse's sightlines ----------------------------------------------------------------------------------------

/** m: the heights the lines land at on what they reach: a wall at the eyes' height, a door at its middle, a bench's
 *  seat, a stair's tread, a window at its middle */
const LAND = { wall: 1.45, door: 1.05, bench: 0.48, seat: 0.48, stair: 0.4, railing: 1.0, counter: 1.0, window: 1.4 }
/** at most this many lines a set, the strongest few, spread round the eyes */
export const SIGHTS = 5

const cen = (ring: Pt[]): Pt => {
  const pts = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring
  const x = pts.reduce((a, p) => a + p[0], 0) / pts.length
  const y = pts.reduce((a, p) => a + p[1], 0) / pts.length
  return [x, y]
}
function inRing([x, y]: Pt, ring: Pt[]): boolean {
  let c = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[j]
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) c = !c
  }
  return c
}
/** whether a plan point lies in a view's outline (the floor the figure sees) */
export const inView = (p: Pt, v: View): boolean => v.outline.some((poly) => inRing(p, poly[0]) && !poly.slice(1).some((h) => inRing(p, h)))

/** The nurse's sightlines from one place (`desk` or `counter`): from her eyes to what lies in the floor she sees there
 *  (example.views): the doors, windows and furniture in it, each landing at its own height, and the wall or the far
 *  side her gaze ends on; at most SIGHTS, spread round her, the nearest first among those at about the same angle; if
 *  the view holds fewer than three things, its outline's farthest corners fill in (the walls that box her in). Plan m,
 *  z up. Pure. */
export function sightsOf(clinic: Clinic, at: 'desk' | 'counter'): Sight[] {
  const ex = clinic.example
  const [ex0, ey0] = ex.nurse[at]
  const eye: [number, number, number] = [ex0, ey0, ex.eye]
  const view = ex.views[at]
  const plan = at === 'counter' ? clinic.revised : clinic.plan
  type C = { p: Pt; z: number; ang: number; d: number }
  const c: C[] = []
  const add = (p: Pt, z: number) => {
    const d = Math.hypot(p[0] - ex0, p[1] - ey0)
    if (d < 0.8) return
    c.push({ p, z, ang: Math.atan2(p[1] - ey0, p[0] - ex0), d })
  }
  for (const d of plan.doors) {
    const p = cen(d.poly[0])
    if (inView(p, view)) add(p, LAND.door)
  }
  for (const w of clinic.plan.windows) {
    const p = cen(w.poly[0])
    if (inView(p, view)) add(p, (w.sill + w.head) / 2)
  }
  for (const f of plan.furniture) {
    const p = cen(f.poly[0])
    if (!inView(p, view)) continue
    const z = LAND[f.category as keyof typeof LAND] ?? Math.min(1.1, f.height * 0.9)
    add(p, z)
  }
  // keep things at least 9 degrees apart, the nearer of two at about the same angle
  c.sort((a, b) => a.d - b.d)
  const picked: C[] = []
  for (const k of c) if (picked.every((q) => Math.abs(angDiff(q.ang, k.ang)) > (9 * Math.PI) / 180)) picked.push(k)
  const out: { p: Pt; z: number }[] = picked.slice(0, SIGHTS - 1).map((k) => ({ p: k.p, z: k.z }))
  // where her gaze ends: the wall in front of her, or the far side of the room
  out.push({ p: [view.gaze[0], view.gaze[1]], z: LAND.wall })
  if (out.length < 3) {
    // the view's outline corners, farthest first, spread round her: the walls that box her in
    const ring = view.outline[0]?.[0] ?? []
    const corners = ring
      .map((p) => ({ p, d: Math.hypot(p[0] - ex0, p[1] - ey0), ang: Math.atan2(p[1] - ey0, p[0] - ex0) }))
      .sort((a, b) => b.d - a.d)
    const angs = out.map((o) => Math.atan2(o.p[1] - ey0, o.p[0] - ex0))
    for (const k of corners) {
      if (out.length >= Math.min(4, SIGHTS)) break
      if (angs.every((a) => Math.abs(angDiff(a, k.ang)) > (25 * Math.PI) / 180)) {
        out.push({ p: k.p, z: LAND.wall })
        angs.push(k.ang)
      }
    }
  }
  // drawn round her from one side to the other, so they fan out as they draw on
  out.sort((a, b) => Math.atan2(a.p[1] - ey0, a.p[0] - ex0) - Math.atan2(b.p[1] - ey0, b.p[0] - ex0))
  return out.map((o) => ({ from: eye, to: [o.p[0], o.p[1], o.z] }))
}

const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))

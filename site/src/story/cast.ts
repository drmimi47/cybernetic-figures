import { distToPolygon, pointInPolygon, rng, type Clinic, type Space, type StagedWalk } from '../data'
import type { BodyType } from '../three/body'
import type { PoseName } from '../three/poses'

/** Who is in the clinic, and where. Everything here is plain data in plan coordinates (x, y in m; headings in
 *  radians counter-clockwise from +x); stage.ts turns it into figures. Every position comes from the export's
 *  staging (scripts/export_clinic.py), already clear of walls, furniture and one another; this file only chooses
 *  who each body is, the pose it takes and when in the day it is there.
 *  - placed: Populate's 110 body centres from v1 (seed 11), less the 10 in the yard outside the drawing (100), each
 *    given a body type and the pose its surroundings
 *    suggest (the Pose plugin, proposed): on a bench it sits, on an exam table it lies, at a counter it leans;
 *  - walkers: figures walking v1's routes between the clinic's rooms (the hero, and the day);
 *  - patients, clinicians: on the exam tables, and beside them;
 *  - sitters: on the benches (the furniture's own occupants, beside Populate's);
 *  - the nurse example (ADR 0152): the nurse at the front desk, a patient, the person with them. */

export interface Placed {
  x: number
  y: number
  h: number
  type: BodyType
  context: PoseName
  space: Space | null
  order: number
  /** the field's value where v1's Populate placed it (0..1): the Place chapter's rain lets the likeliest go first */
  value: number
  /** hours of the day it is here, [from, to) */
  hours: [number, number][]
  /** lying: the direction from the table's middle to its head end */
  hx?: number
  hy?: number
}

export interface Walker {
  walk: StagedWalk
  type: BodyType
  /** m/s */
  speed: number
  /** s it waits at each end of its route */
  dwell: [number, number]
  /** where it starts (m along its route), which way, and how long it has waited there */
  s0: number
  dir0: 1 | -1
  /** hours of the day it walks */
  hours: [number, number]
}

export interface Patient {
  x: number
  y: number
  /** direction from the table's middle to its head end */
  hx: number
  hy: number
  order: number
  hours: [number, number][]
}

/** Seated on a bench, or standing beside an exam table: a figure with a fixed place and pose. */
export interface Fixed {
  x: number
  y: number
  h: number
  type: BodyType
  pose: PoseName
  order: number
  hours: [number, number][]
}

export interface Cast {
  placed: Placed[]
  walkers: Walker[]
  patients: Patient[]
  clinicians: Fixed[]
  sitters: Fixed[]
  cutouts: { x: number; y: number }[]
  renders: [number, number, number][]
  nurse: { desk: [number, number, number]; counter: [number, number, number] }
  patient: [number, number]
  visitor: [number, number]
}

/** One of `options` by its weight (the weights sum to 1), for a uniform `r`. */
function pick<T>(r: number, options: [T, number][]): T {
  let acc = 0
  for (const [name, w] of options) {
    acc += w
    if (r < acc) return name
  }
  return options[options.length - 1][0]
}

export function spaceAt(spaces: Space[], x: number, y: number): Space | null {
  return spaces.find((s) => pointInPolygon(x, y, s.poly)) ?? null
}

/** A corridor, as the model types or names it. */
export const isCorridor = (space: Space | null) => !!space && (space.type === 'corridor' || /CORRIDOR/i.test(space.name))

/** The clinic's public rooms: where patients and the people with them wait. */
const PUBLIC = /WAITING|ACTIVITY|ENTRY|VESTIBULE|LOBBY/i
/** Rooms where a clinician sees a patient. */
const CLINICAL = /INTERACTION|EXAM|TRMT|ECG|IMMUNIZ|BLOOD|WTS|LAB|SPECIMEN|PHARM|AUDIO|SCREEN|FITTING|FUNDUS/i
/** m: how far from a room a placement may stand and still be in the drawing (in a doorway, between two rooms) */
const IN_DOORWAY = 0.3
/** m: a wheelchair's clear radius plus a margin, the least room a placed wheelchair user is given */
const CHAIR_ROOM = 0.42
/** m: an adult's radius (the export's ADULT_R) */
const ADULT_R = 0.2413
/** the fewest wheelchair users Populate's placements include */
const MIN_CHAIRS = 2

/** A body type for someone in a public room: patients and the people with them, children in the paediatric
 *  rooms' reach. */
function visitorType(r: number, children: boolean): BodyType {
  return pick(r, [
    ['adult', 0.46],
    ['elderly', children ? 0.22 : 0.3],
    ['teen', 0.1],
    ['child', children ? 0.14 : 0.06],
    ['wheelchair', children ? 0.08 : 0.08],
  ])
}

/** m from (x, y) to the nearest of the walkers' lanes, less that walker's radius (the export keeps its lanes clear
 *  of every body as an adult's; a wheelchair is wider) */
function laneClear(walks: StagedWalk[], x: number, y: number): number {
  let best = Infinity
  for (const w of walks) {
    const lanes = [laneOf(w, false), laneOf(w, true)]
    for (const l of lanes) {
      for (let k = 0; k < l.x.length - 1; k++) {
        const ax = l.x[k]
        const ay = l.y[k]
        const dx = l.x[k + 1] - ax
        const dy = l.y[k + 1] - ay
        const L = dx * dx + dy * dy
        const t = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)) : 0
        best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy) - w.r)
      }
    }
  }
  return best
}

export function buildCast(clinic: Clinic): Cast {
  const { plan, cast: staged } = clinic
  const r = rng(7)
  const j = () => (r() - 0.5) * 1.2

  // a wheelchair is wider than the adult the export kept the floor clear for: one goes only where it fits, clear of
  // the drawing, of the walkers' lanes and of everyone else (as adults)
  const ex = clinic.example
  const everyone: [number, number][] = [
    ...staged.placed.map((p): [number, number] => [p.x, p.y]),
    ...staged.sitters.map((p): [number, number] => [p.x, p.y]),
    ...staged.clinicians.map((p): [number, number] => [p.x, p.y]),
    ...staged.patients.map((p): [number, number] => [p.x, p.y]),
    [ex.nurse.desk[0], ex.nurse.desk[1]],
    ex.patient,
    ex.visitor,
  ]
  const chairFits = (p: { x: number; y: number; clear?: number }) =>
    (p.clear ?? 0) >= CHAIR_ROOM &&
    laneClear(staged.walkers, p.x, p.y) >= CHAIR_ROOM &&
    everyone.every(([x, y]) => (x === p.x && y === p.y) || Math.hypot(x - p.x, y - p.y) - ADULT_R >= CHAIR_ROOM - 0.03)

  // --- the placements: who each is, its pose, and its hours
  const placed: Placed[] = staged.placed.map((p) => {
    const space = spaceAt(plan.spaces, p.x, p.y)
    const name = space?.name ?? ''
    const kind = space?.type ?? ''
    const isPublic = PUBLIC.test(name) || kind === 'entrance' || kind === 'waiting'
    const clinical = CLINICAL.test(name)
    const corridor = isCorridor(space)
    let h = p.h ?? r() * Math.PI * 2
    let type: BodyType
    let context: PoseName
    let hours: [number, number][]
    if (p.kind === 'lie') {
      type = r() < 0.55 ? 'elderly' : 'adult'
      context = 'lie'
      hours = [[9 + j(), 10.6 + j()], [14 + j(), 15.6 + j()]]
      const on = staged.patients.find((q) => q.placed && q.table === p.table)
      return { x: p.x, y: p.y, h, type, context, space, order: r(), value: p.value, hours, hx: on?.hx ?? 1, hy: on?.hy ?? 0 }
    } else if (p.kind === 'sit') {
      type = pick(r(), [['adult', 0.5], ['elderly', 0.35], ['teen', 0.15]] as [BodyType, number][])
      context = r() < 0.55 ? 'sitRead' : 'sit'
      hours = [[8.5 + j(), 11.5 + j()], [13.5 + j(), 16.5 + j()]]
    } else if (p.kind === 'counter') {
      type = 'adult'
      context = 'desk'
      hours = [[7.2 + j() * 0.3, 17.8 + j() * 0.3]]
    } else {
      // standing: a patient or companion in the public rooms, staff elsewhere
      if (isPublic) {
        type = visitorType(r(), /PEDIATRIC/i.test(name) || r() < 0.4)
        if (type === 'wheelchair' && !chairFits(p)) type = 'adult'
        context = type === 'child' ? 'play' : pick(r(), [['talk', 0.35], ['phone', 0.3], ['stand', 0.2], ['behind', 0.15]] as [PoseName, number][])
        hours = r() < 0.5 ? [[8 + j(), 11 + j()]] : [[12.5 + j(), 16.5 + j()]]
      } else {
        type = pick(r(), [['adult', 0.82], ['elderly', 0.1], ['teen', 0.08]] as [BodyType, number][])
        if (corridor) context = pick(r(), [['talk', 0.35], ['phone', 0.25], ['chart', 0.2], ['stand', 0.2]] as [PoseName, number][])
        else if (clinical) context = pick(r(), [['chart', 0.5], ['talk', 0.3], ['stand', 0.2]] as [PoseName, number][])
        else context = pick(r(), [['chart', 0.4], ['phone', 0.3], ['talk', 0.3]] as [PoseName, number][])
        hours = [[7.3 + j() * 0.5, 17.5 + j() * 0.6]]
      }
      // an older person standing about keeps the cane in hand half the time; a wheelchair user sits in it
      if (type === 'elderly' && r() < 0.5) context = 'cane'
      if (type === 'wheelchair') context = 'wheel'
      if (p.h === undefined) h = r() * Math.PI * 2
    }
    return { x: p.x, y: p.y, h, type, context, space, order: r(), value: p.value, hours }
  })
  // at least MIN_CHAIRS wheelchair users wait in the public rooms: the first standing adults there with room for one
  let chairs = placed.filter((p) => p.type === 'wheelchair').length
  for (const [i, p] of placed.entries()) {
    if (chairs >= MIN_CHAIRS) break
    const s = staged.placed[i]
    if (s.kind !== 'stand' || p.type !== 'adult' || !p.space) continue
    if (!(PUBLIC.test(p.space.name) || p.space.type === 'entrance' || p.space.type === 'waiting')) continue
    if (!chairFits(s)) continue
    p.type = 'wheelchair'
    p.context = 'wheel'
    chairs++
  }

  // --- the walkers: one to each of v1's routes, walking there and back; the first two on foot stay on through the
  // evening (the night staff)
  const night = new Set(
    staged.walkers
      .map((w, i) => (w.chair ? -1 : i))
      .filter((i) => i >= 0)
      .slice(0, 2),
  )
  const walkers: Walker[] = staged.walkers.map((w, i) => {
    let type: BodyType = w.chair
      ? 'wheelchair'
      : pick(r(), [['adult', 0.62], ['elderly', 0.18], ['teen', 0.12], ['child', 0.08]] as [BodyType, number][])
    if (night.has(i)) type = 'adult'
    const speed =
      type === 'elderly' ? 0.82 + r() * 0.1 : type === 'wheelchair' ? 0.85 : type === 'child' ? 1.0 : 1.18 + r() * 0.18
    const start = 7.4 + r() * 1.6
    return {
      walk: w,
      type,
      speed,
      dwell: [3 + r() * 6, 3 + r() * 6],
      s0: r() * w.length,
      dir0: r() < 0.5 ? 1 : -1,
      hours: night.has(i) ? [6, 24] : [start, 16.8 + r() * 2],
    }
  })

  // --- the exam tables' patients, and a clinician beside each
  const ro = rng(11)
  const hoursOf = new Map<number, [number, number][]>()
  staged.placed.forEach((p, i) => p.kind === 'lie' && p.table !== undefined && hoursOf.set(p.table, placed[i].hours))
  // the tables Populate placed no one on (its own are among the placements)
  const patients: Patient[] = staged.patients.filter((p) => !p.placed).map((p) => {
    const a = 8.6 + ro() * 3
    const b = 13.4 + ro() * 3
    const hours: [number, number][] = [[a, a + 1 + ro() * 0.8], [b, b + 1 + ro() * 0.8]]
    hoursOf.set(p.table, hours)
    return { x: p.x, y: p.y, hx: p.hx, hy: p.hy, order: ro(), hours }
  })
  const clinicians: Fixed[] = staged.clinicians.map((c) => ({
    x: c.x,
    y: c.y,
    h: c.h,
    type: 'adult',
    pose: ro() < 0.6 ? 'chart' : 'talk',
    order: ro(),
    hours: hoursOf.get(c.table) ?? [[9, 16]],
  }))

  // --- the benches' own sitters
  const rs = rng(5)
  const sitters: Fixed[] = staged.sitters.map((s) => {
    const jj = () => (rs() - 0.5) * 1.4
    return {
      x: s.x,
      y: s.y,
      h: s.h + (rs() - 0.5) * 0.3,
      type: pick(rs(), [['adult', 0.5], ['elderly', 0.32], ['teen', 0.18]] as [BodyType, number][]),
      pose: rs() < 0.55 ? 'sitRead' : 'sit',
      order: rs(),
      hours: [[8.4 + jj(), 11.8 + jj()], [13.2 + jj(), 16.6 + jj()]],
    }
  })

  // everyone stands in the drawing: a placement outside every room of the plan as drawn (data.ts OUTSIDE: the
  // clinic's yard) is left out here, after the draws above, so everyone else is cast just as before
  const inDrawing = placed.filter((p) => p.space || plan.spaces.some((s) => distToPolygon(p.x, p.y, s.poly) <= IN_DOORWAY))
  return {
    placed: inDrawing,
    walkers,
    patients,
    clinicians,
    sitters,
    cutouts: staged.cutouts,
    renders: staged.renders,
    nurse: clinic.example.nurse,
    patient: clinic.example.patient,
    visitor: clinic.example.visitor,
  }
}

// ---------------------------------------------------------------------------------------------------------------

/** A walker's place on its route: position, heading, and whether it is on the move. */
export interface WalkerAt {
  x: number
  y: number
  h: number
  moving: boolean
}

const TURN = 5 // rad/s: how fast a walker turns to its new way
const DRIFT = 0.45 // m/s: how fast it drifts across from one lane to the other
const GAP = 0.14 // m: kept between two bodies' edges
const GIVE_UP = 2.6 // s: blocked this long, a walker turns back

/** One way along a route, in its lane: the route's points moved right of the way by the lane the export found
 *  clear there, with the distance along them. */
interface Lane {
  x: Float32Array
  y: Float32Array
  cum: Float32Array
}

function laneOf(w: StagedWalk, back: boolean): Lane {
  const n = w.pts.length
  const x = new Float32Array(n)
  const y = new Float32Array(n)
  for (let k = 0; k < n; k++) {
    const a = w.pts[Math.max(0, k - 1)]
    const b = w.pts[Math.min(n - 1, k + 1)]
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    // right of the forward way, and the lane kept on that side (going back, its right is the forward way's left)
    const nx = (b[1] - a[1]) / L
    const ny = -(b[0] - a[0]) / L
    const off = back ? -w.left[k] : w.right[k]
    const j = back ? n - 1 - k : k
    x[j] = w.pts[k][0] + nx * off
    y[j] = w.pts[k][1] + ny * off
  }
  const cum = new Float32Array(n)
  for (let k = 1; k < n; k++) cum[k] = cum[k - 1] + Math.hypot(x[k] - x[k - 1], y[k] - y[k - 1])
  return { x, y, cum }
}

/** the fractional point index at distance s along a lane */
function indexAt(l: Lane, s: number): number {
  const c = l.cum
  let lo = 0
  let hi = c.length - 1
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (c[m] <= s) lo = m
    else hi = m
  }
  const span = c[hi] - c[lo] || 1
  return lo + Math.max(0, Math.min(1, (s - c[lo]) / span))
}

function distAt(l: Lane, u: number): number {
  const k = Math.max(0, Math.min(l.cum.length - 2, Math.floor(u)))
  return l.cum[k] + (l.cum[k + 1] - l.cum[k]) * (u - k)
}

function pointAt(l: Lane, s: number, out: { x: number; y: number }) {
  const u = indexAt(l, s)
  const k = Math.min(l.cum.length - 2, Math.floor(u))
  const f = u - k
  out.x = l.x[k] + (l.x[k + 1] - l.x[k]) * f
  out.y = l.y[k] + (l.y[k + 1] - l.y[k]) * f
}

/** The walkers on their routes, stepped through time. Each walks its route keeping right where the floor allows
 *  (the export's lanes, clear of walls, furniture and everyone standing), waits at the end, and walks back in the
 *  other lane, drifting across while it waits. A walker that would come too close to anyone ahead of it waits
 *  behind them, and turns back if it is kept waiting (of two waiting on each other, the later in the list). */
export class WalkerSim {
  readonly at: WalkerAt[]
  /** each walker's two lanes: there (0) and back (1) */
  private readonly lanes: [Lane, Lane][]
  private readonly way: (0 | 1)[]
  private readonly s: number[]
  private readonly wait: number[]
  private readonly blocked: number[]
  /** who it is waiting behind (-1: no one) */
  private readonly blocker: number[]
  /** what is left of a drift across from one lane to the other (m), added to the lane's point */
  private readonly cx: number[]
  private readonly cy: number[]
  private readonly r: number[]

  constructor(private readonly walkers: Walker[]) {
    this.lanes = walkers.map((w) => [laneOf(w.walk, false), laneOf(w.walk, true)])
    this.way = walkers.map((w) => (w.dir0 > 0 ? 0 : 1))
    this.s = walkers.map((w, i) => {
      const l = this.lanes[i][this.way[i]]
      return Math.min(l.cum[l.cum.length - 1], (w.s0 / Math.max(1e-6, w.walk.length)) * l.cum[l.cum.length - 1])
    })
    this.wait = walkers.map(() => 0)
    this.blocked = walkers.map(() => 0)
    this.blocker = walkers.map(() => -1)
    this.cx = walkers.map(() => 0)
    this.cy = walkers.map(() => 0)
    this.r = walkers.map((w) => (w.type === 'wheelchair' ? 0.38 : w.type === 'child' ? 0.2 : 0.24))
    this.at = walkers.map((_, i) => {
      const a = { x: 0, y: 0, h: 0, moving: true }
      const l = this.lane(i)
      pointAt(l, this.s[i], a)
      const b = { x: 0, y: 0 }
      pointAt(l, this.s[i] + 0.3, b)
      a.h = Math.atan2(b.y - a.y, b.x - a.x)
      return a
    })
  }

  private lane(i: number): Lane {
    return this.lanes[i][this.way[i]]
  }

  /** Turn walker i to its other lane at the same place along the route; the jump across is drifted out. */
  private turnBack(i: number) {
    const from = this.lane(i)
    const n = from.cum.length
    const u = indexAt(from, this.s[i])
    this.way[i] = this.way[i] === 0 ? 1 : 0
    const to = this.lane(i)
    this.s[i] = distAt(to, n - 1 - u)
    const p = { x: 0, y: 0 }
    pointAt(to, this.s[i], p)
    const a = this.at[i]
    this.cx[i] = a.x - p.x
    this.cy[i] = a.y - p.y
  }

  /** Advance by dt seconds; `on[i]` false: walker i is away (not drawn), and no one gives way to it. */
  step(dt: number, on: boolean[]): void {
    const p = { x: 0, y: 0 }
    for (let i = 0; i < this.walkers.length; i++) {
      if (!on[i]) continue
      const w = this.walkers[i]
      const a = this.at[i]
      const l = this.lane(i)
      const L = l.cum[l.cum.length - 1]
      // the drift across, eased out at DRIFT
      const c = Math.hypot(this.cx[i], this.cy[i])
      const keep = c > 1e-9 ? Math.max(0, c - DRIFT * dt) / c : 0
      const ncx = this.cx[i] * keep
      const ncy = this.cy[i] * keep
      if (this.wait[i] > 0) {
        // waiting at an end, turning to go back, drifting over to the lane it will walk in
        this.wait[i] -= dt
        a.moving = false
        this.cx[i] = ncx
        this.cy[i] = ncy
        pointAt(l, this.s[i], p)
        a.x = p.x + ncx
        a.y = p.y + ncy
        const b = { x: 0, y: 0 }
        pointAt(l, this.s[i] + 0.4, b)
        this.turnTo(i, Math.atan2(b.y - p.y, b.x - p.x), dt)
        continue
      }
      const ns = Math.min(L, this.s[i] + w.speed * dt)
      pointAt(l, ns, p)
      p.x += ncx
      p.y += ncy
      // too close to anyone ahead (walking or waiting): wait behind them
      let by = -1
      for (let k = 0; k < this.walkers.length; k++) {
        if (k === i || !on[k]) continue
        const b = this.at[k]
        if (Math.hypot(b.x - p.x, b.y - p.y) >= this.r[i] + this.r[k] + GAP) continue
        if ((b.x - a.x) * (p.x - a.x) + (b.y - a.y) * (p.y - a.y) > 0) {
          by = k
          break
        }
      }
      if (by >= 0) {
        this.blocked[i] += dt
        this.blocker[i] = by
        a.moving = false
        // kept waiting, it turns back; of two waiting on each other, the later in the list turns (the other then
        // has its way), unless both have waited far too long
        const mutual = this.blocker[by] === i && this.blocked[by] > 0
        if (this.blocked[i] > GIVE_UP && (!mutual || by < i || this.blocked[i] > GIVE_UP * 3)) {
          this.turnBack(i)
          this.blocked[i] = 0
          this.blocker[i] = -1
        }
        continue
      }
      this.blocked[i] = 0
      this.blocker[i] = -1
      const hx = p.x - a.x
      const hy = p.y - a.y
      this.s[i] = ns
      this.cx[i] = ncx
      this.cy[i] = ncy
      a.x = p.x
      a.y = p.y
      a.moving = true
      if (hx * hx + hy * hy > 1e-8) this.turnTo(i, Math.atan2(hy, hx), dt)
      // at the end: wait, then go back in the other lane
      if (ns >= L - 1e-6) {
        this.wait[i] = w.dwell[this.way[i]]
        this.turnBack(i)
      }
    }
  }

  private turnTo(i: number, h: number, dt: number) {
    const a = this.at[i]
    let d = h - a.h
    d = Math.atan2(Math.sin(d), Math.cos(d))
    a.h += Math.max(-TURN * dt, Math.min(TURN * dt, d))
  }
}

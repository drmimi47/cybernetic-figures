import { formatReading, type Checks, type Perceptant, type SightTo } from './perceptants'

/** The Perceive agent's log entry for one figure (the author's form B3 of 2026-12-09, "tree with a lens branch, and a
 *  code branch"), shown by the Perceive window's feed (sections/PerceiveWindow.tsx) and the demo's inspector
 *  (demo/DemoApp.tsx) through sections/ReportTree.tsx:
 *
 *      [3] TEENAGER   eyes 1.51 m
 *      ├ LENS     General: reads everything, flags what is out of sight
 *      ├ READ     view 34.2 m  room 74%  people 2  seat 4.0 m
 *      ├ CHECK    front entrance and front desk out of sight
 *      ├ CODE     [TO CHECK] IBC 1017.2, Group B: 61 m (200 ft) of exit access travel unsprinklered, ...
 *      └ SUGGEST  bring the front entrance or the front desk into view; both are out of sight from here
 *
 *  The lens is the agent's personality, what it looks for: one of five presets (LENSES), never free text. What each
 *  lens suggests comes from fixed rules on the readings and the thresholds in one table (THRESHOLDS), as the words
 *  come from fixed templates, no model (ADR 0117's spirit). A suggestion is one of three kinds: something to change,
 *  a spot that is good as it is ("a good spot: ..."), or nothing to change ("none: ..."); each states its numbers.
 *  Every line says only what sight, distances, doors, seats and people in view support: never what anyone is doing or
 *  means to (ADR 0015), and the brief's activity words never reach it. The CODE branch says where a reading stands
 *  against a clause (CLAUSES): PASS only where a measured number meets it, TO CHECK where the clause applies but
 *  needs a measure not taken from this spot, NONE where no code governs it. It certifies nothing. */

/** Where a plan is: a public building (the clinic: US codes, IBC 2021 and the ADA 2010 Standards; its front entrance
 *  and front desk are what every spot is asked about) or a dwelling (the Zurich flat: SIA 500) */
export type Setting = 'public' | 'dwelling'

/** What a report is made from: a figure's sightlines, readings and checks (the Perceive window's five, or any figure
 *  the demo window places). `in_view`, where given (the demo's), is how many people are in its sight by its
 *  sightlines' own test, however far, of whom its sightlines run to the nearest few; the Perceive window's five count
 *  the people their sightlines run to. Reports are a function of these only, never of who a figure is by id. */
export type Reported = Pick<Perceptant, 'id' | 'n' | 'label' | 'eye_height' | 'sights' | 'readings' | 'room'> &
  Partial<Pick<Perceptant, 'type'>> & {
    in_view?: number
    /** the checks its plan asks after: the clinic's three, or the ones a plan has (the demo's flat: its entrance doors
     *  only, no desk or benches); one left out is neither said nor shown */
    checks: Partial<Checks>
    /** what its check line calls a check, where not the clinic's names */
    names?: Partial<Record<keyof Checks, { seen: string; hidden: string }>>
    /** public (the default) or a dwelling */
    setting?: Setting
    /** m: the opening width of each door of its plan, by the plan's index, for a door sightline without its own `w` */
    openings?: readonly (number | null | undefined)[]
  }

/** the messages the feed keeps, the newest three (the others drop off its foot as the next comes in) */
export const FEED_KEEP = 3

export type LensId = 'general' | 'wayfinding' | 'oversight' | 'privacy' | 'access'

/** A lens: what the agent looks for */
export interface Lens {
  id: LensId
  name: string
  /** what it looks for, in one line (the LENS branch: "General: reads everything, ...") */
  says: string
}

/** The five lenses, in the controls' order; the first is the default */
export const LENSES: readonly Lens[] = [
  { id: 'general', name: 'General', says: 'reads everything, flags what is out of sight' },
  { id: 'wayfinding', name: 'Wayfinding', says: 'entrances, doors and routes in sight' },
  { id: 'oversight', name: 'Oversight', says: 'who can see whom across the room' },
  { id: 'privacy', name: 'Privacy', says: 'how exposed this spot is, and to whom' },
  { id: 'access', name: 'Accessibility', says: 'eye height, distances, seats and doors within reach' },
]
export const LENS_DEFAULT: LensId = 'general'
export const lensOf = (id: LensId): Lens => LENSES.find((l) => l.id === id) ?? LENSES[0]

/** The thresholds the lenses judge by: hypotheses, set so each place's default figures come back with a mix of
 *  suggestions, good spots and nothing to change (tests/perceive.test.ts, tests/demo.test.ts), and kept here only (no
 *  number inside a rule's words). Change one with a reason, as a layer's weight is changed. */
export const THRESHOLDS = {
  /** m: a line of sight shorter than this ends close ahead, at a wall or the floor (General) */
  viewShort: 1.5,
  /** share of its own room's floor in view: under this most of the room is out of sight (General, Oversight) */
  roomLow: 0.3,
  /** share: at or over this most of its room is in view (General, Oversight) */
  roomHigh: 0.6,
  /** people in view: this many or more is a spot open to many (Privacy) */
  peopleMany: 3,
  /** m: a front entrance in sight this near or nearer leaves a spot open to the way in (Privacy) */
  entranceNear: 8,
  /** m: a door in sight this near or nearer shows the way on (Wayfinding, a dwelling) */
  doorNear: 3,
  /** doors in sight: this many or more, the nearest within doorNear, is a spot the ways on show from (Wayfinding) */
  doorsMany: 2,
  /** m: a bench in sight this near or nearer is a seat at hand (Accessibility; not asked of a wheelchair user) */
  seatNear: 2,
  /** share of IBC 1017.2's limit: the straight line to an exit in sight, no wall across it, must be at most this share
   *  of the limit for PASS, so a walked path up to twice the line still keeps within it */
  exitShare: 0.5,
} as const

/** The clauses the CODE branch reads against, each checked against its source on 2026-12-09 (site/README.md). */
export const CLAUSES = {
  /** IBC 2021 Table 1017.2: exit access travel distance, Group B (an outpatient clinic, IBC 304.1), without a sprinkler
   *  system: 200 ft (300 ft with one) */
  ibcTravel: { ref: 'IBC 1017.2', m: 61, ft: 200 },
  /** IBC 2021 1013.1: exits and exit access doors marked by an exit sign readily visible from any direction of egress
   *  travel */
  ibcSigns: { ref: 'IBC 1013.1' },
  /** ADA 2010 Standards 404.2.3: door openings 32 in (815 mm) clear width minimum, a swinging door's measured between
   *  the face of the door and the stop, the door open 90 degrees */
  adaDoor: { ref: 'ADA 2010 404.2.3', m: 0.815, figure: '815 mm (32 in)' },
  /** SIA 500:2009 Hindernisfreie Bauten, Bauten mit Wohnungen: usable door width ("nutzbare Türbreite") 0.80 m at least */
  siaDoor: { ref: 'SIA 500', m: 0.8, figure: '0.80 m' },
} as const

/** One of a message's readings: a short label over its value, and the same in words for a screen reader */
export interface Stat {
  key: 'view' | 'room' | 'people' | 'seat'
  label: string
  value: string
  says: string
}

/** A message's check line: something to look at again ("check": a thing of the plan out of sight) or that holds
 *  ("clear": in sight, how far), from its `checks` only */
export interface Flag {
  tone: 'check' | 'clear'
  text: string
}

export type CodeStatus = 'PASS' | 'TO CHECK' | 'NONE'
export const CODE_STATUSES: readonly CodeStatus[] = ['PASS', 'TO CHECK', 'NONE']

/** The CODE branch: where a reading stands against a clause */
export interface Code {
  status: CodeStatus
  text: string
}

/** The SUGGEST branch: something to change, a good spot to keep, or nothing to change */
export interface Suggest {
  tone: 'change' | 'keep' | 'none'
  text: string
}

export interface Report {
  /** its number, the same as over its head (Perceptant n) */
  n: number
  /** who it is: its type, or its role (Nurse) */
  who: string
  /** its eye height, as the sender line shows it */
  eyes: string
  lens: Lens
  /** its readings: how far its line of sight runs, the share of its room's floor in view, the people in view, the
   *  nearest bench in sight (where its plan has benches) */
  stats: Stat[]
  flag: Flag
  code: Code
  suggest: Suggest
}

const m = (d: number) => `${(Math.round(d * 10) / 10).toFixed(1)} m`
/** an opening's width, to the centimetre */
const cm = (w: number) => `${w.toFixed(2)} m`
const T = THRESHOLDS

const people = (p: Reported) => p.sights.filter((s) => s.kind === 'figure')
/** how many people are in its view: its count where the export gives one, else those its sightlines run to */
const inView = (p: Reported) => p.in_view ?? people(p).length
const count = (n: number) => (n === 0 ? 'no one' : n === 1 ? '1 person' : `${n} people`)
const nearestPerson = (p: Reported) => [...people(p)].sort((a, b) => a.d - b.d)[0]
/** which side a sightline runs to, as it is turned off the line of sight */
const side = (s: SightTo) => (Math.abs(s.off) < 10 ? 'ahead' : s.off > 0 ? 'to the left' : 'to the right')
const setting = (p: Reported): Setting => p.setting ?? 'public'

/** m: how far its line of sight runs (v1's View depth) */
function depth(p: Reported): number {
  return p.readings.find((r) => r.measure === 'view_depth')?.value ?? 0
}

/** v1's Floor seen: the share of its own room's floor in view, and the room */
function floor(p: Reported): { share: number; room: string } {
  const r = p.readings.find((x) => x.measure === 'floor_seen')
  return { share: Number(r?.detail.room_share ?? 0), room: String(r?.detail.room ?? p.room ?? 'its room') }
}
const pct = (p: Reported) => formatReading({ unit: 'share', value: floor(p).share })

/** the doors (and entrances) its sightlines run to, nearest first, each with its opening width where the plan has it */
function doorsOf(p: Reported): (SightTo & { width: number | null })[] {
  return p.sights
    .filter((s) => s.kind === 'door' || s.kind === 'entrance')
    .map((s) => ({ ...s, width: s.w ?? (typeof s.of === 'number' ? (p.openings?.[s.of] ?? null) : null) }))
    .sort((a, b) => a.d - b.d)
}

/** the door an Accessibility line and its CODE name: the nearest in sight narrower than the clause's width, else the
 *  nearest in sight with a width; null where none is in sight */
function doorFor(p: Reported, min: number) {
  const doors = doorsOf(p).filter((s) => s.width !== null)
  return doors.find((s) => s.width! < min) ?? doors[0] ?? null
}
const clauseOf = (p: Reported) => (setting(p) === 'dwelling' ? CLAUSES.siaDoor : CLAUSES.adaDoor)

/** A figure's readings */
export function statsOf(p: Reported): Stat[] {
  const f = floor(p)
  const room = pct(p)
  const n = inView(p)
  const seat = p.checks.seat
  const stats: Stat[] = [
    { key: 'view', label: 'View', value: m(depth(p)), says: `line of sight ${m(depth(p))}` },
    { key: 'room', label: 'Room', value: room, says: `${room} of the ${f.room}'s floor in view` },
    { key: 'people', label: 'People', value: `${n}`, says: `${n} ${n === 1 ? 'person' : 'people'} in view` },
  ]
  // the nearest bench, where its plan has benches to ask after
  if (seat !== undefined)
    stats.push({
      key: 'seat',
      label: 'Seat',
      value: seat === null ? 'none' : m(seat),
      says: seat === null ? 'no bench in sight' : `nearest bench in sight ${m(seat)}`,
    })
  return stats
}

/** the things a check line names, as it names them in sight and out of it */
const THINGS: Record<keyof Checks, { seen: string; hidden: string }> = {
  entrance: { seen: 'front entrance', hidden: 'front entrance' },
  desk: { seen: 'front desk', hidden: 'front desk' },
  seat: { seen: 'a bench', hidden: 'every bench' },
}
const and = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

/** "Front entrance and front desk out of sight": each of `of` must be out of its sight */
function hidden(p: Reported, of: (keyof Checks)[]): Flag {
  for (const k of of) if (p.checks[k] !== null) throw new Error(`${p.id}: the ${k} is in sight`)
  return { tone: 'check', text: `${cap(and(of.map((k) => nameOf(p, k).hidden)))} out of sight` }
}

/** what a check is called: its plan's name for it, else the clinic's */
const nameOf = (p: Reported, k: keyof Checks) => p.names?.[k] ?? THINGS[k]

/** "Front entrance in sight, 11.0 m", "Front desk 1.3 m and a bench 3.3 m in sight": each of `of` must be in sight */
function seen(p: Reported, of: (keyof Checks)[]): Flag {
  const d = of.map((k) => {
    const v = p.checks[k]
    if (v === null || v === undefined) throw new Error(`${p.id}: the ${k} is out of sight`)
    return v
  })
  const text =
    of.length === 1 ? `${nameOf(p, of[0]).seen} in sight, ${m(d[0])}` : `${and(of.map((k, i) => `${nameOf(p, k).seen} ${m(d[i])}`))} in sight`
  return { tone: 'clear', text: cap(text) }
}

/** Each of the Perceive window's five's check line, by its id: the one thing of its checks most worth saying of where
 *  it stands (the CHECK branch; what it says is whatever the checks give) */
const FLAGS: Record<string, (p: Reported) => Flag> = {
  // over the benches, the room's whole length to the door out
  benches: (p) => seen(p, ['entrance']),
  // facing the door out, the desk behind it
  entrance: (p) => hidden(p, ['desk']),
  // the long view runs away from both
  across: (p) => hidden(p, ['entrance', 'desk']),
  // at the desk's end: the desk at hand and a bench through the opening
  desk: (p) => seen(p, ['desk', 'seat']),
  // behind the desk: neither the way in nor anyone seated
  nurse: (p) => hidden(p, ['entrance', 'seat']),
}

const CHECKED: (keyof Checks)[] = ['entrance', 'desk', 'seat']

/** A figure's check line (one placed for no line of its own: what of the checks its plan asks after is out of its
 *  sight, else all of them in sight) */
export function flagOf(p: Reported): Flag {
  const own = FLAGS[p.id]
  if (own) return own(p)
  const asked = CHECKED.filter((k) => p.checks[k] !== undefined)
  const out = asked.filter((k) => p.checks[k] === null)
  return out.length ? hidden(p, out) : seen(p, asked)
}

// ---- the lenses' rules: each a function of the readings only, in order, the first that holds says it ----

const change = (text: string): Suggest => ({ tone: 'change', text })
const keep = (text: string): Suggest => ({ tone: 'keep', text: `a good spot: ${text}; keep it` })
const none = (text: string): Suggest => ({ tone: 'none', text: `none: ${text}; keep it as drawn` })

/** the things every spot of a public plan is asked about (its way in and its desk), those its plan has; none in a
 *  dwelling, where a room need not see the entrance door */
const anchorsOf = (p: Reported): ('entrance' | 'desk')[] =>
  setting(p) === 'public' ? (['entrance', 'desk'] as const).filter((k) => p.checks[k] !== undefined) : []
const shown = (p: Reported, k: keyof Checks) => `${nameOf(p, k).seen} in sight ${m(p.checks[k]!)}`

const RULES: Record<LensId, (p: Reported) => Suggest> = {
  general: (p) => {
    const anchors = anchorsOf(p)
    const out = anchors.filter((k) => p.checks[k] === null)
    const v = depth(p)
    const { share } = floor(p)
    if (anchors.length && out.length === anchors.length)
      return change(`bring the ${out.map((k) => nameOf(p, k).hidden).join(' or the ')} into view; ${out.length > 1 ? 'both are' : 'it is'} out of sight from here`)
    if (v < T.viewShort && share < T.roomLow)
      return change(`line of sight ${m(v)}, ${pct(p)} of the room in view: a wider opening would bring more of the room into sight`)
    if (share >= T.roomHigh) return keep(`${pct(p)} of the room in view, line of sight ${m(v)}`)
    const lead = anchors.find((k) => p.checks[k] !== null)
    return none(`${lead ? shown(p, lead) : `line of sight ${m(v)}`}, ${pct(p)} of the room in view`)
  },
  wayfinding: (p) => {
    const e = p.checks.entrance
    if (e !== null && e !== undefined) return keep(shown(p, 'entrance'))
    if (setting(p) === 'public') {
      if (p.checks.desk !== null && p.checks.desk !== undefined) return none(`${shown(p, 'desk')}, ${nameOf(p, 'entrance').hidden} out of sight`)
      return change(`${and(anchorsOf(p).map((k) => nameOf(p, k).hidden))} out of sight: open a view to one of them, or sign the way`)
    }
    const doors = doorsOf(p)
    const near = doors[0]
    if (near && near.d <= T.doorNear && doors.length >= T.doorsMany) return keep(`${doors.length} doors in sight, the nearest ${m(near.d)}`)
    if (near && near.d <= T.doorNear) return none(`a door in sight ${m(near.d)} ${side(near)}`)
    if (near) return change(`nearest door in sight ${m(near.d)}: an opening nearer this spot would show the way on`)
    return change(`no door in sight, line of sight ${m(depth(p))}: an opening here would show the way on`)
  },
  oversight: (p) => {
    const { share } = floor(p)
    const n = inView(p)
    const desk = p.checks.desk
    if (share < T.roomLow) return change(`${pct(p)} of the room in view, line of sight ${m(depth(p))}: a wider opening would put more of the room in sight`)
    if (setting(p) === 'public' && desk === null) return change(`${nameOf(p, 'desk').hidden} out of sight from here: open a line between this spot and the desk`)
    if (share >= T.roomHigh && n >= 1) return keep(`${pct(p)} of the room and ${count(n)} in view`)
    const at = desk !== null && desk !== undefined ? `, ${shown(p, 'desk')}` : ''
    return none(`${count(n)} in view, ${pct(p)} of the room${at}`)
  },
  privacy: (p) => {
    const n = inView(p)
    const e = p.checks.entrance
    const near = nearestPerson(p)
    if (n >= T.peopleMany) return change(`${count(n)} in view${near ? `, the nearest ${m(near.d)}` : ''}: a screen on one side would shelter this spot`)
    if (setting(p) === 'public' && e !== null && e !== undefined && e <= T.entranceNear)
      return change(`${shown(p, 'entrance')}: a screen between would shelter this spot`)
    if (n === 0) return { tone: 'keep', text: `a sheltered spot: no one in view, ${pct(p)} of the room; keep it` }
    const anchors = anchorsOf(p)
    if (anchors.length && anchors.every((k) => p.checks[k] === null))
      return { tone: 'keep', text: `a sheltered spot: ${and(anchors.map((k) => nameOf(p, k).hidden))} out of sight, ${count(n)} in view; keep it` }
    return none(`${count(n)} in view, ${pct(p)} of the room`)
  },
  access: (p) => {
    const clause = clauseOf(p)
    const door = doorFor(p, clause.m)
    const narrow = door && door.width! < clause.m ? door : null
    if (narrow) return change(`the ${narrow.label} ${m(narrow.d)} off opens ${cm(narrow.width!)}: widen it to ${clause.figure} or more`)
    const seat = p.checks.seat
    // a bench is asked after where the plan has benches, and not for a wheelchair user (who brings a seat)
    if (seat !== undefined && p.type !== 'wheelchair') {
      if (seat === null) return change(`no bench in sight: a seat within ${m(T.seatNear)} of this spot`)
      if (seat > T.seatNear) return change(`nearest bench in sight ${m(seat)}: add one within ${m(T.seatNear)}`)
      return keep(`a bench in sight ${m(seat)} off`)
    }
    if (door) return keep(`the ${door.label} ${m(door.d)} off opens ${cm(door.width!)}`)
    return none(`no door in sight, line of sight ${m(depth(p))}`)
  },
}

/** A figure's suggestion under a lens */
export const suggestOf = (p: Reported, lens: LensId = LENS_DEFAULT): Suggest => RULES[lens](p)

/** A figure's CODE line under a lens: the clause its lens's concern falls under, and where its reading stands */
export function codeOf(p: Reported, lens: LensId = LENS_DEFAULT): Code {
  const door = doorFor(p, clauseOf(p).m)
  if (setting(p) === 'dwelling') {
    const c = CLAUSES.siaDoor
    const atDoor = (): Code => ({
      status: 'TO CHECK',
      text: `${c.ref}, dwellings: usable door width ${c.figure}; the ${door!.label} ${m(door!.d)} off opens ${cm(door!.width!)}${door!.width! < c.m ? ', less than that' : ''}`,
    })
    if ((lens === 'general' || lens === 'access') && door) return atDoor()
    const NONE: Record<LensId, string> = {
      general: 'no code sets what a spot in a dwelling sees',
      wayfinding: 'no code asks for the entrance door in sight inside a dwelling',
      oversight: 'no code sets who sees whom inside a dwelling',
      privacy: 'no code sets how open a spot in a dwelling is to view',
      access: 'no code sets what a spot in a dwelling has within reach',
    }
    return { status: 'NONE', text: `${NONE[lens]}; a design choice` }
  }
  const e = p.checks.entrance
  const t = CLAUSES.ibcTravel
  switch (lens) {
    case 'general':
      if (e !== null && e !== undefined && e <= T.exitShare * t.m)
        return { status: 'PASS', text: `${t.ref}, Group B: front entrance in sight ${m(e)}, no wall between, within the ${t.m} m (${t.ft} ft) of exit access travel allowed unsprinklered` }
      return { status: 'TO CHECK', text: `${t.ref}, Group B: ${t.m} m (${t.ft} ft) of exit access travel unsprinklered, walked from this spot to an exit` }
    case 'wayfinding':
      return {
        status: 'TO CHECK',
        text: `${CLAUSES.ibcSigns.ref}: an exit sign readily visible from any direction of egress travel; ${e !== null && e !== undefined ? `front entrance in sight ${m(e)}` : 'front entrance out of sight from here'}`,
      }
    case 'oversight':
      return { status: 'NONE', text: 'no code sets what a front desk sees; a design choice' }
    case 'privacy':
      return { status: 'NONE', text: 'no building code sets how open a spot is to view; a design choice' }
    case 'access': {
      const c = CLAUSES.adaDoor
      if (door) return { status: 'TO CHECK', text: `${c.ref}: ${c.figure} clear width, the door open 90°; the ${door.label} ${m(door.d)} off opens ${cm(door.width!)}` }
      return { status: 'NONE', text: 'no code sets how far a bench is from a spot; a design choice' }
    }
  }
}

/** A figure's log entry under a lens */
export function reportOf(p: Reported, lens: LensId = LENS_DEFAULT): Report {
  return {
    n: p.n,
    who: p.label,
    eyes: `${p.eye_height.toFixed(2)} m`,
    lens: lensOf(lens),
    stats: statsOf(p),
    flag: flagOf(p),
    code: codeOf(p, lens),
    suggest: suggestOf(p, lens),
  }
}

/** What a tag over a sightline's marker says: what it lands on and how far, "door 3.8 m" */
export const tagOf = (s: SightTo) => `${s.label} ${m(s.d)}`

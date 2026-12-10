/** The System section's cycle (sections/SystemFlow.tsx): once in view, the three loops light up in turn, each alone
 *  and then all three together, so the reader sees each way in and then the parts they share. Each state lights the
 *  union of its loops' parts (litByLoop in flow/graph.ts); the rest stays in a quiet state, never gone. The order (the
 *  author's, 2026-12-05): LIVE, STATIC, INTERACTIVE, all three, and LIVE again; the pairs that once came between are
 *  gone, and so is the rest with nothing lit. At least one loop is always lit; all three to LIVE keeps LIVE lit. Slower
 *  than its first cut (2.8 s a state, 0.6 s fades), at the author's word: it changed too fast.
 *
 *  Timing in ms. A state change crossfades in FADE: what goes out dims at once; what comes in lights along its loop, a
 *  line drawn in ink from its start to its end and each box as its line reaches it, a STAGGER a step down the flow
 *  (`steps`). Parts lit in both states stay lit. */

import { EDGES, GROUPS, litByLoop, ranks, type Loop } from './graph'

export interface CycleState {
  id: string
  /** the loops lit, one or more */
  loops: Loop[]
  /** how long it holds before the next, the crossfade included */
  hold: number
}

/** the crossfade between two states: the dimming, and each line's draw */
export const FADE = 900
/** a step further down a loop lights this much later */
export const STAGGER = 80
/** a line's ink is drawn along it in this time */
export const DRAW = 800
/** a loop shown by the reader (hover, focus or click) lights faster than the cycle: its crossfade, its lines' draw, and
 *  the share of the step-down delays it keeps (the author, 2026-12-08) */
export const QUICK_FADE = 280
export const QUICK_DRAW = 300
export const QUICK_PACE = 0.35
/** from the section coming into view (all of it fading in quiet) to the first loop lighting */
export const INTRO = 900

const ONE = 4800
const ALL = 6000

export const SEQUENCE: CycleState[] = [
  { id: 'live', loops: ['live'], hold: ONE },
  { id: 'static', loops: ['static'], hold: ONE },
  { id: 'interactive', loops: ['interactive'], hold: ONE },
  { id: 'all', loops: ['live', 'static', 'interactive'], hold: ALL },
]

/** one turn of the cycle, ms */
export const CYCLE = SEQUENCE.reduce((s, x) => s + x.hold, 0)

export const nextIndex = (i: number): number => (i + 1) % SEQUENCE.length

/** What a set of loops lights: every loop's parts (its chevron, lines, boxes, junctions and the groups its lines
 *  touch), and a group whose member is lit. */
export function litOf(loops: Loop[]): Set<string> {
  const lit = new Set<string>()
  for (const l of loops) for (const id of litByLoop(l)) lit.add(id)
  for (const g of GROUPS) if (g.members.some((m) => lit.has(m))) lit.add(g.id)
  return lit
}

/** How far down its loop each part is, in steps: a box or group by the forward flow's rank (ranks in flow/graph.ts),
 *  a line by the box it leaves; a feedback box a step after the box its line leaves, so the loop closes last. */
export function steps(): Map<string, number> {
  const r = ranks()
  // the feedback boxes no forward line reaches (Dynamic viewport feedback, User refinement, Spatial projection), in
  // EDGES' order, which puts each feedback line after the one into the box it leaves
  for (const e of EDGES.filter((x) => x.back)) if (!r.has(e.to)) r.set(e.to, (r.get(e.from) ?? 0) + 1)
  const out = new Map<string, number>(r)
  for (const e of EDGES) out.set(e.id, r.get(e.from) ?? 0)
  return out
}

/** When each part lights after a state change, ms: a line starts drawing at its step; a box lights as its first line
 *  reaches it (part way, so it does not wait for the line's end). */
export function delays(): Map<string, number> {
  const s = steps()
  const out = new Map<string, number>()
  // (a loop's first box, which no line reaches, at once)
  for (const [id, k] of s) out.set(id, EDGES.some((e) => e.id === id) ? k * STAGGER : k === 0 ? 0 : (k - 1) * STAGGER + DRAW * 0.6)
  // a group lights with the first of its members (or its own line, if sooner)
  for (const g of GROUPS) out.set(g.id, Math.min(out.get(g.id) ?? Infinity, ...g.members.map((m) => out.get(m) ?? Infinity)))
  return out
}

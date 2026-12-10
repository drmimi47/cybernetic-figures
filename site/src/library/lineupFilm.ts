import { MARK_MIDDLE } from '../components/markPath'
import { ease, smooth } from './titles'

/** The film's bodies (sections/Lineup.tsx), its last shots on one stage, as a pure function of the s into its layer
 *  (library/reel.ts LAYER_IN.bodies):
 *
 *  1. a section: three of the row (the child, the adult, the wheelchair user) side on, each at its place in the row and
 *     at its own height, before a counter 1.35 m high; each one's sightline drawn from its eyes, level: the adult's
 *     clears the counter, the other two run into it, what lies past it dashed;
 *  2. the match cut: the section goes, the three turn to the row's own turn where they stand, and the rest of the row
 *     comes in round them; then the eye line, dashed, runs from head to head (`bodiesAt`, library/reel.ts);
 *  3. the ending (2026-12-10, the author's): the words go (the title, the names and eye levels, the eye line); the four
 *     others slide into the middle body one after another, sides alternating, each fading as it reaches it (every one of
 *     them one parametric mannequin); the camera rises to straight overhead, centring on and dollying in close to its
 *     head and shoulders; the mark fades in over them, registered (`topFraming`), as the body fades away under it
 *     (reel.ts LOGO_T, the end card). Until then the camera rose over the whole row and the plugins' montage cut in. */

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const span = (t: number, [a, b]: readonly [number, number]) => clamp01((t - a) / (b - a))

/** s into the layer */
export const LINEUP_T = {
  /** the first sightline starts drawing, and the wait before the next */
  sight: 1.2,
  sightStagger: 0.45,
  section: [5.8, 6.6] as const,
  turn: [5.8, 7.0] as const,
  others: [6.2, 7.2] as const,
  eye: [6.8, 7.2] as const,
  /** the eye line goes from head to head from here (FILM_LOOKS) */
  looks: 7.0,
  /** the ending: the names, their eye levels and the eye line going with the title (reel.ts FILM_CUES.everybody.out) */
  words: [11.6, 12.1] as const,
  /** the first body starts sliding in, the beat between one and the next, and how long each takes */
  merge: 12.2,
  mergeStagger: 0.32,
  mergeS: 0.6,
  /** the middle body turned square to the camera as the others come in, so seen from above its shoulders lie across */
  square: [12.0, 13.6] as const,
  /** the camera rising to straight overhead; centring on the head and dollying in to it, a moment behind */
  rise: [13.5, 15.6] as const,
  close: [13.8, 15.9] as const,
  /** the mark fading in over the head and shoulders (reel.ts LOGO_T.mark), and the body fading away under it */
  mark: [16.1, 16.9] as const,
  gone: [16.3, 17.1] as const,
  /** the end card: its name and promise in, all of it going to the night, and the loop's end */
  name: 17.0,
  slogan: 17.55,
  out: [20.6, 21.8] as const,
  end: 21.9,
}

/** indices into the row (lineupCycle.ts ORDER: child, teen, adult, elderly, wheelchair): the three the section shows,
 *  and the order their sightlines draw in: the adult's first, the one that clears, the child's last */
export const SECTION_BODIES = [0, 2, 4] as const
export const SIGHT_ORDER = [2, 4, 0] as const

/** the body the others come into (the adult, in the row's middle), and the order they come in: the teen (left), the
 *  wheelchair user (right), the child (left), the older person (right): sides alternating, the order otherwise as if
 *  drawn by chance, and fixed */
export const MIDDLE = 2
export const MERGE_ORDER = [1, 4, 0, 3] as const

/** m: the counter before each of the three (its height, its thickness and how far ahead of the body's middle its face
 *  stands: the wheelchair's footrests reach further), how far a clear line runs past it, and how far the dashed part
 *  past a blocked one runs */
export const COUNTER = { h: 1.35, t: 0.1, ahead: [0.42, 0.42, 0.7] as const, past: 0.7, hidden: 0.55 }

/** m: the row's view across in the section and after it (wide enough for the wheelchair's counter at the row's end) */
export const ROW_ACROSS = 7

/** the eye line's visits in the film: the adult first, then the child, the teen, the older person and the wheelchair
 *  user (indices into ORDER), and s past LINEUP_T.looks each is looked at from */
export const FILM_LOOKS: readonly { at: number; from: number }[] = [
  { at: 2, from: 0 },
  { at: 0, from: 0.9 },
  { at: 1, from: 1.7 },
  { at: 3, from: 2.5 },
  { at: 4, from: 3.3 },
]

export interface LineupState {
  /** 0..1: the section shown (the counters, the slab, the sightlines) */
  section: number
  /** 0 the three side on, facing their counters .. 1 at the row's own turn */
  turn: number
  /** 0..1: the rest of the row shown */
  others: number
  /** s since each of the three's sightlines started drawing (in SECTION_BODIES' order), and how far they show */
  sight: { t: number[]; o: number }
  /** 0..1: the eye line shown */
  eye: number
  /** 0..1: the names and eye levels under the bodies shown */
  names: number
  /** each body (in ORDER): 0..1 of the way slid into the middle one, and 0..1 shown (it fades as it reaches it) */
  merge: number[]
  shown: number[]
  /** 0..1: the middle body turned square to the camera */
  square: number
  /** 0 the row seen from the front .. 1 straight down */
  rise: number
  /** 0 the row's framing .. 1 close on the middle body's head and shoulders, the mark's place (`topFraming`) */
  close: number
  /** 0..1: the bodies faded away under the mark */
  gone: number
}

/** s into the layer the body `i` (in ORDER) starts sliding in at, or Infinity for the middle one */
export function mergeFrom(i: number): number {
  const k = (MERGE_ORDER as readonly number[]).indexOf(i)
  return k < 0 ? Infinity : LINEUP_T.merge + k * LINEUP_T.mergeStagger
}

/** share of a body's slide after which it fades, as it reaches the middle one */
export const MERGE_FADE = 0.45

export function lineupAt(local: number): LineupState {
  const section = 1 - smooth(span(local, LINEUP_T.section))
  const t = SECTION_BODIES.map((b) => local - LINEUP_T.sight - SIGHT_ORDER.indexOf(b) * LINEUP_T.sightStagger)
  const words = smooth(span(local, LINEUP_T.words))
  const u = [0, 1, 2, 3, 4].map((i) => clamp01((local - mergeFrom(i)) / LINEUP_T.mergeS))
  return {
    section,
    turn: ease(span(local, LINEUP_T.turn)),
    others: smooth(span(local, LINEUP_T.others)),
    sight: { t, o: section },
    eye: smooth(span(local, LINEUP_T.eye)) * (1 - words),
    names: 1 - words,
    merge: u.map((v) => ease(v)),
    shown: u.map((v) => 1 - smooth((v - MERGE_FADE) / (1 - MERGE_FADE))),
    square: ease(span(local, LINEUP_T.square)),
    rise: ease(span(local, LINEUP_T.rise)),
    close: ease(span(local, LINEUP_T.close)),
    gone: smooth(span(local, LINEUP_T.gone)),
  }
}

/** m: the body's width seen from above that the mark's arms span (its grid's 0.5 to 23.5): the adult's shoulders, out
 *  to the joints' balls, measured on top-down frames of the film's mannequin (2026-12-10: 0.56 left the shoulders a
 *  fifth wider than the mark) */
export const MARK_ACROSS = 0.6
/** the mark's arms across, in its grid's units */
export const MARK_ARMS = 23

/** The camera close over the middle body at the end: looking straight down (the screen's right the world's +x, its
 *  foot +z), its middle over (cx, cz) and its view hw x hh m either side, k px a m, so the head's middle (`head`, world
 *  m, x and z) falls on the mark's middle and the body's width across falls under the mark's arms. `mark`: the end
 *  card's mark on the `w` x `h` frame (px: its box's left, top and size). Pure. */
export function topFraming(w: number, h: number, mark: { x: number; y: number; size: number }, head: { x: number; z: number }) {
  const k = (mark.size * (MARK_ARMS / 24)) / MARK_ACROSS
  const mx = mark.x + (MARK_MIDDLE[0] / 24) * mark.size
  const my = mark.y + (MARK_MIDDLE[1] / 24) * mark.size
  return { cx: head.x - (mx - w / 2) / k, cz: head.z - (my - h / 2) / k, hw: w / 2 / k, hh: h / 2 / k, k }
}

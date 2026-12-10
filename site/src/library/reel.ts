import { INTRO_T, NAME_CUE } from './intro'
import { LINEUP_T } from './lineupFilm'
import { LIB_CUES, LIB_T, LIBRARY_S, TURN, TURNS } from './timeline'
import { ease, smooth, type Cue } from './titles'

/** The film (sections/Library.tsx): one short pitch, played by time in a rounded frame as an embedded video plays,
 *  muted and looping. Cut 2026-12-09 to the author's storyboard (the main session's copy) and re-cut 2026-12-10 to his
 *  notes on it, twelve shots, one into the next by the moves product films use and nothing else (a cross-dissolve, a
 *  dissolve with a small push, a match cut and a match dissolve, a line drawn on, a wipe, a dolly, an orbit and a rise,
 *  words coming in one by one, a staggered slide and fade):
 *
 *  1. the mark walks in from the left, turns to the eye, its rays drawn on; the name (library/intro.ts, FilmIntro.tsx);
 *  2. the mannequin's own traced outline, "Ceci n'est pas une personne.", and a match dissolve to the mannequin
 *     (timeline.ts, scene.ts `standOutline`);
 *  3. the library pulling out from its middle figure (timeline.ts, scene.ts);
 *  4. pushed back in, the mannequin seated on the stair, posed by each drawing, the hero's last word flipping with it;
 *  5. the dolly in to the head, the question, its sightlines drawn on and the orbit;
 *  6. a wipe to the manifesto's loop drawing itself, alone in the middle of the frame (LoopDiagram.tsx);
 *  7. a dissolve to its quote, alone in the middle of the frame;
 *  8. a corridor's corner and the turning circle that does not fit, its tag (CornerDiagram.tsx);
 *  9. a section: three bodies before a counter, their sightlines (sections/Lineup.tsx, lineupFilm.ts);
 *  10. the match cut to the whole row, every body, the eye line from head to head;
 *  11. the words go and the others slide into the middle body one after another, the camera rising to straight overhead
 *      and coming in close on its head and shoulders;
 *  12. the mark fading in over them, registered, as the body fades away under it; the name and the promise; then the
 *      card fades to the night the walk in starts on, and the film loops.
 *
 *  Its picture is layers, one over another, each coming in over the one before (`LAYER_MOVE`); on the same paper, so the
 *  eye reads one picture changing. Everything here is a pure function of the film's time, so it can be sought to any
 *  moment and drawn the same. The film before the 2026-12-09 cut (the access plan's 46%, the clinic's nurse) is kept at
 *  git ref refs/saved/library-film-classic-20261209. */

/** The frame's layers, one over another */
export type ReelLayerId = 'library' | 'loop' | 'quote' | 'corner' | 'bodies'

export const REEL_LAYERS: readonly ReelLayerId[] = ['library', 'loop', 'quote', 'corner', 'bodies']

/** s on the film: where each layer starts (its drawing is handed the time from there) and the move it comes in over the
 *  one before by, ended at the second (the one before held whole under it until it is in). The library is there from
 *  the start, its night under the mark. */
export const LAYER_IN: Record<ReelLayerId, readonly [number, number]> = {
  library: [0, 0],
  loop: [40.6, 41.5],
  quote: [46.2, 47.0],
  corner: [52.6, 53.6],
  bodies: [58.1, 59.1],
}

/** s: the film's whole length, one loop (the bodies' layer runs to its end: lineupFilm.ts LINEUP_T.end) */
export const REEL_LENGTH = LAYER_IN.bodies[0] + LINEUP_T.end

/** How each layer comes in: a straight-edged wipe across the frame (the loop, onto the white), a dissolve with a small
 *  push (the one going drifts a little larger as the one coming settles from a little smaller), or a cut */
export type LayerMove = 'cut' | 'wipe' | 'push'
export const LAYER_MOVE: Record<ReelLayerId, LayerMove> = { library: 'cut', loop: 'wipe', quote: 'push', corner: 'push', bodies: 'push' }

/** s on the film where a layer's own time starts */
export const layerFrom = (layer: ReelLayerId): number => LAYER_IN[layer][0]

/** how much larger the layer going is by the end of a dissolve, and how much smaller the one coming starts */
export const PUSH_OUT = 0.035
export const PUSH_IN = 0.02

export interface LayerLook {
  /** 0..1 shown */
  o: number
  /** its scale, about the frame's middle */
  scale: number
  /** 0..1: the share of the frame, from its right edge, the layer's wipe has still to uncover (0: whole) */
  wipe: number
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const span = (t: number, [a, b]: readonly [number, number]) => (b > a ? clamp01((t - a) / (b - a)) : t >= a ? 1 : 0)

/** the film's time, folded into one loop */
export const wrap = (t: number): number => (t >= 0 && t < REEL_LENGTH ? t : ((t % REEL_LENGTH) + REEL_LENGTH) % REEL_LENGTH)

/** Each layer's look at `t`: the one playing whole, the one before it held whole under it while it comes in (pushed a
 *  little larger as it goes, under a push). Pure. */
export function layersAt(t: number): Record<ReelLayerId, LayerLook> {
  const w = wrap(t)
  const out = {} as Record<ReelLayerId, LayerLook>
  REEL_LAYERS.forEach((id, i) => {
    const [a, b] = LAYER_IN[id]
    const move = LAYER_MOVE[id]
    const next = REEL_LAYERS[i + 1]
    const k = i === 0 ? 1 : span(w, [a, b])
    const gone = next ? w >= LAYER_IN[next][1] && (LAYER_MOVE[next] !== 'cut' || w >= LAYER_IN[next][0]) : false
    const before = i > 0 && w < a
    const o = before || gone ? 0 : move === 'push' ? smooth(k) : 1
    const settle = move === 'push' ? (1 - ease(k)) * -PUSH_IN : 0
    const going = next && LAYER_MOVE[next] === 'push' ? ease(span(w, LAYER_IN[next])) : 0
    out[id] = { o, scale: 1 + settle + going * PUSH_OUT, wipe: move === 'wipe' && !before ? 1 - ease(k) : 0 }
  })
  return out
}

/** 0..1 each: how far each layer shows at `t` (a wiping layer shows the share it has uncovered). Pure. */
export function layerShownAt(t: number): Record<ReelLayerId, number> {
  const L = layersAt(t)
  return Object.fromEntries(REEL_LAYERS.map((id) => [id, L[id].o * (1 - L[id].wipe)])) as Record<ReelLayerId, number>
}

/** the layer playing at `t`: the latest come in that shows */
export function topAt(t: number): ReelLayerId {
  const L = layersAt(t)
  let top: ReelLayerId = 'library'
  for (const id of REEL_LAYERS) if (L[id].o > 0 && L[id].wipe < 1) top = id
  return top
}

// ---- the mark's end card ---------------------------------------------------------------------------------------------

const B = LAYER_IN.bodies[0]

/** s on the film: the end card, on the bodies' own time (lineupFilm.ts LINEUP_T): the mark fading in over the middle
 *  body's head and shoulders as the camera has come in close on them (a match dissolve: the body fades away under it),
 *  the name and the promise under it, word by word; then the whole card fading out as the night cross-fades in over
 *  the paper, the night the first shot's walk in starts on, so the film loops back into it with no cut. Until
 *  2026-12-10 the card came up on the night over the plugins' grid, and its mark walked off the top of the frame. */
export const LOGO_T = {
  mark: [B + LINEUP_T.mark[0], B + LINEUP_T.mark[1]] as const,
  name: { in: B + LINEUP_T.name, out: B + LINEUP_T.out[0] - 0.1 } satisfies Cue,
  tagline: { in: B + LINEUP_T.slogan, out: B + LINEUP_T.out[0] - 0.1 } satisfies Cue,
  out: [B + LINEUP_T.out[0], B + LINEUP_T.out[1]] as const,
}

export interface LogoState {
  /** 0..1: the card shown at all */
  shown: number
  /** 0..1: its mark shown */
  mark: number
  /** 0..1: the night cross-faded in over the paper, as the card goes */
  night: number
}

/** The end card at `t`. Pure. */
export function logoAt(t: number): LogoState {
  const w = wrap(t)
  const on = w >= LOGO_T.mark[0]
  const out = smooth(span(w, LOGO_T.out))
  return {
    shown: on ? 1 : 0,
    mark: on ? smooth(span(w, LOGO_T.mark)) * (1 - out) : 0,
    night: on ? out : 0,
  }
}

// ---- the words over the picture ------------------------------------------------------------------------------------

/** Every line over the picture but the library's own two (its layer draws those, to quieten the crowd under them:
 *  timeline.ts LIB_CUES.libraryA, libraryB), on the film's clock (titles.ts), in the order they come */
export const FILM_CUES = {
  name: NAME_CUE,
  magritteA: LIB_CUES.magritteA,
  magritteB: LIB_CUES.magritteB,
  posed: LIB_CUES.posed,
  see: LIB_CUES.see,
  eyes: LIB_CUES.eyes,
  quote: { in: LAYER_IN.quote[1] + 0.1, out: LAYER_IN.corner[0] },
  corner: { in: LAYER_IN.corner[0] + 0.9, out: B },
  child: { in: B + 0.8, out: B + LINEUP_T.section[0] },
  everybody: { in: B + 6.8, out: B + LINEUP_T.words[0] },
} satisfies Record<string, Cue>

/** the library's words on the film's clock (its layer starts with the film) */
export const LIBRARY_CUES = LIB_CUES

// ---- the bodies: the eye line from head to head (shot 10) -----------------------------------------------------------

/** The order the eye line visits the bodies in (indices into lineupCycle.ts ORDER: child, teen, adult, elderly,
 *  wheelchair) and s each is looked at from: the adult first, the one default the line sets the others against */
export const LOOKS: readonly { at: number; from: number }[] = [
  { at: 2, from: 0 },
  { at: 0, from: 2.2 },
  { at: 1, from: 3.4 },
  { at: 3, from: 4.6 },
  { at: 4, from: 5.8 },
]

/** s a look takes to go over to the next body */
export const LOOK_TURN = 0.45

/** `local` s into a run of looks (`looks`): how far each of the `n` bodies is looked at (0..1, at most two at once, as
 *  one goes over to the next), the body looked at, and how far the eye line has gone from the body before to it. Pure. */
export function bodiesAt(local: number, n = 5, looks: readonly { at: number; from: number }[] = LOOKS): { look: number[]; at: number; from: number; k: number } {
  let j = 0
  for (let i = 0; i < looks.length; i++) if (local >= looks[i].from) j = i
  const cur = looks[j]
  const prev = j > 0 ? looks[j - 1] : null
  const k = prev ? smooth((local - cur.from) / LOOK_TURN) : 1
  const look = Array.from({ length: n }, () => 0)
  look[cur.at] = k
  if (prev && k < 1) look[prev.at] = Math.max(look[prev.at], 1 - k)
  return { look, at: cur.at, from: prev ? prev.at : cur.at, k }
}

// ---- reduced motion: a still sequence ------------------------------------------------------------------------------

/** Asking for less motion, the film is a few stills in turn, each held STILL_S and cut to the next (no move, no
 *  dissolve): moments where the picture rests and its words are whole, one a shot at least. */
export const STILLS: readonly number[] = [4.6, 7.2, 10.2, 18.4, 27.8, 40.0, 45.6, 51.4, 57.0, 63.3, 69.1, 74.1, 77.0]
export const STILL_S = 5

/** the still shown `elapsed` s into the sequence, and its moment on the film */
export function stillAt(elapsed: number): { i: number; t: number } {
  const i = Math.floor(Math.max(0, elapsed) / STILL_S) % STILLS.length
  return { i, t: STILLS[i] }
}

// ---- the controls ---------------------------------------------------------------------------------------------------

/** s on the film under a pointer `x` px along a progress bar `w` px wide, held to its ends. Pure. */
export function timeAtX(x: number, w: number): number {
  if (!(w > 0)) return 0
  return clamp01(x / w) * REEL_LENGTH
}

/** s on the film a key moves to from `t` on the progress bar (a slider's keys: the arrows 5 s, Home and End its
 *  ends), or null for any other key. Pure. */
export function seekKey(key: string, t: number): number | null {
  const step = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 15, PageDown: -15 }[key]
  if (step) return Math.max(0, Math.min(REEL_LENGTH - 0.01, t + step))
  if (key === 'Home') return 0
  if (key === 'End') return REEL_LENGTH - 0.01
  return null
}

/** 0..1: how far the progress bar has filled at `t` */
export const fillAt = (t: number): number => clamp01(wrap(t) / REEL_LENGTH)

/** a time as a video player shows it: 0:07, 1:14 */
export function clock(t: number): string {
  const s = Math.max(0, Math.floor(t))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** the shots' bounds, for the tests, the README and the screen reader's parts: when each starts on the film */
export const SHOTS = {
  walk: 0,
  magritte: LIB_T.cutout[0],
  library: LIB_T.through[0],
  posed: LIB_T.push[0],
  see: LIB_T.dolly[0],
  loop: LAYER_IN.loop[0],
  quote: LAYER_IN.quote[0],
  corner: LAYER_IN.corner[0],
  section: B,
  everybody: B + LINEUP_T.section[0],
  merge: B + LINEUP_T.words[0],
  end: LOGO_T.mark[0],
} as const

/** What the film shows, shot by shot, for a screen reader's slider: the part playing at `t` */
export const PARTS: readonly { from: number; name: string }[] = [
  { from: SHOTS.walk, name: 'Figurant: the mark, a figure seen from above, walks in and looks out' },
  { from: SHOTS.magritte, name: 'Not a person, not just a figure' },
  { from: SHOTS.library, name: 'The library' },
  { from: SHOTS.posed, name: 'Figures designed for your drawing' },
  { from: SHOTS.see, name: 'What if it could see' },
  { from: SHOTS.loop, name: 'The designer and the drawing, a loop' },
  { from: SHOTS.quote, name: 'A drawing that answers back' },
  { from: SHOTS.corner, name: 'Where a wheelchair cannot turn' },
  { from: SHOTS.section, name: 'What a child cannot see' },
  { from: SHOTS.everybody, name: 'Every body' },
  { from: SHOTS.merge, name: 'Every body, one mannequin' },
  { from: SHOTS.end, name: 'Figurant' },
]

export const partAt = (t: number): string => {
  const w = wrap(t)
  let name = PARTS[0].name
  for (const p of PARTS) if (w >= p.from) name = p.name
  return name
}

/** the moments the film's turns land, for the tests */
export const BEATS = { turn: INTRO_T.turn, turns: TURNS.map((t) => t.at), drawingTurn: TURN, actEnd: LIBRARY_S }

/** A layer's drawing, called by the film's one loop on every frame it shows (sections/Library.tsx): `local` s into the
 *  layer (from its start), `dt` s since the last frame (0 while paused), `frame` the real time since the last frame,
 *  paused or not. An overlay's (the first shot's, `intro`) is called on every frame with the film's own time. */
export type ReelDraw = (local: number, dt: number, frame: number) => void

/** What the film hands its layers: each built layer puts its drawing on, and takes it off as it is let go (by its
 *  layer's id, or `intro`; AccessPlan.tsx and ReelClinic.tsx, out of the film since the re-cut, keep theirs). */
export interface ReelHandle {
  on(id: ReelLayerId | 'intro' | (string & {}), draw: ReelDraw): () => void
}

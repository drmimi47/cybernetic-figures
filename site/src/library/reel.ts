import { LIBRARY_VH } from './timeline'

/** The library's reel (sections/Library.tsx): one sequence played by time in a rounded frame, as an embedded video
 *  plays (after motif.io's "Watch more videos" frame, 2026-12-07, at the author's ask: until then the library was
 *  pinned for 5.6 screens of scroll and Every body was a section of its own). Five scenes, one story:
 *
 *  1. the library: the stock library's sameness, 25,000 figures and not one in the pose you need, and the survey's
 *     65%; then one figure, posed by the drawing (the library's own timeline, `libraryAt`, played by the clock instead
 *     of the scroll);
 *  2. the bodies: the five at their real sizes, the eye line going from the adult to each of the others;
 *  3. the access plan: the floor a walking adult reaches, then the share of it a wheelchair user reaches, 46%;
 *  4. sight: the story's Perceive chapter, the nurse at the clinic's front desk and the patient's routes, 0% of them
 *     in her view;
 *  5. revise: the story's Revise chapter, the wall opened for a counter and the question asked again, 45%.
 *
 *  The last two are one stage (sections/ReelClinic.tsx), the story's own (story/stage.ts), its script's states played
 *  by the clock (`clinicP`); they share one layer of the frame, so the second follows the first without a cut. Each
 *  other scene comes in over the one before it (FADE); the last goes down to the night the first opens on, so the loop
 *  joins as a video's does. Everything here is a pure function of the reel's time, so the reel can be scrubbed to any
 *  moment and drawn the same. Since 2026-12-07 (evening) five scenes, 82 s; until then the first three, 56 s. */

export type ReelSceneId = 'library' | 'bodies' | 'access' | 'sight' | 'revise'

/** The frame's layers, one over another: one a scene, but the clinic's two scenes share one (one stage) */
export type ReelLayerId = 'library' | 'bodies' | 'access' | 'clinic'

export interface ReelScene {
  id: ReelSceneId
  /** s: where it starts and ends on the reel */
  from: number
  to: number
  /** its name, as the progress bar reads it out */
  name: string
  /** its mark's word on the progress bar */
  short: string
  /** the layer it is drawn in */
  layer: ReelLayerId
}

/** s: the reel's whole length, one loop */
export const REEL_LENGTH = 82

export const REEL: readonly ReelScene[] = [
  { id: 'library', from: 0, to: 32, name: 'The library', short: 'Library', layer: 'library' },
  { id: 'bodies', from: 32, to: 45.5, name: 'Every body', short: 'Bodies', layer: 'bodies' },
  { id: 'access', from: 45.5, to: 57.5, name: "Where a wheelchair can't go", short: 'Reach', layer: 'access' },
  { id: 'sight', from: 57.5, to: 69.5, name: 'What the nurse can see', short: 'Sight', layer: 'clinic' },
  { id: 'revise', from: 69.5, to: REEL_LENGTH, name: 'Open the wall', short: 'Revise', layer: 'clinic' },
]

/** the layers, in the frame's order */
export const REEL_LAYERS: readonly ReelLayerId[] = ['library', 'bodies', 'access', 'clinic']

/** s: where a layer's first scene starts (its drawing is handed the time from there) */
export const layerFrom = (layer: ReelLayerId): number => REEL.find((s) => s.layer === layer)!.from

/** s: a scene coming in over the one before; and the last going down to the night before the loop starts again */
export const FADE = 0.6

/** s: the moment the reel stops on while it waits to be played, asking for less motion: the library pulled all the
 *  way out, 25,000 figures, both its lines on it and the survey's 65% under them */
export const POSTER_T = 16

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (v: number) => {
  const c = clamp01(v)
  return c * c * (3 - 2 * c)
}

/** the reel's time, folded into one loop */
export const wrap = (t: number): number => ((t % REEL_LENGTH) + REEL_LENGTH) % REEL_LENGTH

/** the scene playing at `t`, and the time into it */
export function sceneAt(t: number): { scene: ReelScene; i: number; local: number } {
  const w = wrap(t)
  let i = REEL.findIndex((s) => w >= s.from && w < s.to)
  if (i < 0) i = REEL.length - 1
  return { scene: REEL[i], i, local: w - REEL[i].from }
}

/** 0..1 each: how far each scene shows at `t`. The scene playing over the one before it as it comes in (that one held
 *  whole under it), and the last going down to the night over its last FADE s. Pure. */
export function layersAt(t: number): Record<ReelSceneId, number> {
  const out: Record<ReelSceneId, number> = { library: 0, bodies: 0, access: 0, sight: 0, revise: 0 }
  const { scene, i, local } = sceneAt(t)
  const isLast = i === REEL.length - 1
  out[scene.id] = isLast ? 1 - smooth((local - (scene.to - scene.from - FADE)) / FADE) : 1
  if (i > 0 && local < FADE) {
    // a scene on the same layer as the one before (the clinic's two) goes on from it, with nothing to fade
    if (REEL[i - 1].layer !== scene.layer) out[scene.id] *= smooth(local / FADE)
    out[REEL[i - 1].id] = 1
  }
  return out
}

/** 0..1 each: how far each of the frame's layers shows at `t`, the most of its scenes'. Pure. */
export function layerShownAt(t: number): Record<ReelLayerId, number> {
  const o = layersAt(t)
  const out: Record<ReelLayerId, number> = { library: 0, bodies: 0, access: 0, clinic: 0 }
  for (const s of REEL) out[s.layer] = Math.max(out[s.layer], o[s.id])
  return out
}

/** the scene drawn over the others at `t` (the one playing) */
export const topAt = (t: number): ReelSceneId => sceneAt(t).scene.id

/** A layer's drawing, called by the reel's one loop on every frame it shows (sections/Library.tsx): `local` s into
 *  the layer (from its first scene's start), `dt` s since the last frame (0 while paused), `frame` the real time since
 *  the last frame, paused or not. */
export type ReelDraw = (local: number, dt: number, frame: number) => void

/** What the reel hands its scenes: each built scene puts its drawing on its layer, and takes it off as it is let go. */
export interface ReelHandle {
  on(id: ReelLayerId, draw: ReelDraw): () => void
}

// ---- the library ------------------------------------------------------------------------------------------------

/** The library's own timeline (library/timeline.ts, written in vh of its old scroll) against the reel's seconds: [s
 *  into the scene, vh]. Even between keys. The pull out over the 25,000 and its first line; its second line, then the
 *  survey's 65% under them, held while they are read (6.5 s from 2026-12-07 evening, when the survey came in; 3 s
 *  until then); the night going up; the answer; then the four turns of the drawing, a little under 2 s apart. */
export const LIBRARY_KEYS: readonly [number, number][] = [
  [0, 0],
  [1, 4],
  [12.5, 205],
  [19, 250],
  [19.8, 268],
  [21.1, 298],
  [22.1, 326],
  [24, 377],
  [25.8, 422],
  [27.6, 466],
  [29.4, 511],
  [30.7, 543],
  [32, LIBRARY_VH],
]

/** 0..1: the library timeline's progress (library/timeline.ts `libraryAt`) `local` s into its scene. Pure. */
export function libraryP(local: number): number {
  const k = LIBRARY_KEYS
  if (local <= k[0][0]) return k[0][1] / LIBRARY_VH
  for (let i = 1; i < k.length; i++) {
    const [t1, v1] = k[i]
    if (local <= t1) {
      const [t0, v0] = k[i - 1]
      return (v0 + ((v1 - v0) * (local - t0)) / (t1 - t0)) / LIBRARY_VH
    }
  }
  return 1
}

// ---- the bodies -------------------------------------------------------------------------------------------------

/** The order the eye line visits the bodies in (indices into lineupCycle.ts ORDER: child, teen, adult, elderly,
 *  wheelchair): the adult first, the one default the line sets the others against, the wheelchair user last, whose
 *  plan comes next. And s into the scene each is looked at from. */
export const LOOKS: readonly { at: number; from: number }[] = [
  { at: 2, from: 0 },
  { at: 0, from: 3 },
  { at: 1, from: 5.4 },
  { at: 3, from: 7.8 },
  { at: 4, from: 10.2 },
]

/** s a look takes to go over to the next body */
export const LOOK_TURN = 0.5

/** `local` s into the bodies' scene: how far each of the `n` bodies is looked at (0..1, at most two at once, as one
 *  goes over to the next), the body looked at, and how far the eye line has gone from the body before to it. Pure. */
export function bodiesAt(local: number, n = 5): { look: number[]; at: number; from: number; k: number } {
  let j = 0
  for (let i = 0; i < LOOKS.length; i++) if (local >= LOOKS[i].from) j = i
  const cur = LOOKS[j]
  const prev = j > 0 ? LOOKS[j - 1] : null
  const k = prev ? smooth((local - cur.from) / LOOK_TURN) : 1
  const look = Array.from({ length: n }, () => 0)
  look[cur.at] = k
  if (prev && k < 1) look[prev.at] = Math.max(look[prev.at], 1 - k)
  return { look, at: cur.at, from: prev ? prev.at : cur.at, k }
}

// ---- the access plan --------------------------------------------------------------------------------------------

/** s into the access scene: the walking adult's floor alone until the first, the wheelchair's from the second */
export const ACCESS_TURN: [number, number] = [3.5, 5]

/** 0 the walking adult's floor .. 1 the wheelchair user's, `local` s into the access scene. Pure. */
export const accessK = (local: number): number => smooth((local - ACCESS_TURN[0]) / (ACCESS_TURN[1] - ACCESS_TURN[0]))

/** %: the share of the walking adult's floor reached at `k` (accessK), from the two bodies' shares (0..1). Pure. */
export const accessShare = (k: number, adult: number, wheelchair: number): number => Math.round((adult + (wheelchair - adult) * k) * 100)

// ---- the clinic: sight and revise ---------------------------------------------------------------------------------

/** The story's script (story/script.ts, its positions p: chapter index + progress) against the clinic layer's seconds,
 *  from Sight's start: [s, p]. Even between keys. Sight is the Perceive chapter (3): the camera coming in on the front
 *  desk, the nurse lit, her view opening, the patient's routes drawn and shown solid where she sees them (none),
 *  then held while the 0% is read. Revise is the Revise chapter (4): a beat on the same view as its words come in, the
 *  camera turning a little as the wall comes out and the counter goes in, the routes seen again, then held on the 45%.
 *  It stops short of 4.9, where the story's Animate begins bringing everyone back. */
export const CLINIC_KEYS: readonly [number, number][] = [
  [0, 3.0],
  [1.6, 3.2],
  [7, 3.88],
  [12, 3.9],
  [13, 3.9],
  [18, 4.62],
  [24.5, 4.8],
]

/** The script's positions the clinic's numbers come in at, as the story's own counters do (story/Story.tsx `data-at`,
 *  `data-dur`): the nurse's share of the routes from the desk as the seen routes settle; from the counter, counted up
 *  from it as the wall comes out. */
export const CLINIC_SEEN: readonly [number, number] = [3.72, 3.86]
export const CLINIC_COUNT: readonly [number, number] = [4.2, 4.6]
/** where the routes are drawn (script.ts T.routes): the key that names their two inks comes in with them */
export const CLINIC_ROUTES: readonly [number, number] = [3.45, 3.75]
/** s into the clinic layer: Sight's words going, and Revise's coming in, at the cut between the two scenes */
export const CLINIC_WORDS = { sightOut: [-0.6, 0] as const, reviseIn: [0, 0.6] as const }

/** The script's position `local` s into the clinic layer (from Sight's start). Pure. */
export function clinicP(local: number): number {
  const k = CLINIC_KEYS
  if (local <= k[0][0]) return k[0][1]
  for (let i = 1; i < k.length; i++) {
    const [t1, v1] = k[i]
    if (local <= t1) {
      const [t0, v0] = k[i - 1]
      return v0 + ((v1 - v0) * (local - t0)) / (t1 - t0)
    }
  }
  return k[k.length - 1][1]
}

const spanOf = (v: number, [a, b]: readonly [number, number]) => smooth((v - a) / (b - a))

export interface ClinicState {
  /** the script's position the stage is drawn at */
  p: number
  /** 0..1: Sight's words (its line, the nurse's share from the desk) and Revise's shown */
  sight: number
  revise: number
  /** 0..1: Sight's share shown (it comes in as the routes are seen) */
  seen: number
  /** % from the counter as Revise counts it, from the desk's to the counter's */
  pct: number
  /** 0..1: the key to the routes' two inks */
  key: number
}

/** Everything the clinic layer shows `local` s in (from Sight's start), but the stage's own state (story/script.ts
 *  `stateAt(p)`): `desk` and `counter` the nurse's shares of the routes, %. Pure. */
export function clinicAt(local: number, desk: number, counter: number): ClinicState {
  const p = clinicP(local)
  const cut = REEL.find((s) => s.id === 'revise')!.from - REEL.find((s) => s.id === 'sight')!.from
  const u = local - cut
  return {
    p,
    sight: 1 - spanOf(u, CLINIC_WORDS.sightOut),
    revise: spanOf(u, CLINIC_WORDS.reviseIn),
    seen: spanOf(p, CLINIC_SEEN),
    pct: Math.round(desk + (counter - desk) * spanOf(p, CLINIC_COUNT)),
    key: spanOf(p, CLINIC_ROUTES),
  }
}

/** s on the reel from which the clinic's stage is wanted, built while the reel plays on toward it (the bodies' last
 *  look): well after the page's opening, some 16 s before Sight. */
export const CLINIC_WARM_T = REEL[1].to - 4

// ---- the controls -----------------------------------------------------------------------------------------------

/** s on the reel under a pointer `x` px along a progress bar `w` px wide, held to its ends. Pure. */
export function timeAtX(x: number, w: number): number {
  if (!(w > 0)) return 0
  return clamp01(x / w) * REEL_LENGTH
}

/** s on the reel a key moves to from `t` on the progress bar (a slider's keys: the arrows 5 s, Page Up and Down a
 *  scene, Home and End its ends), or null for any other key. Pure. */
export function seekKey(key: string, t: number): number | null {
  const step = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[key]
  if (step) return Math.max(0, Math.min(REEL_LENGTH - 0.01, t + step))
  if (key === 'Home') return 0
  if (key === 'End') return REEL_LENGTH - 0.01
  if (key === 'PageUp' || key === 'PageDown') {
    const { i } = sceneAt(t)
    const to = key === 'PageUp' ? (i + 1) % REEL.length : Math.max(0, i - 1)
    return REEL[to].from
  }
  return null
}

/** 0..1: how far the progress bar's part for scene `i` has filled at `t` */
export function fillOf(i: number, t: number): number {
  const s = REEL[i]
  return clamp01((wrap(t) - s.from) / (s.to - s.from))
}

/** a time as a video player shows it: 0:07, 0:56 */
export function clock(t: number): string {
  const s = Math.max(0, Math.floor(t))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

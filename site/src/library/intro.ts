import { MARK_MIDDLE, MARK_PATH } from '../components/markPath'
import { ease, easeOut, type Cue } from './titles'

/** The film's first shot (library/FilmIntro.tsx), as pure functions of its time: the mark, a figurant seen from above,
 *  walks in from the left of the frame, turned the way it goes, its arms swinging one forward as the other goes back
 *  and its shoulders swaying with each step, eased to a stop in the middle; it turns to its own horizontal reading, the
 *  eye; a short wall is drawn on across its view, and its rays are drawn on from the eye outward, the way it looks, as
 *  Perceive draws a figure's sightlines, those that meet the wall stopping at it; then the name comes in under it. The film's end card fades to the same night, so the loop comes back to the walk in (reel.ts
 *  LOGO_T). Everything is in the frame's px. Re-cut 2026-12-10 (the author's ask: walking in from the left, its arms
 *  moving as if walking, then turning horizontal, so it looks more like an eye, and the rays shooting out from it); until
 *  then it walked in from the foot and became the Perceive glyph by a shape morph. */

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const span = (t: number, [a, b]: readonly [number, number]) => clamp01((t - a) / (b - a))
const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** s on the film: the walk in, the turn to the eye, the wall across its view drawn on, the rays drawn on (each
 *  `rayDraw` s, `rayStagger` apart, from `rays`), and the whole shot dissolving into the next */
export const INTRO_T = {
  walk: [0, 2.3] as const,
  turn: [2.4, 3.05] as const,
  wall: [2.75, 3.15] as const,
  rays: 3.0,
  rayStagger: 0.09,
  rayDraw: 0.5,
  out: [5.0, 5.7] as const,
}

/** the name, word by word (titles.ts), under the eye: it goes with the shot's dissolve, not on its own */
export const NAME_CUE: Cue = { in: 3.3, out: Infinity }

/** the mark's three parts on its grid (MARK_PATH's subpaths, in order): its head, its left arm (the grid's left, the
 *  figure's left as the mark faces up the page) and its right arm */
export const MARK_PARTS: readonly string[] = MARK_PATH.split(/(?=M)/)

/** degrees, as `markD` takes them: the mark walking right (turned the way it goes, its arms across the way it walks),
 *  and the mark in its own horizontal reading (as drawn: the arms either side of the head, an eye; facing up the page) */
export const FACING_RIGHT = 0
export const EYE = -90

/** The mark's path, its middle at (x, y), `k` px a mark unit, facing +x before `a` (degrees) turns it (`EYE`, -90, is
 *  the mark as drawn), each arm moved `swing` mark units along the way it faces (the left forward, the right back):
 *  every point worked into the numbers. Pure. */
export function markD(x: number, y: number, k: number, a: number, swing = 0): string {
  const [mx, my] = MARK_MIDDLE
  const r = ((a + 90) * Math.PI) / 180
  const [c, s] = [Math.cos(r), Math.sin(r)]
  return MARK_PARTS.map((part, i) => {
    // forward on the grid is up the page (-v)
    const dv = i === 1 ? -swing : i === 2 ? swing : 0
    return part.replace(/(-?\d*\.?\d+) (-?\d*\.?\d+)/g, (_, u: string, v: string) => {
      const [du, dw] = [(+u - mx) * k, (+v + dv - my) * k]
      return `${(x + du * c - dw * s).toFixed(2)} ${(y + du * s + dw * c).toFixed(2)}`
    })
  }).join('')
}

/** The shot's layout on a `w` x `h` frame, with the walking mark `size` px across (the end card's): where the mark
 *  stops (the eye) */
export interface IntroBox {
  w: number
  h: number
  size: number
  stop: [number, number]
}

/** how far down the frame the eye stops: low enough that its rays, going up, stay in the frame */
export const STOP_Y = 0.56

export function introBox(w: number, h: number, size: number): IntroBox {
  return { w, h, size, stop: [w / 2, h * STOP_Y] }
}

/** a step's length, as a share of the mark's size; the sway with it: degrees the shoulders turn either way, and the
 *  share of the mark's size its middle moves across the way it walks; and the mark units each arm swings forward and
 *  back */
export const STEP = 1.3
export const SWAY_DEG = 5
export const BOB = 0.03
export const ARM_SWING = 1.8

/** The walk's swing `travelled` px along, at `v` of its full speed (0..1), for a mark `size` px across: one swing of
 *  the arms and one turn of the shoulders each way every two steps (the left arm forward as the left shoulder comes
 *  forward), dying away as the walk slows. Pure. */
export function sway(travelled: number, v: number, size: number): { across: number; da: number; swing: number } {
  const phase = (Math.PI * travelled) / (STEP * size)
  const k = v * Math.sin(phase)
  return { across: BOB * size * k, da: SWAY_DEG * k, swing: ARM_SWING * k }
}

/** px left of the frame's edge the mark's middle starts at (its size past it: wholly out of the frame) */
export const startX = (b: IntroBox): number => -b.size * 0.75

/** The mark at `t` on the box: its middle, px a mark unit, its turn (degrees, as `markD` takes it) and its arms'
 *  swing. Walking in from the left, turned the way it goes, eased out to a stop in the middle; then turned to the eye
 *  by one eased move. Pure. */
export function markAt(t: number, b: IntroBox): { x: number; y: number; k: number; a: number; swing: number } {
  const k = b.size / 24
  const from = startX(b)
  const u = span(t, INTRO_T.walk)
  // a walk's ease out (the sine's): near its full speed as it comes in, slowing to its stop
  const x = lerp(from, b.stop[0], Math.sin((u * Math.PI) / 2))
  // its speed against its full (the sine's slope), the swing kept while it walks and dying as it stops
  const s = sway(x - from, Math.sqrt(Math.cos((u * Math.PI) / 2)), b.size)
  const turn = ease(span(t, INTRO_T.turn))
  return { x, y: b.stop[1] + s.across, k, a: lerp(FACING_RIGHT + s.da, EYE, turn), swing: s.swing }
}

/** The eye's rays (the way it looks, up the page: degrees turned from it, and length in the mark's size): a fan, as
 *  Perceive's sightlines fan from a figure, each landing at its own distance */
export const RAYS: readonly (readonly [number, number])[] = [
  [-40, 1.2],
  [-20, 1.6],
  [0, 1.85],
  [20, 1.5],
  [40, 1.15],
]
/** the order the rays are drawn on in: the middle one first, then out to either side */
export const RAY_ORDER: readonly number[] = [2, 1, 3, 0, 4]

/** A short wall across the eye's view, on its right (shares of the mark's size from the eye: how far up the page, and
 *  where it starts and ends across), as Perceive's glyph has one: the rays that meet it stop at it, their dots on it,
 *  and the others run on to their length (the author's ask, 2026-12-10: "so that it communicates the perception hitting
 *  walls"). The middle ray passes just left of it. */
export const WALL = { up: 0.62, from: 0.1, to: 1.0 }
/** a share of the mark's size: the wall's line, a plan wall's weight beside the rays' */
export const WALL_W = 0.05

/** px: the wall's two ends, on the box. Pure. */
export function wallEnds(b: IntroBox): [[number, number], [number, number]] {
  const y = b.stop[1] - WALL.up * b.size
  return [
    [b.stop[0] + WALL.from * b.size, y],
    [b.stop[0] + WALL.to * b.size, y],
  ]
}

/** px: each ray's end, from the eye at the box's stop: where it meets the wall, if it does before its length, and
 *  whether it did. Pure. */
export function rayHits(b: IntroBox): { end: [number, number]; hit: boolean }[] {
  return RAYS.map(([turn, len]) => {
    const a = ((EYE + turn) * Math.PI) / 180
    const [dx, dy] = [Math.cos(a), Math.sin(a)]
    // the distance up the ray to the wall's height, and how far across it is there
    const d = dy < -1e-6 ? (WALL.up * b.size) / -dy : Infinity
    const across = dx * d
    const hit = d <= len * b.size && across >= WALL.from * b.size && across <= WALL.to * b.size
    const r = hit ? d : len * b.size
    return { end: [b.stop[0] + dx * r, b.stop[1] + dy * r], hit }
  })
}

/** px: each ray's end (at the wall, for those that meet it). Pure. */
export const rayEnds = (b: IntroBox): [number, number][] => rayHits(b).map((h) => h.end)

/** 0..1: the wall drawn on, from its left end, just before the rays leave the eye. Pure. */
export const wallAt = (t: number): number => ease(span(t, INTRO_T.wall))

/** The rays at `t`: each drawn on from the eye (eased out, as How it works draws its sightlines) in RAY_ORDER, and
 *  its dot as it lands. Pure. */
export function raysAt(t: number): { lines: number[]; dots: number[] } {
  const at = (i: number) => INTRO_T.rays + RAY_ORDER.indexOf(i) * INTRO_T.rayStagger
  const lines = RAYS.map((_, i) => easeOut((t - at(i)) / INTRO_T.rayDraw))
  const dots = RAYS.map((_, i) => clamp01((t - at(i) - INTRO_T.rayDraw) / 0.15))
  return { lines, dots }
}

/** shares of the mark's size: a ray's width, and its dot's radius */
export const RAY_W = 0.02
export const RAY_DOT = 0.045

/** 0..1: the shot shown (it dissolves into the next). Pure. */
export const introShown = (t: number): number => 1 - ease(span(t, INTRO_T.out))

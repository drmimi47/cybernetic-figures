import type { Look } from '../sections/renderStyles'

/** The Render window's timeline. It plays by itself, round and round, and takes no input (decided 2026-12-02). Pure: a
 *  time gives the state (decided 2026-12-03, replacing one wipe between mannequins and renders over the whole flat):
 *
 *  - close on the first of the household, a porcelain mannequin, the picture coming up out of the paper;
 *  - each figure rendered in turn, as an image model makes an image: grain spreads over the mannequin, then resolves,
 *    step by step, coarse to fine, into v1's render of it, a ring round it counting the steps; the camera hops from one
 *    to the next (ORDER), each render a little quicker than the last;
 *  - the camera opens out over the four it ends among (GROUP), and a style pass sweeps across them: the renders, then
 *    the sketch, the outline and the poché drawn from them (scripts/export_render_styles.py), a line carrying each
 *    change across, one way and then the other;
 *  - out to the whole flat, all five in poché, held; the paper closes over it and the loop starts again.
 *
 *  `gen` is each figure's render, 0 the mannequin and 1 its render; COVER of the way the grain has covered it. `look`
 *  is the style pass: `wipe` is where its line stands, as a share of the picture's width from its left, and the side
 *  `dir` names shows `to`, the other `from`. `cam` is the camera between two stops: 0 to n - 1 close on each figure in
 *  ORDER, GROUP_STOP over the four, WHOLE the whole flat. */

/** s: one pass of the loop */
export const RENDER_S = 15
/** s the Render tab is shown before the row of plugins moves on by itself: one pass */
export const RENDER_HOLD = RENDER_S

/** the household's rows in the order they are rendered: the one standing apart first, then a short path through the
 *  other four */
export const ORDER = [1, 3, 0, 2, 4] as const
/** the rows the style pass is framed on: the four the camera ends among (the first stands too far off to frame them
 *  large; it is restyled off the picture and shows again, in poché, in the whole flat) */
export const GROUP = ORDER.slice(1)
/** the camera's stops after the close ones */
export const GROUP_STOP = ORDER.length
export const WHOLE = ORDER.length + 1

/** the share of a figure's render over which the grain covers the mannequin; the rest it resolves into the render */
export const COVER = 0.25
/** the denoising steps the rest is taken in */
export const STEPS = 12

/** s: each figure's render, in ORDER, each a little quicker than the last */
const GEN: [number, number][] = [
  [0.55, 2.75],
  [3.15, 4.85],
  [4.95, 6.45],
  [6.5, 7.9],
  [8.0, 9.4],
]

/** s: the camera's moves; between them it holds where the last one left it */
const MOVES: { at: [number, number]; from: number; to: number }[] = [
  // from the one standing apart to the others: the longest hop
  { at: [2.45, 3.4], from: 0, to: 1 },
  { at: [4.5, 5.15], from: 1, to: 2 },
  { at: [6.15, 6.75], from: 2, to: 3 },
  { at: [7.6, 8.15], from: 3, to: 4 },
  { at: [9.2, 10.2], from: 4, to: GROUP_STOP },
  { at: [12.8, 13.8], from: GROUP_STOP, to: WHOLE },
]

/** s: the style pass, each change swept across by the line, the sweeps going either way in turn */
const SWEEPS: { at: [number, number]; from: Look; to: Look; dir: 1 | -1 }[] = [
  { at: [10.25, 10.7], from: 'render', to: 'sketch', dir: 1 },
  { at: [11.15, 11.6], from: 'sketch', to: 'outline', dir: -1 },
  { at: [12.05, 12.5], from: 'outline', to: 'poche', dir: 1 },
]

/** s: the paper lifting off the first frame, and closing over the last */
const VEIL_IN: [number, number] = [0, 0.4]
const VEIL_OUT: [number, number] = [14.55, RENDER_S]

export interface RenderState {
  /** the camera `k` (eased) of the way from stop `from` to stop `to` */
  cam: { from: number; to: number; k: number }
  /** 0..1 by household row: 0 the mannequin, COVER the grain over it, 1 its render */
  gen: number[]
  /** the style pass: left of the line at `wipe` (0..1 across the picture) `to` when `dir` is 1, right of it when -1;
   *  once a sweep is done, `from` is `to` (so a figure off the picture is restyled too) */
  look: { from: Look; to: Look; wipe: number; dir: 1 | -1 }
  /** 0..1: the line's own opacity (gone at either edge) */
  line: number
  /** 0..1: the paper over the picture, at the loop's wrap */
  veil: number
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
const mod = (a: number, n: number) => ((a % n) + n) % n
const span = (t: number, [a, b]: [number, number]) => (t - a) / (b - a)

/** 0..1: the line's opacity at `wipe`, fading out over the last few hundredths at either edge */
export const lineAt = (wipe: number) => smooth(Math.min(wipe, 1 - wipe) / 0.03)

/** The loop at `t` s. */
export function renderAt(t: number): RenderState {
  const u = mod(t, RENDER_S)
  let cam = { from: 0, to: 0, k: 0 }
  for (const m of MOVES) if (u >= m.at[0]) cam = { from: m.from, to: m.to, k: smooth(span(u, m.at)) }
  const gen: number[] = ORDER.map(() => 0)
  ORDER.forEach((row, i) => (gen[row] = clamp01(span(u, GEN[i]))))
  let look: RenderState['look'] = { from: 'render', to: 'render', wipe: 0, dir: 1 }
  for (const s of SWEEPS) {
    if (u < s.at[0]) continue
    const k = smooth(span(u, s.at))
    look = { from: k < 1 ? s.from : s.to, to: s.to, wipe: s.dir > 0 ? k : 1 - k, dir: s.dir }
  }
  const veil = u < VEIL_IN[1] ? 1 - smooth(span(u, VEIL_IN)) : smooth(span(u, VEIL_OUT))
  return { cam, gen, look, line: look.from === look.to ? 0 : lineAt(look.wipe), veil }
}

/** What the window shows while the reader asks for less motion: over the four, every figure rendered, the renders left
 *  of the line and the poché right of it, so the one picture still shows two looks. */
export const STILL: RenderState = {
  cam: { from: GROUP_STOP, to: GROUP_STOP, k: 0 },
  gen: ORDER.map(() => 1),
  look: { from: 'poche', to: 'render', wipe: 0.5, dir: 1 },
  line: 1,
  veil: 0,
}

/** 0..1: the denoising steps done at a figure's `gen` (stepped: an image model's steps are discrete) */
export const stepsAt = (gen: number) => Math.floor(clamp01((gen - COVER) / (1 - COVER)) * STEPS) / STEPS

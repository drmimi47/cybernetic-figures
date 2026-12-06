/** The Plugins section's window onto the product: one short loop per plugin, each a run of the story's own states
 *  (script.ts) played by time instead of the scroll, framed for a panel (no copy column beside it); Pose's,
 *  Compose's and Render's windows are their own (pose/, compose/, render/). Pure: a loop and the seconds since its
 *  tab was chosen give one state. Nothing here is new data; every loop shows what the story shows, from v1's output. */

import { hourOf, OPEN, openingAt, stateAt, track, type StoryState } from './script'

export type PluginId = 'populate' | 'pose' | 'compose' | 'perceive' | 'animate' | 'render'

export interface PluginLoop {
  id: StageLoopId
  /** s the tab is shown before the row moves on by itself: one pass of its loop */
  hold: number
  /** s: the moment shown, held still, when the reader asks for less motion */
  still: number
  state(t: number): StoryState
  /** 0..1: the panel's ground drawn over the picture, hiding a loop's jump back to its start */
  curtain(t: number): number
  /** the curtain's colour: the paper, or the night where a loop wraps in the dark */
  curtainInk: 'paper' | 'night'
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
const mod = (a: number, n: number) => ((a % n) + n) % n
/** a fade to the curtain over the last `out` s of a period, and back over the first `back` s */
const wrapCurtain = (u: number, period: number, out: number, back: number) =>
  Math.max(1 - smooth(u / back), smooth((u - (period - out)) / out))

/** the story's state at `p`, framed for the panel: centred, nothing shifted for copy */
const framed = (s: StoryState, cam?: Partial<StoryState['cam']>): StoryState => ({
  ...s,
  cam: { ...s.cam, shift: 0, lift: 0, ...cam },
})

// Populate: the opening, as the page plays it. The plain drawing straight down on its middle, the figures popping up
// in a wave out from there, each with its mark, while the camera pulls up to the whole floor; held, then again.
const POPULATE_S = 9
const populate: PluginLoop = {
  id: 'populate',
  hold: POPULATE_S,
  still: 7,
  curtainInk: 'paper',
  state(t) {
    const u = mod(t, POPULATE_S)
    // from just before the wave to the end of the opening's play, over 6 s
    const from = OPEN.wave[0] - 0.02
    const s = openingAt(from + (1 - from) * clamp01(u / 6))
    // pulled up a little further than the story, so the whole floor sits inside the window with a margin; fitted as a
    // wide screen is, never as the opening on a phone (script.ts `fillFit`: the window has no header to keep clear of)
    const { x, y, dist, az, el } = s.cam
    return framed({ ...s, cam: { x, y, dist: dist * 1.1, az, el, shift: 0, lift: 0 } })
  },
  curtain: (t) => wrapCurtain(mod(t, POPULATE_S), POPULATE_S, 0.45, 0.35),
}

// Pose: no loop of the story's here. Its tab has a window of its own (sections/PoseWindow.tsx: one mannequin posed by
// v1's gumball, pose/), and the stage under it rests. Until 2026-12-02 Pose played the close, tilted view over Central
// Waiting below, the bodies in porcelain and then x-rayed to their skeletons; that view is Animate's now, without the
// x-ray.

// Perceive: the nurse's view from the front desk opens and the patient's routes are drawn, solid where she sees them;
// then, again and again, the wall comes out for a counter and goes back. Shown only until the tab's own window
// (sections/PerceiveWindow.tsx: several perceptants and their reports) is drawn over it.
const PERCEIVE_IN = 2.2
const PERCEIVE_S = 10
const perceiveP = track([
  [0, 3.9],
  [2.5, 3.9],
  [4, 4.6],
  [8.5, 4.6],
  [PERCEIVE_S, 3.9],
])
const perceive: PluginLoop = {
  id: 'perceive',
  hold: PERCEIVE_IN + PERCEIVE_S,
  still: PERCEIVE_IN + 6,
  curtainInk: 'paper',
  state(t) {
    const p = t < PERCEIVE_IN ? 3.2 + 0.7 * smooth(t / PERCEIVE_IN) : perceiveP(mod(t - PERCEIVE_IN, PERCEIVE_S))
    const s = stateAt(p)
    // a little further back than the story, so the routes' far ends stay in the window
    return framed(s, { dist: s.cam.dist * 1.22 })
  },
  curtain: () => 0,
}

// Animate: the close, tilted view over Central Waiting that the Pose tab showed until 2026-12-02 (the walls up, the
// bodies in porcelain, the camera swaying slowly round them), with the clinic's afternoon played out in it: people
// arrive and leave by the hour as the story's Animate chapter has them, and the walkers keep to v1's routes at their own
// pace (the stage walks them in real time). Three hours pass in one pass, 13:30 to 16:30, the busiest in this view
// (the afternoon clinic filling the benches, every walker out: 27 to 37 people in the shot, against 31 at most in the
// morning), at 10 clock minutes a second, so the minute hand turns and nobody hurries. It wraps from 16:30 back to 13:30
// under a paper-coloured curtain (it never wraps in the dark). The loop before it, the whole day seen from above, 06:40
// to midnight in 14 s under a night curtain at the wrap, is retired (decided 2026-12-02).
/** s: one pass, the tab's hold */
export const ANIMATE_S = 18
/** the hours shown, from and to */
export const ANIMATE_HOURS: [number, number] = [13.5, 16.5]
/** clock minutes a second */
export const ANIMATE_RATE = ((ANIMATE_HOURS[1] - ANIMATE_HOURS[0]) * 60) / ANIMATE_S
/** the day's share (script.ts `hourOf`: 06:00 to midnight) at an hour */
const dayAt = (hour: number) => (hour - hourOf(0)) / (hourOf(1) - hourOf(0))
/** The day's share at `t` s into the loop. */
export const animateDay = (t: number) => {
  const [a, b] = ANIMATE_HOURS.map(dayAt)
  return a + (b - a) * (mod(t, ANIMATE_S) / ANIMATE_S)
}
const animate: PluginLoop = {
  id: 'animate',
  hold: ANIMATE_S,
  // 15:00, the busiest
  still: ANIMATE_S / 2,
  curtainInk: 'paper',
  state(t) {
    const s = stateAt(1.12)
    // swaying round the bodies once a pass
    const az = -22 + 9 * Math.sin((t * Math.PI * 2) / ANIMATE_S)
    return framed({ ...s, xray: 0, poseTags: 0, day: animateDay(t) }, { x: -10.5, y: 31.2, dist: 31, az, el: 36 })
  },
  curtain: (t) => wrapCurtain(mod(t, ANIMATE_S), ANIMATE_S, 0.45, 0.7),
}

// Compose: no loop of the story's either. Its tab has a window of its own (sections/ComposeWindow.tsx: a photo, a
// mannequin set into it among what stands in front of it), and the stage under it rests.

// Render: no loop of the story's here. Its tab has a window of its own from the start (sections/RenderWindow.tsx:
// v1's demo flat, its household posed and then rendered), and the stage under it rests.

/** the plugins whose window is the story's stage */
export type StageLoopId = Exclude<PluginId, 'pose' | 'compose' | 'render'>

export const LOOPS: Record<StageLoopId, PluginLoop> = { populate, perceive, animate }

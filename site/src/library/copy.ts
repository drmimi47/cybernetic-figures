import type { Layout, Rect } from './scene'

/** The library section's words and its stage's layout (sections/Library.tsx), apart from the component so both can be
 *  tested. */

/** The two lines: the problem in two clauses, and the answer; and where the problem's number comes from, under the
 *  count. Decided 2026-12-03: until then "Ninety thousand people in the library. Not one sits on your stair.", the
 *  number the library's own, with no source; now the number is a large firm's in-house library, and the library on the
 *  stage is cut to it (cells.ts LIBRARY_FIGURES). */
export const LIBRARY_COPY = {
  problem: ['Large firms keep over 25,000 assets in house.', 'Not one in the pose you need.'],
  answer: 'Or one figure, posed by your drawing.',
  source: 'Amelyn Ng, ‘7D Vision’, e-flux Architecture, 2020.',
} as const

/** px: the stage's parts at its size: the drawing's sheet docked beside the library and over the whole stage, and the
 *  part beside the docked sheet the library is looked at in. A narrow stage stacks them, the sheet below. Over the
 *  whole stage the drawing is large, its figure a little right of the middle under the answer's line, its slabs run
 *  off the stage's sides and its tall parts off its top. */
export function layoutAt(w: number, h: number): Layout {
  const narrow = w < 820
  if (narrow) {
    const top = Math.round(h * 0.46)
    const docked: Rect = { x: 12, y: top, w: w - 24, h: h - top - 64 }
    return {
      w,
      h,
      docked,
      full: { x: 0, y: 0, w, h },
      padDocked: [20, 16, 24, 16],
      // the frame's sides run off the stage: the figure as large as the stage's width allows, the drawing cropped
      padFull: [Math.round(h * 0.3), -Math.round(w * 0.15), Math.round(h * 0.1), -Math.round(w * 0.15)],
      // between the lines and the sheet
      free: { x: 0, y: Math.round(h * 0.2), w, h: top - Math.round(h * 0.2) },
    }
  }
  const left = Math.round(w * 0.5)
  const docked: Rect = { x: left, y: Math.round(h * 0.13), w: w - left - Math.round(w * 0.04), h: Math.round(h * 0.74) }
  return {
    w,
    h,
    docked,
    full: { x: 0, y: 0, w, h },
    padDocked: [36, 32, 40, 32],
    padFull: [Math.round(h * 0.07), Math.round(w * 0.04), Math.round(h * 0.1), Math.round(w * 0.04)],
    // below the lines: the library looked at here in the still
    free: { x: 0, y: Math.round(h * 0.3), w: left, h: h - Math.round(h * 0.3) },
  }
}

/** px a box the words quieten the library in (scene.ts `hush`) reaches past the line's own box, all round */
export const HUSH_PAD = 6

/** The boxes the words quieten the library in (scene.ts `hush`): each line's own box (`lines`, px on the stage, as
 *  the browser lays them out), `HUSH_PAD` past it all round, with its words' opacity `k`; the count's and the source's
 *  likewise, `small` (quietened further: scene.ts HUSH_TO). Only where words are, and only as far as they are shown,
 *  so nothing is left behind them once they have gone. Pure. */
export function hushBoxes(
  lines: { rect: Rect; k: number }[],
  lift = 0,
  small = false,
): { box: [number, number, number, number]; k: number; small: boolean }[] {
  return lines
    .filter((l) => l.k > 0.001 && l.rect.w > 0 && l.rect.h > 0)
    .map((l) => ({
      box: [l.rect.x - HUSH_PAD, l.rect.y - lift - HUSH_PAD, l.rect.x + l.rect.w + HUSH_PAD, l.rect.y - lift + l.rect.h + HUSH_PAD] as [number, number, number, number],
      k: Math.min(1, l.k),
      small,
    }))
}


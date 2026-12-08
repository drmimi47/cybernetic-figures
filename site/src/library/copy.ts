import type { Layout, Rect } from './scene'

/** The library section's words and its stage's layout (sections/Library.tsx), apart from the component so both can be
 *  tested. */

/** The two lines: the problem in two clauses, and the answer. The problem's number is a large firm's in-house library
 *  (Amelyn Ng, "7D Vision", e-flux Architecture, 2020: Arup's in-house inventory of "over 25,000" BIM objects), and
 *  the library on the stage is cut to it (cells.ts LIBRARY_FIGURES). Decided 2026-12-03: until then "Ninety thousand
 *  people in the library. Not one sits on your stair.", the number the library's own. Decided 2026-12-04: the line
 *  alone on the page; until then a rolling count of the figures come in sat small at the stage's foot, with the
 *  source under it. The source stays on record here, in cells.ts and in the README. */
export const LIBRARY_COPY = {
  problem: ['Large firms keep over 25,000 assets in house.', 'Not one in the pose you need.'],
  answer: 'Or one figure, posed by your drawing.',
} as const

/** The reel's other scenes' words (library/reel.ts), on the frame as captions: each a line and its softer second
 *  clause, as Every body's heading and its access plan's line read when it was a section of its own (until
 *  2026-12-07), and the access plan's share in the words its caption had. */
export const REEL_COPY = {
  bodies: ['Every body, at its real size.', 'Not one default adult.'],
  access: ["Where a wheelchair can't go.", "Each figure tries your plan with its own body, and shows you what it can't reach."],
  /** under the share, for each body */
  share: {
    adult: 'of the floor a walking adult reaches.',
    wheelchair: 'of the floor a walking adult reaches is within reach in a wheelchair.',
  },
  who: { adult: 'Walking adult', wheelchair: 'Wheelchair user' },
  key: 'Out of reach in a wheelchair',
  /** the apartment's source (Swiss Dwellings asks for it) */
  credit: 'Apartment from Swiss Dwellings (Archilyse, CC BY 4.0)',
  /** The survey's number, under the library's problem (since 2026-12-07 evening): the story's Problem chapter's stat
   *  (story/Story.tsx: "65% of 20 people we surveyed spend more than 30 minutes populating each drawing"), its number
   *  apart so it can be set in the line's full ink. */
  survey: ['65%', 'of 20 people we surveyed spend more than 30 minutes populating each drawing.'],
  /** The clinic's two scenes (sections/ReelClinic.tsx), from the story's Perceive and Revise chapters (story/Story.tsx):
   *  each its line and its softer clause, and the share it ends on, as the chapter's stat reads it. The numbers are the
   *  clinic's (public/data/clinic.json example.routes_seen: desk 0.0, counter 0.446; tests/reel.test.ts holds them
   *  to it). */
  sight: {
    line: ['Then they look back.', "Can the nurse at the front desk see the patient's routes?"],
    who: 'Nurse at the front desk',
    pct: 0,
    cap: "of the patient's routes fall in the nurse's view: a wall stands between them.",
  },
  revise: {
    line: ['Open the wall. Ask again.', 'Take out the wall between reception and the waiting room, and put a counter in the opening.'],
    who: 'Nurse at the counter',
    pct: 45,
    cap: 'of the same routes seen from the counter.',
  },
  /** the routes' two inks, as the story's legend names them */
  routes: { seen: "In the nurse's view", unseen: 'Out of it' },
} as const

/** px: the stage's parts at its size: the drawing's sheet docked beside the library and over the whole stage, and the
 *  part beside the docked sheet the library is looked at in. A narrow stage stacks them, the sheet below. Over the
 *  whole stage the drawing is large, its figure a little right of the middle under the answer's line, its slabs run
 *  off the stage's sides and its tall parts off its top. `foot` px at the stage's foot are kept clear of the whole
 *  stage's drawing (the reel's controls lie there). */
export function layoutAt(w: number, h: number, foot = 0): Layout {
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
      padFull: [Math.round(h * 0.3), -Math.round(w * 0.15), Math.round(h * 0.1) + foot, -Math.round(w * 0.15)],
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
    padFull: [Math.round(h * 0.07), Math.round(w * 0.04), Math.round(h * 0.1) + foot, Math.round(w * 0.04)],
    // below the lines: the library looked at here in the still
    free: { x: 0, y: Math.round(h * 0.3), w: left, h: h - Math.round(h * 0.3) },
  }
}

/** px past a line's own box, all round, within which a figure is quietened whole (scene.ts `hush`) */
export const HUSH_PAD = 6
/** px beyond that over which a figure is quietened only in part, as far as it reaches in: the hush fades in across
 *  this band as the pull carries a figure into a box, rather than switching on at the box's edge. Decided 2026-12-04:
 *  until then a figure was quiet or not by whether its box touched the line's at all, so as the view pulled out the
 *  figures along every edge blinked between full and quiet from one frame to the next (the flickering border round
 *  the words). */
export const HUSH_FADE = 10

/** A hushed box, px on the stage (x0, y0, x1, y1, y down), and how far it quietens the library (its words' opacity) */
export type HushBox = { box: [number, number, number, number]; k: number }

/** The boxes the words quieten the library in (scene.ts `hush`): each line's own box (`lines`, px on the stage, as
 *  the browser lays them out, moved up by `lift` with the night), HUSH_PAD + HUSH_FADE past it all round, with its
 *  words' opacity `k`. Only where words are, and only as far as they are shown, so nothing is left behind them once
 *  they have gone. Pure. */
export function hushBoxes(lines: { rect: Rect; k: number }[], lift = 0): HushBox[] {
  const p = HUSH_PAD + HUSH_FADE
  return lines
    .filter((l) => l.k > 0.001 && l.rect.w > 0 && l.rect.h > 0)
    .map((l) => ({
      box: [l.rect.x - p, l.rect.y - lift - p, l.rect.x + l.rect.w + p, l.rect.y - lift + l.rect.h + p] as [number, number, number, number],
      k: Math.min(1, l.k),
    }))
}

/** 0..1: how far a figure whose box is `fig` (px: x0, y0, x1, y1) is quietened by a hushed `box` (hushBoxes): the
 *  least it reaches past any of the box's sides, over HUSH_FADE. 1 once it reaches into the line's own box padded by
 *  HUSH_PAD (as every figure touching that box was, whole, before); 0 clear of the hushed box; between, in part, and
 *  never a jump: it changes by at most 1 / HUSH_FADE for each px the figure moves. The vertex shader in scene.ts does
 *  the same sum for every figure (`reach`). Pure. */
export function hushReach(fig: [number, number, number, number], box: [number, number, number, number]): number {
  const inX = Math.min(fig[2] - box[0], box[2] - fig[0])
  const inY = Math.min(fig[3] - box[1], box[3] - fig[1])
  return Math.max(0, Math.min(1, Math.min(inX, inY) / HUSH_FADE))
}


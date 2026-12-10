import type { Layout, Rect } from './scene'

/** The library section's words and its stage's layout (sections/Library.tsx), apart from the component so both can be
 *  tested. */

/** The film's words (library/reel.ts, sections/Library.tsx), shot by shot, word for word as the storyboard of
 *  2026-12-09 has them (the author's film, the main session's copy): sentences end with a full stop; the line whose
 *  last word flips with the drawing (the hero's, story/FlipWord.tsx) and the plugins' names have none.
 *
 *  The library on the stage still holds a large firm's in-house library, cut to its number (its source:
 *  Amelyn Ng, "7D Vision", e-flux Architecture, 2020: Arup's in-house inventory of "over 25,000" BIM objects;
 *  cells.ts LIBRARY_FIGURES).
 *  Until 2026-12-09 the line said it ("Large firms keep over 25,000 assets in house. Not one in the pose you need.",
 *  then "Or one figure, posed by your drawing."), with the survey's 13 of 20 under it; the re-cut dropped both
 *  numbers for a shorter line. The source stays on record here, in cells.ts and in the README. */
export const FILM_COPY = {
  /** 1: the name under the mark, turned to its eye (brand.ts NAME) */
  name: 'Figurant',
  /** 2: the caption under the cut-out, then under the mannequin (an homage to Magritte's line, not his picture) */
  magritte: ["Ceci n'est pas une personne.", 'And this is not just a figure.'],
  /** 3: the library pulling out, its two lines */
  library: ['Thousands of cut-outs in a folder.', 'Not one in the pose you need.'],
  /** 4: the hero's line, its last word flipping with each drawing (stair, bench, desk, rail, door) */
  posed: { lead: 'Figures designed for', your: 'your', words: ['stairs', 'bench', 'desk', 'balcony', 'doorway'] },
  /** 5: the question, then its answer under it */
  see: ['What if your entourage could see?', 'Each figure sees the drawing through its own eyes.'],
  /** 7: the manifesto's pull quote, alone after its loop (pages/Manifesto.tsx) */
  quote: 'A drawing that answers back is a different tool from a drawing that only shows.',
  /** 8: the corner, and the popup on its turning circle: the Perceive log's status, and one line in the product's voice
   *  (2026-12-10, the author's: until then a tag, "TO CHECK · 1.50 m turning circle") */
  corner: { line: "It tells you where a wheelchair can't turn.", status: 'TO CHECK', says: "1.50 m turning circle doesn't fit this corner." },
  /** 9: the section's line */
  child: "And what a child can't see.",
  /** 10: the closing title's line (sections/Closing.tsx), "Every body" in italic as it is there */
  everybody: { em: 'Every body', rest: 'over the default body.' },
  /** 12: the end card's promise under the name, as the footer writes it (components/Footer.tsx). Until 2026-12-10 the
   *  card said "Figures designed for your projects" (brand.ts PROMISE), over the plugins' montage, whose title was
   *  "Expect more from your entourage." */
  slogan: 'Project specific entourage.',
} as const

/** The film's other words (library/reel.ts), on the frame as titles: each a line and its softer second clause, in the
 *  site's two-tone way. Rewritten 2026-12-08 (the author's ask: the film a pitch to people who do not know the
 *  project, one short film rather than five scenes): until then each scene's line was the section or story chapter it
 *  came from ("Every body, at its real size.", "Then they look back. Can the nurse at the front desk see the patient's
 *  routes?"). The numbers stay the real ones: the survey's, the apartment's 46%, the clinic's 0% and 45%. */
export const REEL_COPY = {
  /** The survey (the manifesto's and the question banner's words: 13 of the 20 designers asked spend more than 30
   *  minutes populating each drawing, 65%), under the library's problem, its number apart in the line's full ink.
   *  Until 2026-12-08 "65% of 20 people we surveyed spend more than 30 minutes populating each drawing." */
  survey: ['13 of 20', 'designers we asked spend over half an hour per drawing on entourage.'],
  bodies: ['Every body at its own size.', 'Not one default adult.'],
  access: ['Each tries your plan with its own body.', "And shows you where it can't go."],
  /** under the share, for each body */
  share: {
    adult: 'of the floor a walking adult reaches.',
    wheelchair: 'of the floor a walking adult reaches is within reach in a wheelchair.',
  },
  who: { adult: 'Walking adult', wheelchair: 'Wheelchair user' },
  key: 'Out of reach in a wheelchair',
  // (the apartment's source, "Apartment from Swiss Dwellings (Archilyse, CC BY 4.0)", was a credit on the frame until
  // 2026-12-07, the author's ask to take unnecessary text off the page: the footer's Data column carries the same
  // attribution, which the Swiss Dwellings set asks for, components/Footer.tsx)
  /** Populate: the brief typed into the box over the empty plan (the opening's own for the clinic, story/Opening.tsx),
   *  and the line over the figures arriving */
  brief: 'Populate this clinic for a busy weekday morning.',
  populate: ["Write who it's for.", 'The plan fills with them, each where a body fits.'],
  /** Perceive and revise on the clinic (sections/ReelClinic.tsx): each its line and its softer clause, and the share it
   *  ends on. The numbers are the clinic's (public/data/clinic.json example.routes_seen: desk 0.0, counter 0.446;
   *  tests/reel.test.ts holds them to it). */
  sight: {
    line: ['Ask what they see.', "From the front desk, the nurse sees none of the patient's routes."],
    who: 'Nurse at the front desk',
    pct: 0,
    cap: "of the patient's routes in the nurse's view: a wall stands between them.",
  },
  revise: {
    line: ['Open the wall. Ask again.', 'Everything else stays as it was.'],
    who: 'Nurse at the counter',
    pct: 45,
    cap: 'of the same routes seen from a counter in the opening.',
  },
  render: ['Render them for the board.', 'Drawn as the people your brief describes.'],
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


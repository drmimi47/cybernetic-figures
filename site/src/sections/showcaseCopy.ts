import { NAME } from '../brand'

/** The showcase's words and drawings (sections/Showcase.tsx), in one place so tests/showcase.test.ts can hold them to
 *  what the page may say. After Rayon's "Made by interior designers with Rayon.": a centred heading and one line, then
 *  a row of drawings running off both edges of the window. No button under it: there is no gallery page yet.
 *
 *  Eight real drawings (public/showcase, 2026-12-05: archive sheets, survey plans and two renders with the site's
 *  lay figure set into them by scripts/showcase_composite.py; credits in site/README.md, and on the page only where a
 *  licence asks for it, as `credit`). The four black placeholders the strip started with were taken out the same day.
 *  To add a drawing, add an item with a `src` (a file in public/, e.g. '/showcase/clinic-plan.webp') and its pixel
 *  `w` : `h`; it is drawn cropped to fill (object-fit: cover) and loaded lazily. An item without `src` still draws as
 *  a black placeholder, for planning a slot. Each must come from real v1 output, a spike or a clearly drawn proposal
 *  (CLAUDE.md). */

export type ShowcaseKind = 'plan' | 'section' | 'detail' | 'render' | 'sheet'

export interface ShowcaseItem {
  /** unique, for React's key */
  id: string
  kind: ShowcaseKind
  /** what the drawing shows, in plain words, for a screen reader */
  alt: string
  /** its proportions, width to height (any units): every item stands at the strip's one height */
  w: number
  h: number
  /** the drawing; none yet means a placeholder */
  src?: string
  /** the image's credit, only where its licence asks for one on the page (CC BY-SA): the picture's hover title, and
   *  read after the alt. No visible caption. */
  credit?: string
}

export const SHOWCASE_COPY = {
  // the author's since 2026-12-09, saved with the text editor (until then `Populated with Figurant.`)
  title: `Speed up your workflow with ${NAME}.`,
  // no line under the heading since 2026-12-09, saved with the text editor (2026-12-08's "Drawings a client reads at a glance: who each room is for,
  // and what they can see."; until then "Plans, sections and renders, every figure placed and posed by the drawing it
  // stands in.")
  /** the strip's name for a screen reader, and how to move it */
  region: `Drawings populated with ${NAME}`,
  hint: 'Drag, scroll, or use the left and right arrow keys, to see more drawings; open one to see it large.',
} as const

export const SHOWCASE_ITEMS: readonly ShowcaseItem[] = [
  {
    id: 'auditorium-section',
    kind: 'section',
    alt: 'The Auditorium Building in section, figures on the street, the stairs and every floor',
    w: 1274,
    h: 800,
    src: '/showcase/auditorium.jpg',
  },
  {
    id: 'rijks-section',
    kind: 'section',
    alt: 'The Rijksmuseum cut open, figures in the galleries, under the arcade and on the stair',
    w: 1093,
    h: 800,
    src: '/showcase/rijks.jpg',
  },
  {
    id: 'house-plan',
    kind: 'plan',
    alt: 'A house’s floor plan from above: someone cooking, a child at play, a pair talking, one at the doors',
    w: 1124,
    h: 800,
    src: '/showcase/hantz.jpg',
  },
  {
    id: 'courtyard-render',
    kind: 'render',
    alt: 'A Roman courtyard in perspective, figures at the loggia’s rail, across the court and peeking out from behind a pier',
    w: 1242,
    h: 800,
    src: '/showcase/letarouilly.jpg',
  },
  {
    id: 'opera-section',
    kind: 'section',
    alt: 'The Paris Opéra’s grand staircase, figures climbing, sitting and talking in the hall',
    w: 1143,
    h: 800,
    src: '/showcase/garnier.jpg',
  },
  {
    id: 'glass-house-plan',
    kind: 'plan',
    alt: 'The Farnsworth House from above, figures in the glass room, on the terraces and on the steps',
    w: 1386,
    h: 800,
    src: '/showcase/farnsworth.jpg',
  },
  {
    id: 'underpass-render',
    kind: 'render',
    alt: 'A cycle underpass in sun and shade: a parent and child, a pair talking, one pausing in the light',
    w: 1416,
    h: 800,
    src: '/showcase/felsenau.jpg',
  },
  {
    id: 'barns-render',
    kind: 'render',
    alt: 'Barns by a meadow: walkers on the terrace, a group by the glass, a child by the sheep, and a group playing in the grass: a child swung round by the hands, another running into open arms',
    w: 1395,
    h: 800,
    src: '/showcase/herzog.jpg',
    credit: 'Herzogarchitektur, Hof des Gastes (2020), CC BY-SA 4.0, via Wikimedia Commons; figures added',
  },
]

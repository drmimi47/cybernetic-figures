/** The home page's sections, in page order: the one place to rearrange them (README, Re-ordering the page).
 *
 *  Move a line in ORDER and everything that follows the page's order follows it: Home renders the sections in this
 *  order (pages/Home.tsx maps each key to its component), the debug ruler numbers and names them
 *  (components/DebugRuler.tsx), the footer lists its links in it (components/Footer.tsx), each section takes its id
 *  and `data-label` from it (`anchorOf`), and an in-page link's arrow points the way its target lies (`arrowTo`). The
 *  story stays one block; its chapters are numbered 0 to n-1 among those it plays (story/script.ts STORY_CHAPTERS), what
 *  comes before it counts back from it (the section just before is -1) and what comes after counts on from the chapter
 *  count.
 *  Nothing else on the page is keyed to a place in this list: the spacing and the hairline between sections are
 *  worked out from the neighbours each actually has (sections.css, story.css), and the scenes are built by their
 *  distance from the screen, the nearest first (components/useNear.ts, story/progress.ts `openingAllows`,
 *  three/build.ts `queued`).
 *
 *  Kept free of components, so the tests can read it (tests/order.test.ts). */

export type SectionKey =
  | 'opening'
  | 'question'
  | 'library'
  | 'plugins'
  | 'showcase'
  | 'posable'
  | 'how'
  | 'hosts'
  | 'values'
  | 'story'
  | 'walk'
  | 'demo'
  | 'system'
  | 'compare'
  | 'faq'
  | 'closing'
  | RetiredKey

/** Sections merged into others on 2026-12-07 (the author's board): Every body into the library's sequence, the Render
 *  section into the Plugins' Render card, and (that evening) Under the hood into the Plugins cards' open views (pluginsCopy.ts;
 *  its Run row a line under their grid for a while, then off the page). Not in ORDER, so not on the page as sections
 *  of their own; kept as keys only so their components still type-check while their parts are reused (Under the hood's words, stackCopy.ts, are what
 *  tests/plugins.test.ts holds the open views to). `anchorOf` throws for them, as for any key not in the order. */
export type RetiredKey = 'every-body' | 'render-prompt' | 'stack'

/** A key the page can show: one ORDER may list. */
export type PageKey = Exclude<SectionKey, RetiredKey>

/** One mark on the ruler: an element's id on the page (its anchor) and the name the ruler gives it, the same as its
 *  `data-label` where it has one. */
export interface RulerMark {
  id: string
  label: string
}

/** The ground a section stands on, as the nav and the pill read it (`data-theme="dark"`, components/usePageAt.ts).
 *  The section sets it on itself; this records it so a test holds the two together. */
export type Theme = 'paper' | 'night' | 'night-then-paper'

export interface Section {
  key: PageKey
  /** its marks on the ruler, in page order: one each (the opening's title is on its picture since 2026-12-07, not a
   *  band of its own); the story has none, its chapters coming from the script */
  marks: readonly RulerMark[]
  /** the footer link's words, if the footer links to it (to its first mark) */
  footer?: string
  theme: Theme
  /** the story: one block, its chapters numbered 0 to n-1 */
  story?: true
}

const mark = (id: string, label: string): RulerMark => ({ id, label })

/* The author's running order of the evening of 2026-12-07 ("Claude's suggestion 2"): the showcase up after the
   Plugins, Values down before Where it stands, Under the hood off the page (`RetiredKey`). */
export const ORDER: readonly Section[] = [
  { key: 'opening', marks: [mark('top', 'Opening')], theme: 'paper' },
  { key: 'hosts', marks: [mark('hosts', 'Where it works')], footer: 'Where it works', theme: 'paper' },
  // the story's question as a thin band of text (2026-12-07; a chapter of the story until then): a line, not a place
  // to go, so no footer link
  { key: 'question', marks: [mark('question', 'The question')], theme: 'paper' },
  // Every body is a part of its sequence since 2026-12-07, and its footer link with it; its night is inside its
  // rounded frame on the paper since then, not a ground the section stands on ('night-then-paper' until then)
  { key: 'library', marks: [mark('library', 'Library')], footer: 'Library', theme: 'paper' },
  // the Render section is the Render card's since 2026-12-07, and Under the hood the cards' open views'
  { key: 'plugins', marks: [mark('plugins', 'Plugins')], footer: 'Plugins', theme: 'paper' },
  { key: 'showcase', marks: [mark('showcase', 'Showcase')], footer: 'Showcase', theme: 'paper' },
  { key: 'how', marks: [mark('how', 'How it works')], footer: 'How it works', theme: 'paper' },
  // Read, Populate and Place (story/script.ts STORY_CHAPTERS)
  { key: 'story', marks: [], theme: 'paper', story: true },
  { key: 'posable', marks: [mark('posable', 'Posable')], footer: 'Posable', theme: 'paper' },
  { key: 'walk', marks: [mark('walk', 'Walk-through')], theme: 'paper' },
  // the demo window (2026-12-09, the author's placement C): after the story, Posable and the walk-through, the "now you
  // try"; the call to action (brand.ts PILOT_HREF) leads here
  { key: 'demo', marks: [mark('demo', 'Demo')], theme: 'paper' },
  { key: 'values', marks: [mark('values', 'Values')], theme: 'night' },
  { key: 'compare', marks: [mark('compare', 'Where it stands')], theme: 'paper' },
  { key: 'system', marks: [mark('system', 'The system')], footer: 'The system', theme: 'paper' },
  { key: 'faq', marks: [mark('faq', 'FAQ')], footer: 'FAQ', theme: 'paper' },
  // the page's last word before the footer again (2026-12-07; the FAQ and the rest followed it as an appendix that
  // morning); "The close", as the banner is the question now
  { key: 'closing', marks: [mark('closing', 'The close')], theme: 'paper' },
]

/** the footer, after main: always the ruler's last mark */
export const FOOTER_MARK: RulerMark = mark('footer', 'Footer')

/** A numbered segment of the ruler: an element by its id, or one of the story's chapters by its index. */
export type RulerSegment = { n: number; label: string } & ({ id: string } | { chapter: number })

/** The ruler's segments in page order, numbered: the story's chapters 0 to chapters-1, the marks before it counting
 *  back to -1, the marks after it counting on from `chapters`, the footer last. */
export function rulerSegments(order: readonly Section[], chapters: readonly { label: string }[]): RulerSegment[] {
  const at = order.findIndex((s) => s.story)
  const before = at < 0 ? [] : order.slice(0, at).flatMap((s) => s.marks)
  const after = [...(at < 0 ? order : order.slice(at + 1)).flatMap((s) => s.marks), FOOTER_MARK]
  const first = at < 0 ? 0 : chapters.length
  return [
    ...before.map((m, i) => ({ n: i - before.length, label: m.label, id: m.id })),
    ...(at < 0 ? [] : chapters.map((c, i) => ({ n: i, label: c.label, chapter: i }))),
    ...after.map((m, i) => ({ n: first + i, label: m.label, id: m.id })),
  ]
}

/** The footer's in-page links, in page order. */
export function footerLinks(order: readonly Section[]): { href: string; label: string }[] {
  return order.flatMap((s) => (s.footer && s.marks[0] ? [{ href: `/#${s.marks[0].id}`, label: s.footer }] : []))
}

/** A section's root element's id and `data-label`, its first mark's (spread on its `<section>`), so the ruler, the
 *  footer and the page cannot name a section two ways. Throws for a section with no mark (the story). */
export function anchorOf(key: SectionKey, order: readonly Section[] = ORDER): { id: string; 'data-label': string } {
  const m = order.find((s) => s.key === key)?.marks[0]
  if (!m) throw new Error(`order.ts: no mark for ${key}`)
  return { id: m.id, 'data-label': m.label }
}

/** The arrow an in-page link shows for the way it goes on the page, from the section it sits in to the one it goes to:
 *  down if that one comes later in the order (or is the same), up if earlier. So a link reads right in any order. */
export function arrowTo(from: PageKey, to: PageKey, order: readonly Section[] = ORDER): '↓' | '↑' {
  const i = order.findIndex((s) => s.key === from)
  const j = order.findIndex((s) => s.key === to)
  return j < i ? '↑' : '↓'
}

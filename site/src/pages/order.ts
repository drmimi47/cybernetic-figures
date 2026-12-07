/** The home page's sections, in page order: the one place to rearrange them (README, Re-ordering the page).
 *
 *  Move a line in ORDER and everything that follows the page's order follows it: Home renders the sections in this
 *  order (pages/Home.tsx maps each key to its component), the debug ruler numbers and names them
 *  (components/DebugRuler.tsx), the footer lists its links in it (components/Footer.tsx), each section takes its id
 *  and `data-label` from it (`anchorOf`), and an in-page link's arrow points the way its target lies (`arrowTo`). The
 *  story stays one block; its chapters keep the script's numbers, 0 to n-1 (story/script.ts CHAPTERS), what comes
 *  before it counts back from it (the section just before is -1) and what comes after counts on from the chapter count.
 *  Nothing else on the page is keyed to a place in this list: the spacing and the hairline between sections are
 *  worked out from the neighbours each actually has (sections.css, story.css), and the scenes are built by their
 *  distance from the screen, the nearest first (components/useNear.ts, story/progress.ts `openingAllows`,
 *  three/build.ts `queued`).
 *
 *  Kept free of components, so the tests can read it (tests/order.test.ts). */

export type SectionKey =
  | 'opening'
  | 'how'
  | 'story'
  | 'library'
  | 'every-body'
  | 'posable'
  | 'plugins'
  | 'render-prompt'
  | 'walk'
  | 'showcase'
  | 'system'
  | 'hosts'
  | 'compare'
  | 'values'
  | 'faq'
  | 'closing'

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
  key: SectionKey
  /** its marks on the ruler, in page order: the opening has two (its drawing, then the title band under it); the
   *  story has none, its chapters coming from the script */
  marks: readonly RulerMark[]
  /** the footer link's words, if the footer links to it (to its first mark) */
  footer?: string
  theme: Theme
  /** the story: one block, its chapters numbered 0 to n-1 */
  story?: true
}

const mark = (id: string, label: string): RulerMark => ({ id, label })

export const ORDER: readonly Section[] = [
  { key: 'opening', marks: [mark('top', 'Opening'), mark('promise', 'Title')], theme: 'paper' },
  { key: 'how', marks: [mark('how', 'How it works')], footer: 'How it works', theme: 'paper' },
  { key: 'story', marks: [], theme: 'paper', story: true },
  { key: 'library', marks: [mark('library', 'Library')], theme: 'night-then-paper' },
  { key: 'every-body', marks: [mark('every-body', 'Every body')], footer: 'Every body', theme: 'paper' },
  { key: 'posable', marks: [mark('posable', 'Posable')], footer: 'Posable', theme: 'paper' },
  { key: 'plugins', marks: [mark('plugins', 'Plugins')], footer: 'Plugins', theme: 'paper' },
  { key: 'render-prompt', marks: [mark('render-prompt', 'Render')], theme: 'paper' },
  { key: 'walk', marks: [mark('walk', 'Walk-through')], theme: 'paper' },
  { key: 'showcase', marks: [mark('showcase', 'Showcase')], footer: 'Showcase', theme: 'paper' },
  { key: 'system', marks: [mark('system', 'The system')], footer: 'The system', theme: 'paper' },
  { key: 'hosts', marks: [mark('hosts', 'Where it works')], footer: 'Where it works', theme: 'paper' },
  { key: 'compare', marks: [mark('compare', 'Where it stands')], theme: 'paper' },
  { key: 'values', marks: [mark('values', 'Values')], theme: 'night' },
  { key: 'faq', marks: [mark('faq', 'FAQ')], footer: 'FAQ', theme: 'paper' },
  { key: 'closing', marks: [mark('closing', 'The question')], theme: 'paper' },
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
export function arrowTo(from: SectionKey, to: SectionKey, order: readonly Section[] = ORDER): '↓' | '↑' {
  const i = order.findIndex((s) => s.key === from)
  const j = order.findIndex((s) => s.key === to)
  return j < i ? '↑' : '↓'
}

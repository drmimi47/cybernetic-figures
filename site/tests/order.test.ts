/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { anchorOf, arrowTo, FOOTER_MARK, footerLinks, ORDER, rulerSegments, type Section } from '../src/pages/order'
import { openingAllows, settleOpening } from '../src/story/progress'
import { CHAPTERS, PLAYED, QUESTION, QUESTION_INK_FROM, QUESTION_PARA, QUESTION_TURN } from '../src/story/script'
import { STACK_COPY } from '../src/sections/stackCopy'
import { LOOKS } from '../src/opening/house'

/** The home page's order (pages/order.ts): one list that Home, the debug ruler, the footer, each section's id and
 *  data-label and the in-page links' arrows all follow, so moving one line moves everything. Every check here runs on
 *  the page as it stands and on many other orders (reversed, shuffled, each section moved first and last, each pair of
 *  neighbours swapped), so none of them holds a section to a place; and the sources are held to the list (each id on
 *  the page, its label and its theme), with no section numbered by hand anywhere. */

/** a fixed shuffle, so a failure can be run again */
function shuffle<T>(xs: readonly T[], seed: number): T[] {
  const out = [...xs]
  let s = seed
  const rand = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648)
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** the orders every check runs on */
function orders(): { name: string; order: Section[] }[] {
  const out = [
    { name: 'as it stands', order: [...ORDER] },
    { name: 'reversed', order: [...ORDER].reverse() },
  ]
  for (let seed = 1; seed <= 60; seed++) out.push({ name: `shuffled ${seed}`, order: shuffle(ORDER, seed) })
  for (const s of ORDER) {
    const rest = ORDER.filter((x) => x !== s)
    out.push({ name: `${s.key} first`, order: [s, ...rest] }, { name: `${s.key} last`, order: [...rest, s] })
  }
  for (let i = 0; i + 1 < ORDER.length; i++) {
    const o = [...ORDER]
    ;[o[i], o[i + 1]] = [o[i + 1], o[i]]
    out.push({ name: `${o[i].key} and ${o[i + 1].key} swapped`, order: o })
  }
  return out
}

function checkRuler(order: readonly Section[]) {
  const segs = rulerSegments(order, PLAYED)
  // one number after another, no gap and no repeat
  for (let i = 1; i < segs.length; i++) expect(segs[i].n).toBe(segs[i - 1].n + 1)
  expect(new Set(segs.map((s) => s.n)).size).toBe(segs.length)
  // the story's chapters numbered 0 on among those it plays (script.ts STORY_CHAPTERS)
  const chapters = segs.filter((s) => 'chapter' in s)
  const story = order.some((s) => s.story)
  expect(chapters.map((s) => s.n)).toEqual(story ? PLAYED.map((_, i) => i) : [])
  expect(chapters.map((s) => s.label)).toEqual(story ? PLAYED.map((c) => c.label) : [])
  // what comes before the story counts back to -1, what comes after it on from the chapter count
  const at = order.findIndex((s) => s.story)
  const before = at < 0 ? 0 : order.slice(0, at).flatMap((s) => s.marks).length
  if (at >= 0) expect(segs[0].n + before).toBe(0)
  const named = segs.filter((s) => 'id' in s)
  named.forEach((s, i) => expect(s.n).toBe(i < before ? i - before : (at < 0 ? 0 : PLAYED.length) + i - before))
  // the footer is last
  expect(segs.at(-1)).toMatchObject({ id: FOOTER_MARK.id })
  // every mark, in the order's order, under the name the section gives itself (its data-label: anchorOf)
  const ids = segs.flatMap((s) => ('id' in s ? [s.id] : []))
  expect(ids).toEqual([...order.flatMap((s) => s.marks.map((m) => m.id)), FOOTER_MARK.id])
  for (const s of order) {
    if (!s.marks.length) continue
    const a = anchorOf(s.key, order)
    expect(named.find((g) => 'id' in g && g.id === a.id)?.label).toBe(a['data-label'])
  }
}

function checkFooter(order: readonly Section[]) {
  const links = footerLinks(order)
  const linked = order.filter((s) => s.footer).map((s) => `/#${s.marks[0].id}`)
  expect(links.map((l) => l.href)).toEqual(linked)
  expect(new Set(links.map((l) => l.href)).size).toBe(links.length)
  expect(new Set(links.map((l) => l.label)).size).toBe(links.length)
  const ids = new Set(order.flatMap((s) => s.marks.map((m) => m.id)))
  for (const l of links) expect(ids.has(l.href.slice(2)), l.href).toBe(true)
}

function checkAnchors(order: readonly Section[]) {
  const marked = order.filter((s) => s.marks.length)
  const anchors = marked.map((s) => anchorOf(s.key, order))
  expect(anchors.map((a) => a.id)).toEqual(marked.map((s) => s.marks[0].id))
  expect(new Set(anchors.map((a) => a.id)).size).toBe(anchors.length)
  expect(new Set(anchors.map((a) => a['data-label'])).size).toBe(anchors.length)
  // the story has no mark of its own: its chapters are its anchors
  expect(() => anchorOf('story', order)).toThrow()
}

function checkArrows(order: readonly Section[]) {
  const keys = order.map((s) => s.key)
  for (const a of keys) {
    for (const b of keys) {
      if (a === b) continue
      expect(arrowTo(a, b, order), `${a} to ${b}`).toBe(keys.indexOf(b) > keys.indexOf(a) ? '↓' : '↑')
      expect(arrowTo(a, b, order)).not.toBe(arrowTo(b, a, order))
    }
  }
}

/** the site's sources that the home page is built from (not the looks study, a page of its own) */
const SRC = new URL('../src/', import.meta.url)
const FILES = (readdirSync(SRC, { recursive: true }) as string[])
  .map((f) => f.replace(/\\/g, '/'))
  .filter((f) => /\.(tsx?|css)$/.test(f) && !f.startsWith('looks/'))
  .map((f) => ({ f, src: readFileSync(new URL(f, SRC), 'utf8') }))
const TSX = FILES.filter(({ f }) => f.endsWith('.tsx'))
const stripComments = (s: string) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .split('\n')
    .filter((l) => !l.trim().startsWith('//'))
    .join('\n')

/** every id the home page has: the sections' marks, the footer, and the chapters the story plays (not those left out) */
const PAGE_IDS = new Set([...ORDER.flatMap((s) => s.marks.map((m) => m.id)), FOOTER_MARK.id, ...PLAYED.map((c) => c.id)])

describe('the home page order', () => {
  it('lists each section once, and one story', () => {
    const keys = ORDER.map((s) => s.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(ORDER.filter((s) => s.story)).toHaveLength(1)
    const ids = [...ORDER.flatMap((s) => s.marks.map((m) => m.id)), FOOTER_MARK.id]
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('numbers the ruler, lists the footer, names the sections and points the links from the order alone, in any order', () => {
    const all = orders()
    // the page as it stands, reversed, 60 shuffles, every section first and last, every pair of neighbours swapped
    expect(all.length).toBe(2 + 60 + 2 * ORDER.length + ORDER.length - 1)
    for (const { name, order } of all) {
      expect(order.map((s) => s.key).sort(), name).toEqual(ORDER.map((s) => s.key).sort())
      checkRuler(order)
      checkFooter(order)
      checkAnchors(order)
      checkArrows(order)
    }
  })

  it('counts on from 0 with no story, and back from -1 with the story last', () => {
    const noStory = ORDER.filter((s) => !s.story)
    expect(rulerSegments(noStory, PLAYED)[0].n).toBe(0)
    checkRuler(noStory)
    const storyLast = [...noStory, ORDER.find((s) => s.story)!]
    checkRuler(storyLast)
    expect(rulerSegments(storyLast, PLAYED)[0].n).toBe(-noStory.flatMap((s) => s.marks).length)
  })

  it('agrees with the sections: each id on the page once, its label from the order, its theme', () => {
    // a section's (or the footer's) opening tag that carries the id: by its anchor (anchorOf, the id and data-label
    // from the order) or, for the opening's, which carries no data-label, the id itself
    const tagsOf = (key: string, id: string, first: boolean) => {
      const found: { f: string; src: string; tag: string }[] = []
      for (const { f, src } of TSX) {
        const res = [new RegExp(`<(?:section|footer)\\b[^>]*\\bid="${id}"[^>]*>`, 'g')]
        if (first) res.push(new RegExp(`<section\\b[^>]*\\{\\.\\.\\.anchorOf\\('${key}'\\)\\}[^>]*>`, 'g'))
        for (const re of res) for (const m of src.matchAll(re)) found.push({ f, src, tag: m[0] })
      }
      return found
    }
    for (const s of ORDER) {
      s.marks.forEach((m, i) => {
        const found = tagsOf(s.key, m.id, i === 0)
        expect(found, `#${m.id} is one section on the page`).toHaveLength(1)
      })
      if (!s.marks.length) continue
      const { src, tag } = tagsOf(s.key, s.marks[0].id, true)[0]
      const dark = /data-theme="dark"/
      if (s.theme === 'night') expect(tag).toMatch(dark)
      if (s.theme === 'night-then-paper') {
        // the night is a layer inside it (the library's), not the section itself
        expect(tag).not.toMatch(dark)
        expect(src).toMatch(dark)
      }
      if (s.theme === 'paper') expect(src, `${s.key} stands on the paper`).not.toMatch(dark)
    }
    expect(tagsOf('footer', FOOTER_MARK.id, false)).toHaveLength(1)
    // the story's chapters, each an id in its source (those left out kept, rendering nothing: story.test.ts), and none
    // the story plays named as a section is (a chapter brought back must not take a section's id: the question's)
    const story = TSX.find(({ f }) => f === 'story/Story.tsx')!.src
    for (const c of CHAPTERS) expect(story, `#${c.id}`).toMatch(new RegExp(`\\bid="${c.id}"`))
    const marks = new Set([...ORDER.flatMap((s) => s.marks.map((m) => m.id)), FOOTER_MARK.id])
    for (const c of PLAYED) expect(marks.has(c.id), `#${c.id}`).toBe(false)
  })

  it('names no section by hand: no data-label written on a section, every one from the order', () => {
    for (const { f, src } of TSX) {
      expect(src, f).not.toMatch(/<section\b[^>]*\bdata-label=/)
    }
  })

  it('links in the page only to ids the page has', () => {
    let n = 0
    for (const { f, src } of FILES) {
      for (const m of src.matchAll(/["'`]\/#([\w-]+)["'`]/g)) {
        n++
        expect(PAGE_IDS.has(m[1]), `${f}: #${m[1]}`).toBe(true)
      }
    }
    // the call to action's and the footer's own (Footer.tsx builds its hrefs: footerLinks); the closing's "Watch it
    // again" (/#top) went on 2026-12-07, the manifesto's with its page on 2026-12-10
    expect(n).toBeGreaterThanOrEqual(2)
  })

  it('numbers no section in its words or its sources: the ruler is the only place a number is given', () => {
    // a section's place written as a number, in the words the page shows (the copy files and the sections' markup)
    const words = FILES.filter(({ f }) => /(^|\/)(\w*Copy|copy|brand)\.ts$/.test(f) || /^(sections|story|components)\/[A-Z]\w*\.tsx$/.test(f))
    expect(words.length).toBeGreaterThan(10)
    for (const { f, src } of words) {
      expect(stripComments(src), f).not.toMatch(/\b(chapter|section|part)\s+-?\d{1,2}\b(?!\s*(s|ms|px|m|%|vh)\b)/i)
    }
    // and nowhere, comments too, a section beside the number the ruler gives it as the page stands (they go stale as
    // soon as the page is reordered: the debug ruler's comment listed them until 2026-12-06)
    const segs = rulerSegments(ORDER, PLAYED).filter((s) => 'id' in s && s.n >= PLAYED.length)
    for (const { f, src } of FILES) {
      for (const s of segs) {
        const name = s.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const re = new RegExp(`\\b${name}\\s*\\(?(?:chapter\\s+)?${s.n}\\b(?![.\\d]|\\s*(s|ms|px|m|%|vh)\\b)`, 'i')
        expect(src, `${f}: "${s.label} ${s.n}"`).not.toMatch(re)
      }
    }
  })
})

describe('what a reorder cannot reach', () => {
  /** each ORDER section's root tag (the component Home renders for its key) and the classes on it */
  const roots = () => {
    const home = FILES.find((x) => x.f === 'pages/Home.tsx')!.src
    return ORDER.map((s) => {
      const comp = new RegExp(`\\b${s.key}: (\\w+),`).exec(home)?.[1]
      expect(comp, `${s.key} in SECTIONS`).toBeTruthy()
      const from = new RegExp(`import ${comp} from '\\.\\./([\\w/]+)'`).exec(home)?.[1]
      const file = TSX.find((x) => x.f === `${from}.tsx`)!
      // the default export's own return: its root element, at the component's indent
      const body = file.src.slice(file.src.indexOf('export default function'))
      const tag = /\n {2}return \(\s*(<[a-z]+\b[^>]*>)/.exec(body)?.[1]
      expect(tag, `${s.key}'s root`).toBeTruthy()
      const classes = /className="([^"]+)"/.exec(tag!)?.[1].split(/\s+/) ?? []
      return { key: s.key, f: file.f, tag: tag!, classes }
    })
  }
  const css = (f: string) => FILES.find((x) => x.f === f)!.src
  const CSS = FILES.filter(({ f }) => f.endsWith('.css'))

  it('ends every section on the one section rule: its own bottom edge, the last one’s the footer’s top, in any order', () => {
    const sections = css('sections/sections.css')
    // one rule, on main's children, by position alone (no neighbour named): every one but the last
    expect(sections).toMatch(/\.home > :not\(:last-child\)\s*\{\s*border-bottom: var\(--rule-width\) solid var\(--rule\);\s*\}/)
    // the night's in its own tone
    expect(sections).toMatch(/\.home > \[data-theme='dark'\]:not\(:last-child\)\s*\{\s*border-bottom-color: var\(--rule-night\);\s*\}/)
    // and the footer's top, the last section's rule on every page
    expect(sections).toMatch(/\.footer\s*\{[^}]*border-top: var\(--rule-width\) solid var\(--rule\);/)
    // Home's main carries the class, and renders the sections straight into it (each its own root, a <section>)
    expect(css('pages/Home.tsx')).toMatch(/<main className="home">\s*(\{\/\*[^]*?\*\/\}\s*)?\{ORDER\.map\(/)
    for (const r of roots()) expect(r.tag, `${r.key} (${r.f})`).toMatch(/^<section\b/)
    // the tokens it reads
    const tokens = css('styles/tokens.css')
    for (const t of ['--rule', '--rule-night', '--rule-width', '--section-top', '--section-foot']) expect(tokens).toMatch(new RegExp(`${t}:`))
    // every rule that draws a section's edge names no section, only main's children by place, so it holds in any order
    const edges = [...sections.matchAll(/([^{}]+)\{[^}]*border-(?:bottom|top)(?:-color)?:[^}]*\}/g)].map((m) => m[1].trim())
    const classes = new Set(roots().flatMap((r) => r.classes))
    for (const sel of edges.filter((s) => s.startsWith('.home'))) {
      for (const c of classes) expect(sel, sel).not.toMatch(new RegExp(`\\.${c}(?![\\w-])`))
    }
  })

  it('draws no join of its own anywhere: no neighbour rules, no section that unsets the rule, no dead library stage', () => {
    for (const { f, src } of CSS) {
      // a rule keyed to a neighbour (`:has(+ …)`, `+ .x` after main's children) is what the one rule replaced
      expect(src, `${f}: a neighbour rule`).not.toMatch(/main > [^{]*:has\(\+|\.home > [^{]*\+/)
      // the library's root is `section reel` since 2026-12-07: `.library` alone names nothing
      expect(src, `${f}: .library`).not.toMatch(/\.library(?![\w-])/)
    }
    // no section's root sets its own bottom edge or unsets the rule (a root class with a border at its foot)
    const rootClasses = new Set(roots().flatMap((r) => r.classes))
    for (const c of rootClasses) {
      const re = new RegExp(`(^|[\\s,>}])\\.${c}(?![\\w-])[^{,]*\\{[^}]*border-(bottom|block)`, 'm')
      for (const { f, src } of CSS) expect(src, `${f}: .${c}`).not.toMatch(re)
    }
    // the old per-section spaces are gone: one top and one foot for every .section
    expect(css('sections/sections.css')).toMatch(/\.section\s*\{[^}]*padding-block: var\(--section-top\) var\(--section-foot\);/)
    expect(css('sections/how.css')).not.toMatch(/--how-space|border-bottom:/)
    expect(css('sections/sections.css')).not.toMatch(/--section-space|\.values\s*\{[^}]*margin-top/)
  })

  it('gives every section but the two full-bleed pictures the same space (.section), the question’s a scaled one', () => {
    for (const r of roots()) {
      if (r.key === 'opening' || r.key === 'story') expect(r.classes, r.key).not.toContain('section')
      else expect(r.classes, r.key).toContain('section')
    }
    expect(css('sections/question.css')).toMatch(/\.section\.qband\s*\{\s*--section-top: [^;]+;\s*--section-foot: [^;]+;\s*\}/)
    // the close's five bodies stand on the rule under it: no space at its foot, the group's foot at the rule
    expect(css('sections/sections.css')).toMatch(/\.section\.closing\s*\{\s*padding-bottom: 0;/)
    expect(css('sections/sections.css')).toMatch(/\.closing__group\s*\{[^}]*margin: [^;]+ auto 0;/)
  })

  it('has no coloured band in the footer: a hairline at its top, no inks, no gradient', () => {
    const sections = css('sections/sections.css')
    const footer = sections.match(/(^|\n)\.footer[\w-]*[^{]*\{[^}]*\}/g)!.join('\n')
    expect(footer).toMatch(/\.footer\s*\{/)
    expect(footer).not.toMatch(/gradient|background|--(cobalt|signal|marigold|jade|violet|rose)\b/)
    expect(css('components/Footer.tsx')).not.toMatch(/band|gradient|--(cobalt|signal|marigold|jade|violet|rose)\b/)
  })

  it('goes to the opening wherever it stands, not to the page’s top', () => {
    const how = FILES.find((x) => x.f === 'sections/HowItWorks.tsx')!.src
    expect(how).not.toMatch(/scrollTo\(\{\s*top:\s*0\b/)
    expect(how).toMatch(/arrowTo\('how', 'opening'\)/)
  })

  it('has the title on the opening’s picture, one h1, and no title band', () => {
    // the band under the picture ("Figures that see the drawing they stand in." with "See it work" and "Read the
    // manifesto") was merged into the opening's h1 as its soft line on 2026-12-07
    const opening = FILES.find((x) => x.f === 'story/Opening.tsx')!.src
    expect(opening.match(/<h1\b/g)).toHaveLength(1)
    // since 2026-12-08 the author's "Figures designed for your projects": read once as PROMISE, drawn as its lead and a word
    // that flips with the drawing on screen
    expect(opening).toMatch(/<h1 className="opening__title"[^>]*>\s*<span className="visually-hidden">\{PROMISE\}<\/span>[\s\S]*?\{PROMISE_LEAD\}[\s\S]*?\{PROMISE_YOUR\} <FlipWord className="opening__word" word=\{word\} \/>\s*<\/span>\s*<\/h1>/)
    // its words in turn: projects, then plans, sections, renders (the loft's last beat, from its silhouettes' fill),
    // drawings (the author's cycle of 2026-12-08, "ideas" left out)
    for (const w of ["word: 'plans'", "word: 'sections'", "word: 'drawings'", "last: { word: 'renders', at: 0.735 }"]) expect(opening).toContain(w)
    expect(LOOKS.poche[0]).toBe(0.735)
    expect(ORDER.find((s) => s.key === 'opening')!.marks).toEqual([{ id: 'top', label: 'Opening' }])
    for (const { f, src } of FILES) expect(src, f).not.toMatch(/\bid="promise"|#promise\b|\.promise\b/)
    // the home page's one h1 (the manifesto and the lab are pages of their own)
    for (const { f, src } of TSX) if (/^(sections|story|components)\//.test(f) && f !== 'story/Opening.tsx') expect(src, f).not.toMatch(/<h1\b/)
  })

  it('centres the title on the opening: across, and down the field between the nav and the brief’s box', () => {
    const css = FILES.find((x) => x.f === 'story/story.css')!.src
    const title = /\.opening__title\s*\{([^}]*)\}/.exec(css)![1]
    // across: the whole width, its own width, the auto margins, the lines centred
    expect(title).toMatch(/left: 0;/)
    expect(title).toMatch(/right: 0;/)
    expect(title).toMatch(/width: fit-content;/)
    expect(title).toMatch(/margin: 0 auto;/)
    expect(title).toMatch(/text-align: center;/)
    // down: its middle half way between the nav's pill and the top of the brief's box
    expect(title).toMatch(/top: calc\(\(var\(--nav-clear\) \+ 100% - var\(--dock\) - var\(--brief-h\)\) \/ 2\);/)
    expect(title).toMatch(/transform: translateY\(-50%\);/)
    // no longer at the top left, in line with the nav's name
    expect(title).not.toMatch(/1120px|top: clamp/)
    // the box docks by the same measures the title keeps clear of
    expect(css).toMatch(/\.opening\s*\{[^}]*--dock: [^;]+;[^}]*--brief-h: [^;]+;/)
    expect(css).toMatch(/\.prompt\s*\{[^}]*bottom: var\(--dock\);/)
    expect(css).toMatch(/\.prompt__field\s*\{[^}]*font-size: var\(--brief-type\);/)
  })

  it('builds each scene by its distance from the screen, and none before the opening allows', () => {
    const src = (f: string) => FILES.find((x) => x.f === f)!.src
    expect(src('components/useNear.ts')).toMatch(/openingAllows\(\)/)
    expect(src('story/Story.tsx')).toMatch(/await whenNear\(/)
    expect(src('story/Story.tsx')).toMatch(/await openingAllows\(\)/)
    expect(src('sections/Library.tsx')).toMatch(/openingAllows\(\)/)
    // the plugins' stage: its own wait, or useNear's (which waits for openingAllows, above); since 2026-12-07 the
    // tiled cards' stage is PluginsStage.tsx
    const plugins = ['sections/Plugins.tsx', 'sections/PluginsStage.tsx'].map((f) => FILES.find((x) => x.f === f)?.src ?? '').join('\n')
    expect(plugins).toMatch(/openingAllows\(\)|useNear\(/)
    // the opening's own build: as far ahead as every scene's, not a screen
    expect(src('story/Opening.tsx')).toMatch(/rootMargin: WARM_MARGIN/)
  })
})

describe('the page as the author arranged it on 2026-12-07', () => {
  const src = (f: string) => FILES.find((x) => x.f === f)!.src

  it('merges Every body into the library and the Render section into Plugins: neither is a section of its own', () => {
    const keys = ORDER.map((s) => s.key) as string[]
    expect(keys).not.toContain('every-body')
    expect(keys).not.toContain('render-prompt')
    const home = src('pages/Home.tsx')
    expect(home).not.toMatch(/EveryBody|RenderPrompt/)
    // and nothing links to where they were
    for (const { f, src: s } of FILES) expect(s, f).not.toMatch(/["'`]\/#(every-body|render-prompt|problem|pose|perceive|revise|animate|render|open)["'`]/)
  })

  it('takes Under the hood off the page, its words kept for the Plugins cards’ open views (tests/plugins.test.ts)', () => {
    const keys = ORDER.map((s) => s.key) as string[]
    expect(keys).not.toContain('stack')
    expect(() => anchorOf('stack')).toThrow()
    expect(footerLinks(ORDER).map((l) => l.label)).not.toContain('Under the hood')
    expect(rulerSegments(ORDER, PLAYED).map((s) => s.label)).not.toContain('Under the hood')
    expect(src('pages/Home.tsx')).not.toMatch(/\bStack\b|stack:/)
    // its copy and its component stay, so it can come back or be deleted for good (README, Plugins, Opening)
    expect(STACK_COPY.title).toBe('Under the hood.')
    expect(STACK_COPY.rows.length).toBeGreaterThan(0)
    expect(src('sections/Stack.tsx')).toContain("{...anchorOf('stack')}")
  })

  it('sets the question as a thin band of text after Where it works: no picture, no stage, no motion, its two tones', () => {
    expect(ORDER.find((s) => s.key === 'question')).toMatchObject({ marks: [{ id: 'question', label: 'The question' }], theme: 'paper' })
    // the author's running order of the evening of 2026-12-07 ("Claude's suggestion 2"; under the opening until then)
    expect(ORDER.findIndex((s) => s.key === 'question')).toBe(ORDER.findIndex((s) => s.key === 'hosts') + 1)
    const tsx = src('sections/QuestionBanner.tsx')
    expect(tsx).toContain("{...anchorOf('question')}")
    expect(tsx).toMatch(/QUESTION_INK_FROM/)
    expect(tsx).not.toMatch(/<img\b|<canvas\b|<video\b|useNear|Stage|three|Reveal/)
    const css = src('sections/question.css')
    expect(css).not.toMatch(/background-image|url\(|animation|transition|border/)
    // the author's words since 2026-12-08 (until then "What if your entourage could help you make better decisions?",
    // inked from "you make better decisions?"): the line, its last clause in the inks, and a paragraph beside it in
    // motif's two columns (sections.css .band2), its numbers the manifesto's survey
    expect(QUESTION).toBe('The most read part of a drawing is the part nobody designs.')
    expect(QUESTION.split(' ').slice(QUESTION_INK_FROM).join(' ')).toBe('the part nobody designs.')
    // since 2026-12-09 the author's paragraph and, after a break, one sentence under it in ink (motif's way)
    expect(QUESTION_PARA).toBe(
      "Stale cut-outs from a folder: the same in every project, tediously placed by hand, and rarely exactly what you're looking for.",
    )
    expect(QUESTION_TURN).toBe('Figurant finally gives 2D figures the makeover they need for the modern age.')
    expect(tsx).toMatch(/className="qband__turn">\{QUESTION_TURN\}/)
    expect(tsx).toMatch(/className="wrap band2"/)
    expect(tsx).toMatch(/\{QUESTION_PARA[.}]/)
    // no bold line
    expect(tsx).not.toMatch(/<strong\b|<b\b/)
  })
})

describe('openingAllows', () => {
  const g = globalThis as Record<string, unknown>
  const at = (top: number, scrollY = 0) => {
    g.window = { innerHeight: 800, scrollY, addEventListener() {}, removeEventListener() {} }
    g.document = { getElementById: () => ({ getBoundingClientRect: () => ({ top, bottom: top + 700 }) }) }
  }
  afterEach(() => {
    delete g.window
    delete g.document
  })
  const settled = async (p: Promise<void>) => {
    let done = false
    void p.then(() => (done = true))
    await new Promise((r) => setTimeout(r, 5))
    return done
  }

  it('lets a scene be built at once where the opening is off the screen, or the reader has gone down', async () => {
    at(5000)
    expect(await settled(openingAllows())).toBe(true)
    at(-2000)
    expect(await settled(openingAllows())).toBe(true)
    at(0, 600)
    expect(await settled(openingAllows())).toBe(true)
  })

  it('waits for the opening’s first play while it is on the screen', async () => {
    at(0)
    const p = openingAllows()
    expect(await settled(p)).toBe(false)
    settleOpening()
    expect(await settled(p)).toBe(true)
  })
})

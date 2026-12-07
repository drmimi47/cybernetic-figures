/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { anchorOf, arrowTo, FOOTER_MARK, footerLinks, ORDER, rulerSegments, type Section } from '../src/pages/order'
import { openingAllows, settleOpening } from '../src/story/progress'
import { CHAPTERS } from '../src/story/script'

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
  const segs = rulerSegments(order, CHAPTERS)
  // one number after another, no gap and no repeat
  for (let i = 1; i < segs.length; i++) expect(segs[i].n).toBe(segs[i - 1].n + 1)
  expect(new Set(segs.map((s) => s.n)).size).toBe(segs.length)
  // the story's chapters keep the script's numbers
  const chapters = segs.filter((s) => 'chapter' in s)
  const story = order.some((s) => s.story)
  expect(chapters.map((s) => s.n)).toEqual(story ? CHAPTERS.map((_, i) => i) : [])
  expect(chapters.map((s) => s.label)).toEqual(story ? CHAPTERS.map((c) => c.label) : [])
  // what comes before the story counts back to -1, what comes after it on from the chapter count
  const at = order.findIndex((s) => s.story)
  const before = at < 0 ? 0 : order.slice(0, at).flatMap((s) => s.marks).length
  if (at >= 0) expect(segs[0].n + before).toBe(0)
  const named = segs.filter((s) => 'id' in s)
  named.forEach((s, i) => expect(s.n).toBe(i < before ? i - before : (at < 0 ? 0 : CHAPTERS.length) + i - before))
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

/** every id the home page has: the sections' marks, the footer, and the story's chapters */
const PAGE_IDS = new Set([...ORDER.flatMap((s) => s.marks.map((m) => m.id)), FOOTER_MARK.id, ...CHAPTERS.map((c) => c.id)])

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
    expect(rulerSegments(noStory, CHAPTERS)[0].n).toBe(0)
    checkRuler(noStory)
    const storyLast = [...noStory, ORDER.find((s) => s.story)!]
    checkRuler(storyLast)
    expect(rulerSegments(storyLast, CHAPTERS)[0].n).toBe(-noStory.flatMap((s) => s.marks).length)
  })

  it('agrees with the sections: each id on the page once, its label from the order, its theme', () => {
    // a section's (or the footer's) opening tag that carries the id: by its anchor (anchorOf, the id and data-label
    // from the order) or, for the opening's two, which carry no data-label, the id itself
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
    // the story's chapters, each an id on the page
    const story = TSX.find(({ f }) => f === 'story/Story.tsx')!.src
    for (const c of CHAPTERS) expect(story, `#${c.id}`).toMatch(new RegExp(`\\bid="${c.id}"`))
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
    // the title band's, the closing's, the manifesto's and the footer's own (Footer.tsx builds its hrefs: footerLinks)
    expect(n).toBeGreaterThanOrEqual(4)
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
    const segs = rulerSegments(ORDER, CHAPTERS).filter((s) => 'id' in s && s.n >= CHAPTERS.length)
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
  it('spaces each section from its actual neighbours: a foot where the next brings no top, or nothing comes next', () => {
    const css = (f: string) => FILES.find((x) => x.f === f)!.src
    const sections = css('sections/sections.css')
    // the space a .section keeps at its foot when what follows it brings none (the stages, the opening's picture)
    const foot = /main > \.section:is\(:has\(\+ :is\(([^)]*)\)\), :last-child\)\s*\{\s*padding-bottom: var\(--section-space\);/.exec(sections)
    expect(foot, 'the foot rule').not.toBeNull()
    const noTop = foot![1].split(',').map((c) => c.trim())
    // the page's blocks that bring no space at their top: the full-bleed ones
    expect(noTop.sort()).toEqual(['.library', '.opening', '.story'])
    // the hairline where the story's stage begins: drawn by whatever stands before it, not by How it works for it
    expect(css('story/story.css')).toMatch(/main > :has\(\+ \.story\):not\(\[data-theme='dark'\]\)\s*\{\s*border-bottom: 1px solid var\(--line\);/)
    expect(css('sections/how.css')).not.toMatch(/border-bottom:/)
  })

  it('goes to the opening wherever it stands, not to the page’s top', () => {
    const how = FILES.find((x) => x.f === 'sections/HowItWorks.tsx')!.src
    expect(how).not.toMatch(/scrollTo\(\{\s*top:\s*0\b/)
    expect(how).toMatch(/arrowTo\('how', 'opening'\)/)
    const opening = FILES.find((x) => x.f === 'story/Opening.tsx')!.src
    expect(opening).toMatch(/arrowTo\('opening', 'story'\)/)
  })

  it('builds each scene by its distance from the screen, and none before the opening allows', () => {
    const src = (f: string) => FILES.find((x) => x.f === f)!.src
    expect(src('components/useNear.ts')).toMatch(/openingAllows\(\)/)
    expect(src('story/Story.tsx')).toMatch(/await whenNear\(/)
    expect(src('story/Story.tsx')).toMatch(/await openingAllows\(\)/)
    expect(src('sections/Library.tsx')).toMatch(/openingAllows\(\)/)
    expect(src('sections/Plugins.tsx')).toMatch(/openingAllows\(\)/)
    // the opening's own build: as far ahead as every scene's, not a screen
    expect(src('story/Opening.tsx')).toMatch(/rootMargin: WARM_MARGIN/)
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

/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FOOTER_MARK, footerLinks, ORDER, rulerSegments, type Section } from '../src/pages/order'
import { CHAPTERS } from '../src/story/script'

/** The home page's order (pages/order.ts): one list that Home, the debug ruler and the footer all follow, so moving one
 *  line moves everything. Shuffled, the ruler still counts without a gap and the footer still lists in page order; and
 *  the list agrees with the sections themselves (their ids, labels and themes). */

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

function checkRuler(order: readonly Section[]) {
  const segs = rulerSegments(order, CHAPTERS)
  // one number after another, no gap and no repeat
  for (let i = 1; i < segs.length; i++) expect(segs[i].n).toBe(segs[i - 1].n + 1)
  // the story's chapters keep the script's numbers
  const chapters = segs.filter((s) => 'chapter' in s)
  const story = order.some((s) => s.story)
  expect(chapters.map((s) => s.n)).toEqual(story ? CHAPTERS.map((_, i) => i) : [])
  expect(chapters.map((s) => s.label)).toEqual(story ? CHAPTERS.map((c) => c.label) : [])
  // what comes before the story ends at -1; the footer is last
  const before = segs.filter((s) => s.n < 0)
  if (before.length) expect(before.at(-1)!.n).toBe(-1)
  expect(segs.at(-1)).toMatchObject({ id: FOOTER_MARK.id })
  // every mark, in the order's order
  const ids = segs.flatMap((s) => ('id' in s ? [s.id] : []))
  expect(ids).toEqual([...order.flatMap((s) => s.marks.map((m) => m.id)), FOOTER_MARK.id])
}

describe('the home page order', () => {
  it('lists each section once, and one story', () => {
    const keys = ORDER.map((s) => s.key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(ORDER.filter((s) => s.story)).toHaveLength(1)
    const ids = [...ORDER.flatMap((s) => s.marks.map((m) => m.id)), FOOTER_MARK.id]
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('numbers the ruler as it did, the showcase, Where it works, the FAQ and the walk-through each shifting what follows them by one', () => {
    const named = rulerSegments(ORDER, CHAPTERS)
      .filter((s) => 'id' in s)
      .map((s) => [s.n, s.label])
    expect(named).toEqual([
      [-3, 'Opening'],
      [-2, 'Title'],
      [-1, 'How it works'],
      [11, 'Library'],
      [12, 'Every body'],
      [13, 'Posable'],
      [14, 'Plugins'],
      [15, 'Render'],
      [16, 'Walk-through'],
      [17, 'Showcase'],
      [18, 'The system'],
      [19, 'Where it works'],
      [20, 'Where it stands'],
      [21, 'Values'],
      [22, 'FAQ'],
      [23, 'The question'],
      [24, 'Footer'],
    ])
  })

  it('keeps the footer links as they were, the showcase, Where it works and the FAQ added', () => {
    expect(footerLinks(ORDER)).toEqual([
      { href: '/#how', label: 'How it works' },
      { href: '/#every-body', label: 'Every body' },
      { href: '/#posable', label: 'Posable' },
      { href: '/#plugins', label: 'Plugins' },
      { href: '/#showcase', label: 'Showcase' },
      { href: '/#system', label: 'The system' },
      { href: '/#hosts', label: 'Where it works' },
      { href: '/#faq', label: 'FAQ' },
    ])
  })

  it('follows any order: the ruler without a gap, the footer in page order', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const order = shuffle(ORDER, seed)
      checkRuler(order)
      const linked = order.filter((s) => s.footer).map((s) => `/#${s.marks[0].id}`)
      expect(footerLinks(order).map((l) => l.href)).toEqual(linked)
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

  it('agrees with the sections: each id on the page, its label and its theme', () => {
    const dir = new URL('../src/', import.meta.url)
    const files = (readdirSync(dir, { recursive: true }) as string[])
      .filter((f) => f.endsWith('.tsx') && !f.startsWith('looks'))
      .map((f) => ({ f, src: readFileSync(new URL(f.replace(/\\/g, '/'), dir), 'utf8') }))
    // a section's (or the footer's) opening tag that carries the id
    const tagOf = (id: string) => {
      for (const { f, src } of files) {
        const m = src.match(new RegExp(`<(?:section|footer)\\b[^>]*\\bid="${id}"[^>]*>`))
        if (m) return { f, src, tag: m[0] }
      }
      return null
    }
    for (const s of ORDER) {
      for (const m of s.marks) {
        const found = tagOf(m.id)
        expect(found, `#${m.id} is a section on the page`).not.toBeNull()
        const label = found!.tag.match(/data-label="([^"]*)"/)?.[1]
        if (label !== undefined) expect(label, `#${m.id}'s data-label`).toBe(m.label)
      }
      if (!s.marks.length) continue
      const { src, tag } = tagOf(s.marks[0].id)!
      const dark = /data-theme="dark"/
      if (s.theme === 'night') expect(tag).toMatch(dark)
      if (s.theme === 'night-then-paper') {
        // the night is a layer inside it (the library's), not the section itself
        expect(tag).not.toMatch(dark)
        expect(src).toMatch(dark)
      }
      if (s.theme === 'paper') expect(src, `${s.key} stands on the paper`).not.toMatch(dark)
    }
    expect(tagOf(FOOTER_MARK.id)).not.toBeNull()
  })
})

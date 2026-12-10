import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildMarkdown,
  distribute,
  findCandidates,
  isEditList,
  joinTokens,
  planApply,
  sortEdits,
  type SavedEdit,
  type TextEdit,
} from '../src/textedit/format'
import { ENDPOINT, textEdits } from '../vite-text-edits'

/** The dev-only text editor (README, Editing text on localhost): its gate, its endpoint, its rule and its file. */

const SITE = path.resolve(__dirname, '..')
const read = (rel: string) => readFileSync(path.join(SITE, rel), 'utf8')

describe('the gate', () => {
  it('is loaded only behind import.meta.env.DEV, with a dynamic import', () => {
    expect(read('src/main.tsx')).toMatch(/if \(import\.meta\.env\.DEV\)[^\n]*import\('\.\/textedit\/editor'\)/)
  })

  it('is imported statically by nothing outside its folder, so the build leaves it out', () => {
    const src = path.join(SITE, 'src')
    const files = (readdirSync(src, { recursive: true }) as string[])
      .map((f) => f.replace(/\\/g, '/'))
      .filter((f) => /\.tsx?$/.test(f) && !f.startsWith('textedit/'))
    const static_ = files.filter((f) => /^\s*import[^(]*from\s+['"][^'"]*textedit/m.test(read(`src/${f}`)))
    expect(static_).toEqual([])
  })

  it('has its endpoint on the dev server only', () => {
    const plugin = textEdits()
    expect(plugin.apply).toBe('serve')
    expect(typeof plugin.configureServer).toBe('function')
    expect(ENDPOINT).toBe('/__text-edits')
    expect(read('vite.config.ts')).toMatch(/textEdits\(\)/)
  })

  it('writes to a folder git ignores', () => {
    expect(read('../.gitignore')).toMatch(/^site\/\.text-edits\/$/m)
  })
})

describe('the matching rule', () => {
  const e = { original: 'What does a figure see?', edited: 'What does a person see?' }

  it('applies an edit only where the text still reads its original', () => {
    expect(planApply('What does a figure see?', e)).toBe('apply')
    expect(planApply('What does a person see?', e)).toBe('done')
    expect(planApply('What does a figure see, now?', e)).toBe('skip')
    expect(planApply('', e)).toBe('skip')
  })

  it('spreads an edit over the text nodes, leaving the unchanged ones as they are', () => {
    const tokens = ['What does a ', 'figure', ' see?']
    expect(distribute(tokens, e.original, e.edited)).toEqual(['What does a ', 'person', ' see?'])
  })

  it('never writes into text that does not read the original', () => {
    expect(distribute(['Something else'], e.original, e.edited)).toBeNull()
  })

  it('keeps a <br> and the nodes round it, and cuts a change that runs over two nodes from both', () => {
    const tokens = ['One line', null, 'two lines']
    const original = joinTokens(tokens)
    expect(original).toBe('One line\ntwo lines')
    expect(distribute(tokens, original, 'One row\ntwo lines')).toEqual(['One row', null, 'two lines'])
    expect(joinTokens(distribute(['ab', 'cd'], 'abcd', 'aXd')!)).toBe('aXd')
    expect(distribute(['ab', 'cd'], 'abcd', 'aXd')).toEqual(['aX', 'd'])
  })

  it('handles an insertion at the very end and a deletion of everything', () => {
    expect(distribute(['Save'], 'Save', 'Save now')).toEqual(['Save now'])
    expect(distribute(['a', 'b'], 'ab', '')).toEqual(['', ''])
    expect(distribute([null], '\n', 'x')).toBeNull()
  })
})

describe('the saved file', () => {
  const files = [
    { path: 'src/sections/questionCopy.ts', text: "export const Q = {\n  head: 'What does a figure in a drawing see?',\n}\n" },
    {
      path: 'src/sections/Faq.tsx',
      text: '// What a figure sees\n<p>\n  Figurant reads the plan and places each figure\n  where its body fits and looks out.\n</p>\n',
    },
    { path: 'src/sections/Library.tsx', text: "<h2>Library</h2>\nconst LibraryItem = 1\nlabel: 'Library',\n" },
  ]

  it('finds a string written whole on one line', () => {
    expect(findCandidates('What does a figure in a drawing see?', files)).toEqual([
      { file: 'src/sections/questionCopy.ts', line: 2, exact: true, words: 8 },
    ])
  })

  it('finds a paragraph wrapped over several lines as one range, by its words', () => {
    const c = findCandidates('Figurant reads the plan and places each figure where its body fits and looks out.', files)
    expect(c[0]).toMatchObject({ file: 'src/sections/Faq.tsx', line: 3, end: 4, exact: false })
  })

  it("keeps a wrapped paragraph's short last line with the rest", () => {
    const para = {
      path: 'src/pages/Manifesto.tsx',
      text: '<p>\n  Instead they are collected: cut-outs, blocks, a library that came with the software or the office\n  template. They are chosen late, placed by hand, and rarely changed when the plan changes. That time is\n  spent on the least thing.\n</p>\n',
    }
    const c = findCandidates(
      'Instead they are collected: cut-outs, blocks, a library that came with the software or the office template. They are chosen late, placed by hand, and rarely changed when the plan changes. That time is spent on the least thing.',
      [para],
    )
    expect(c).toEqual([{ file: 'src/pages/Manifesto.tsx', line: 2, end: 4, exact: false, words: 18 }])
  })

  it('finds a one-word string only as a whole word, its own literal first', () => {
    const c = findCandidates('Library', files)
    expect(c.map((x) => x.line)).toEqual([1, 3])
  })

  it('groups the edits by page and section in page order, old and new, with their source lines', () => {
    const base: Omit<TextEdit, 'id' | 'section' | 'n' | 'y' | 'original' | 'edited'> = { page: '/', path: 'body', hint: 'p', at: 0 }
    const edits: SavedEdit[] = [
      { ...base, id: 'b', section: '13 FAQ', n: 13, y: 900, original: 'Old answer', edited: 'New answer', candidates: [] },
      {
        ...base,
        id: 'a',
        section: '-5 The question',
        n: -5,
        y: 100,
        hint: 'h2.h1.question__title',
        original: 'What does a figure in a drawing see?',
        edited: 'What does a person in a drawing see?',
        candidates: [{ file: 'src/sections/questionCopy.ts', line: 2, exact: true, words: 8 }],
      },
      { ...base, id: 'c', page: '/lab', section: 'Lab · Top', n: 0, y: 50, original: 'Two\nlines', edited: 'Two\nrows', candidates: [] },
    ]
    expect(sortEdits(edits).map((e) => e.id)).toEqual(['a', 'b', 'c'])
    const md = buildMarkdown(edits, new Date(2026, 11, 8, 19, 52))
    expect(md).toContain('Saved 2026-12-08 19:52, 3 edits')
    const at = (s: string) => md.indexOf(s)
    expect(at('## Home (/)')).toBeLessThan(at('### -5 The question'))
    expect(at('### -5 The question')).toBeLessThan(at('### 13 FAQ'))
    expect(at('### 13 FAQ')).toBeLessThan(at('## Lab (/lab)'))
    expect(md).toContain(
      [
        '1. `h2.h1.question__title`',
        '   - old: What does a figure in a drawing see?',
        '   - new: What does a person in a drawing see?',
        '   - in: `src/sections/questionCopy.ts:2 (exact)`',
      ].join('\n'),
    )
    expect(md).toContain('   - old: Two\n     ↵ lines')
    expect(md).toContain('(not found in site/src')
  })

  it('takes only a list of edits', () => {
    expect(isEditList([])).toBe(true)
    expect(isEditList({ edits: [] })).toBe(false)
    expect(isEditList([{ id: 'x' }])).toBe(false)
  })
})

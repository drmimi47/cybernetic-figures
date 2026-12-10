/** The dev text editor's pure parts (README, Editing text on localhost): the rule an edit is applied by, the way an
 *  edit is spread over an element's own text nodes (so React's nodes stay where React put them), the search for the
 *  source lines a string came from, and the file Claude reads. No DOM and no Node here: the editor (editor.ts, in the
 *  browser, dev only) and the dev server's save endpoint (vite-text-edits.ts) both use it, and the tests read it. */

/** One edit, as the editor keeps it (localStorage) and saves it. */
export interface TextEdit {
  id: string
  /** the route it was made on: '/', '/lab' */
  page: string
  /** the ruler's number and name ("-5 The question", "1 Read · story"), or the manifesto's heading */
  section: string
  /** its place in the page's order, for sorting (the ruler's number on the home page) */
  n: number
  /** the element's top in document px when it was edited, for sorting within a section */
  y: number
  /** the element's text as the page showed it, line breaks (<br>) as \n */
  original: string
  edited: string
  /** a CSS selector from the nearest ancestor with an id (or the body) */
  path: string
  /** the element's tag and classes, e.g. "h2.h1.question__title" */
  hint: string
  /** ms since 1970, when last changed */
  at: number
}

/** A source line (or a run of lines) a string may come from. */
export interface Candidate {
  file: string
  line: number
  /** the last line of a run of neighbouring lines, if more than one */
  end?: number
  /** the whole string is on the line, as written */
  exact: boolean
  /** how many of the string's words are on the line in a row */
  words: number
}

export interface SavedEdit extends TextEdit {
  candidates: Candidate[]
}

/** What an edit does to an element showing `current`: apply it, nothing (it is already applied), or skip it (the text
 *  is no longer the one it was made on: never overwrite text that no longer matches). */
export function planApply(current: string, edit: Pick<TextEdit, 'original' | 'edited'>): 'apply' | 'done' | 'skip' {
  if (current === edit.original) return 'apply'
  if (current === edit.edited) return 'done'
  return 'skip'
}

/** An element's text as tokens: each text node's value in order, null for a <br> (a fixed "\n"). */
export type Tokens = (string | null)[]

export const joinTokens = (tokens: Tokens): string => tokens.map((t) => t ?? '\n').join('')

/** Spread `edited` over the text nodes that now read `original`, changing only what differs: the common start and end
 *  stay in the nodes they are in, the changed middle goes into the node where it begins (and is cut from the nodes it
 *  ran over). A <br> is never removed. Returns the nodes' new values (null at a <br>), or null if the tokens do not
 *  read `original` or there is no text node to put the change in. */
export function distribute(tokens: Tokens, original: string, edited: string): Tokens | null {
  if (joinTokens(tokens) !== original) return null
  if (original === edited) return tokens.slice()
  const max = Math.min(original.length, edited.length)
  let a = 0
  while (a < max && original[a] === edited[a]) a++
  let b = 0
  while (b < max - a && original[original.length - 1 - b] === edited[edited.length - 1 - b]) b++
  const end = original.length - b
  const repl = edited.slice(a, edited.length - b)

  const starts: number[] = []
  let pos = 0
  for (const t of tokens) {
    starts.push(pos)
    pos += t === null ? 1 : t.length
  }
  const text = tokens.map((t, i) => (t === null ? -1 : i)).filter((i) => i >= 0)
  if (!text.length) return null
  const len = (i: number) => (tokens[i] as string).length
  // the node that takes the change: the one it begins inside, else one it touches, else the next (or the last)
  const recv =
    (end > a ? text.find((i) => starts[i] <= a && a < starts[i] + len(i)) : undefined) ??
    text.find((i) => starts[i] <= a && a <= starts[i] + len(i)) ??
    text.find((i) => starts[i] >= a) ??
    text[text.length - 1]

  return tokens.map((t, i) => {
    if (t === null) return null
    const clamp = (x: number) => Math.max(0, Math.min(t.length, x))
    const lo = clamp(a - starts[i])
    const hi = Math.max(lo, clamp(end - starts[i]))
    return i === recv ? t.slice(0, lo) + repl + t.slice(hi) : t.slice(0, lo) + t.slice(hi)
  })
}

/* ---- where a string came from --------------------------------------------------------------------------------- */

const ENTITIES: Record<string, string> = {
  amp: '&',
  apos: "'",
  quot: '"',
  lt: '<',
  gt: '>',
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  times: '×',
}

const decode = (s: string) => s.replace(/&([a-z]+);/g, (m, name: string) => ENTITIES[name] ?? m)

/** whitespace run together and trimmed, as a page shows it */
export const normalize = (s: string) => s.replace(/\s+/g, ' ').trim()

/** a string's words, lower case, letters and digits only (quotes, JSX and punctuation fall away) */
export function wordsOf(s: string): string[] {
  return decode(s)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

/** the longest run of `a`'s words that is also a run in `b` */
function longestRun(a: string[], b: string[]): number {
  let best = 0
  let prev = new Int32Array(b.length + 1)
  for (let i = 1; i <= a.length; i++) {
    const row = new Int32Array(b.length + 1)
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1]) {
        row[j] = prev[j - 1] + 1
        if (row[j] > best) best = row[j]
      }
    }
    prev = row
  }
  return best
}

const isComment = (line: string) => /^\s*(\/\/|\/\*|\*)/.test(line)

/** Where `text` may be written in the sources: the lines that hold it whole, or, since copy is often built from
 *  constants and template strings or wrapped over several lines, those holding the longest run of its words (at least
 *  three, or half the best run). Neighbouring lines join into one range; code before comments; at most `limit`. */
export function findCandidates(text: string, files: readonly { path: string; text: string }[], limit = 6): Candidate[] {
  const needle = normalize(text)
  if (!needle) return []
  const words = wordsOf(needle)
  const wanted = new Set(words)
  const short = words.length <= 2
  const hits: (Candidate & { comment: boolean })[] = []
  for (const f of files) {
    const lines = f.text.split(/\r?\n/)
    lines.forEach((line, i) => {
      const exact = normalize(decode(line)).includes(needle)
      if (short || !words.length) {
        // whole words only: "Library" is not "LibraryItem"
        if (exact && (!words.length || longestRun(words, wordsOf(line)) === words.length)) hits.push({ file: f.path, line: i + 1, exact, words: words.length, comment: isComment(line) })
        return
      }
      const lw = wordsOf(line)
      if (!lw.some((w) => wanted.has(w))) return
      const run = exact ? words.length : longestRun(words, lw)
      if (run >= Math.min(3, words.length)) hits.push({ file: f.path, line: i + 1, exact, words: run, comment: isComment(line) })
    })
  }
  if (!hits.length) return []
  const code = hits.filter((h) => !h.comment)
  const pool = code.length ? code : hits
  const best = Math.max(...pool.map((h) => h.words))
  const floor = short ? 0 : Math.max(Math.min(3, words.length), Math.ceil(best / 2))
  const keep = new Set(pool.filter((h) => h.exact || h.words >= floor))
  // a wrapped paragraph's shorter first or last line, next to a line kept
  for (let grew = true; grew; ) {
    grew = false
    for (const h of pool) {
      if (keep.has(h) || h.words < Math.min(3, words.length)) continue
      if (pool.some((k) => keep.has(k) && k.file === h.file && Math.abs(k.line - h.line) === 1)) {
        keep.add(h)
        grew = true
      }
    }
  }
  const kept = pool.filter((h) => keep.has(h))

  // neighbouring lines of one file, one range
  const ranges: Candidate[] = []
  for (const h of kept) {
    const last = ranges[ranges.length - 1]
    if (last && last.file === h.file && (last.end ?? last.line) === h.line - 1) {
      last.end = h.line
      last.exact ||= h.exact
      last.words = Math.max(last.words, h.words)
    } else ranges.push({ file: h.file, line: h.line, exact: h.exact, words: h.words })
  }
  // a short string's own literal ('Library', >Library<) before its passing mentions
  const escaped = needle.replace(/[.*+?^$|()[\]{}\\]/g, '\\$&')
  const own = new RegExp(`(['"\`>])\\s*${escaped}\\s*(['"\`<])`)
  const literal = (c: Candidate) => {
    if (!short) return 0
    const src = files.find((f) => f.path === c.file)?.text.split(/\r?\n/)[c.line - 1] ?? ''
    return own.test(src) ? 1 : 0
  }
  return ranges
    .map((c, i) => ({ c, i, l: literal(c) }))
    .sort((p, q) => Number(q.c.exact) - Number(p.c.exact) || q.l - p.l || q.c.words - p.c.words || p.i - q.i)
    .slice(0, limit)
    .map(({ c }) => c)
}

export const formatCandidate = (c: Candidate, of: number) =>
  `${c.file}:${c.line}${c.end ? `-${c.end}` : ''} (${c.exact ? 'exact' : `${c.words} of ${of} words in a row`})`

/* ---- the saved file ------------------------------------------------------------------------------------------- */

const PAGES: Record<string, string> = { '/': 'Home', '/lab': 'Lab' }
const pageRank = (p: string) => {
  const i = Object.keys(PAGES).indexOf(p)
  return i < 0 ? 99 : i
}

/** in page order: the home page, then the lab; within a page by section, then down the page */
export function sortEdits<T extends TextEdit>(edits: readonly T[]): T[] {
  return [...edits].sort((a, b) => pageRank(a.page) - pageRank(b.page) || a.page.localeCompare(b.page) || a.n - b.n || a.y - b.y)
}

/** a string on a list item's line, its later lines indented under it, line breaks shown as ↵ */
const block = (s: string, indent: string) =>
  s
    .split('\n')
    .map((l, i) => (i ? `${indent}↵ ${l}` : l))
    .join('\n')

/** The readable file (.text-edits/edits.md): the edits grouped by page and section in page order, each as its element,
 *  old and new, and the source lines it may come from. */
export function buildMarkdown(edits: readonly SavedEdit[], saved: Date): string {
  const when = `${saved.getFullYear()}-${String(saved.getMonth() + 1).padStart(2, '0')}-${String(saved.getDate()).padStart(2, '0')} ${String(saved.getHours()).padStart(2, '0')}:${String(saved.getMinutes()).padStart(2, '0')}`
  const out = [
    '# Text edits from localhost',
    '',
    `Saved ${when}, ${edits.length} edit${edits.length === 1 ? '' : 's'}, with the dev text editor (site/src/textedit). Each`,
    'is old → new, with the source lines the old text may come from. Claude applies them in the source on request, then',
    'clears this folder (site/.text-edits/).',
  ]
  if (!edits.length) out.push('', 'No edits.')
  let page = ''
  let section = ''
  let k = 0
  for (const e of sortEdits(edits)) {
    if (e.page !== page) {
      page = e.page
      section = ''
      out.push('', `## ${PAGES[page] ?? page} (${page})`)
    }
    if (e.section !== section) {
      section = e.section
      k = 0
      out.push('', `### ${section}`, '')
    }
    k++
    const of = wordsOf(e.original).length
    out.push(`${k}. \`${e.hint}\``)
    out.push(`   - old: ${block(e.original, '     ')}`)
    out.push(`   - new: ${block(e.edited, '     ')}`)
    if (e.candidates.length) {
      out.push(`   - in: ${e.candidates.map((c) => `\`${formatCandidate(c, of)}\``).join(', ')}`)
    } else out.push('   - in: (not found in site/src: built from parts, or data)')
  }
  return out.join('\n') + '\n'
}

/** Whether a saved request's body is a list of edits (the endpoint takes nothing else). */
export function isEditList(x: unknown): x is TextEdit[] {
  return (
    Array.isArray(x) &&
    x.every(
      (e) =>
        e &&
        typeof e === 'object' &&
        typeof e.id === 'string' &&
        typeof e.page === 'string' &&
        typeof e.section === 'string' &&
        typeof e.original === 'string' &&
        typeof e.edited === 'string' &&
        typeof e.path === 'string' &&
        typeof e.hint === 'string' &&
        typeof e.n === 'number' &&
        typeof e.y === 'number',
    )
  )
}

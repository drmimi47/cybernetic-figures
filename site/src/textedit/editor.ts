import { ORDER, rulerSegments } from '../pages/order'
import { PLAYED, playedIndex, storySpan } from '../story/script'
import { withCommand } from '../zoom'
import { distribute, joinTokens, planApply, type TextEdit, type Tokens } from './format'

/** The inline text editor, on the dev server only (README, Editing text on localhost; main.tsx loads it behind
 *  `import.meta.env.DEV`, so the build has none of it). A small bar at the bottom right: "Edit text" (or Alt+E) turns
 *  edit mode on; then a click on any text makes that element editable in place (Enter keeps, Esc undoes, a click
 *  elsewhere keeps), and links and buttons under it do nothing. Edits are kept in this browser (localStorage) and put
 *  back after a reload and whenever the page redraws the element, only where it still reads as it did; Save sends them
 *  to the dev server (vite-text-edits.ts), which writes site/.text-edits/edits.md for Claude; Reset clears them.
 *
 *  Plain DOM, outside React: it changes only the values of the text nodes React made (format.ts `distribute`), never
 *  the elements, so React's own updates go on as before. With edit mode off it listens to nothing but its shortcut, and
 *  watches the page for redraws only while it holds edits. */

const STORE = 'figurant.text-edits'
/** Edits made up to this moment (ms, a saved edit's `at`) are in the source: Claude applied them, so the browser drops
 *  them on its next load and the page shows the source as the build will. Moved forward each time saved edits are
 *  applied (2026-12-09: the save of 21:10 UTC, 37 edits, applied or set aside). */
export const APPLIED_THROUGH = 1796850586581
const STATUS = 'figurant.text-edits.status'
const ENDPOINT = '/__text-edits'
const SEGMENTS = rulerSegments(ORDER, PLAYED)

/** elements whose text may sit inside an editable one (anything else with text in it is structure, not a line) */
const PHRASING = new Set(
  'A ABBR B BDI BDO BR CITE CODE DATA DEL DFN EM I INS KBD MARK Q S SAMP SMALL SPAN STRONG SUB SUP TIME U VAR WBR'.split(' '),
)
const NEVER = new Set('SCRIPT STYLE NOSCRIPT TEXTAREA INPUT SELECT OPTION CANVAS VIDEO IFRAME HTML BODY HEAD'.split(' '))

/* ---- storage -------------------------------------------------------------------------------------------------- */

function load(): TextEdit[] {
  try {
    const raw = window.localStorage.getItem(STORE)
    const list: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? (list as TextEdit[]) : []
  } catch {
    return []
  }
}

function store(list: TextEdit[]) {
  try {
    window.localStorage.setItem(STORE, JSON.stringify(list))
  } catch {
    // a private window or a full store: kept for this page only
  }
}

function readStatus(): string {
  try {
    return window.localStorage.getItem(STATUS) ?? ''
  } catch {
    return ''
  }
}

function writeStatus(s: string) {
  try {
    if (s) window.localStorage.setItem(STATUS, s)
    else window.localStorage.removeItem(STATUS)
  } catch {
    // as above
  }
}

/* ---- reading the page ----------------------------------------------------------------------------------------- */

/** the route an edit belongs to */
const pageOf = () => (location.pathname.startsWith('/lab') ? '/lab' : '/')

/** an element's text as tokens: its text nodes' values, null at a <br> */
function tokensOf(el: Element): { tokens: Tokens; nodes: (Text | null)[] } {
  const tokens: Tokens = []
  const nodes: (Text | null)[] = []
  const walk = (n: Node) => {
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === Node.TEXT_NODE) {
        tokens.push((c as Text).data)
        nodes.push(c as Text)
      } else if (c.nodeType === Node.ELEMENT_NODE) {
        if ((c as Element).tagName === 'BR') {
          tokens.push(null)
          nodes.push(null)
        } else walk(c)
      }
    }
  }
  walk(el)
  return { tokens, nodes }
}

const textOf = (el: Element) => joinTokens(tokensOf(el).tokens)

const isOurs = (el: Element) => !!el.closest('[data-te-ui], .ruler')
const hasOwnText = (el: Element) => Array.from(el.childNodes).some((c) => c.nodeType === Node.TEXT_NODE && /\S/.test((c as Text).data))
const isSvgText = (el: Element) => el instanceof SVGElement && (el.tagName === 'text' || el.tagName === 'tspan')

/** A line of text: an element with text of its own, whose other text sits only in inline elements (an icon beside it
 *  is fine), not ours, not a form field. */
function isLeaf(el: Element): boolean {
  if (NEVER.has(el.tagName) || isOurs(el) || !hasOwnText(el)) return false
  if (isSvgText(el)) return true
  if (el instanceof SVGElement) return false
  for (const d of Array.from(el.querySelectorAll('*'))) {
    if (!PHRASING.has(d.tagName) && /\S/.test(d.textContent ?? '')) return false
  }
  return true
}

/** the line under a point: the element there or one above it; failing that (captions that let clicks through, as the
 *  story's do), the visible text drawn there */
function leafAt(target: EventTarget | null, x: number, y: number, deep: boolean): Element | null {
  let el = target instanceof Element ? target : null
  for (let i = 0; el && i < 6; i++, el = el.parentElement) {
    if (isOurs(el)) return null
    if (isLeaf(el)) return el
  }
  return deep ? textDrawnAt(x, y) : null
}

function textDrawnAt(x: number, y: number): Element | null {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let found: Element | null = null
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!/\S/.test((n as Text).data)) continue
    const parent = n.parentElement
    if (!parent || NEVER.has(parent.tagName)) continue
    range.selectNodeContents(n)
    const r = range.getBoundingClientRect()
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue
    if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
    // the last drawn there, as the top one
    let el: Element | null = parent
    while (el && !isLeaf(el)) el = el.parentElement
    if (el) found = el
  }
  return found
}

/** a selector for an element, from the nearest ancestor with an id (or the body) */
function pathOf(el: Element): string {
  const parts: string[] = []
  let e: Element | null = el
  while (e && e !== document.body) {
    if (e.id && document.querySelectorAll(`#${CSS.escape(e.id)}`).length === 1) {
      parts.unshift(`#${CSS.escape(e.id)}`)
      return parts.join(' > ')
    }
    const parent: Element | null = e.parentElement
    if (!parent) break
    parts.unshift(`${e.tagName.toLowerCase()}:nth-child(${Array.from(parent.children).indexOf(e) + 1})`)
    e = parent
  }
  parts.unshift('body')
  return parts.join(' > ')
}

/** "h2.h1.question__title" */
function hintOf(el: Element): string {
  const cls = Array.from(el.classList)
    .slice(0, 3)
    .map((c) => `.${c}`)
    .join('')
  return `${el.tagName.toLowerCase()}${cls}`
}

/** The section an element is in, as the ruler numbers and names it: the section round it (its data-label); in the
 *  story, the chapter at the middle of the screen; outside any (an open card's view, portalled to the body), the
 *  section at the middle of the screen, where the ruler reads. On the manifesto, its heading. */
function sectionOf(el: Element): { section: string; n: number } {
  if (el.closest('.nav')) return { section: 'Nav', n: -100 }
  const mid = window.scrollY + window.innerHeight / 2
  if (pageOf() !== '/') {
    const top = el.getBoundingClientRect().top + window.scrollY
    const heads = Array.from(document.querySelectorAll('main h2'))
    let n = 0
    let name = 'Top'
    heads.forEach((h, i) => {
      if (h.getBoundingClientRect().top + window.scrollY <= top + 1) {
        n = i + 1
        name = (h.textContent ?? '').trim()
      }
    })
    if (el.closest('footer')) return { section: 'Footer', n: 1000 }
    return { section: `Lab · ${name}`, n }
  }
  const story = document.querySelector<HTMLElement>('.story')
  const storyRect = story?.getBoundingClientRect()
  const chapterAt = () => {
    if (!storyRect) return null
    // the chapters share the story's height by their lengths (Place's longer: script.ts `chapterSpan`)
    const h = storyRect.height / storySpan()
    const i = playedIndex((mid - (storyRect.top + window.scrollY)) / h)
    const seg = SEGMENTS.find((s) => 'chapter' in s && s.chapter === i)
    return seg ? { section: `${seg.n} ${seg.label} · story`, n: seg.n } : null
  }
  if (story && story.contains(el)) {
    const c = chapterAt()
    if (c) return c
  }
  const own = el.closest('[data-label][id]') ?? el.closest('footer[id], #footer')
  const seg = own && SEGMENTS.find((s) => 'id' in s && s.id === own.id)
  if (seg) return { section: `${seg.n} ${seg.label}`, n: seg.n }
  // outside every section: the one at the middle of the screen
  let best: { section: string; n: number } | null = null
  for (const s of SEGMENTS) {
    if ('chapter' in s) {
      if (storyRect && mid >= storyRect.top + window.scrollY && mid < storyRect.bottom + window.scrollY) return chapterAt() ?? best ?? { section: '?', n: 0 }
      continue
    }
    const r = document.getElementById(s.id)?.getBoundingClientRect()
    if (r && r.top + window.scrollY <= mid) best = { section: `${s.n} ${s.label}`, n: s.n }
  }
  return best ?? { section: '?', n: 0 }
}

/* ---- the editor ----------------------------------------------------------------------------------------------- */

let edits: TextEdit[] = []
/** each element showing an edit, to the edit */
const shown = new WeakMap<Element, string>()
let on = false

/** Put `to` into an element that reads `from`, changing only its text nodes' values. */
function setText(el: Element, from: string, to: string): boolean {
  const { tokens, nodes } = tokensOf(el)
  const next = distribute(tokens, from, to)
  if (!next) return false
  next.forEach((v, i) => {
    const n = nodes[i]
    if (n && v !== null && n.data !== v) n.data = v
  })
  return true
}

function markEdited(el: Element, id: string | null) {
  if (id) {
    shown.set(el, id)
    if (!el.hasAttribute('data-te-edited')) el.setAttribute('data-te-edited', '')
  } else {
    shown.delete(el)
    el.removeAttribute('data-te-edited')
  }
}

/** the element an edit was made on, if it is on the page and reads its original or its edit */
function find(e: TextEdit): Element | null {
  const fits = (el: Element | null) => !!el && !isOurs(el) && planApply(textOf(el), e) !== 'skip'
  let el: Element | null = null
  try {
    el = document.querySelector(e.path)
  } catch {
    el = null
  }
  if (fits(el)) return el
  // moved (a portal, a list redrawn): the one element of its kind reading it, if only one does
  let all: Element[] = []
  try {
    all = Array.from(document.querySelectorAll(e.hint)).filter(fits)
  } catch {
    all = []
  }
  return all.length === 1 ? all[0] : null
}

let editing: Element | null = null

/** put every edit for this page back where its element reads its original */
function reapply() {
  const page = pageOf()
  for (const e of edits) {
    if (e.page !== page) continue
    const el = find(e)
    if (!el || el === editing) continue
    const cur = textOf(el)
    if (planApply(cur, e) === 'apply') setText(el, e.original, e.edited)
    if (shown.get(el) !== e.id) markEdited(el, e.id)
  }
}

let pending = 0
let watcher: MutationObserver | null = null
/** watch the page for redraws while there are edits to keep (not otherwise) */
function watch() {
  const need = edits.length > 0
  if (need && !watcher) {
    watcher = new MutationObserver((records) => {
      if (pending) return
      // the ruler's readout and the bar change on their own: not a redraw of the page
      const ours = (n: Node) => {
        const el = n.nodeType === Node.ELEMENT_NODE ? (n as Element) : n.parentElement
        return !!el && isOurs(el)
      }
      if (records.every((r) => ours(r.target))) return
      pending = window.setTimeout(() => {
        pending = 0
        reapply()
      }, 120)
    })
    watcher.observe(document.body, { childList: true, subtree: true, characterData: true })
  } else if (!need && watcher) {
    watcher.disconnect()
    watcher = null
  }
}

function commitList() {
  store(edits)
  watch()
  render()
}

/* ---- editing one element -------------------------------------------------------------------------------------- */

interface Session {
  el: HTMLElement
  /** what it read as editing began (its edit, if it had one) */
  before: string
  /** each element's children and each text node's value as editing began, to put back exactly */
  kids: Map<Node, Node[]>
  values: Map<Text, string>
  style: { pe: string; us: string; wus: string }
}
let session: Session | null = null

function snapshot(el: Element): Pick<Session, 'kids' | 'values'> {
  const kids = new Map<Node, Node[]>()
  const values = new Map<Text, string>()
  const walk = (n: Node) => {
    kids.set(n, Array.from(n.childNodes))
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === Node.TEXT_NODE) values.set(c as Text, (c as Text).data)
      else if (c.nodeType === Node.ELEMENT_NODE) walk(c)
    }
  }
  walk(el)
  return { kids, values }
}

/** the element's nodes back as they were, whatever the browser did to them while it was edited */
function restore(s: Session) {
  for (const [parent, kids] of s.kids) {
    const now = Array.from(parent.childNodes)
    if (now.length !== kids.length || now.some((n, i) => n !== kids[i])) (parent as Element).replaceChildren(...kids)
  }
  for (const [t, v] of s.values) if (t.data !== v) t.data = v
}

function begin(el: HTMLElement) {
  if (session?.el === el) return
  if (session) end(true)
  const { kids, values } = snapshot(el)
  session = {
    el,
    before: textOf(el),
    kids,
    values,
    style: {
      pe: el.style.pointerEvents,
      us: el.style.userSelect,
      wus: el.style.getPropertyValue('-webkit-user-select'),
    },
  }
  editing = el
  el.contentEditable = 'plaintext-only'
  if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true'
  el.spellcheck = false
  el.setAttribute('data-te-editing', '')
  el.style.pointerEvents = 'auto'
  el.style.userSelect = 'text'
  el.style.setProperty('-webkit-user-select', 'text')
  el.addEventListener('blur', onBlur)
  hover(null)
}

function onBlur() {
  end(true)
}

/** end editing: keep what was typed (`keep`) or put it back */
function end(keep: boolean) {
  const s = session
  if (!s) return
  session = null
  const { el } = s
  el.removeEventListener('blur', onBlur)
  let typed = textOf(el)
  restore(s)
  el.removeAttribute('contenteditable')
  el.removeAttribute('spellcheck')
  el.removeAttribute('data-te-editing')
  el.style.pointerEvents = s.style.pe
  el.style.userSelect = s.style.us
  el.style.setProperty('-webkit-user-select', s.style.wus)
  if (!el.getAttribute('style')) el.removeAttribute('style')
  editing = null
  if (!keep) return
  // what an editable element adds by itself: a trailing <br>, no-break spaces at the ends
  if (typed.endsWith('\n') && !s.before.endsWith('\n')) typed = typed.slice(0, -1)
  if (!s.before.includes(' ')) typed = typed.replace(/ /g, ' ')
  if (typed === s.before) return
  if (!setText(el, s.before, typed)) return
  record(el, s.before, typed)
}

/** keep an element's edit: a new one, a change to the one it shows, or none if it is back to its original */
function record(el: Element, before: string, now: string) {
  const id = shown.get(el)
  const old = id ? edits.find((e) => e.id === id) : undefined
  if (old) {
    if (now === old.original) {
      edits = edits.filter((e) => e !== old)
      markEdited(el, null)
    } else {
      old.edited = now
      old.at = Date.now()
    }
  } else {
    const { section, n } = sectionOf(el)
    const e: TextEdit = {
      id: `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      page: pageOf(),
      section,
      n,
      y: Math.round(el.getBoundingClientRect().top + window.scrollY),
      original: before,
      edited: now,
      path: pathOf(el),
      hint: hintOf(el),
      at: Date.now(),
    }
    edits.push(e)
    markEdited(el, e.id)
  }
  commitList()
}

/** SVG text cannot be edited in place: a field over it takes the words, and Enter puts them in its text nodes */
function editSvg(el: Element) {
  if (session) end(true)
  hover(null)
  const before = textOf(el)
  const r = el.getBoundingClientRect()
  const input = document.createElement('input')
  input.dataset.teUi = ''
  input.className = 'te-svg-field'
  input.value = before
  input.style.left = `${Math.max(4, r.left - 4)}px`
  input.style.top = `${Math.max(4, r.top - 4)}px`
  input.style.width = `${Math.max(120, r.width + 40)}px`
  document.body.appendChild(input)
  input.focus()
  input.select()
  let done = false
  const finish = (keep: boolean) => {
    if (done) return
    done = true
    input.remove()
    const now = input.value
    if (!keep || now === before) return
    if (setText(el, before, now)) record(el, before, now)
  }
  input.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.key === 'Enter') finish(true)
    if (e.key === 'Escape') {
      e.preventDefault()
      finish(false)
    }
  })
  input.addEventListener('blur', () => finish(true))
}

/* ---- the bar -------------------------------------------------------------------------------------------------- */

let bar: HTMLDivElement
let outline: HTMLDivElement
let confirming = false
let status = readStatus()

const CSS_TEXT = `
.te-bar{position:fixed;right:62px;bottom:16px;z-index:2147483000;display:flex;align-items:center;gap:6px;
  padding:6px;border-radius:999px;border:1px solid var(--line);background:color-mix(in srgb,var(--card) 92%,transparent);
  box-shadow:0 10px 30px rgba(20,20,22,.12);backdrop-filter:blur(14px) saturate(1.3);-webkit-backdrop-filter:blur(14px) saturate(1.3);
  font-family:var(--mono);font-size:var(--label-sm);letter-spacing:var(--track-label);text-transform:uppercase;color:var(--ink);
  font-weight:500;line-height:1}
.te-bar[hidden]{display:none}
.te-bar button{all:unset;box-sizing:border-box;height:28px;padding:0 12px;border-radius:999px;cursor:pointer;
  display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line-2);color:var(--ink);background:transparent;white-space:nowrap}
.te-bar button:hover{background:var(--paper-2)}
.te-bar button:focus-visible{outline:2px solid var(--action);outline-offset:2px}
.te-bar button[disabled]{opacity:.4;cursor:default;background:transparent}
.te-bar .te-toggle[aria-pressed="true"]{background:var(--action);border-color:var(--action);color:var(--action-ink)}
.te-bar .te-toggle[aria-pressed="true"]:hover{background:var(--action-deep)}
.te-bar .te-save{background:var(--ink);border-color:var(--ink);color:var(--paper)}
.te-bar .te-save:hover{background:#000}
.te-bar .te-dot{width:7px;height:7px;border-radius:50%;background:currentColor;opacity:.55}
.te-bar .te-count,.te-bar .te-status{padding:0 6px;color:var(--ink-2);white-space:nowrap}
.te-bar .te-count b{color:var(--ink);font-weight:600}
.te-bar .te-status:empty{display:none}
.te-bar .te-status.is-error{color:var(--signal-deep)}
.te-bar .te-confirm{display:inline-flex;align-items:center;gap:6px;padding-left:6px;color:var(--ink)}
.te-bar .te-yes{background:var(--signal);border-color:var(--signal);color:var(--ink)}
.te-bar .te-yes:hover{background:var(--signal-light)}
.te-outline{position:fixed;z-index:2147482999;pointer-events:none;border:1px dashed var(--action);border-radius:3px;display:none}
.te-outline span{position:absolute;left:-1px;bottom:100%;margin-bottom:3px;padding:2px 5px;border-radius:4px;background:var(--action);
  color:var(--action-ink);font:500 10px/1.2 var(--mono);letter-spacing:.04em;white-space:nowrap}
html.te-on [data-te-edited]{background-color:color-mix(in srgb,var(--marigold) 28%,transparent)}
[data-te-editing]{outline:2px solid var(--action)!important;outline-offset:3px;border-radius:2px;cursor:text!important;
  background-color:color-mix(in srgb,var(--cobalt-tint) 70%,transparent)!important;color:var(--ink)!important;
  -webkit-text-fill-color:currentColor!important}
.te-svg-field{position:fixed;z-index:2147483001;height:30px;padding:0 8px;border:2px solid var(--action);border-radius:6px;
  background:var(--card);color:var(--ink);font:14px/1 var(--sans);box-shadow:0 8px 24px rgba(20,20,22,.18)}
`

function build() {
  const style = document.createElement('style')
  style.dataset.teUi = ''
  style.textContent = CSS_TEXT
  document.head.appendChild(style)
  bar = document.createElement('div')
  bar.className = 'te-bar'
  bar.dataset.teUi = ''
  bar.setAttribute('role', 'toolbar')
  bar.setAttribute('aria-label', 'Text editor (dev only)')
  document.body.appendChild(bar)
  outline = document.createElement('div')
  outline.className = 'te-outline'
  outline.dataset.teUi = ''
  outline.appendChild(document.createElement('span'))
  document.body.appendChild(outline)
  // an open card's view makes the rest of the body inert: the bar stays usable
  new MutationObserver(() => {
    if (bar.hasAttribute('inert')) bar.removeAttribute('inert')
  }).observe(bar, { attributes: true, attributeFilter: ['inert'] })
  render()
}

function render() {
  const n = edits.length
  // out of sight unless edit mode is on or edits are held, so the page looks as the build does (2026-12-09)
  bar.hidden = !on && n === 0 && !confirming
  const hereN = edits.filter((e) => e.page === pageOf()).length
  const count = `<span class="te-count" title="${hereN} on this page"><b>${n}</b> changed</span>`
  const actions = confirming
    ? `<span class="te-confirm">Clear ${n} edit${n === 1 ? '' : 's'}?</span><button type="button" class="te-yes" data-te-action="reset-yes">Clear</button><button type="button" data-te-action="reset-no">Keep</button>`
    : `<button type="button" class="te-save" data-te-action="save" title="Write site/.text-edits/edits.md for Claude">Save</button><button type="button" data-te-action="reset" ${n ? '' : 'disabled'} title="Clear every edit and reload">Reset</button>`
  bar.innerHTML =
    `<button type="button" class="te-toggle" data-te-action="toggle" aria-pressed="${on}" title="Alt+E"><span class="te-dot"></span>Edit text</button>` +
    count +
    actions +
    `<span class="te-status${status.startsWith('!') ? ' is-error' : ''}" aria-live="polite"></span>`
  const st = bar.querySelector('.te-status')
  if (st) st.textContent = status.replace(/^!/, '')
}

let noteTimer = 0
/** a passing message in place of the last save's, for a few seconds (an error until the next) */
function note(s: string, ms = 4000) {
  window.clearTimeout(noteTimer)
  status = s || readStatus()
  render()
  if (s && !s.startsWith('!')) noteTimer = window.setTimeout(() => note(''), ms)
}

function say(s: string, keep = false) {
  if (keep) writeStatus(s)
  note(keep ? '' : s, 60000)
}

async function save() {
  if (session) end(true)
  say('Saving…')
  try {
    const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(edits) })
    const data = (await res.json()) as { ok: boolean; count?: number; error?: string }
    if (!data.ok) throw new Error(data.error ?? res.statusText)
    const t = new Date()
    const hm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
    say(`Saved ${data.count} edit${data.count === 1 ? '' : 's'} · ${hm}`, true)
  } catch (err) {
    say(`!Save failed: ${err instanceof Error ? err.message : String(err)}`)
  }
}

function act(action: string) {
  if (action === 'toggle') setOn(!on)
  else if (action === 'save') void save()
  else if (action === 'reset') {
    confirming = true
    render()
  } else if (action === 'reset-no') {
    confirming = false
    render()
  } else if (action === 'reset-yes') {
    edits = []
    store(edits)
    writeStatus('')
    location.reload()
  }
}

/* ---- edit mode ------------------------------------------------------------------------------------------------ */

let hovered: Element | null = null
let lastDeep = 0

function hover(el: Element | null) {
  hovered = el
  if (!el || el === editing) {
    outline.style.display = 'none'
    return
  }
  const r = el.getBoundingClientRect()
  outline.style.display = 'block'
  outline.style.left = `${r.left - 3}px`
  outline.style.top = `${r.top - 3}px`
  outline.style.width = `${r.width + 6}px`
  outline.style.height = `${r.height + 6}px`
  const label = outline.firstElementChild as HTMLElement
  label.textContent = `${sectionOf(el).section} · ${el.tagName.toLowerCase()}`
}

function onMove(e: MouseEvent) {
  if (session && session.el.contains(e.target as Node)) return hover(null)
  // the slow search through the page's text only every so often
  const now = performance.now()
  const deep = now - lastDeep > 120
  const el = leafAt(e.target, e.clientX, e.clientY, deep)
  if (deep) lastDeep = now
  if (el !== hovered && (el || deep)) hover(el)
}

const onScroll = () => hover(null)

/** the line the last press landed on, so the rest of that press (up, click) is held back too */
let pressed: Element | null = null

/** pointer and mouse presses on text: they start editing and go no further (a link or button under them does nothing) */
function onPress(e: PointerEvent | MouseEvent) {
  const t = e.target instanceof Element ? e.target : null
  if (t && isOurs(t)) {
    if (!t.closest('.te-svg-field')) e.stopPropagation()
    return
  }
  if (e.type === 'pointerdown') {
    pressed = session && t && session.el.contains(t) ? session.el : leafAt(t, e.clientX, e.clientY, true)
    if (pressed && pressed !== session?.el) {
      if (isSvgText(pressed)) {
        e.preventDefault()
        editSvg(pressed)
      } else startAt(pressed as HTMLElement, e.clientX, e.clientY)
    }
  }
  if (pressed || (session && t && session.el.contains(t))) e.stopPropagation()
}

function startAt(el: HTMLElement, x: number, y: number) {
  begin(el)
  // the press goes on to place the caret in it; if it lands elsewhere (captions under the scene), where it was pressed,
  // or the end
  window.setTimeout(() => {
    if (session?.el !== el) return
    if (document.activeElement !== el) el.focus({ preventScroll: true })
    const sel = window.getSelection()
    if (!sel || (sel.anchorNode && el.contains(sel.anchorNode))) return
    const range = document.caretRangeFromPoint?.(x, y)
    if (range && el.contains(range.startContainer)) {
      sel.removeAllRanges()
      sel.addRange(range)
    } else {
      sel.selectAllChildren(el)
      sel.collapseToEnd()
    }
  }, 0)
}

/** clicks on text in edit mode do nothing but edit; the bar's own buttons act here */
function onClick(e: MouseEvent) {
  const t = e.target instanceof Element ? e.target : null
  if (!t) return
  const button = t.closest('[data-te-action]')
  if (button && bar.contains(button)) {
    e.preventDefault()
    e.stopPropagation()
    act(button.getAttribute('data-te-action') ?? '')
    return
  }
  if (isOurs(t)) {
    e.stopPropagation()
    return
  }
  if (!on) return
  const held = pressed || (session && session.el.contains(t))
  pressed = null
  if (held) {
    e.preventDefault()
    e.stopPropagation()
  }
}

function onKey(e: KeyboardEvent) {
  // Ctrl/Cmd chords (the page zoom, select all, undo) are the browser's
  if (withCommand(e)) return
  if (e.altKey && e.code === 'KeyE') {
    e.preventDefault()
    e.stopPropagation()
    setOn(!on)
    return
  }
  if (!session || !(e.target instanceof Node) || !session.el.contains(e.target)) return
  // while typing, the page's own keys (Escape closing a card's view, the ruler's `) are not for it
  e.stopPropagation()
  if (e.key === 'Escape') {
    e.preventDefault()
    end(false)
  } else if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    session.el.blur()
  } else if (e.key === 'Enter' && e.shiftKey) {
    e.preventDefault()
    document.execCommand('insertLineBreak')
  }
}

const PRESS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'dblclick', 'auxclick'] as const

function setOn(v: boolean) {
  if (on === v) return
  on = v
  confirming = false
  document.documentElement.classList.toggle('te-on', on)
  for (const type of PRESS) {
    if (on) window.addEventListener(type, onPress as EventListener, true)
    else window.removeEventListener(type, onPress as EventListener, true)
  }
  if (on) {
    document.addEventListener('mousemove', onMove, true)
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })
  } else {
    document.removeEventListener('mousemove', onMove, true)
    window.removeEventListener('scroll', onScroll, true)
    if (session) end(true)
    hover(null)
  }
  note(on ? 'Click text · Enter keeps · Esc undoes' : '')
}

/** Start the editor: its bar, the edits kept in this browser put back, and its shortcut. */
export function start() {
  if (document.querySelector('.te-bar')) return
  // the edits already in the source go (APPLIED_THROUGH), and with them the last save's note
  const kept = load()
  edits = kept.filter((e) => e.at > APPLIED_THROUGH)
  if (edits.length !== kept.length) {
    store(edits)
    writeStatus('')
    status = ''
  }
  build()
  // the bar's buttons and the shortcut, always; everything else only in edit mode
  window.addEventListener('click', onClick, true)
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('popstate', () => window.setTimeout(reapply, 0))
  reapply()
  watch()
}

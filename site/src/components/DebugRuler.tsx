import { useEffect, useRef, useState } from 'react'
import { chapterSpan, chapterStarts, PLAYED, scriptIndex, storySpan } from '../story/script'
import { ORDER, rulerSegments } from '../pages/order'
import { withCommand } from '../zoom'
import './debug-ruler.css'

/** A ruler down the right edge, beside the scrollbar, for pinning down where a transition happens: each section's
 *  start in green with its number, a tick at every tenth of it lettered a (.1) to i (.9), and a marker with the
 *  exact position, read where the story reads it, at the middle of the screen.
 *
 *  The numbers and names come from the page's order (pages/order.ts, `rulerSegments`), and from nowhere else: move a
 *  section there and its number here follows. The story's chapters are numbered 0 on among those it plays
 *  (script.ts `STORY_CHAPTERS`), so "1.27" is 0.27 through its second; the readout adds the script's own position
 *  there ("P 9.27": the tracks' and SHOTS' keys). What comes before the story counts back from it (the mark just before
 *  it is -1); what comes after it goes on from the story's chapter count; the footer is last.
 *
 *  On the dev server (or with ?ruler in the address); hidden as the page loads, the ` key shows and hides it. Clicking a
 *  number or a letter scrolls there. */

const SEGMENTS = rulerSegments(ORDER, PLAYED)
const LETTERS = 'abcdefghi'
/** px kept clear at the rail's ends */
const PAD = 10
/** px a letter needs from the next to be read */
const ROOM = 15

interface Segment {
  n: number
  name: string
  /** document px */
  top: number
  height: number
  /** a story chapter's index in the script (its tracks' and shots' whole number) */
  script?: number
  /** its length in the script (1, Place's longer: script.ts `chapterSpan`) */
  span?: number
}

interface Mark {
  key: string
  /** px down the rail */
  y: number
  section: boolean
  label: string
  title: string
  /** document px the reading line goes to when clicked */
  at: number
}

function measure(): Segment[] {
  const sy = window.scrollY
  const segs: Segment[] = []
  const story = document.querySelector<HTMLElement>('.story')?.getBoundingClientRect()
  for (const s of SEGMENTS) {
    if ('chapter' in s) {
      // the story's chapters share its height by their lengths (all alike but Place, its close-up held: script.ts
      // `chapterSpan`)
      if (!story) continue
      const h = story.height / storySpan()
      const id = PLAYED[s.chapter].id
      const script = scriptIndex(id)
      const span = chapterSpan(id)
      segs.push({ n: s.n, name: s.label, top: story.top + sy + chapterStarts()[s.chapter] * h, height: span * h, script, span })
      continue
    }
    const r = document.getElementById(s.id)?.getBoundingClientRect()
    if (r) segs.push({ n: s.n, name: s.label, top: r.top + sy, height: r.height })
  }
  return segs.sort((a, b) => a.top - b.top)
}

/** The section and the share through it at a document px. */
function where(segs: Segment[], y: number): { seg: Segment; k: number } | null {
  let seg: Segment | null = null
  for (const s of segs) if (y >= s.top) seg = s
  if (!seg) seg = segs[0] ?? null
  if (!seg) return null
  return { seg, k: Math.max(0, Math.min(0.999, (y - seg.top) / seg.height)) }
}

/** "3.27": the section's number and the hundredths through it, to the nearest (never up to the next section) */
const fmt = (n: number, k: number) => `${n}.${String(Math.min(99, Math.round(k * 100))).padStart(2, '0')}`

/** Hidden as the page loads since 2026-12-08 (the author's ask: "not show by default and only turn on when pressing
 *  `"); shown at once when asked for in the address (?ruler). Not remembered. Loaded on the dev server only
 *  (pages/Home.tsx). */
function shown(): boolean {
  return new URLSearchParams(window.location.search).has('ruler')
}

export default function DebugRuler() {
  const [on, setOn] = useState(shown)
  const [marks, setMarks] = useState<Mark[]>([])
  const marker = useRef<HTMLDivElement>(null)
  const readout = useRef<HTMLSpanElement>(null)

  // the ` key hides and shows it
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '`' || withCommand(e) || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      setOn((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (!on) return
    let segs: Segment[] = []
    let raf = 0
    /** px the page scrolls, as last laid out */
    let range = 1
    const layout = () => {
      segs = measure()
      const vh = window.innerHeight
      range = Math.max(1, document.documentElement.scrollHeight - vh)
      const track = vh - 2 * PAD
      // a document px as the reading line (the screen's middle) reaches it, down the rail; null where it never does
      const railY = (docY: number) => {
        const s = docY - vh / 2
        return s < -1 || s > range + 1 ? null : PAD + (Math.max(0, Math.min(range, s)) / range) * track
      }
      const next: Mark[] = []
      for (const seg of segs) {
        // a section begun above the first reading (the opening) or below the last (the footer) is marked at that end
        const y0 = railY(Math.max(vh / 2, Math.min(range + vh / 2, seg.top)))
        if (y0 !== null) {
          next.push({ key: `s${seg.n}`, y: y0, section: true, label: String(seg.n), title: `${seg.n} ${seg.name}`, at: seg.top })
        }
        const step = (seg.height / 10 / range) * track
        // every letter where there is room for it, every other where there is not, none where even that is too tight
        const every = step >= ROOM ? 1 : step * 2 >= ROOM ? 2 : 0
        for (let i = 1; i <= 9; i++) {
          const at = seg.top + (i / 10) * seg.height
          const y = railY(at)
          if (y === null) continue
          const lettered = every > 0 && i % every === 0
          next.push({
            key: `s${seg.n}-${i}`,
            y,
            section: false,
            label: lettered ? LETTERS[i - 1] : '',
            title: `${fmt(seg.n, i / 10)} (${seg.n}${LETTERS[i - 1]}) ${seg.name}`,
            at,
          })
        }
      }
      setMarks(next)
      schedule()
    }
    // the marker and its readout, set on a frame after each scroll (and on a resize), not on every frame: reading the
    // page's height and scroll in every frame laid the page out there and then, scrolled or not (1.3 s of a 90 s run on
    // the dev server, 2026-12-08)
    const tick = () => {
      raf = 0
      if (!marker.current || !readout.current || !segs.length) return
      const vh = window.innerHeight
      const y = PAD + (Math.max(0, Math.min(range, window.scrollY)) / range) * (vh - 2 * PAD)
      marker.current.style.transform = `translateY(${y.toFixed(1)}px)`
      const w = where(segs, window.scrollY + vh / 2)
      if (!w) return
      const letter = w.k >= 0.1 ? LETTERS[Math.min(8, Math.floor(w.k * 10) - 1)] : ''
      const at = w.seg.script === undefined ? '' : `  P ${(w.seg.script + w.k * (w.seg.span ?? 1)).toFixed(2)}`
      const txt = `${fmt(w.seg.n, w.k)}  ${w.seg.n}${letter}  ${w.seg.name}${at}`
      if (readout.current.textContent !== txt) readout.current.textContent = txt
    }
    function schedule() {
      if (!raf) raf = requestAnimationFrame(tick)
    }
    layout()
    const ro = new ResizeObserver(layout)
    ro.observe(document.body)
    window.addEventListener('resize', layout)
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('resize', layout)
      window.removeEventListener('scroll', schedule)
    }
  }, [on])

  if (!on) return null
  const go = (at: number) => window.scrollTo({ top: at - window.innerHeight / 2, behavior: 'instant' })
  return (
    <div className="ruler" aria-hidden="true">
      <span className="ruler__line" title="Positions are read here, at the middle of the screen" />
      {marks.map((m) => (
        <button
          key={m.key}
          type="button"
          tabIndex={-1}
          className={`ruler__mark${m.section ? ' is-section' : ''}`}
          style={{ top: `${m.y.toFixed(1)}px` }}
          title={m.title}
          onClick={() => go(m.at)}
        >
          <span className="ruler__label">{m.label}</span>
        </button>
      ))}
      <div className="ruler__marker" ref={marker}>
        <span className="ruler__readout" ref={readout} />
      </div>
    </div>
  )
}

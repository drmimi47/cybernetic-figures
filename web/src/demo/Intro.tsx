import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { SUBTITLE, TITLE } from '../brand'
import { PlayIcon } from '../components/icons'
import workflow from './workflow.png'

/** The presentation's title block (ADR 0122). */
export const PRESENTER = 'Patrick Rodriguez'
export const OCCASION = 'Review 2'
export const PROGRAM = 'CDP GSAPP'
/** A page of text: a title and a few short paragraphs; `**words**` are set in bold. */
interface TextSheet {
  title: string
  text: string[]
}
/** A page that is one image, no title (ADR 0125): the sheet widens to show it large while it is up. `label`
 *  names it for assistive tech; `size` is the image's own, in px, so its box is right before it loads. */
interface ImageSheet {
  image: string
  alt: string
  label: string
  size: [number, number]
}
type Sheet = TextSheet | ImageSheet
const isText = (p: Sheet): p is TextSheet => 'text' in p

/** The pages after the title, on the same sheet with the workbench still blurred (ADR 0125). */
const PAGES: Sheet[] = [
  {
    title: 'Project Brief',
    text: [
      'This project proposes an **AI-assisted architectural workflow** for generating human entourage.',
      'It replaces generic static cutouts with “smart” 3D rigs that produce **context-aware human figures** based on spatial syntax.',
      'Populated figures provide parametric control and **spatial feedback**, offering designers both critical time-savings and insightful user metrics.',
    ],
  },
  {
    image: workflow,
    label: 'The workflow',
    alt: 'Workflow diagram. Three ways in: live closed-loop spatial adaptation from working plan and section drawings in Rhinoceros through a Grasshopper plugin; static open-loop spatial analysis of completed drawings from Revit through a website; and interactive human-in-the-loop feedback from a physical human in a room, through cameras, depth sensors and pose estimation. Data ingestion (CAD geometry listener, spatial conditioning, image recognition, LLM, agent swarm) feeds occupancy probability mapping, then kinematic adaptation (occupancy seed generation, skeletal rig generation) and human entourage as DWG, SVG or PNG, with user refinement, dynamic viewport feedback and spatial projection closing the loops.',
    size: [1886, 1064],
  },
  {
    title: 'The Problem and Research Question',
    text: [
      'There is no asset library large enough to contain all useful human figure poses that is readily accessible.',
      'Designers are left to populating drawings with cutouts fetched from the same online sources, leading to **generic drawings**.',
      'Populating drawings is either slow and manual work or fast but inaccurate and **context-agnostic** (like current image generation models).',
    ],
  },
  {
    title: 'Why This Is Important to Me',
    text: [
      'The current pipeline of populating drawings with human figures is often a rigid process that falls short of a designer’s intent for **spatial inhabitation**.',
      'Hand-drawn, vectorized, rendered, and 3D figures are all ultimately symbols representing humans contextualizing spatial affordances.',
      'My project’s underlying intention is to **withdraw the human figure as just a symbol** into something more.',
    ],
  },
  {
    title: 'Project Scope',
    text: [
      'What if entourage is able to “see” its environment, process it, and position itself accordingly through its own perception of space?',
      'This relationship is of the **second order of cybernetics**:',
      '`environment → human → figure ⇄ figure → environment → human → …`',
      'The following demo shows the current state of that workflow.',
    ],
  },
]
/** The first text page: the title page takes its height (its last line and the presenter's line level). */
const BRIEF = PAGES.find(isText)!
/** A page's paragraph with its `**words**` in bold (the odd pieces of a split on the markers); a paragraph wholly
 *  in backticks is a line set in mono (the loop on the scope page). */
const emphasised = (text: string) =>
  /^`[^`]+`$/.test(text) ? (
    <code className="intro-loop">{text.slice(1, -1)}</code>
  ) : (
    text.split('**').map((piece, i) => (i % 2 ? <strong key={i}>{piece}</strong> : piece))
  )
/** The pipeline the demo walks through, in the top bar's order. */
const PIPELINE = ['Parse', 'Syntax', 'Populate', 'Render', 'Umwelt']
const FADE = 650 // ms: the blur and the sheet fading out once the last page is left

/** One of the `PAGES`: the eyebrow, the title and its paragraphs. `sizer`: laid unseen (hidden from assistive
 *  tech, no id) only to give the sheet its tallest page's height. */
function TextPage({ page, at, sizer = false }: { page: TextSheet; at: number; sizer?: boolean }) {
  return (
    <div className={sizer ? 'intro-page intro-sizer' : 'intro-page'} aria-hidden={sizer || undefined}>
      <header className="intro-head">
        <span className="intro-mark" aria-hidden>
          <PlayIcon />
        </span>
        <span className="eyebrow">
          Before the demo · {at} of {PAGES.length}
        </span>
      </header>
      <h2 className="intro-page-title" id={sizer ? undefined : 'demo-intro-title'}>
        {page.title}
      </h2>
      {page.text.map((p, i) => (
        <p key={i} className="intro-text">
          {emphasised(p)}
        </p>
      ))}
    </div>
  )
}

/** An image page: the image alone, as wide as the widened sheet; its name read by assistive tech only. */
function ImagePage({ page }: { page: ImageSheet }) {
  return (
    <div className="intro-page intro-figure">
      <h2 className="visually-hidden" id="demo-intro-title">
        {page.label}
      </h2>
      <img src={page.image} alt={page.alt} width={page.size[0]} height={page.size[1]} decoding="async" />
    </div>
  )
}

/** The demo's opening (ADR 0122, 0125): the workbench blurred behind a sheet. First the title page (the
 *  project's title and subtitle, its five steps drawn as the top bar draws them, and a drawing's title block
 *  naming who presents, where and for which program), then the `PAGES` on the same sheet. Begin / Next (or
 *  Enter, Space, →) turns the page, Back (or ←) turns it back; after the last page the blur fades out and the
 *  walkthrough starts. Esc leaves the demo. */
export function Intro({
  ready,
  onBegin,
  onClose,
}: {
  /** The demo's plan is loaded behind the sheet (ADR 0123). */
  ready: boolean
  onBegin: () => void
  onClose: () => void
}) {
  const [page, setPage] = useState(0) // 0: the title, then PAGES
  const [leaving, setLeaving] = useState(false)
  const next = useRef<HTMLButtonElement>(null)
  // the latest handlers, for the key listener added once and the fade's end
  const latest = useRef({ onBegin, onClose })
  useEffect(() => {
    latest.current = { onBegin, onClose }
  })
  const left = useRef(false)
  const at = useRef(0)
  const turn = useCallback((by: 1 | -1) => {
    if (left.current) return
    const to = at.current + by
    if (to < 0) return
    if (to > PAGES.length) {
      left.current = true
      setLeaving(true)
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
      setTimeout(() => latest.current.onBegin(), reduced ? 0 : FADE)
      return
    }
    at.current = to
    setPage(to)
  }, [])
  useEffect(() => {
    next.current?.focus({ preventScroll: true })
  }, [page])
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape') latest.current.onClose()
      else if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight' || e.key === 'PageDown') turn(1)
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') turn(-1)
      else return
      e.preventDefault()
      e.stopImmediatePropagation() // the walkthrough's own keys wait until it has begun
    }
    window.addEventListener('keydown', down, true)
    return () => window.removeEventListener('keydown', down, true)
  }, [turn])

  // the image pages fetched while the title is read, so the widened sheet never waits on them
  useEffect(() => {
    for (const p of PAGES) if (!isText(p)) new Image().src = p.image
  }, [])

  const shown = page > 0 ? PAGES[page - 1] : null
  const wide = shown !== null && !isText(shown)
  return createPortal(
    <div
      className={`demo-intro${leaving ? ' leaving' : ''}`}
      style={{ '--fade': `${FADE}ms` } as CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-intro-title"
    >
      {/* `wide` on an image page: the sheet grows out to show the image large, and back as the page is left */}
      <section className={`intro-sheet${wide ? ' wide' : ''}`}>
        {/* the sheet is as tall as its tallest text page on every page, the title too: one box, its content
            changing (ADR 0125). Each text page is laid, unseen, in the same cell as the page shown */}
        <div className="intro-body">
          {PAGES.map((p, i) => (isText(p) ? <TextPage key={i} page={p} at={i + 1} sizer /> : null))}
          {shown && isText(shown) ? (
            <TextPage key={page} page={shown} at={page} />
          ) : shown ? (
            <ImagePage key={page} page={shown} />
          ) : (
            /* the title page as tall as the first text page (laid unseen beside it), so the presenter's line at
               its foot sits where that page's last line does */
            <div className="intro-title-cell" key={0}>
              <TextPage page={BRIEF} at={1} sizer />
              <div className="intro-page intro-title-page">
                <header className="intro-head">
                  <span className="intro-mark" aria-hidden>
                    <PlayIcon />
                  </span>
                  <span className="eyebrow">Live demo</span>
                </header>
                <h1 className="intro-title" id="demo-intro-title">
                  {TITLE}
                </h1>
                <p className="intro-sub">{SUBTITLE}</p>
                <ol className="intro-steps" aria-label="The pipeline">
                  {PIPELINE.map((s, i) => (
                    <li key={s} style={{ '--i': i } as CSSProperties}>
                      {i > 0 && <span className="intro-link" aria-hidden />}
                      <span className="intro-step">
                        <span className="intro-dot mono">{i + 1}</span>
                        <span className="intro-label">{s}</span>
                      </span>
                    </li>
                  ))}
                </ol>
                {/* who presents, where and for which program: one line */}
                <p className="intro-block">{[PRESENTER, OCCASION, PROGRAM].join(' · ')}</p>
              </div>
            </div>
          )}
        </div>
        <footer className="intro-foot">
          {page > 0 ? (
            <button className="intro-back" onClick={() => turn(-1)}>
              Back
            </button>
          ) : (
            <>
              {/* leaves the demo, as the Esc key does; drawn as Back is on the pages after */}
              <button className="intro-back" onClick={onClose} title="Leave the demo (Esc)">
                Esc
              </button>
              {/* the plan loading behind the sheet (ADR 0123), told to assistive tech only */}
              <span className="visually-hidden" aria-live="polite">
                {ready ? 'Plan ready' : 'Loading the plan…'}
              </span>
            </>
          )}
          <button ref={next} className="primary intro-begin" onClick={() => turn(1)}>
            {page === 0 ? 'Begin' : 'Next'}
            <span aria-hidden>→</span>
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  )
}

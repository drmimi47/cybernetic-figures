import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PROMISE } from '../brand'
import Mark from '../components/Mark'
import { useReducedMotion } from '../components/useReducedMotion'
import { anchorOf } from '../pages/order'
import { openingAllows } from '../story/progress'
import { BODIES } from '../three/body'
import { AtlasPainter, NearPainter } from '../library/paint'
import { loadLibrary, pathOf, shiftOf, type LibraryData } from '../library/data'
import { FILM_COPY, hushBoxes, layoutAt } from '../library/copy'
import CornerDiagram from '../library/CornerDiagram'
import FlipLine, { type FlipLineHandle } from '../library/FlipLine'
import FilmIntro from '../library/FilmIntro'
import LoopDiagram from '../library/LoopDiagram'
import {
  FILM_CUES,
  LOGO_T,
  REEL_LAYERS,
  REEL_LENGTH,
  STILL_S,
  clock,
  fillAt,
  layerFrom,
  layersAt,
  logoAt,
  partAt,
  seekKey,
  stillAt,
  timeAtX,
  wrap,
  type ReelDraw,
  type ReelHandle,
  type ReelLayerId,
} from '../library/reel'
import { LibraryStage, NEAR_FIGURE, sheetAt, type Focus, type Layout, type Rect } from '../library/scene'
import { FLIP_AT, LIB_CUES, LIB_T, SCENES, libraryAt, type LibState, type SceneId } from '../library/timeline'
import { paintWords } from '../library/titles'
import { LIBRARY_WARM_MARGIN, PREPARE_AFTER_MS, stepBudget } from '../library/warm'
import Words from '../library/Words'
import { breath, queued } from '../three/build'
import { loopWhileVisible, mountCanvas } from '../three/studio'
import { watchSize, withCommand } from '../zoom'
import Lineup, { type MarkBox } from './Lineup'
import { ORDER, spokenOf } from './lineupCycle'
import './library.css'

/** share of the frame on the screen at which the film plays by itself, and below which it pauses */
const IN_VIEW = 0.4

/** The film's words over the picture, but the library's own two (its layer draws them) and the hero's line (FlipLine):
 *  each on the film's clock, in its place. Slots: one place on the frame each; a slot's lines stand one under another.
 *  `title` the main line (top left, Gambetta), `second` its answer under it, `caption` a line under the picture
 *  (centred, italic, as a caption is set), `quote` the main line alone in the middle of the frame, a step larger. */
type Role = 'title' | 'second' | 'caption' | 'quote'
const SLOTS: { at: 'top' | 'figure' | 'quote'; lines: { key: keyof typeof FILM_CUES; role: Role; text: string; em?: number }[] }[] = [
  { at: 'figure', lines: [{ key: 'magritteA', role: 'caption', text: FILM_COPY.magritte[0] }] },
  { at: 'figure', lines: [{ key: 'magritteB', role: 'caption', text: FILM_COPY.magritte[1] }] },
  {
    at: 'top',
    lines: [
      { key: 'see', role: 'title', text: FILM_COPY.see[0] },
      { key: 'eyes', role: 'second', text: FILM_COPY.see[1] },
    ],
  },
  { at: 'quote', lines: [{ key: 'quote', role: 'quote', text: FILM_COPY.quote }] },
  { at: 'top', lines: [{ key: 'corner', role: 'title', text: FILM_COPY.corner.line }] },
  { at: 'top', lines: [{ key: 'child', role: 'title', text: FILM_COPY.child }] },
  { at: 'top', lines: [{ key: 'everybody', role: 'title', text: `${FILM_COPY.everybody.em} ${FILM_COPY.everybody.rest}`, em: 2 }] },
]
const LINES = SLOTS.flatMap((s) => s.lines)

/** The library: one short film in a rounded frame, played by time as an embedded video plays (library/reel.ts): the
 *  author's storyboard of 2026-12-09, eleven shots from the mark walking in to the mark walking off, a pitch for people
 *  who do not know the project. It plays by itself, muted and looping, once it is well on the screen, and pauses as it
 *  leaves; a play and pause button, a thin progress bar to click or drag along (or step with the arrow keys) and the
 *  time, all on a pill that fades while it plays and comes back under the pointer. Asking for less motion, it is a few
 *  stills in turn (reel.ts STILLS), cut from one to the next. Its layers are built as they come near, and drawn only
 *  while the frame is on the screen and only while each shows: the library on the night (`Stacks`, below), the loop
 *  its quote (a plain card under the quote's words), the corner (LoopDiagram.tsx, CornerDiagram.tsx) and the bodies
 *  (Lineup.tsx), which end under the end card's mark; the first shot's mark (FilmIntro.tsx) over them all. The film before 2026-12-09 (the access plan's 46%, the clinic) is kept
 *  at git ref refs/saved/library-film-classic-20261209. */
export default function Library() {
  const frame = useRef<HTMLDivElement>(null)
  const layers = useRef<Partial<Record<ReelLayerId, HTMLDivElement | null>>>({})
  const titles = useRef<(HTMLParagraphElement | null)[]>([])
  const flip = useRef<FlipLineHandle>(null)
  const logo = useRef<HTMLDivElement>(null)
  const logoNight = useRef<HTMLDivElement>(null)
  const logoMark = useRef<HTMLDivElement>(null)
  const logoName = useRef<HTMLParagraphElement>(null)
  const logoLine = useRef<HTMLParagraphElement>(null)
  const fill = useRef<HTMLElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const timeEl = useRef<HTMLSpanElement>(null)
  const reduced = useReducedMotion()
  const [playing, setPlaying] = useState(false)
  /** the film's time (s), whether it plays, whether the reader paused it (it stays paused when it comes back on the
   *  screen), a drag along the progress bar under way, and (asking for less motion) s into the still sequence */
  const st = useRef({ t: 0, playing: false, held: false, inView: false, drag: -1, reduced, still: 0 })
  st.current.reduced = reduced
  const draws = useRef(new Map<string, ReelDraw>())
  const reel = useMemo<ReelHandle>(
    () => ({
      on(id, fn) {
        draws.current.set(id, fn)
        return () => {
          if (draws.current.get(id) === fn) draws.current.delete(id)
        }
      },
    }),
    [],
  )
  /** px: the end card's mark across, which the first shot's mark walks in at */
  const markSize = useCallback(() => logoMark.current?.offsetWidth || 96, [])
  /** px on the frame: the end card's mark (its box's left, top and size), which the bodies' camera comes in on, the
   *  middle body's head and shoulders under it (Lineup.tsx): by the layout's own offsets, so no move or zoom of the
   *  page counts */
  const markBox = useCallback<MarkBox>(() => {
    const m = logoMark.current
    const f = frame.current
    if (!m || !f || !m.offsetWidth) return null
    let [x, y] = [0, 0]
    for (let el: HTMLElement | null = m; el && el !== f; el = el.offsetParent as HTMLElement | null) {
      x += el.offsetLeft
      y += el.offsetTop
    }
    return { x, y, size: m.offsetWidth }
  }, [])

  const play = (on: boolean, byReader: boolean) => {
    const s = st.current
    s.playing = on
    if (byReader) s.held = !on
    setPlaying(on)
  }

  // plays by itself once well on the screen (unless the reader paused it); pauses as it leaves. Asking for less motion
  // it plays too: its stills, cut from one to the next, are not motion
  useEffect(() => {
    const el = frame.current!
    const io = new IntersectionObserver(
      ([e]) => {
        const s = st.current
        s.inView = e.isIntersecting && e.intersectionRatio >= IN_VIEW
        if (s.inView && !s.playing && !s.held) play(true, false)
        else if (!s.inView && s.playing) play(false, false)
      },
      { threshold: [0, IN_VIEW, 1] },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // the figure's foot, for the captions under it (the figure stands STAND_SHARE of NEAR_FIGURE of the frame's shorter
  // side tall in its middle: scene.ts sheetAt)
  useEffect(() => {
    const el = frame.current!
    return watchSize(el, () => {
      const m = Math.min(el.clientWidth, el.clientHeight)
      el.style.setProperty('--film-foot', `${(el.clientHeight / 2 + (m * NEAR_FIGURE * STAND_SHARE) / 2).toFixed(1)}px`)
    })
  }, [])

  // the film's one loop, only while the frame is on the screen: the clock, each layer, the words, the mark, the bar
  useEffect(() => {
    let second = -1
    const shown: Partial<Record<ReelLayerId, string>> = {}
    const was: Record<string, string> = {}
    /** styles (or custom properties, `--`) written only when they change */
    const put = (key: string, el: HTMLElement | null, css: Record<string, string>) => {
      if (!el) return
      for (const [k, v] of Object.entries(css)) {
        const id = `${key}.${k}`
        if (was[id] === v) continue
        was[id] = v
        if (k.startsWith('--')) el.style.setProperty(k, v)
        else el.style[k as 'opacity'] = v
      }
    }
    const stop = loopWhileVisible(frame.current!, (dt) => {
      const s = st.current
      const going = s.playing && s.drag < 0
      if (s.reduced) {
        // a still at a time, held STILL_S, cut to the next
        if (going) s.still += dt
        s.t = stillAt(s.still).t
      } else if (going) s.t = wrap(s.t + dt)
      const t = s.t
      const go = going && !s.reduced ? dt : 0
      const L = layersAt(t)
      for (const id of REEL_LAYERS) {
        const el = layers.current[id]
        if (!el) continue
        const { o, scale, wipe } = L[id]
        const key = `${o.toFixed(3)}|${scale.toFixed(4)}|${wipe.toFixed(4)}`
        if (shown[id] !== key) {
          shown[id] = key
          el.style.opacity = o.toFixed(3)
          el.style.visibility = o > 0 && wipe < 0.999 ? 'visible' : 'hidden'
          el.style.transform = scale !== 1 ? `scale(${scale.toFixed(4)})` : ''
          // a wipe uncovers the layer from the frame's left edge to its right, along one straight edge
          el.style.clipPath = wipe > 0 ? `inset(0 ${(wipe * 100).toFixed(3)}% 0 0)` : ''
        }
        if (o > 0 && wipe < 0.999) draws.current.get(id)?.(t - layerFrom(id), go, dt)
      }
      // the first shot's mark, over every layer, on the film's own clock
      draws.current.get('intro')?.(t, go, dt)
      // the words over the picture, and the hero's line
      LINES.forEach((ln, i) => paintWords(titles.current[i], t, FILM_CUES[ln.key]))
      flip.current?.paint(t)
      // the end card: the mark fading in over the middle body's head and shoulders, then the card fading out as the
      // night cross-fades in, the night the film's first shot walks in on
      const g = logoAt(t)
      const on = g.shown > 0.001
      put('logo', logo.current, { visibility: on ? 'visible' : 'hidden' })
      if (on) {
        put('night', logoNight.current, { opacity: g.night.toFixed(3) })
        put('mark', logoMark.current, { opacity: g.mark.toFixed(3) })
      }
      // the card's words painted every frame, on or off: a word left whole would show through the card hidden round it
      // (a word's own visibility wins over its parent's)
      paintWords(logoName.current, on ? t : -1, LOGO_T.name)
      paintWords(logoLine.current, on ? t : -1, LOGO_T.tagline)
      // the words in the night's ink while the night is under them
      const night = t < LIB_T.paper[0] + 0.6 || g.night > 0.5
      if (frame.current!.classList.contains('is-night') !== night) frame.current!.classList.toggle('is-night', night)
      fill.current?.style.setProperty('--p', fillAt(t).toFixed(4))
      const sec = Math.floor(t)
      if (sec !== second) {
        second = sec
        if (timeEl.current) timeEl.current.textContent = clock(t)
        const tr = track.current
        if (tr) {
          tr.setAttribute('aria-valuenow', String(sec))
          tr.setAttribute('aria-valuetext', `${clock(t)} of ${clock(REEL_LENGTH)}, ${partAt(t)}`)
        }
      }
    })
    return stop
  }, [])

  // asking for less motion: the still sequence starts at the still nearest where the film stood
  useEffect(() => {
    if (reduced) st.current.still = 0
  }, [reduced])

  /** the progress bar: a press or a drag puts the film at the moment under it (it plays on from there if it was) */
  const seekTo = (t: number) => {
    const s = st.current
    s.t = Math.min(REEL_LENGTH - 0.01, t)
    if (s.reduced) s.still = nearestStill(s.t) * STILL_S
  }

  // under the dev server only, a hook to seek the film from a script (the frame-by-frame checks of the film's screenshots)
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const w = window as { __film?: { seek(t: number): void; pause(): void } }
    w.__film = {
      seek: (t: number) => {
        play(false, true)
        seekTo(t)
      },
      pause: () => play(false, true),
    }
    return () => {
      delete w.__film
    }
  })

  const seekAt = (e: React.PointerEvent) => {
    const r = track.current!.getBoundingClientRect()
    seekTo(timeAtX(e.clientX - r.left, r.width))
  }
  const onDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.stopPropagation()
    st.current.drag = e.pointerId
    track.current!.setPointerCapture(e.pointerId)
    seekAt(e)
  }
  const onMove = (e: React.PointerEvent) => {
    if (st.current.drag === e.pointerId) seekAt(e)
  }
  const onUp = (e: React.PointerEvent) => {
    if (st.current.drag === e.pointerId) st.current.drag = -1
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (withCommand(e)) return // Ctrl/Cmd chords (the page zoom among them) are the browser's
    const to = seekKey(e.key, st.current.t)
    if (to === null) return
    e.preventDefault()
    seekTo(to)
  }
  // a click on the picture plays or pauses it, as on a video (not one on the controls)
  const onFrameClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.reel__controls')) return
    play(!st.current.playing, true)
  }

  const { posed, everybody, corner } = FILM_COPY
  let li = 0
  return (
    <section className="section reel" {...anchorOf('library')} aria-labelledby="library-title">
      <div className="wrap">
        <h2 className="visually-hidden" id="library-title">
          {FILM_COPY.name}: {PROMISE}
        </h2>
        {/* what the film shows, in order, for a screen reader (the picture itself is hidden from it) */}
        <ol className="visually-hidden">
          <li>{FILM_COPY.name}: its mark, a figure seen from above, walks in, turns to an eye and looks out.</li>
          <li>{FILM_COPY.magritte.join(' ')}</li>
          <li>{FILM_COPY.library.join(' ')}</li>
          <li>
            {posed.lead} {posed.your} {posed.words.join(', ')}
          </li>
          <li>{FILM_COPY.see.join(' ')}</li>
          <li>{FILM_COPY.quote}</li>
          <li>
            {corner.line} {corner.status}: {corner.says}
          </li>
          <li>{FILM_COPY.child}</li>
          <li>
            {everybody.em} {everybody.rest} {ORDER.map(spokenOf).join('; ')}.
          </li>
          <li>The bodies come together into one mannequin, and the camera rises over it to its head and shoulders.</li>
          <li>
            {FILM_COPY.name}: its mark over the mannequin seen from above. {FILM_COPY.slogan}
          </li>
        </ol>
        <div className={`reel__frame${playing ? ' is-playing' : ' is-paused'} is-night`} ref={frame} onClick={onFrameClick}>
          <div
            className="reel__layer reel__layer--library"
            aria-hidden="true"
            ref={(el) => {
              layers.current.library = el
            }}
          >
            <Stacks reel={reel} />
          </div>
          <div
            className="reel__layer reel__layer--loop"
            aria-hidden="true"
            ref={(el) => {
              layers.current.loop = el
            }}
          >
            <LoopDiagram reel={reel} />
          </div>
          <div
            className="reel__layer reel__layer--quote"
            aria-hidden="true"
            ref={(el) => {
              layers.current.quote = el
            }}
          />
          <div
            className="reel__layer reel__layer--corner"
            aria-hidden="true"
            ref={(el) => {
              layers.current.corner = el
            }}
          >
            <CornerDiagram reel={reel} />
          </div>
          <div
            className="reel__layer reel__layer--bodies"
            aria-hidden="true"
            ref={(el) => {
              layers.current.bodies = el
            }}
          >
            <Lineup reel={reel} markBox={markBox} />
          </div>

          {/* the first shot: the mark walking in, turning to the eye, its rays, the name */}
          <FilmIntro reel={reel} markSize={markSize} />

          {/* the words over the picture: one place and one way in for each kind of line */}
          <div className="reel__titles" aria-hidden="true">
            <div className="film-slot film-slot--top">
              <FlipLine ref={flip} lead={posed.lead} your={posed.your} words={posed.words} cue={FILM_CUES.posed} at={FLIP_AT} />
            </div>
            {SLOTS.map((slot, si) => (
              <div key={si} className={`film-slot film-slot--${slot.at}`}>
                {slot.lines.map((ln) => {
                  const i = li++
                  return (
                    <p
                      key={ln.key}
                      className={`film-${ln.role}`}
                      ref={(el) => {
                        titles.current[i] = el
                      }}
                    >
                      <Words text={ln.text} em={ln.em} />
                    </p>
                  )
                })}
              </div>
            ))}
          </div>

          {/* the mark, last, over the middle body's head and shoulders; its name and the promise; then the night */}
          <div className="reel__logo" aria-hidden="true" ref={logo}>
            <div className="reel__logo-night" ref={logoNight} />
            <div className="reel__logo-card">
              <div className="reel__logo-mark" ref={logoMark}>
                <Mark size={96} />
              </div>
              <p className="reel__logo-name" ref={logoName}>
                <Words text={FILM_COPY.name} />
              </p>
              <p className="reel__logo-line" ref={logoLine}>
                <Words text={FILM_COPY.slogan} />
              </p>
            </div>
          </div>

          <button type="button" className="reel__big" tabIndex={-1} aria-hidden="true">
            <PlayGlyph playing={false} />
          </button>
          <div className="reel__controls">
            <button
              type="button"
              className="reel__play"
              aria-label={playing ? 'Pause' : 'Play'}
              onClick={(e) => {
                e.stopPropagation()
                play(!st.current.playing, true)
              }}
            >
              <PlayGlyph playing={playing} />
            </button>
            <div
              className="reel__track"
              ref={track}
              role="slider"
              tabIndex={0}
              aria-label="Seek"
              aria-valuemin={0}
              aria-valuemax={Math.floor(REEL_LENGTH)}
              aria-valuenow={0}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onKeyDown={onKey}
            >
              <span className="reel__part">
                <i ref={fill} />
              </span>
            </div>
            <span className="reel__time" aria-hidden="true">
              <span ref={timeEl}>{clock(0)}</span> / {clock(REEL_LENGTH)}
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}

/** the still nearest after `t` (reel.ts STILLS), for a seek while the film is a still sequence */
function nearestStill(t: number): number {
  for (let i = 0; i < 64; i++) {
    const { t: at } = stillAt(i * STILL_S)
    if (at >= t - 0.01) return i
    if (i > 0 && stillAt(i * STILL_S).i === 0) break
  }
  return 0
}

function PlayGlyph({ playing }: { playing: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      {playing ? (
        <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
      ) : (
        <path d="M8 5.2v13.6a.6.6 0 0 0 .9.5l10.6-6.8a.6.6 0 0 0 0-1L8.9 4.7a.6.6 0 0 0-.9.5z" fill="currentColor" />
      )}
    </svg>
  )
}

/** The figure the drawing is seen close on as the library leaves it (scene.ts `sheetAt` `near`): the stair's figure as
 *  the library's middle figure dissolves to it, its middle where that figure's stood and as tall: the box of the points
 *  its seated pose was solved to reach (its effectors, moved across as the drawing is: shiftOf). */
function focusOf(data: LibraryData): Focus {
  const sc = data.scenes.find((s) => s.id === 'stair')!
  const ps = Object.values(sc.figure.effs)
  const xs = ps.map((p) => p[0])
  const ys = ps.map((p) => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  return { x: (x0 + x1) / 2 + shiftOf(sc), y: (y0 + y1) / 2, h: y1 - y0 }
}

/** The figure standing alone (the film's shot 2), its feet at the section's 0, 0, whole in the box: as tall as the
 *  library's middle figure stands at the push's floor, where the mannequin dissolves to it (STAND_SHARE of NEAR_FIGURE:
 *  its painted figure fills less than its cell; measured on frames of the film, 2026-12-09: 175 px to the mannequin's
 *  243 on a 578 px frame) */
const STAND_SHARE = 0.72
const STAND: Focus = { x: 0, y: BODIES.adult.stature / 2, h: BODIES.adult.stature / STAND_SHARE }
/** m: the head and shoulders the camera dollies in to, about the eyes (the box's middle a little under them) */
const HEAD = { h: 0.62, below: 0.1 }

/** The film's library act (library/timeline.ts `libraryAt`, on the film's clock): the cut-out on the night and the
 *  mannequin it dissolves to, the library pulling out from its middle figure and its lines, the push back in and the
 *  dissolve to the mannequin seated on the stair as the night lifts to the paper, the drawing changing round it, and
 *  the dolly in to its head and the orbit round it. The words, the night and the drawing are there from the start; the
 *  stage (the library's 25,000 and the figure, one WebGL canvas) is built well ahead of the frame (library/warm.ts) and
 *  fades in over them. */
function Stacks({ reel }: { reel: ReelHandle }) {
  const stageEl = useRef<HTMLDivElement>(null)
  const nightEl = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const cutoutEl = useRef<HTMLDivElement>(null)
  const sheetEl = useRef<HTMLDivElement>(null)
  const back = useRef<SVGSVGElement>(null)
  const front = useRef<SVGSVGElement>(null)
  const lineA = useRef<HTMLSpanElement>(null)
  const lineB = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    let alive = true
    // the near cells being painted, and their idle callback
    let near: NearPainter | null = null
    let nearIdle = 0
    let stage: LibraryStage | null = null
    let mount: ReturnType<typeof mountCanvas> | null = null
    let unfit: (() => void) | null = null
    let off: (() => void) | null = null
    let io: IntersectionObserver | null = null
    // the atlas's painting: begun a while after the page is set up (its timer), its next step (idle or a task), and
    // whether the stage is wanted now (each step then runs as a task of its own, not only when the page is idle)
    let prepTimer = 0
    let paintStep: Step | null = null
    let urgent = false
    let hurry: (() => void) | null = null
    let preparing: Promise<{ data: LibraryData; atlas: AtlasPainter }> | null = null
    const stageBox = stageEl.current!

    /** The library's data and its atlas, painted in the page's idle moments from soon after it loads (warm.ts
     *  PREPARE_AFTER_MS), or at once, a step a task, once the stage is wanted (`want`). */
    const prepare = () => {
      preparing ??= (async () => {
        const atlas = new AtlasPainter()
        const [data] = await Promise.all([loadLibrary(), atlas.ready, document.fonts?.ready])
        await new Promise<void>((done) => {
          const go = (dl?: IdleDeadline) => {
            paintStep = null
            if (!alive) return
            if (atlas.step(stepBudget(urgent, dl?.timeRemaining()))) {
              hurry = null
              done()
            } else paintStep = urgent ? task(go) : idleStep(go)
          }
          // wanted while waiting for an idle moment: the waiting step is swapped for a task
          hurry = () => {
            if (!paintStep) return
            paintStep.cancel()
            paintStep = task(go)
          }
          paintStep = urgent ? task(go) : idleStep(go)
        })
        return { data, atlas }
      })()
      return preparing
    }

    /** The frame within LIBRARY_WARM_SCREENS: the words, the night and the drawing play from now on (`start`), the
     *  atlas is finished at once if it is not yet, and the stage is built (its renderer, then the rest, each after a
     *  frame, once its turn in the page's builds comes: three/build.ts `queued`, the nearest first), its crowd then
     *  fading in over the night. */
    const want = async () => {
      urgent = true
      hurry?.()
      const [data] = await Promise.all([loadLibrary(), document.fonts?.ready])
      if (!alive) return
      const attach = start(data)
      const painted = prepare()
      let atlas: AtlasPainter | null = null
      await queued(async () => {
        atlas = (await painted).atlas
        if (!alive || !host.current) return
        await breath()
        mount = mountCanvas(host.current, 'library__canvas')
        // the canvas laid out in one step, its WebGL context made in the next
        await breath()
        if (!alive) return
        stage = new LibraryStage(mount.canvas, atlas.levels)
        await stage.build(data)
      }, stageBox)
      if (!alive || !stage || !mount || !atlas) return
      attach(stage, mount.canvas, atlas)
    }

    /** The act's drawing, on the film: the words, the night and the drawing from the start, the stage's picture once it
     *  is built (the function returned hands it over). */
    const start = (data: LibraryData) => {
      let st: LibraryStage | null = null
      let atlas: AtlasPainter | null = null
      const box = stageEl.current!
      const stair = focusOf(data)
      let last = ''
      // whether the words' lines are to be measured again (laid out anew), and each line's box as last measured
      let refit = true
      let boxes: { a: Rect[]; b: Rect[] } = { a: [], b: [] }
      let L = layoutAt(box.clientWidth, box.clientHeight)
      const fit = () => {
        L = layoutAt(box.clientWidth, box.clientHeight)
        st?.resize(L.w, L.h)
        paintCutout()
        last = ''
        refit = true
      }

      /** The cut-out (shot 2): the site's own mannequin, standing as it will stand when it dissolves in, traced to its
       *  outline (scene.ts `standOutline`: the same pose, scale and camera, drawn into a mask and its edge traced), a
       *  hairline in the night's ink, so the dissolve to the body lands line on edge. Traced once the stage is built,
       *  and again at each new size. Until 2026-12-10 it was a library figure's outline painted alone, roughly as tall
       *  (the author's ask: "as if the 3d mannequin silhouette/outline was carefully traced"). */
      let cutSize = ''
      const paintCutout = () => {
        const el = cutoutEl.current
        if (!el || !st || !L.w || !L.h) return
        const key = `${L.w}x${L.h}`
        if (key === cutSize) return
        const d = st.standOutline(sheetAt(L, data.frame, 2, data.close, 1, STAND))
        if (!d) return
        cutSize = key
        const svg = document.createElementNS(SVGNS, 'svg')
        svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`)
        svg.setAttribute('class', 'library__outline')
        const p = document.createElementNS(SVGNS, 'path')
        p.setAttribute('d', d)
        svg.appendChild(p)
        el.replaceChildren(svg)
      }
      unfit = watchSize(box, fit)

      /** The figures the view opens close on, painted again as large as the frame shows them (paint.ts NearPainter),
       *  in the page's idle moments as the atlas was, once the stage wants them (scene.ts nearNeeds: at its shape and
       *  pixels, again if it changes, and again as the library comes back on the stage). */
      const nearPaint = (st: LibraryStage, atlas: AtlasPainter) => {
        const want = st.nearNeeds()
        if (!want || near?.want === want) return
        cancelIdle(nearIdle)
        near?.release()
        const np = new NearPainter(want, atlas.images)
        near = np
        const go = (dl?: IdleDeadline) => {
          if (!alive || near !== np) return
          const budget = dl ? Math.max(4, Math.min(12, dl.timeRemaining() - 1)) : 8
          if (np.step(budget)) {
            near = null
            st.nearSet(np.result!)
          } else nearIdle = schedule(go)
        }
        nearIdle = schedule(go)
      }

      // the drawing's layers: each drawing's lines beyond and its cut, one group a drawing
      const paths = drawPaths(data, back.current!, front.current!)
      const draw = (local: number) => {
        const s = libraryAt(local)
        if (st && atlas) nearPaint(st, atlas)
        // the library's two lines, a word at a time (titles.ts)
        paintWords(lineA.current, local, LIB_CUES.libraryA)
        paintWords(lineB.current, local, LIB_CUES.libraryB)
        const key = `${local.toFixed(3)}|${L.w}x${L.h}`
        if (key === last && !st?.nearBusy) return
        last = key
        paint(s, L, paths)
      }

      /** each line of the library's words, as the browser lays them out, on the stage */
      const measure = () => {
        const at = stageEl.current!.getBoundingClientRect()
        boxes = { a: lineRects(lineA.current!, at), b: lineRects(lineB.current!, at) }
        refit = false
      }
      /** the library quietened under the words, as far as each is shown (no plate behind them) */
      const quiet = (st: LibraryStage, s: LibState) =>
        st.hush(hushBoxes([...boxes.a.map((rect) => ({ rect, k: s.problem[0] })), ...boxes.b.map((rect) => ({ rect, k: s.problem[1] }))]))

      /** the box the view is close on: the figure standing, the seated one, or its head */
      const focusAt = (s: LibState): Focus => {
        if (s.focus === 'stand') return STAND
        if (s.focus === 'eye' && st?.eye) return { x: st.eye[0], y: st.eye[1] - HEAD.below, h: HEAD.h }
        return stair
      }

      const paint = (s: LibState, L: Layout, paths: Paths) => {
        const sheet = sheetAt(L, data.frame, s.sheet, data.close, s.near, focusAt(s))
        // the night lifting to the paper: a dissolve
        nightEl.current!.style.opacity = (1 - s.paper).toFixed(3)
        // the copy in the night's ink while the night is most of what is under it
        const dark = s.paper < 0.5
        if (box.classList.contains('is-night') !== dark) box.classList.toggle('is-night', dark)
        // the cut-out, shown as it is (shot 2)
        const co = cutoutEl.current!
        const cv = s.cutout.toFixed(3)
        if (co.style.opacity !== cv) co.style.opacity = cv
        co.style.visibility = s.cutout > 0.001 ? 'visible' : 'hidden'

        if (refit) measure()
        // the library and the figure, once the stage is built (until then the night, the words and the drawing alone)
        if (st) {
          quiet(st, s)
          st.frame(s, L, sheet)
        }

        // the drawing's two layers over the whole stage, faded to the paper as the camera goes in to the head
        const r = sheet.rect
        const [x0, x1, y0, y1] = sheet.region
        const vb = `${x0.toFixed(4)} ${(-y1).toFixed(4)} ${(x1 - x0).toFixed(4)} ${(y1 - y0).toFixed(4)}`
        for (const el of [sheetEl.current!, back.current!, front.current!]) {
          const css = el.style
          css.left = `${r.x.toFixed(1)}px`
          css.top = `${r.y.toFixed(1)}px`
          css.width = `${r.w.toFixed(1)}px`
          css.height = `${r.h.toFixed(1)}px`
        }
        back.current!.setAttribute('viewBox', vb)
        front.current!.setAttribute('viewBox', vb)
        const dO = s.drawO.toFixed(3)
        if (back.current!.style.opacity !== dO) {
          back.current!.style.opacity = dO
          front.current!.style.opacity = dO
        }
        // a card of paper only when docked beside the library; over the whole stage the stage is the paper
        sheetEl.current!.style.opacity = s.sheet > 0.001 && s.sheet < 1.999 ? '1' : '0'
        for (const id of SCENES) {
          const d = s.draw[id]
          paths.back[id].style.visibility = d > 0.001 ? 'visible' : 'hidden'
          for (const p of paths.lines[id]) {
            const off = (1 - d).toFixed(4)
            if (p.style.strokeDashoffset !== off) p.style.strokeDashoffset = off
          }
          const g = paths.cut[id]
          const o = s.cut[id].toFixed(3)
          if (g.style.opacity !== o) g.style.opacity = o
        }
      }

      off = reel.on('library', draw)
      return (built: LibraryStage, canvas: HTMLCanvasElement, painted: AtlasPainter) => {
        st = built
        atlas = painted
        st.resize(L.w, L.h)
        paintCutout()
        // drawn on the next frame, the words' boxes measured again for its hush; then faded in (library.css)
        last = ''
        refit = true
        requestAnimationFrame(() => canvas.classList.add('is-ready'))
      }
    }

    // the atlas, in the page's idle moments, a while after the page is set up
    prepTimer = window.setTimeout(() => void prepare().catch(() => undefined), PREPARE_AFTER_MS)
    /** the frame within LIBRARY_WARM_SCREENS: the drawing, then the stage */
    io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io?.disconnect()
        io = null
        // not before the opening's first play allows, should the page's order put the library near it
        openingAllows()
          .then(() => (alive ? want() : undefined))
          .catch((err: unknown) => console.error('library', err))
      },
      { rootMargin: LIBRARY_WARM_MARGIN },
    )
    io.observe(stageBox)

    return () => {
      alive = false
      off?.()
      clearTimeout(prepTimer)
      paintStep?.cancel()
      cancelIdle(nearIdle)
      near?.release()
      io?.disconnect()
      unfit?.()
      if (stage && mount) {
        stage.dispose()
        mount.release(stage.renderer)
      }
    }
  }, [reel])

  return (
    <div className="library__stage is-night" ref={stageEl}>
      <div className="library__night" ref={nightEl} />
      <div className="library__sheet" ref={sheetEl} />
      <svg className="library__svg library__svg--back" ref={back} preserveAspectRatio="none" />
      <div className="library__host" ref={host} />
      {/* the traced outline over the mannequin it dissolves to, so the line is seen landing on its edge */}
      <div className="library__cutout" ref={cutoutEl} />
      <svg className="library__svg library__svg--front" ref={front} preserveAspectRatio="none" />
      <div className="library__copy">
        <p className="film-title library__lines">
          <span ref={lineA}>
            <Words text={FILM_COPY.library[0]} />
          </span>{' '}
          <span className="soft" ref={lineB}>
            <Words text={FILM_COPY.library[1]} />
          </span>
        </p>
      </div>
    </div>
  )
}

/** px: each line `el`'s text takes, on the stage whose box is `at`: one box a line, its pieces (its text nodes, as many
 *  as the line holds) joined; only the text, not the boxes round it. */
function lineRects(el: Element, at: DOMRect): Rect[] {
  const range = document.createRange()
  const pieces: DOMRect[] = []
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    range.selectNodeContents(n)
    pieces.push(...Array.from(range.getClientRects()))
  }
  const out: Rect[] = []
  for (const r of pieces) {
    if (r.width < 1 || r.height < 1) continue
    const y = r.top - at.top
    const x = r.left - at.left
    // on the same line as one before: joined to it
    const same = out.find((o) => Math.abs(o.y + o.h / 2 - (y + r.height / 2)) < Math.min(o.h, r.height) / 2)
    if (same) {
      const x0 = Math.min(same.x, x)
      const y0 = Math.min(same.y, y)
      same.w = Math.max(same.x + same.w, x + r.width) - x0
      same.h = Math.max(same.y + same.h, y + r.height) - y0
      same.x = x0
      same.y = y0
    } else out.push({ x, y, w: r.width, h: r.height })
  }
  return out
}

interface Paths {
  /** each drawing's lines: their group, and each line */
  back: Record<SceneId, SVGGElement>
  lines: Record<SceneId, SVGPathElement[]>
  cut: Record<SceneId, SVGGElement>
}

const SVGNS = 'http://www.w3.org/2000/svg'

/** Each drawing's lines (one path a polyline, drawn on by its dash) under the canvas and its cut over it, both moved
 *  across so the figure stands in the same place in every drawing (shiftOf). */
function drawPaths(data: LibraryData, backEl: SVGSVGElement, frontEl: SVGSVGElement): Paths {
  backEl.replaceChildren()
  frontEl.replaceChildren()
  const back = {} as Paths['back']
  const lines = {} as Paths['lines']
  const cut = {} as Paths['cut']
  for (const sc of data.scenes) {
    const move = `translate(${shiftOf(sc).toFixed(4)} 0)`
    const b = document.createElementNS(SVGNS, 'g')
    b.setAttribute('transform', move)
    backEl.appendChild(b)
    back[sc.id] = b
    lines[sc.id] = sc.lines.map((l) => {
      const p = document.createElementNS(SVGNS, 'path')
      p.setAttribute('d', pathOf([l]))
      p.setAttribute('pathLength', '1')
      p.setAttribute('class', 'library__line')
      b.appendChild(p)
      return p
    })
    const g = document.createElementNS(SVGNS, 'g')
    g.setAttribute('class', 'library__cut')
    g.setAttribute('transform', move)
    for (const c of sc.cut) {
      const p = document.createElementNS(SVGNS, 'path')
      p.setAttribute('d', pathOf([c], true))
      g.appendChild(p)
    }
    g.style.opacity = '0'
    frontEl.appendChild(g)
    cut[sc.id] = g
  }
  return { back, lines, cut }
}

type IdleFn = (dl?: IdleDeadline) => void
const hasIdle = typeof globalThis.requestIdleCallback === 'function'
function schedule(fn: IdleFn): number {
  return hasIdle ? requestIdleCallback(fn, { timeout: 200 }) : (setTimeout(() => fn(), 16) as unknown as number)
}
function cancelIdle(id: number) {
  if (hasIdle) cancelIdleCallback(id)
  else clearTimeout(id)
}

/** a step of the atlas's painting, waiting to run */
interface Step {
  cancel(): void
}
/** `fn` in the page's next idle moment, however long that takes (the stage, once wanted, does not wait: `task`) */
function idleStep(fn: IdleFn): Step {
  if (!hasIdle) return task(fn)
  const id = requestIdleCallback(fn)
  return { cancel: () => cancelIdleCallback(id) }
}
/** `fn` as a task of its own, after whatever the page has waiting (a frame to draw among it) */
function task(fn: IdleFn): Step {
  const id = setTimeout(() => fn(), 0)
  return { cancel: () => clearTimeout(id) }
}


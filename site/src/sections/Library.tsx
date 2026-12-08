import { useEffect, useMemo, useRef, useState } from 'react'
import { useReducedMotion } from '../components/useReducedMotion'
import { anchorOf } from '../pages/order'
import { openingAllows } from '../story/progress'
import { AtlasPainter, NearPainter } from '../library/paint'
import { loadLibrary, pathOf, shiftOf, type LibraryData } from '../library/data'
import { LIBRARY_COPY, REEL_COPY, hushBoxes, layoutAt } from '../library/copy'
import {
  CLINIC_WARM_T,
  POSTER_T,
  REEL,
  REEL_LAYERS,
  REEL_LENGTH,
  clock,
  fillOf,
  layerFrom,
  layerShownAt,
  libraryP,
  sceneAt,
  seekKey,
  timeAtX,
  wrap,
  type ReelDraw,
  type ReelHandle,
  type ReelLayerId,
} from '../library/reel'
import { LibraryStage, sheetAt, type Layout, type Rect } from '../library/scene'
import { SCENES, liftAt, libraryAt, type LibState, type SceneId } from '../library/timeline'
import { LIBRARY_WARM_MARGIN, PREPARE_AFTER_MS, stepBudget } from '../library/warm'
import { breath, queued } from '../three/build'
import { loopWhileVisible, mountCanvas } from '../three/studio'
import { watchSize, withCommand } from '../zoom'
import AccessPlan from './AccessPlan'
import Lineup from './Lineup'
import { ORDER, spokenOf } from './lineupCycle'
import ReelClinic from './ReelClinic'
import './library.css'

/** share of the frame on the screen at which the reel plays by itself, and below which it pauses */
const IN_VIEW = 0.4

/** The library: one sequence in a rounded frame, played by time as an embedded video plays (library/reel.ts), after
 *  motif.io's "Watch more videos" frame (2026-12-07, at the author's ask). It plays by itself, muted as such videos
 *  are and looping, once it is well on the screen, and pauses as it leaves; a play and pause button, and a thin
 *  progress bar in five parts, one a scene, each named over it (a click on a name goes to its scene's start), to click
 *  or drag along (or step with the arrow keys). Asking for less motion, it waits on one moment (POSTER_T) until
 *  played. Its scenes are built as they come near, and drawn only while the frame is on the screen and only while each
 *  shows: the library on the night (`Stacks`, below), the five bodies (Lineup.tsx), the access plan (AccessPlan.tsx)
 *  and the clinic's sight and revise, one stage (ReelClinic.tsx), built only once the reel plays on toward them
 *  (CLINIC_WARM_T). Until 2026-12-07 the library was pinned for 5.6 screens of scroll, and Every body a section of its
 *  own; until that evening the reel ended on the access plan. */
export default function Library() {
  const frame = useRef<HTMLDivElement>(null)
  const layers = useRef<Partial<Record<ReelLayerId, HTMLDivElement | null>>>({})
  const fills = useRef<(HTMLElement | null)[]>([])
  const marks = useRef<(HTMLElement | null)[]>([])
  const track = useRef<HTMLDivElement>(null)
  const timeEl = useRef<HTMLSpanElement>(null)
  const reduced = useReducedMotion()
  const [playing, setPlaying] = useState(false)
  /** the clinic's stage wanted: the reel has reached CLINIC_WARM_T (played or sought to) */
  const [clinic, setClinic] = useState(false)
  const clinicWanted = useRef(false)
  /** the reel's time (s), whether it plays, whether the reader paused it (it stays paused when it comes back on the
   *  screen), and a drag along the progress bar under way */
  const st = useRef({ t: reduced ? POSTER_T : 0, playing: false, held: reduced, inView: false, drag: -1, reduced })
  st.current.reduced = reduced
  const draws = useRef(new Map<ReelLayerId, ReelDraw>())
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

  const play = (on: boolean, byReader: boolean) => {
    const s = st.current
    s.playing = on
    if (byReader) s.held = !on
    setPlaying(on)
  }

  // asking for less motion: it stops where it is, and waits to be played
  useEffect(() => {
    if (reduced && st.current.playing) play(false, true)
    if (reduced) st.current.held = true
  }, [reduced])

  // plays by itself once well on the screen (unless the reader paused it, or asks for less motion); pauses as it leaves
  useEffect(() => {
    const el = frame.current!
    const io = new IntersectionObserver(
      ([e]) => {
        const s = st.current
        s.inView = e.isIntersecting && e.intersectionRatio >= IN_VIEW
        if (s.inView && !s.playing && !s.held && !s.reduced) play(true, false)
        else if (!s.inView && s.playing) play(false, false)
      },
      { threshold: [0, IN_VIEW, 1] },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // the reel's one loop, only while the frame is on the screen: the clock, each layer shown and the progress bar
  useEffect(() => {
    let second = -1
    let top: ReelLayerId | null = null
    let scene = -1
    const shown: Partial<Record<ReelLayerId, string>> = {}
    const stop = loopWhileVisible(frame.current!, (dt) => {
      const s = st.current
      if (s.playing && s.drag < 0) s.t = wrap(s.t + dt)
      const t = s.t
      const go = s.playing && s.drag < 0 ? dt : 0
      // the clinic's stage, once the reel comes this far (it stays built from then on)
      if (!clinicWanted.current && t >= CLINIC_WARM_T) {
        clinicWanted.current = true
        setClinic(true)
      }
      const o = layerShownAt(t)
      const now = sceneAt(t)
      for (const id of REEL_LAYERS) {
        const el = layers.current[id]
        if (!el) continue
        const v = o[id].toFixed(3)
        if (shown[id] !== v) {
          shown[id] = v
          el.style.opacity = v
          el.style.visibility = o[id] > 0 ? 'visible' : 'hidden'
        }
        if (o[id] > 0) draws.current.get(id)?.(t - layerFrom(id), go, dt)
      }
      if (now.scene.layer !== top) {
        top = now.scene.layer
        for (const id of REEL_LAYERS) layers.current[id]?.classList.toggle('is-top', id === top)
      }
      if (now.i !== scene) {
        scene = now.i
        marks.current.forEach((m, i) => m?.classList.toggle('is-on', i === scene))
      }
      REEL.forEach((_, i) => fills.current[i]?.style.setProperty('--p', fillOf(i, t).toFixed(4)))
      const sec = Math.floor(t)
      if (sec !== second) {
        second = sec
        if (timeEl.current) timeEl.current.textContent = clock(t)
        const tr = track.current
        if (tr) {
          tr.setAttribute('aria-valuenow', String(sec))
          tr.setAttribute('aria-valuetext', `${clock(t)} of ${clock(REEL_LENGTH)}, ${sceneAt(t).scene.name}`)
        }
      }
    })
    return stop
  }, [])

  /** the progress bar: a press or a drag puts the reel at the moment under it (it plays on from there if it was) */
  const seekAt = (e: React.PointerEvent) => {
    const r = track.current!.getBoundingClientRect()
    st.current.t = Math.min(REEL_LENGTH - 0.01, timeAtX(e.clientX - r.left, r.width))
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
    st.current.t = to
  }
  // a click on the picture plays or pauses it, as on a video (not one on the controls)
  const onFrameClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.reel__controls')) return
    play(!st.current.playing, true)
  }

  return (
    <section className="section reel" {...anchorOf('library')} aria-labelledby="library-title">
      <div className="wrap">
        <h2 className="visually-hidden" id="library-title">
          {LIBRARY_COPY.problem.join(' ')}
        </h2>
        {/* what the reel shows, scene by scene, for a screen reader (the picture itself is hidden from it) */}
        <ol className="visually-hidden">
          <li>
            {LIBRARY_COPY.problem.join(' ')} {REEL_COPY.survey.join(' ')} {LIBRARY_COPY.answer}
          </li>
          <li>
            {REEL_COPY.bodies.join(' ')} {ORDER.map(spokenOf).join('; ')}.
          </li>
          <li>
            {REEL_COPY.access.join(' ')} 46% {REEL_COPY.share.wheelchair}
          </li>
          <li>
            {REEL_COPY.sight.line.join(' ')} {REEL_COPY.sight.pct}% {REEL_COPY.sight.cap}
          </li>
          <li>
            {REEL_COPY.revise.line.join(' ')} {REEL_COPY.revise.pct}% {REEL_COPY.revise.cap}
          </li>
        </ol>
        <div className={`reel__frame${playing ? ' is-playing' : ' is-paused'}`} ref={frame} onClick={onFrameClick}>
          <div
            className="reel__layer reel__layer--library is-top"
            aria-hidden="true"
            ref={(el) => {
              layers.current.library = el
            }}
          >
            <Stacks reel={reel} />
          </div>
          <div
            className="reel__layer reel__layer--bodies"
            aria-hidden="true"
            ref={(el) => {
              layers.current.bodies = el
            }}
          >
            <p className="reel__caption">
              {REEL_COPY.bodies[0]} <span className="soft">{REEL_COPY.bodies[1]}</span>
            </p>
            <Lineup reel={reel} />
          </div>
          <div
            className="reel__layer reel__layer--access"
            aria-hidden="true"
            ref={(el) => {
              layers.current.access = el
            }}
          >
            <AccessPlan reel={reel} />
          </div>
          <div
            className="reel__layer reel__layer--clinic"
            aria-hidden="true"
            ref={(el) => {
              layers.current.clinic = el
            }}
          >
            <ReelClinic reel={reel} want={clinic} reduced={reduced} />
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
            <div className="reel__bar">
              {/* each scene's mark: its name over its part of the bar, a click on it going to its start */}
              <div className="reel__marks">
                {REEL.map((sc, i) => (
                  <button
                    key={sc.id}
                    type="button"
                    className={`reel__mark${i === 0 ? ' is-on' : ''}`}
                    style={{ flexGrow: sc.to - sc.from }}
                    aria-label={`${sc.short}: ${sc.name}, from ${clock(sc.from)}`}
                    ref={(el) => {
                      marks.current[i] = el
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      st.current.t = sc.from
                    }}
                  >
                    {sc.short}
                  </button>
                ))}
              </div>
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
                {REEL.map((sc, i) => (
                  <span key={sc.id} className="reel__part" style={{ flexGrow: sc.to - sc.from }}>
                    <i
                      ref={(el) => {
                        fills.current[i] = el
                      }}
                    />
                  </span>
                ))}
              </div>
            </div>
            <span className="reel__time" aria-hidden="true">
              <span ref={timeEl}>{clock(st.current.t)}</span> / {clock(REEL_LENGTH)}
            </span>
          </div>
        </div>
      </div>
    </section>
  )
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

/** The reel's first scene: the library on the night, its two lines, then the night going up off a drawing with the
 *  one figure seated on it, the answer, and the drawing changing round the figure (library/timeline.ts `libraryAt`,
 *  played by the reel's time through `libraryP`). The words, the night and the drawing are there from the start; the
 *  stage (the library's 25,000 and the figure, one WebGL canvas) is built well ahead of the frame (library/warm.ts)
 *  and fades in over them. */
function Stacks({ reel }: { reel: ReelHandle }) {
  const stageEl = useRef<HTMLDivElement>(null)
  const nightEl = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const sheetEl = useRef<HTMLDivElement>(null)
  const back = useRef<SVGSVGElement>(null)
  const front = useRef<SVGSVGElement>(null)
  const lineA = useRef<HTMLSpanElement>(null)
  const lineB = useRef<HTMLSpanElement>(null)
  const survey = useRef<HTMLParagraphElement>(null)
  const answer = useRef<HTMLParagraphElement>(null)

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

    /** The scene's drawing, on the reel: the words, the night and the drawing from the start, the stage's picture once
     *  it is built (the function returned hands it over). */
    const start = (data: LibraryData) => {
      let st: LibraryStage | null = null
      let atlas: AtlasPainter | null = null
      const box = stageEl.current!
      let last = ''
      // px the night was last moved up by; whether the words' lines are to be measured again (laid out anew), and each
      // line's box as last measured, on the stage with the night down
      let lifted = -1
      let refit = true
      let boxes: { a: Rect[]; b: Rect[]; survey: Rect[]; answer: Rect[] } = { a: [], b: [], survey: [], answer: [] }
      /** px at the stage's foot the reel's controls take: the drawing kept clear of them */
      const foot = () => {
        const c = box.closest('.reel__frame')?.querySelector<HTMLElement>('.reel__controls')
        return c ? Math.max(0, box.clientHeight - c.offsetTop) : 0
      }
      let L = layoutAt(box.clientWidth, box.clientHeight, foot())
      const fit = () => {
        L = layoutAt(box.clientWidth, box.clientHeight, foot())
        st?.resize(L.w, L.h)
        last = ''
        refit = true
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
        const p = libraryP(local)
        const s = libraryAt(p)
        if (st && atlas) nearPaint(st, atlas)
        const key = `${p.toFixed(5)}|${L.w}x${L.h}`
        if (key === last && !st?.nearBusy) return
        last = key
        paint(s, L, paths)
      }

      /** each line of the words, as the browser lays them out, on the stage with the night down (what is on it is
       *  moved up by `lifted`) and the answer at rest (it rises 12 px as it comes) */
      const measure = (s: LibState) => {
        const at = stageEl.current!.getBoundingClientRect()
        const down = Math.max(0, lifted)
        boxes = {
          a: lineRects(lineA.current!, at, down),
          b: lineRects(lineB.current!, at, down),
          survey: lineRects(survey.current!, at, down),
          answer: lineRects(answer.current!, at, -(1 - s.answer) * 12),
        }
        refit = false
      }
      /** the library quietened under the words, as far as each is shown (no plate behind them): the problem's two
       *  clauses and the survey's line, on the night (the answer comes on the paper, over no library) */
      const quiet = (st: LibraryStage, s: LibState, lift: number) =>
        st.hush([
          ...hushBoxes(
            [
              ...boxes.a.map((rect) => ({ rect, k: s.problem[0] })),
              ...boxes.b.map((rect) => ({ rect, k: s.problem[1] })),
              ...boxes.survey.map((rect) => ({ rect, k: s.survey })),
            ],
            lift,
          ),
          ...hushBoxes(boxes.answer.map((rect) => ({ rect, k: s.answer }))),
        ])

      const paint = (s: LibState, L: Layout, paths: Paths) => {
        const sheet = sheetAt(L, data.frame, s.sheet, data.close)
        // the words, as far as each is shown
        lineA.current!.style.opacity = s.problem[0].toFixed(3)
        lineB.current!.style.opacity = s.problem[1].toFixed(3)
        survey.current!.style.opacity = s.survey.toFixed(3)
        answer.current!.style.opacity = s.answer.toFixed(3)
        answer.current!.style.transform = `translateY(${((1 - s.answer) * 12).toFixed(1)}px)`
        // the night gone up by `lift` (the canvas cuts the library at the same line)
        const lift = liftAt(s.clear, L.h)
        if (lift !== lifted) {
          lifted = lift
          // all that is on the night goes up with it: its lines and the survey's (the answer stays, on the paper)
          const up = `translate3d(0, ${-lift}px, 0)`
          for (const el of [nightEl.current!, lineA.current!.parentElement!, survey.current!]) el.style.transform = up
        }
        // the copy in the night's ink while any of the night is on the stage (the answer comes on the paper)
        const dark = s.dark > 0
        if (box.classList.contains('is-night') !== dark) box.classList.toggle('is-night', dark)

        if (refit) measure(s)
        // the library and the figure, once the stage is built (until then the night, the words and the drawing alone)
        if (st) {
          quiet(st, s, lift)
          st.frame(s, L, sheet)
        }

        // the drawing's two layers over the whole stage, only on the paper below the night's foot
        const r = sheet.rect
        const [x0, x1, y0, y1] = sheet.region
        const vb = `${x0.toFixed(4)} ${(-y1).toFixed(4)} ${(x1 - x0).toFixed(4)} ${(y1 - y0).toFixed(4)}`
        const under = s.sheet < 1.999 ? 0 : Math.max(0, L.h - lift - r.y)
        const clip = under > 0 ? `inset(${under.toFixed(1)}px 0 0 0)` : ''
        for (const el of [sheetEl.current!, back.current!, front.current!]) {
          const css = el.style
          css.left = `${r.x.toFixed(1)}px`
          css.top = `${r.y.toFixed(1)}px`
          css.width = `${r.w.toFixed(1)}px`
          css.height = `${r.h.toFixed(1)}px`
          if (el !== sheetEl.current) css.clipPath = clip
        }
        back.current!.setAttribute('viewBox', vb)
        front.current!.setAttribute('viewBox', vb)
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
      <svg className="library__svg library__svg--front" ref={front} preserveAspectRatio="none" />
      <div className="library__copy">
        <p className="reel__caption library__lines">
          <span ref={lineA}>{LIBRARY_COPY.problem[0]}</span> <span className="soft" ref={lineB}>{LIBRARY_COPY.problem[1]}</span>
        </p>
        {/* the survey's number under them, its words softer */}
        <p className="reel__caption library__survey" ref={survey}>
          {REEL_COPY.survey[0]} <span className="soft">{REEL_COPY.survey[1]}</span>
        </p>
        <p className="reel__caption library__answer" ref={answer}>
          {LIBRARY_COPY.answer}
        </p>
      </div>
    </div>
  )
}

/** px: each line `el`'s text takes, on the stage whose box is `at`, moved down by `down` (to undo a move up): one box a
 *  line, its pieces (its text nodes, as many as the line holds) joined; only the text, not the boxes round it. */
function lineRects(el: Element, at: DOMRect, down: number): Rect[] {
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
    const y = r.top - at.top + down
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

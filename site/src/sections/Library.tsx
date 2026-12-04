import { useEffect, useRef } from 'react'
import { PAGE_THEME } from '../components/usePageAt'
import { AtlasPainter } from '../library/paint'
import { loadLibrary, pathOf, shiftOf, type LibraryData } from '../library/data'
import { LIBRARY_COPY, hushBoxes, layoutAt } from '../library/copy'
import { LibraryStage, sheetAt, type Layout, type Rect } from '../library/scene'
import { LIBRARY_VH, SCENES, liftAt, libraryAt, libraryStill, type LibState, type SceneId } from '../library/timeline'
import { breath, queued } from '../three/build'
import { mountCanvas } from '../three/studio'
import './library.css'

export default function Library() {
  const root = useRef<HTMLElement>(null)
  const stageEl = useRef<HTMLDivElement>(null)
  const nightEl = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const sheetEl = useRef<HTMLDivElement>(null)
  const back = useRef<SVGSVGElement>(null)
  const front = useRef<SVGSVGElement>(null)
  const foot = useRef<HTMLDivElement>(null)
  const count = useRef<HTMLSpanElement>(null)
  const lineA = useRef<HTMLSpanElement>(null)
  const lineB = useRef<HTMLSpanElement>(null)
  const answer = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    let alive = true
    let raf = 0
    let idle = 0
    let stage: LibraryStage | null = null
    let mount: ReturnType<typeof mountCanvas> | null = null
    let ro: ResizeObserver | null = null
    let io: IntersectionObserver | null = null
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sectionEl = root.current!

    /** The atlas, drawn in the page's idle moments once the section is near; then the stage, its shaders compiled. */
    const build = async () => {
      const painter = new AtlasPainter()
      const [data] = await Promise.all([loadLibrary(), painter.ready, document.fonts?.ready])
      await new Promise<void>((done) => {
        const go = (dl?: IdleDeadline) => {
          if (!alive) return
          const budget = dl ? Math.max(4, Math.min(12, dl.timeRemaining() - 1)) : 8
          if (painter.step(budget)) done()
          else idle = schedule(go)
        }
        idle = schedule(go)
      })
      if (!alive || !host.current) return
      // its renderer, then the rest, each after a frame, once the page's builds before it are done
      await queued(async () => {
        if (!alive || !host.current) return
        await breath()
        mount = mountCanvas(host.current, 'library__canvas')
        // the canvas laid out in one step, its WebGL context made in the next
        await breath()
        if (!alive) return
        stage = new LibraryStage(mount.canvas, painter.levels)
        await stage.build(data)
      })
      if (!alive || !stage) return
      start(data)
    }

    const start = (data: LibraryData) => {
      const st = stage!
      const box = stageEl.current!
      let shown = -1
      let prev = performance.now()
      let last = ''
      // px the night was last moved up by; whether the words' lines are to be measured again (laid out anew, or the
      // count grown a digit), and each line's box as last measured, on the stage with the night down
      let lifted = -1
      let refit = true
      let counted = -1
      let boxes: { a: Rect[]; b: Rect[]; answer: Rect[]; foot: Rect[] } = { a: [], b: [], answer: [], foot: [] }
      let L = layoutAt(box.clientWidth, box.clientHeight)
      const fit = () => {
        L = layoutAt(box.clientWidth, box.clientHeight)
        st.resize(L.w, L.h)
        last = ''
        refit = true
      }
      ro = new ResizeObserver(fit)
      ro.observe(box)
      fit()

      // the drawing's layers: each drawing's lines beyond and its cut, one group a drawing
      const paths = drawPaths(data, back.current!, front.current!)
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick)
        const real = Math.min(0.5, (now - prev) / 1000)
        prev = now
        const rect = sectionEl.getBoundingClientRect()
        const vh = window.innerHeight
        if (rect.bottom < -vh * 0.5 || rect.top > vh * 1.5) return
        const P = Math.max(0, Math.min(1, -rect.top / Math.max(1, rect.height - vh)))
        shown = shown < 0 || reduced.matches ? P : shown + (P - shown) * (1 - Math.exp(-real * 7.5))
        const s = reduced.matches ? libraryStill() : libraryAt(shown)
        const key = `${shown.toFixed(5)}|${L.w}x${L.h}|${reduced.matches}`
        if (key === last) return
        last = key
        if (sectionEl.classList.contains('is-still') !== reduced.matches) {
          sectionEl.classList.toggle('is-still', reduced.matches)
          // the still lays its answer under the problem: its lines measured again
          refit = true
        }
        paint(s, L, data, paths)
      }

      /** each line of the words, as the browser lays them out, on the stage with the night down (what is on it is
       *  moved up by `lifted`) and the answer at rest (it rises 12 px as it comes) */
      const measure = (s: LibState) => {
        const at = stageEl.current!.getBoundingClientRect()
        const down = Math.max(0, lifted)
        boxes = {
          a: lineRects(lineA.current!, at, down),
          b: lineRects(lineB.current!, at, down),
          answer: lineRects(answer.current!, at, -(1 - s.answer) * 12),
          foot: lineRects(foot.current!, at, down),
        }
        counted = count.current!.textContent?.length ?? 0
        refit = false
      }
      /** the library quietened under the words, as far as each is shown (no plate behind them): the problem's two
       *  clauses and the count with its source, on the night, and the answer (over the library only in the still) */
      const quiet = (s: LibState, lift: number) =>
        st.hush([
          ...hushBoxes([...boxes.a.map((rect) => ({ rect, k: s.problem[0] })), ...boxes.b.map((rect) => ({ rect, k: s.problem[1] }))], lift),
          ...hushBoxes(
            boxes.foot.map((rect) => ({ rect, k: s.countOn })),
            lift,
            true,
          ),
          ...hushBoxes(boxes.answer.map((rect) => ({ rect, k: s.answer }))),
        ])

      const paint = (s: LibState, L: Layout, data: LibraryData, paths: Paths) => {
        const sheet = sheetAt(L, data.frame, s.sheet, data.close)
        const box = stageEl.current!
        // the words, as far as each is shown
        foot.current!.style.opacity = s.countOn.toFixed(3)
        lineA.current!.style.opacity = s.problem[0].toFixed(3)
        lineB.current!.style.opacity = s.problem[1].toFixed(3)
        answer.current!.style.opacity = s.answer.toFixed(3)
        answer.current!.style.transform = `translateY(${((1 - s.answer) * 12).toFixed(1)}px)`
        // the night gone up by `lift` (the canvas cuts the library at the same line)
        const lift = liftAt(s.clear, L.h)
        if (lift !== lifted) {
          lifted = lift
          // all that is on the night goes up with it: its lines, the count and its source (the answer stays, on the
          // paper)
          const up = `translate3d(0, ${-lift}px, 0)`
          for (const el of [nightEl.current!, lineA.current!.parentElement!, foot.current!]) el.style.transform = up
          // the nav and the pill take the night or the paper under each now, though the scroll may have stopped
          window.dispatchEvent(new Event(PAGE_THEME))
        }
        // the copy in the night's ink while any of the night is on the stage (the answer comes on the paper)
        const dark = s.dark > 0
        if (box.classList.contains('is-night') !== dark) box.classList.toggle('is-night', dark)

        if (refit) measure(s)
        quiet(s, lift)
        st.frame(s, L, sheet)
        // the count: the people come in so far, as the stage has just counted them; a digit more, and its line is
        // measured again and the frame drawn with it
        const text = st.count.toLocaleString('en-GB')
        if (count.current!.textContent !== text) {
          count.current!.textContent = text
          if (text.length !== counted) {
            measure(s)
            quiet(s, lift)
            st.frame(s, L, sheet)
          }
        }

        // the sheet and the drawing's two layers over it, in its region of the section; over the whole stage, the
        // layers only on the paper, below the night's foot (on their own sheet, the still's, they are on paper anyway)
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
        // a card of paper only when docked beside the library (the still); over the whole stage the stage is the paper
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

      raf = requestAnimationFrame(tick)
      requestAnimationFrame(() => {
        mount?.canvas.classList.add('is-ready')
        sectionEl.classList.add('is-live')
      })
    }

    /** the section near: start drawing the atlas */
    io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io?.disconnect()
        io = null
        build().catch((err: unknown) => {
          console.error('library', err)
          sectionEl.classList.add('is-live')
        })
      },
      { rootMargin: '150% 0px' },
    )
    io.observe(sectionEl)

    return () => {
      alive = false
      cancelAnimationFrame(raf)
      cancelIdle(idle)
      io?.disconnect()
      ro?.disconnect()
      if (stage && mount) {
        stage.dispose()
        mount.release(stage.renderer)
      }
    }
  }, [])

  return (
    <section className="library" id="library" data-label="Library" ref={root} style={{ height: `${LIBRARY_VH}vh` }} aria-labelledby="library-title">
      <div className="library__stage" ref={stageEl}>
        <div className="library__night" ref={nightEl} data-theme="dark" aria-hidden="true" />
        <div className="library__sheet" ref={sheetEl} aria-hidden="true" />
        <svg className="library__svg library__svg--back" ref={back} aria-hidden="true" preserveAspectRatio="none" />
        <div className="library__host" ref={host} />
        <svg className="library__svg library__svg--front" ref={front} aria-hidden="true" preserveAspectRatio="none" />
        <div className="library__copy">
          <h2 className="library__lines h2" id="library-title">
            <span ref={lineA}>{LIBRARY_COPY.problem[0]}</span> <span className="soft" ref={lineB}>{LIBRARY_COPY.problem[1]}</span>
          </h2>
          <p className="library__answer h2" ref={answer}>
            {LIBRARY_COPY.answer}
          </p>
        </div>
        <div className="library__foot" ref={foot}>
          <p className="library__count label" aria-hidden="true">
            <span ref={count}>0</span> figures
          </p>
          <p className="library__source label">
            {LIBRARY_COPY.source}
          </p>
        </div>
      </div>
    </section>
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

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { mountCanvas } from '../three/studio'
import { loadClinic, type Clinic } from '../data'
import {
  CHAPTER_VH,
  chapterSpan,
  chapterStarts,
  DAY_MOMENTS,
  hourOf,
  landAt,
  playedAt,
  playedIndex,
  QUESTION,
  QUESTION_INK_FROM,
  scriptAt,
  STORY_CHAPTERS,
  storySpan,
  track,
  type ChapterId,
} from './script'
import { RENDERS, Stage } from './stage'
import { openingAllows, story } from './progress'
import { nearMargin } from '../components/useNear'
import { watchSize } from '../zoom'
import './story.css'

/** The home page's story (script.ts), scrolled chapter by chapter on one stage: the chapters it plays
 *  (`STORY_CHAPTERS`: Read, Populate and Place since 2026-12-07, Raise before them since 2026-12-08), each on the
 *  script's own stretch of the timeline
 *  (`playedAt`, `scriptAt`). Every chapter's copy is kept below in the script's order; a chapter the story does not
 *  play renders nothing (`Chapter`), so bringing it back is one line in script.ts. Until 2026-12-07 it came up under
 *  the opening on the drawing the opening filled with people and tilted it to show they are bodies, and set the
 *  question in big type (now a banner of its own: sections/QuestionBanner.tsx). */

/** vh of scroll per chapter (script.ts `CHAPTER_VH`): 110 since 2026-12-08, when Raise made the story four chapters;
 *  130 for three until then (390 vh). Place runs longer, its landed close-up held (`chapterSpan`, `PLACE.hold`): the
 *  story is 4.6 chapters, 506 vh, since that evening (440 vh until then). */
const CH = CHAPTER_VH
/** the story's length in chapters, and where each played chapter starts in it */
const SPAN = storySpan()
const STARTS = chapterStarts()

/** the veil over the stage while a chapter is set in big type: the question (script positions) */
const veil = track([
  [1.95, 0],
  [2.15, 0.9],
  [2.78, 0.9],
  [2.98, 0],
])

function numbers(c: Clinic): Record<string, number> {
  return {
    spaces: c.plan.spaces.length,
    doors: c.plan.doors.length,
    windows: c.plan.windows.length,
    depth: c.graph.max_depth,
    seenDesk: Math.round(c.example.routes_seen.desk * 100),
    seenCounter: Math.round(c.example.routes_seen.counter * 100),
  }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}

/** Screens ahead of the reader the story's stage is built: its build is one of the page's longest (the stage's
 *  constructor and its environment), so as far ahead as the library's (library/warm.ts). Wherever the page's order
 *  puts it (after How it works since the evening of 2026-12-07, after Values that afternoon; until then just under the
 *  opening, within this from the start), it is built once it comes this near and the opening allows. */
export const STORY_WARM_SCREENS = 8

/** Settled once the story is within STORY_WARM_SCREENS of the screen (`io` set to the observer, to be let go). */
function whenNear(el: Element, keep: (io: IntersectionObserver) => void): Promise<void> {
  return new Promise((go) => {
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        go()
      },
      { rootMargin: nearMargin(STORY_WARM_SCREENS) },
    )
    io.observe(el)
    keep(io)
  })
}

export default function Story() {
  const root = useRef<HTMLElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const chapters = useRef<HTMLDivElement>(null)
  const clock = useRef<HTMLDivElement>(null)
  const legend = useRef<HTMLDivElement>(null)
  const veilEl = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    let raf = 0
    let stage: Stage | null = null
    let mount: ReturnType<typeof mountCanvas> | null = null
    let unfit: (() => void) | null = null
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let near: IntersectionObserver | null = null
    let reachIo: IntersectionObserver | null = null
    ;(async () => {
      // built once it is near (wherever the page's order puts it), and once the opening's first play allows
      await whenNear(root.current!, (io) => (near = io))
      await openingAllows()
      const clinic = await loadClinic()
      const loader = new THREE.TextureLoader()
      const [fieldTex, pathTex, viewTex, ...renderTex] = await Promise.all([
        loader.loadAsync('/data/field.png'),
        loader.loadAsync('/data/path_activity.png'),
        loader.loadAsync('/data/exterior_visibility.png'),
        ...RENDERS.map((r) => loader.loadAsync(`/renders/${r.file}.png`)),
      ])
      if (!alive || !host.current || !overlay.current) return
      const values = numbers(clinic)
      for (const el of root.current!.querySelectorAll<HTMLElement>('[data-key]')) {
        const v = values[el.dataset.key!]
        if (v !== undefined) el.dataset.count = String(v)
        if (v !== undefined && el.dataset.fromKey) el.dataset.from = String(values[el.dataset.fromKey] ?? 0)
      }
      mount = mountCanvas(host.current, 'story__canvas')
      const built = await Stage.create(mount.canvas, overlay.current, clinic, { field: fieldTex, path: pathTex, view: viewTex }, renderTex)
      if (!alive) {
        built.dispose()
        mount.release(built.renderer)
        return
      }
      stage = built
      stage.reducedMotion = reduced.matches
      stage.nights = false
      const box = host.current
      const copy = chapters.current!.querySelector<HTMLElement>('.chapter > .card:not(.card--statement)')
      const fit = () => {
        stage!.resize(box.clientWidth, box.clientHeight)
        if (copy) stage!.copyRight = copy.getBoundingClientRect().right - box.getBoundingClientRect().left
      }
      unfit = watchSize(box, fit)

      const cards = Array.from(chapters.current!.querySelectorAll<HTMLElement>('[data-chapter]'))
      const counters = Array.from(root.current!.querySelectorAll<HTMLElement>('[data-count]'))
      // the Place chapter's figures, counted as they land
      const landings = Array.from(root.current!.querySelectorAll<HTMLElement>('[data-landed]'))
      const statements = Array.from(root.current!.querySelectorAll<HTMLElement>('[data-reveal]')).map((el) => ({
        el,
        range: el.dataset.reveal!.split(',').map(Number) as [number, number],
        words: Array.from(el.querySelectorAll<HTMLElement>('.word')),
      }))
      let shown = -1
      let last = performance.now()
      let active = -1
      let asleep = false
      let warm = false
      // whether the story is within the reach the tick wakes in (a screen above to half a screen below), and on which
      // side it lies when not, told by an observer: out of reach, the tick reads no box. Its box read in every frame,
      // anywhere on the page, laid the page out there and then over what the loops before it had moved: 1.1 ms of the
      // frame's 5.8 at the Plugins (measured 2026-12-08, the dev server, 1707 x 960 at 1.5x)
      const reach = { known: false, near: true, past: false }
      reachIo = new IntersectionObserver(
        (entries) => {
          const e = entries[entries.length - 1]
          reach.known = true
          reach.near = e.isIntersecting
          reach.past = e.boundingClientRect.bottom < 0
        },
        { rootMargin: '100% 0px 50% 0px' },
      )
      reachIo.observe(root.current!)
      const sleep = (past: boolean) => {
        if (story.get().inStory) story.set({ inStory: false })
        if (!asleep) for (const el of cards) el.style.visibility = 'hidden'
        asleep = true
        story.progress = past ? 1 : 0
      }
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick)
        const real = Math.min(0.5, (now - last) / 1000)
        const dt = Math.min(0.05, real)
        last = now
        if (reach.known && !reach.near) return sleep(reach.past)
        const rect = root.current!.getBoundingClientRect()
        const vh = window.innerHeight
        if (rect.bottom < -vh || rect.top > vh * 1.5) return sleep(rect.bottom < 0)
        asleep = false
        // P: through the chapters the story plays (0 to their count); sp: the script's position there, which the
        // copy's data-at and data-reveal and the veil are keyed to
        const P = Math.max(0, Math.min(SPAN - 0.001, (-rect.top + vh / 2) / ((CH / 100) * vh)))
        shown = shown < 0 || reduced.matches ? P : shown + (P - shown) * (1 - Math.exp(-real * 7.5))
        const s = playedAt(shown, STORY_CHAPTERS, reduced.matches)
        // the drop's catch-up read from the scroll itself, not the eased position that trails a fast reader: every
        // figure has landed by the time the stage scrolls away, however fast (script.ts PLACE.land)
        s.land = Math.max(s.land ?? 0, landAt(scriptAt(P)))
        const sp = scriptAt(shown)
        // drawn only while some of it is on the screen (and once as soon as it is built, so its first frame on screen
        // finds everything compiled): just below the opening it drew every frame behind it, a fifth of the opening's
        // frame rate on an integrated GPU
        if ((rect.top < vh && rect.bottom > 0) || !warm) {
          stage!.frame(s, dt, real)
          warm = true
        }

        if (veilEl.current) veilEl.current.style.opacity = veil(sp).toFixed(3)

        for (const el of cards) {
          const i = Number(el.dataset.chapter)
          // from half a chapter into it to half a chapter before its end (its middle, but in Place, held longer)
          const d = Math.max(0, STARTS[i] + 0.5 - P, P - (STARTS[i] + chapterSpan(STORY_CHAPTERS[i]) - 0.5))
          const o = 1 - smooth((d - 0.26) / 0.2)
          el.style.opacity = o.toFixed(3)
          el.style.visibility = o < 0.01 ? 'hidden' : 'visible'
        }
        // big type, a word at a time as the reader scrolls through it
        for (const st of statements) {
          const k = clamp01((sp - st.range[0]) / (st.range[1] - st.range[0]))
          const n = st.words.length
          st.words.forEach((w, i) => {
            const o = (0.14 + 0.86 * smooth((k - (i / n) * 0.8) / 0.2)).toFixed(3)
            if (w.style.opacity !== o) w.style.opacity = o
          })
        }
        for (const el of counters) {
          const at = Number(el.dataset.at)
          const dur = Number(el.dataset.dur ?? 0.35)
          const from = Number(el.dataset.from ?? 0)
          const to = Number(el.dataset.count)
          const k = smooth((sp - at) / dur)
          const v = from + (to - from) * k
          const txt = el.dataset.fixed ? v.toFixed(Number(el.dataset.fixed)) : Math.round(v).toString()
          if (el.textContent !== txt) el.textContent = txt
        }
        for (const el of landings) {
          const txt = String(stage!.landed)
          if (el.textContent !== txt) el.textContent = txt
        }
        if (clock.current) {
          const on = s.day >= 0 ? smooth(Math.min(s.day * 12, (1 - s.day) * 12, 1)) : 0
          clock.current.style.opacity = on.toFixed(3)
          if (on > 0) {
            const h = hourOf(s.day)
            const hh = Math.floor(h) % 24
            const mm = Math.floor(((h % 1) * 60) / 15) * 15
            const moment = [...DAY_MOMENTS].reverse().find((m) => h >= m.at - 0.6) ?? DAY_MOMENTS[0]
            clock.current.querySelector('.clock__time')!.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
            clock.current.querySelector('.clock__label')!.textContent = moment.label
            ;(clock.current.querySelector('.clock__bar') as HTMLElement).style.transform = `scaleX(${s.day.toFixed(4)})`
          }
        }
        if (legend.current) legend.current.style.opacity = (s.routes * (1 - s.render)).toFixed(3)
        const scrim = window.innerWidth < 900 ? 1 : Math.min(1, s.cam.shift / 0.12)
        root.current!.style.setProperty('--scrim-k', scrim.toFixed(3))
        const idx = playedIndex(P)
        const inStory = rect.bottom > vh * 0.5
        const cur = story.get()
        if (idx !== active || cur.inStory !== inStory) {
          active = idx
          story.set({ chapter: idx, inStory })
        }
        story.progress = P / SPAN
      }
      raf = requestAnimationFrame(tick)
      requestAnimationFrame(() => {
        mount?.canvas.classList.add('is-ready')
        root.current?.classList.add('is-live')
      })
    })().catch(() => {
      // without the clinic the copy still reads, over the paper
      root.current?.classList.add('is-live')
    })
    return () => {
      alive = false
      ;(near as IntersectionObserver | null)?.disconnect()
      ;(reachIo as IntersectionObserver | null)?.disconnect()
      cancelAnimationFrame(raf)
      unfit?.()
      if (stage && mount) {
        stage.dispose()
        mount.release(stage.renderer)
      }
    }
  }, [])

  return (
    <section className="story" ref={root} style={{ height: `${SPAN * CH}vh` }} aria-label="How it works">
      <div className="story__stage">
        <div className="story__host" ref={host} />
        <div className="story__veil" ref={veilEl} aria-hidden="true" />
        <div className="story__overlay" ref={overlay} aria-hidden="true" />
        <div className="clock" ref={clock} aria-hidden="true">
          <span className="clock__time">07:00</span>
          <span className="clock__label">Morning rounds</span>
          <span className="clock__track">
            <span className="clock__bar" />
          </span>
        </div>
        <div className="legend" ref={legend} aria-hidden="true">
          <span>
            <i className="legend__seen" /> In the nurse's view
          </span>
          <span>
            <i className="legend__unseen" /> Out of it
          </span>
        </div>
      </div>

      <div className="story__chapters" ref={chapters}>
        {/* each chapter's copy in the script's order; only those the story plays are on the page (STORY_CHAPTERS) */}
        {/* no copy: the drawing the opening filled, seen close, tilting up */}
        <Chapter id="open" bare />

        <Chapter id="pose">
          <h2 className="h2">
            Poses come from the space.
            <span className="soft">
              {' '}
              The brief says what they are doing; the space says how. At a counter, they lean on it. On a bench, they sit.
              On an exam table, they lie.
            </span>
          </h2>
        </Chapter>

        <Chapter id="question" statement>
          <h2 className="statement" data-reveal="2.08,2.52">
            {QUESTION.split(' ').map((w, i) => (
              <span key={i} className={`word${i >= QUESTION_INK_FROM ? ' word--ink' : ''}`}>
                {w}{' '}
              </span>
            ))}
          </h2>
        </Chapter>

        <Chapter id="perceive">
          <h2 className="h2">
            Then they look back.
            <span className="soft"> Each figure reports what it can see from where it stands.</span>
          </h2>
          <div className="question">
            <span className="label">Question</span>
            <p>Can the nurse at the front desk see the routes a patient takes from the entrance?</p>
          </div>
          <div className="stats">
            <div className="stat">
              <span className="stat__num stat__num--accent">
                <span data-key="seenDesk" data-count="0" data-at="3.72" data-dur="0.2">
                  0
                </span>
                %
              </span>
              <span className="stat__cap">of the patient's routes fall in the nurse's view: a wall stands between them</span>
            </div>
          </div>
        </Chapter>

        <Chapter id="revise">
          <h2 className="h2">
            Open the wall. Ask again.
            <span className="soft">
              {' '}
              Take out the wall between reception and the waiting room, and put a counter in the opening. The answer comes
              back before the change is drawn.
            </span>
          </h2>
          <div className="stats">
            <div className="stat">
              <span className="stat__num stat__num--accent">
                <span data-key="seenCounter" data-from-key="seenDesk" data-count="0" data-from="0" data-at="4.2" data-dur="0.4">
                  0
                </span>
                %
              </span>
              <span className="stat__cap">of the same routes seen from the counter</span>
            </div>
          </div>
        </Chapter>

        <Chapter id="animate">
          <h2 className="h2">
            A day, not a snapshot.
            <span className="soft"> Staff arrive, morning clinic, after hours. The same figures, posed for every moment.</span>
          </h2>
        </Chapter>

        <Chapter id="render">
          <h2 className="h2">
            Drawn as your people.
            <span className="soft"> A photoreal person seen from straight above, dressed as you describe, laid on the plan.</span>
          </h2>
          <div className="renders">
            <figure className="renders__pair">
              <img src="/renders/248d60ed0d3a28af8c8cd1ef.ref.png" alt="A posed mannequin seen from above" loading="lazy" />
              <span className="renders__arrow" aria-hidden="true">
                →
              </span>
              <img src="/renders/248d60ed0d3a28af8c8cd1ef.png" alt="The same pose rendered as a boy, seen from above" loading="lazy" />
            </figure>
          </div>
        </Chapter>

        <Chapter id="problem">
          <h2 className="h2 h2--big">
            Every other drawing gets the same people.
            <span className="soft"> Cut-outs: one body, one pose, placed by hand, blind to the space they stand in.</span>
          </h2>
          <div className="stats">
            <div className="stat">
              <span className="stat__num">
                <span data-count="65" data-at="7.15" data-dur="0.3">
                  0
                </span>
                %
              </span>
              <span className="stat__cap">of 20 people we surveyed spend more than 30 minutes populating each drawing</span>
            </div>
          </div>
        </Chapter>

        <Chapter id="raise">
          {/* no label over the caption since 2026-12-09 (the author's ask; "One clinic, start to finish" for a day) */}
          {/* the author's words since 2026-12-09, saved with the text editor, set in the story's two tones (until then "It
              stands the drawing up." over "Its heights come from the building model behind it: walls rise to the plan's
              cut, sills, counters and benches to their own.") */}
          <h2 className="h2">
            Open any drawing.
            <span className="soft"> Choose what is important to you.</span>
          </h2>
        </Chapter>

        <Chapter id="read">
          {/* the author's since 2026-12-09 (until then "It reads the drawing." over "Rooms, doors, windows and the way in,
              found in the model itself, and how many doors each room lies from the front door.") */}
          <h2 className="h2">
            Automatic parsing reads most drawings:
            <span className="soft"> spaces, doors, windows and walls.</span>
          </h2>
          <div className="stats stats--row">
            <Stat k="spaces" at={9.3} cap="spaces" />
            <Stat k="doors" at={9.35} cap="doors" />
            <Stat k="windows" at={9.4} cap="windows" />
            <Stat k="depth" at={9.5} cap="doors deep, at most" />
          </div>
        </Chapter>

        <Chapter id="populate">
          {/* the author's since 2026-12-09 (until then "It finds each a place." over "Figures arrive where the drawing
              supports a body: near movement, with a view out.") */}
          <h2 className="h2">
            Spatial analysis layers are calculated and balanced automatically.
            <span className="soft"> Fine-tuned by you.</span>
          </h2>
        </Chapter>

        <Chapter id="place">
          {/* the author's since 2026-12-09 (until then "Then they fall into place." over "The likeliest floor first, every
              body on a spot the drawing gave it. None placed by hand."; earlier that day "You provide written context."
              over "The spatial analysis suggests where.") */}
          <h2 className="h2">
            Describe your entourage in a prompt.
            <span className="soft"> The spatial analysis does the rest.</span>
          </h2>
          <div className="stats stats--row">
            <div className="stat">
              <span className="stat__num">
                {/* counted as they land (the stage's count) */}
                <span data-landed="">0</span>
              </span>
              <span className="stat__cap">figures placed</span>
            </div>
            {/* counted up 11.16 to 11.46, as the first land in the close-up, done well before the hold (from 11.6;
                the stage pinned to about 12.15) */}
            <Stat n={5} at={11.16} cap="body types" />
          </div>
        </Chapter>
      </div>
    </section>
  )
}

/** A chapter of the story: on the page only if the story plays it (`STORY_CHAPTERS`), numbered by its place among
 *  those it plays (the cards fade by it), as long as its `chapterSpan`; `bare`, a stretch of scroll with no copy. One
 *  longer than a chapter (Place, its close-up held) pins its copy at the screen's middle once it gets there, until the
 *  stage leaves with it (story.css `.chapter--hold`). */
function Chapter(props: { id: ChapterId; children?: React.ReactNode; statement?: boolean; bare?: boolean }) {
  const i = STORY_CHAPTERS.indexOf(props.id)
  if (i < 0) return null
  const span = chapterSpan(props.id)
  const height = { height: `${CH * span}vh` }
  if (props.bare) return <article className="chapter" id={props.id} style={height} aria-hidden="true" />
  const card = (
    <div className={`card${props.statement ? ' card--statement' : ''}`} data-chapter={i}>
      {props.children}
    </div>
  )
  const held = span > 1
  return (
    <article className={`chapter${props.statement ? ' chapter--statement' : ''}${held ? ' chapter--hold' : ''}`} id={props.id} style={height}>
      {held ? (
        <div className="chapter__pin" style={{ marginTop: `${CH / 2}vh` }}>
          {card}
        </div>
      ) : (
        card
      )}
    </article>
  )
}

function Stat({ n, k, at, cap }: { n?: number; k?: string; at: number; cap: string }) {
  return (
    <div className="stat">
      <span className="stat__num">
        <span data-key={k} data-count={n ?? 0} data-at={at} data-dur="0.3">
          0
        </span>
      </span>
      <span className="stat__cap">{cap}</span>
    </div>
  )
}

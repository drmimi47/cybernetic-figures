import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { mountCanvas } from '../three/studio'
import { loadClinic, type Clinic } from '../data'
import { PROMISE_2 } from '../brand'
import { CHAPTERS, DAY_MOMENTS, hourOf, track } from './script'
import { CHAPTERS_NEXT, INTRO_S, OPEN, stateAtNext } from './scriptNext'
import { RENDERS, Stage } from './stage'
import { story } from './progress'
import { link } from '../components/Nav'
import './story.css'

/** The home page's story in another order, to try out (/next; scriptNext.ts): it opens by itself on the product's
 *  biggest promise, a brief typed over a plain drawing that fills with figures, and is then scrolled as the first
 *  order is. The same stage and the same chapters' copy, with two of them in big type. */

/** vh of scroll per chapter */
const CH = 130
const KEY_KINDS: [string, string][] = [
  ['waiting', 'waiting'],
  ['corridor', 'corridor'],
  ['office', 'office'],
  ['bath', 'washroom'],
  ['storage', 'storage'],
  ['other', 'other'],
]

const BRIEF =
  'A primary care clinic. Staff at the front desk and in the exam rooms, patients waiting, a child, and a wheelchair user.'
const TITLE = 'Let us populate your drawings.'
const QUESTION = 'What if your entourage could help you make better decisions?'
/** the question's words in the inks, from this one on */
const QUESTION_INK_FROM = 6

/** the veil over the stage while a chapter is set in big type: the question */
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
    placed: c.population.length,
    seenDesk: Math.round(c.example.routes_seen.desk * 100),
    seenCounter: Math.round(c.example.routes_seen.counter * 100),
  }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const smooth = (t: number) => {
  const c = clamp01(t)
  return c * c * (3 - 2 * c)
}
const span = (k: number, [a, b]: readonly [number, number]) => clamp01((k - a) / (b - a))

export default function StoryNext() {
  const root = useRef<HTMLElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const chapters = useRef<HTMLDivElement>(null)
  const clock = useRef<HTMLDivElement>(null)
  const legend = useRef<HTMLDivElement>(null)
  const prompt = useRef<HTMLDivElement>(null)
  const typed = useRef<HTMLSpanElement>(null)
  const hero = useRef<HTMLDivElement>(null)
  const veilEl = useRef<HTMLDivElement>(null)

  useEffect(() => {
    story.set({ chapters: CHAPTERS_NEXT, chapter: 0 })
    let alive = true
    let raf = 0
    let stage: Stage | null = null
    let mount: ReturnType<typeof mountCanvas> | null = null
    let ro: ResizeObserver | null = null
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    ;(async () => {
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
      stage = new Stage(mount.canvas, overlay.current, clinic, { field: fieldTex, path: pathTex, view: viewTex }, renderTex)
      stage.reducedMotion = reduced.matches
      const box = host.current
      const copy = chapters.current!.querySelector<HTMLElement>('.chapter > .card:not(.card--wide):not(.card--statement)')
      const fit = () => {
        stage!.resize(box.clientWidth, box.clientHeight)
        if (copy) stage!.copyRight = copy.getBoundingClientRect().right - box.getBoundingClientRect().left
      }
      ro = new ResizeObserver(fit)
      ro.observe(box)
      fit()

      const cards = Array.from(chapters.current!.querySelectorAll<HTMLElement>('[data-chapter]'))
      const counters = Array.from(root.current!.querySelectorAll<HTMLElement>('[data-count]'))
      const statements = Array.from(root.current!.querySelectorAll<HTMLElement>('[data-reveal]')).map((el) => ({
        el,
        range: el.dataset.reveal!.split(',').map(Number) as [number, number],
        words: Array.from(el.querySelectorAll<HTMLElement>('.word')),
      }))
      const button = prompt.current?.querySelector<HTMLElement>('.prompt__go')
      let shown = -1
      let last = performance.now()
      let active = -1
      let asleep = false
      // the opening: played by time from here, hurried on by the scroll, never played backwards
      let intro = reduced.matches ? 1 : 0
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick)
        const real = Math.min(0.5, (now - last) / 1000)
        const dt = Math.min(0.05, real)
        last = now
        const rect = root.current!.getBoundingClientRect()
        const vh = window.innerHeight
        if (rect.bottom < -vh || rect.top > vh * 1.5) {
          if (story.get().inStory) story.set({ inStory: false, dark: false })
          if (!asleep) for (const el of cards) el.style.visibility = 'hidden'
          asleep = true
          story.progress = rect.bottom < 0 ? 1 : 0
          intro = 1
          return
        }
        asleep = false
        const P = Math.max(0, Math.min(CHAPTERS_NEXT.length - 0.001, (-rect.top + vh / 2) / ((CH / 100) * vh)))
        if (P > 1) intro = 1
        else if (intro < 1) intro = Math.min(1, intro + (real / INTRO_S) * (P > 0.47 ? 6 : 1))
        shown = shown < 0 || reduced.matches ? P : shown + (P - shown) * (1 - Math.exp(-real * 7.5))
        const s = stateAtNext(shown, intro)
        stage!.frame(s, dt, real)

        // the opening: the brief typed in the middle of the screen, its button pressed, then away; the title after
        if (prompt.current && typed.current) {
          const n = Math.round(BRIEF.length * span(intro, OPEN.type))
          const txt = BRIEF.slice(0, n)
          if (typed.current.textContent !== txt) typed.current.textContent = txt
          const on = smooth(intro / 0.04) * (1 - smooth(span(intro, OPEN.away)))
          prompt.current.style.opacity = on.toFixed(3)
          prompt.current.style.visibility = on < 0.01 ? 'hidden' : 'visible'
          prompt.current.style.transform = `translate(-50%, -50%) scale(${(0.96 + 0.04 * on).toFixed(4)})`
          button?.classList.toggle('is-pressed', intro >= OPEN.press[0] && intro < OPEN.away[1])
        }
        if (hero.current) {
          const o = smooth(span(intro, OPEN.title)) * (1 - smooth((P - 0.75) / 0.25))
          hero.current.style.opacity = o.toFixed(3)
          hero.current.style.visibility = o < 0.01 ? 'hidden' : 'visible'
          hero.current.style.transform = `translateY(${((1 - smooth(span(intro, OPEN.title))) * 18).toFixed(1)}px)`
        }
        if (veilEl.current) veilEl.current.style.opacity = veil(shown).toFixed(3)

        for (const el of cards) {
          const i = Number(el.dataset.chapter)
          if (i === 0) continue
          const d = Math.abs(P - (i + 0.5))
          const o = 1 - smooth((d - 0.26) / 0.2)
          el.style.opacity = o.toFixed(3)
          el.style.visibility = o < 0.01 ? 'hidden' : 'visible'
        }
        // big type, a word at a time as the reader scrolls through it
        for (const st of statements) {
          const k = clamp01((shown - st.range[0]) / (st.range[1] - st.range[0]))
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
          const k = smooth((shown - at) / dur)
          const v = from + (to - from) * k
          const txt = el.dataset.fixed ? v.toFixed(Number(el.dataset.fixed)) : Math.round(v).toString()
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
        root.current!.style.setProperty('--scrim-top', s.top.toFixed(3))
        const dark = s.day >= 0 && (hourOf(s.day) > 20.4 || hourOf(s.day) < 6.3)
        root.current!.classList.toggle('is-dark', dark)
        const idx = Math.min(CHAPTERS_NEXT.length - 1, Math.floor(P))
        const inStory = rect.bottom > vh * 0.5
        const cur = story.get()
        if (idx !== active || cur.dark !== dark || cur.inStory !== inStory) {
          active = idx
          story.set({ chapter: idx, dark, inStory })
        }
        story.progress = P / CHAPTERS_NEXT.length
      }
      raf = requestAnimationFrame(tick)
      requestAnimationFrame(() => mount?.canvas.classList.add('is-ready'))
    })()
    return () => {
      alive = false
      cancelAnimationFrame(raf)
      ro?.disconnect()
      story.set({ chapters: CHAPTERS })
      if (stage && mount) {
        stage.dispose()
        mount.release(stage.renderer)
      }
    }
  }, [])

  return (
    <section className="story story--next" ref={root} style={{ height: `${CHAPTERS_NEXT.length * CH}vh` }} aria-label="How it works">
      <div className="story__stage">
        <div className="story__host" ref={host} />
        <div className="story__veil" ref={veilEl} aria-hidden="true" />
        <div className="story__overlay" ref={overlay} aria-hidden="true" />
        <div className="prompt" ref={prompt} aria-hidden="true">
          <span className="prompt__field">
            <span className="prompt__text" ref={typed} />
            <span className="prompt__caret" />
          </span>
          <span className="prompt__go">Populate</span>
        </div>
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
        <article className="chapter chapter--hero" id="open" style={{ height: `${CH}vh` }}>
          <div className="hero" data-chapter="0" ref={hero}>
            <h1 className="hero__title hero__title--next">
              {TITLE}
              <span className="soft"> {PROMISE_2}</span>
            </h1>
            <div className="hero__actions">
              <a className="btn btn--accent" href="/next#pose" onClick={link('/next#pose')}>
                See it work
                <span aria-hidden="true">↓</span>
              </a>
              <a className="btn btn--ghost" href="/manifesto" onClick={link('/manifesto')}>
                Read the manifesto
              </a>
            </div>
          </div>
        </article>

        <Chapter i={1} id="pose">
          <h2 className="h2">
            Poses come from the space.
            <span className="soft">
              {' '}
              At a counter, they lean on it. On a bench, they sit. On an exam table, they lie. In a corridor, they walk.
            </span>
          </h2>
          <p className="stat__cap pose-cap">
            Under the porcelain, a skeleton of <strong>18 keypoints</strong>: its left in orange, its right in blue.
          </p>
        </Chapter>

        <Chapter i={2} id="question" statement>
          <h2 className="statement" data-reveal="2.08,2.52">
            {QUESTION.split(' ').map((w, i) => (
              <span key={i} className={`word${i >= QUESTION_INK_FROM ? ' word--ink' : ''}`}>
                {w}{' '}
              </span>
            ))}
          </h2>
        </Chapter>

        <Chapter i={3} id="perceive">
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

        <Chapter i={4} id="revise">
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

        <Chapter i={5} id="animate">
          <h2 className="h2">
            A day, not a snapshot.
            <span className="soft"> Staff arrive, morning clinic, after hours. The same figures, posed for every moment.</span>
          </h2>
        </Chapter>

        <Chapter i={6} id="render">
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

        <Chapter i={7} id="problem">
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

        <Chapter i={8} id="read">
          <h2 className="h2">
            It reads the drawing.
            <span className="soft">
              {' '}
              Rooms, doors, windows and the way in, found in the model itself, and how many doors each room lies from the
              front door.
            </span>
          </h2>
          <div className="stats stats--row">
            <Stat k="spaces" at={8.3} cap="spaces" />
            <Stat k="doors" at={8.35} cap="doors" />
            <Stat k="windows" at={8.4} cap="windows" />
            <Stat k="depth" at={8.5} cap="doors deep, at most" />
          </div>
          <p className="stat__cap key">
            {KEY_KINDS.map(([k, label]) => (
              <span key={k} className="key__item">
                <i className={`key__dot key__dot--${k}`} />
                {label}
              </span>
            ))}
          </p>
        </Chapter>

        <Chapter i={9} id="populate">
          <h2 className="h2">
            It finds each a place.
            <span className="soft"> Figures arrive where the drawing supports a body: near movement, with a view out.</span>
          </h2>
          <p className="stat__cap key">
            <span className="key__item">
              <i className="key__line key__line--trip" />
              trips between every pair of rooms
            </span>
            <span className="key__item">
              <i className="key__swatch key__swatch--view" />
              views out of the windows
            </span>
          </p>
          <div className="stats stats--row">
            <Stat k="placed" at={9.52} cap="figures placed" />
            <Stat n={5} at={9.57} cap="body types" />
          </div>
        </Chapter>
      </div>
    </section>
  )
}

function Chapter(props: { i: number; id: string; children: React.ReactNode; wide?: boolean; statement?: boolean }) {
  const kind = props.statement ? ' card--statement' : props.wide ? ' card--wide' : ''
  return (
    <article className={`chapter${props.statement ? ' chapter--statement' : ''}`} id={props.id} style={{ height: `${CH}vh` }}>
      <div className={`card${kind}`} data-chapter={props.i}>
        {props.children}
      </div>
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

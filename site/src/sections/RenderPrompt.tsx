import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type Dispatch,
  type KeyboardEvent,
  type PointerEvent,
  type SetStateAction,
} from 'react'
import { WARM_MARGIN } from '../components/useNear'
import { LOOKS, lookSrc, nearestStop, stepLook } from './renderStyles'
import { withCommand } from '../zoom'
import './render-prompt.css'

/** What v1's Render stage told the image model about a posed figure, for three of the household's figures: the posed
 *  mannequin from straight above, wiped across to the person that came back, and the few phrases written for that
 *  figure; the whole prompt, verbatim and tinted by where its words come from, behind a button
 *  (public/data/render_prompts.json, scripts/export_render_prompts.py). The renders and the prompts are v1's, unchanged.
 *
 *  The mannequin is the site's own, the lay figure, not the picture v1 sent (its own mannequin on chroma green,
 *  public/renders/<key>.ref1.png, shown here until 2026-12-03): posed as the Plugins section's Render window poses it
 *  on the same render (render/household.ts `poseAs`, `standOf`, household.json's adjustments) and drawn from straight
 *  above in the render's own square, on the section's paper, so the two line up across the wipe
 *  (public/renders/lay/, scripts/export_prompt_mannequins.mjs). The dots mark the parts the prompt places, where they
 *  are on that mannequin (public/renders/lay/lay.json: the head, a hand or a foot at the middle of what is seen of it
 *  from above, an elbow or a knee at its joint); they stay put across the wipe and sit on the render's person too. The
 *  positions the prompt gave, from v1's mannequin, are in the chips and the words. The dots are drawn here only: the
 *  images v1 sent carry none, and each part's position reaches the model as words. A slider beside the picture shows
 *  the person as rendered or as a sketch, an outline or a poché, each drawn from the render by a fixed filter
 *  (scripts/export_render_styles.py, renderStyles.ts); the wipe and the dots stay put. (Until 2026-12-02 the side
 *  picture sent was inset in the corner, the two halves were tagged Sent and Returned, and the household was shown on
 *  its plan below, public/data/household.json.) */

type Part = 'head' | 'l_hand' | 'r_hand' | 'l_elbow' | 'r_elbow' | 'l_knee' | 'r_knee' | 'l_foot' | 'r_foot'
type Kind = 'fixed' | 'plain' | 'type' | 'pose' | 'marks' | 'hidden' | 'style' | 'note' | 'break'
interface Segment {
  text: string
  kind: Kind
  marks?: Part[]
  label?: string
}
interface Mark {
  u?: number
  v?: number
  seen: boolean
}
interface Figure {
  key: string
  who: string
  short: string
  brief: { phrase: string; word: string; pose: string }
  type: string
  style: string
  note: string
  model: string
  seconds: number
  chars: number
  marks: Partial<Record<Part, Mark>>
  segments: Segment[]
}
/** The site's mannequin as the section draws it for a figure (public/renders/lay/lay.json, its picture `laySrc`): for
 *  each part the prompt places, where that part is on it (% across, % down). */
interface LayFigure {
  key: string
  dots: Partial<Record<Part, { u: number; v: number }>>
}

const PARTS: Part[] = ['head', 'l_hand', 'r_hand', 'l_elbow', 'r_elbow', 'l_knee', 'r_knee', 'l_foot', 'r_foot']
const PART_NAME: Record<Part, string> = {
  head: 'head',
  l_hand: 'left hand',
  r_hand: 'right hand',
  l_elbow: 'left elbow',
  r_elbow: 'right elbow',
  l_knee: 'left knee',
  r_knee: 'right knee',
  l_foot: 'left foot',
  r_foot: 'right foot',
}
/** The keypoint palette (tokens.css --kp-*, three/keypoints.ts KP_COLOR): the figure's left warm, its right cool,
 *  the head in its own colour; a hand is the wrist, a foot the ankle. */
const partColor = (k: Part) => (k === 'head' ? 'var(--kp-face)' : k.startsWith('l_') ? 'var(--kp-left)' : 'var(--kp-right)')

const SOURCE: Record<Exclude<Kind, 'break' | 'plain'>, string> = {
  type: 'Type',
  pose: 'Measured pose',
  marks: 'Parts placed',
  hidden: 'Hidden',
  style: 'Style line',
  note: 'Note',
  fixed: 'The same in every prompt',
}

type Hot = { dot: Part } | { seg: number } | null
interface Handlers {
  onMouseEnter: () => void
  onMouseLeave: () => void
  onFocus: () => void
  onBlur: () => void
  onClick: () => void
}

/** Figures whose note is left out of the summary: the cooking parent's ("a Black person") named a category rather
 *  than how the person looks, and read badly on its own. Its words stay in the whole prompt, verbatim, since the
 *  picture was made from them; new words would need the figure rendered again. */
const NOTE_HIDDEN = new Set(['0e5eeee01bb481a2996b3956'])

const json = <T,>(url: string) => fetch(url).then((r) => r.json() as Promise<T>)
/** the posed mannequin's picture (scripts/export_prompt_mannequins.mjs) */
const laySrc = (key: string) => `/renders/lay/${key}.png`
const imagesOf = (key: string) => [laySrc(key), ...LOOKS.map((l) => lookSrc(key, l.id))]
const clamp = (x: number) => Math.max(0, Math.min(100, x))

/** On a phone the style slider is a row under the picture rather than a column beside it (render-prompt.css). */
const ROW = '(max-width: 640px)'
const onRowChange = (on: () => void) => {
  const mq = matchMedia(ROW)
  mq.addEventListener('change', on)
  return () => mq.removeEventListener('change', on)
}
const useRow = () =>
  useSyncExternalStore(
    onRowChange,
    () => matchMedia(ROW).matches,
    () => false,
  )

/** The posture in a line: the body's clause and the head's, each to its first comma (the rest stays in the prompt). */
function poseLine(fig: Figure): string {
  const pose = fig.segments.filter((s) => s.kind === 'pose' && s.marks?.length)
  const first = (s?: Segment) => s?.text.split(',')[0].trim()
  return [first(pose.find((s) => s.marks!.includes('l_knee'))), first(pose.find((s) => s.marks!.includes('head')))]
    .filter(Boolean)
    .join(' · ')
}

/** What reaches the image model, for three of the household's figures: the wipe from the posed mannequin to the person
 *  returned, the style slider beside it, the three figures to pick, and the few words written for the one picked, the
 *  whole prompt behind a button. In the Plugins section's Render card since 2026-12-07 (Plugins.tsx); `idBase`
 *  keeps its ids its own, and `row` lays the style slider as a row under the picture at any width (as a phone has it),
 *  so the picture keeps the card's width. Since the night of 2026-12-07 it is in the Render card's open view
 *  (Plugins.tsx `Sheet`), mounted as the card opens. `shown` false holds the mannequin's wipe into the person until it
 *  is shown (it was the Render card's back, face down, while the cards turned over). */
export function RenderSent({ idBase = 'rp', row = false, shown = true }: { idBase?: string; row?: boolean; shown?: boolean }) {
  const [figures, setFigures] = useState<Figure[] | null>(null)
  // each figure's parts on the posed mannequin, by its key
  const [lays, setLays] = useState<Record<string, LayFigure>>({})
  const [active, setActive] = useState(0)
  const [hot, setHot] = useState<Hot>(null)
  const [full, setFull] = useState(false)
  // where the returned person begins, in % of the picture's width from the left (100: all mannequin)
  const [cut, setCut] = useState(100)
  // the style the returned person is shown in (LOOKS' index); kept when another figure is picked
  const [look, setLook] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const touched = useRef(false)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    json<{ figures: Figure[] }>('/data/render_prompts.json').then((d) => setFigures(d.figures))
    json<{ figures: LayFigure[] }>('/renders/lay/lay.json').then((d) => setLays(Object.fromEntries(d.figures.map((f) => [f.key, f]))))
  }, [])

  // the other figures' images, fetched as the section comes near (WARM_SCREENS ahead), so a figure shows at once when
  // picked
  useEffect(() => {
    const el = root.current
    if (!el || !figures) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        for (const f of figures) for (const src of imagesOf(f.key)) new Image().src = src
      },
      { rootMargin: WARM_MARGIN },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [figures])

  // put away (`shown` false), the whole prompt folds away, so it is not left as tall as it was with it open
  useEffect(() => {
    if (!shown) setFull(false)
  }, [shown])

  // the section's one moment: when the picture first comes into view, the mannequin is wiped into the person and back
  // to the middle, then it is the reader's to drag
  useEffect(() => {
    const el = stage.current
    if (!el || !shown) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setCut(50)
      return
    }
    let raf = 0
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        const t0 = performance.now()
        const inOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
        const step = (now: number) => {
          if (touched.current) return
          const t = (now - t0) / 1000 - 0.4
          if (t < 1.4) setCut(100 - 100 * inOut(Math.max(0, t) / 1.4))
          else if (t < 1.8) setCut(0)
          else if (t < 2.7) setCut(50 * inOut((t - 1.8) / 0.9))
          else return setCut(50)
          raf = requestAnimationFrame(step)
        }
        raf = requestAnimationFrame(step)
      },
      { threshold: 0.6 },
    )
    io.observe(el)
    return () => {
      io.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [figures, shown])

  const fig = figures?.[active] ?? null
  const pick = (i: number) => {
    setActive(i)
    setHot(null)
  }
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!figures || withCommand(e)) return // Ctrl/Cmd chords (the page zoom among them) are the browser's
    const n = figures.length
    const next =
      e.key === 'ArrowRight' ? (active + 1) % n : e.key === 'ArrowLeft' ? (active + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1
    if (next < 0) return
    e.preventDefault()
    pick(next)
    tabs.current[next]?.focus()
  }

  // dragging across the picture moves the cut; the dots stay buttons of their own
  const cutAt = (x: number) => {
    const r = stage.current?.getBoundingClientRect()
    if (r) setCut(clamp(((x - r.left) / r.width) * 100))
  }
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.rp-dot')) return
    touched.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    cutAt(e.clientX)
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) cutAt(e.clientX)
  }
  const onSliderKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (withCommand(e)) return // Ctrl/Cmd chords (the page zoom among them) are the browser's
    const by = e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -5 : e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 5 : 0
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? 100 : by ? clamp(cut + by) : null
    if (to == null) return
    e.preventDefault()
    touched.current = true
    setCut(to)
  }

  // what is lit: a dot or a part's chip lights the other, and the words that place it; a phrase lights its parts
  const { litParts, litSegs } = useMemo(() => {
    const parts = new Set<Part>()
    const segs = new Set<number>()
    if (fig && hot && 'dot' in hot) {
      parts.add(hot.dot)
      fig.segments.forEach((s, i) => {
        if ((s.kind === 'marks' || s.kind === 'hidden') && s.marks?.length === 1 && s.marks[0] === hot.dot) segs.add(i)
      })
    } else if (fig && hot && 'seg' in hot) {
      segs.add(hot.seg)
      for (const k of fig.segments[hot.seg]?.marks ?? []) parts.add(k)
    }
    return { litParts: parts, litSegs: segs }
  }, [fig, hot])

  const when = (h: Hot): Handlers => ({
    onMouseEnter: () => setHot(h),
    onMouseLeave: () => setHot(null),
    onFocus: () => setHot(h),
    onBlur: () => setHot(null),
    onClick: () => setHot(h),
  })
  const placed = fig ? PARTS.filter((k) => fig.marks[k]?.seen && fig.marks[k]!.u != null && fig.marks[k]!.v != null) : []
  const hidden = fig ? PARTS.filter((k) => fig.marks[k] && !placed.includes(k)) : []
  const returned = fig ? `The person that came back for ${fig.who.toLowerCase()} ${fig.short}, from straight above` : ''
  const posed = fig ? `The mannequin posed as ${fig.who.toLowerCase()} ${fig.short}, from straight above` : ''

  const id = (k: string) => `${idBase}-${k}`
  return (
    <div className={`rp-sent${row ? ' rp-sent--row' : ''}`} ref={root}>
      {figures && fig ? (
        <div className="rp-stagegrid">
          <figure className="rp-stagecol">
            <div className="rp-stagerow">
              <div
                ref={stage}
                className="rp-wipe"
                role="tabpanel"
                id={id('stage')}
                aria-labelledby={id(`tab-${active}`)}
                onPointerDown={onDown}
                onPointerMove={onMove}
              >
                <div className="rp-wipe__fade" key={fig.key}>
                  <img
                    className="rp-wipe__posed"
                    src={laySrc(fig.key)}
                    width={1024}
                    height={1024}
                    decoding="async"
                    draggable={false}
                    alt={posed}
                  />
                  {/* the person in each style, stacked; the one chosen shows (a short crossfade between) */}
                  <div className="rp-wipe__back" style={{ clipPath: `inset(0 0 0 ${cut}%)` }}>
                    {LOOKS.map((l, i) => (
                      <img
                        key={l.id}
                        className={`rp-wipe__look${i === look ? ' is-on' : ''}`}
                        src={lookSrc(fig.key, l.id)}
                        width={768}
                        height={768}
                        decoding="async"
                        loading={i === look ? undefined : 'lazy'}
                        draggable={false}
                        aria-hidden={i === look ? undefined : true}
                        alt={i === look ? `${returned}${l.drawn ? `, ${l.drawn} from the render` : ''}` : ''}
                      />
                    ))}
                  </div>
                </div>
                <div className="rp-wipe__bar" style={{ left: `${cut}%` }}>
                  <div
                    className="rp-wipe__knob"
                    role="slider"
                    tabIndex={0}
                    aria-label="Posed mannequin, or person returned"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(cut)}
                    aria-valuetext={`${Math.round(100 - cut)}% person`}
                    onKeyDown={onSliderKey}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M9 7l-5 5 5 5M15 7l5 5-5 5" />
                    </svg>
                  </div>
                </div>
                <Dots fig={fig} at={lays[fig.key]?.dots ?? {}} lit={litParts} handlers={(k) => when({ dot: k })} />
              </div>
              <LookSlider at={look} onPick={setLook} row={row} />
            </div>
          </figure>

          <div className="rp-told">
            <div className="rp-pick" role="tablist" aria-label="Figures from one household">
              {figures.map((f, i) => (
                <button
                  key={f.key}
                  ref={(el) => {
                    tabs.current[i] = el
                  }}
                  type="button"
                  role="tab"
                  id={id(`tab-${i}`)}
                  aria-selected={i === active}
                  aria-controls={id('stage')}
                  tabIndex={i === active ? 0 : -1}
                  className={`rp-pick__btn${i === active ? ' is-on' : ''}`}
                  onClick={() => pick(i)}
                  onKeyDown={onTabKey}
                >
                  <span className="rp-pick__face" aria-hidden="true">
                    <img src={`/renders/${f.key}.png`} alt="" width={768} height={768} decoding="async" />
                  </span>
                  <span className="rp-pick__who">
                    {f.who}
                    <small>{f.short}</small>
                  </span>
                </button>
              ))}
            </div>

            <dl className="rp-words" key={fig.key}>
              <div className="rp-word rp-word--type" style={{ '--i': 0 } as CSSProperties}>
                <dt>Who</dt>
                <dd>
                  <span className="rp-word__q">{fig.segments.find((s) => s.kind === 'type')?.text}</span>
                </dd>
              </div>
              <div className="rp-word rp-word--pose" style={{ '--i': 1 } as CSSProperties}>
                <dt>Pose</dt>
                <dd>
                  <span className="rp-word__q">{poseLine(fig)}</span>
                </dd>
              </div>
              <div className="rp-word rp-word--marks" style={{ '--i': 2 } as CSSProperties}>
                <dt>Where</dt>
                <dd>
                  <ul className="rp-places">
                    {placed.map((k) => {
                      const m = fig.marks[k]!
                      return (
                        <li key={k}>
                          <button
                            type="button"
                            className={`rp-place${litParts.has(k) ? ' is-hot' : ''}`}
                            style={{ '--part': partColor(k) } as CSSProperties}
                            aria-label={`${PART_NAME[k]} at ${m.u}% across, ${m.v}% down`}
                            {...when({ dot: k })}
                          >
                            <i aria-hidden="true" />
                            {PART_NAME[k]} <b>{m.u}, {m.v}</b>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                  <small>
                    % across, % down.
                    {hidden.length > 0 && <> Hidden: {hidden.map((k) => PART_NAME[k]).join(', ')}.</>}
                  </small>
                </dd>
              </div>
              <div className="rp-word rp-word--style" style={{ '--i': 3 } as CSSProperties}>
                <dt>Wearing</dt>
                <dd>
                  <span className="rp-word__q">{fig.style}</span>
                </dd>
              </div>
              {fig.note && !NOTE_HIDDEN.has(fig.key) && (
                <div className="rp-word rp-word--note" style={{ '--i': 4 } as CSSProperties}>
                  <dt>Look</dt>
                  <dd>
                    <span className="rp-word__q">{fig.note}</span>
                  </dd>
                </div>
              )}
            </dl>

            <p className="rp-rest">
              <button type="button" className="btn btn--ghost btn--sm rp-rest__btn" aria-expanded={full} aria-controls={id('full')} onClick={() => setFull((v) => !v)}>
                {full ? 'Hide the whole prompt' : 'Read the whole prompt'}
              </button>
            </p>
          </div>

          {full && (
            <div className="rp-full" id={id('full')}>
              <p className="rp-prompt__text">
                {fig.segments.map((s, i) => (
                  <Seg key={`${fig.key}-${i}`} s={s} lit={litSegs.has(i)} handlers={when({ seg: i })} />
                ))}
              </p>
              <ul className="rp-key" aria-label="Where the words come from">
                {(['type', 'pose', 'marks', 'hidden', 'style', 'note', 'fixed'] as const).map((k) => (
                  <li key={k}>
                    <i className={`rp-key__sw rp-key__sw--${k}`} aria-hidden="true" />
                    {SOURCE[k]}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <p className="rp-meta">Loading the three figures…</p>
      )}
    </div>
  )
}

/** The style slider beside the picture: one stop per style, top to bottom (a row under the picture on a phone). Its
 *  stops' names are part of it: a click on one picks it, a drag along it snaps to the nearest, and the arrow keys,
 *  Home and End step it. */
function LookSlider({ at, onPick, row: asRow = false }: { at: number; onPick: Dispatch<SetStateAction<number>>; row?: boolean }) {
  const row = useRow() || asRow
  const ticks = useRef<(HTMLSpanElement | null)[]>([])
  const pickAt = (x: number, y: number) => {
    const centres = ticks.current.map((el) => {
      const r = el?.getBoundingClientRect()
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: Infinity, y: Infinity }
    })
    onPick(nearestStop(x, y, centres))
  }
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pickAt(e.clientX, e.clientY)
  }
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) pickAt(e.clientX, e.clientY)
  }
  // stepped from the value as it stands, so keys pressed faster than a render each count
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (withCommand(e)) return // Ctrl/Cmd chords (the page zoom among them) are the browser's
    const key = e.key
    if (stepLook(0, key) == null) return
    e.preventDefault()
    onPick((now) => stepLook(now, key) ?? now)
  }
  return (
    <div
      className="rp-look"
      role="slider"
      tabIndex={0}
      aria-label="Style of the person returned"
      aria-orientation={row ? 'horizontal' : 'vertical'}
      aria-valuemin={0}
      aria-valuemax={LOOKS.length - 1}
      aria-valuenow={at}
      aria-valuetext={LOOKS[at].name}
      style={{ '--at': at, '--n': LOOKS.length } as CSSProperties}
      onKeyDown={onKey}
      onPointerDown={onDown}
      onPointerMove={onMove}
    >
      <span className="rp-look__track" aria-hidden="true" />
      <span className="rp-look__thumb" aria-hidden="true" />
      {LOOKS.map((l, i) => (
        <span key={l.id} className={`rp-look__stop${i === at ? ' is-on' : ''}`}>
          <span
            className="rp-look__tick"
            ref={(el) => {
              ticks.current[i] = el
            }}
          />
          <span className="rp-look__name">{l.name}</span>
        </span>
      ))}
    </div>
  )
}

/** The parts the prompt places, each where it is on the posed mannequin (`at`, from lay.json), so the dot sits on the
 *  mannequin's part and, across the wipe, on the person's: each a button that lights its chip and words. Its tag names
 *  the part; the position the prompt gave it is in its chip. */
function Dots({
  fig,
  at,
  lit,
  handlers,
}: {
  fig: Figure
  at: LayFigure['dots']
  lit: Set<Part>
  handlers: (k: Part) => Handlers
}) {
  return (
    <div className="rp-dots">
      {PARTS.map((k) => {
        const p = at[k]
        if (!fig.marks[k]?.seen || !p) return null
        const style = { left: `${p.u}%`, top: `${p.v}%`, '--part': partColor(k) } as CSSProperties
        return (
          <button
            key={k}
            type="button"
            className={`rp-dot${lit.has(k) ? ' is-hot' : ''}${p.v < 16 ? ' rp-dot--top' : ''}`}
            style={style}
            aria-label={PART_NAME[k]}
            {...handlers(k)}
          >
            {lit.has(k) && <span className="rp-dot__tag">{PART_NAME[k]}</span>}
          </button>
        )
      })}
    </div>
  )
}

/** One segment of the whole prompt, tinted by where its words come from; the fixed text in grey. */
function Seg({ s, lit, handlers }: { s: Segment; lit: boolean; handlers: Handlers }) {
  if (s.kind === 'break') return <>{s.text}</>
  const marks = s.marks ?? []
  const linked = marks.length > 0 && s.kind !== 'pose' ? (marks.length === 1 ? ' rp-seg--part' : ' rp-seg--parts') : ''
  const cls = `rp-seg rp-seg--${s.kind}${linked}${marks.length ? ' rp-seg--link' : ''}${lit ? ' is-hot' : ''}`
  const style = marks.length === 1 ? ({ '--part': partColor(marks[0]) } as CSSProperties) : undefined
  return marks.length ? (
    <span className={cls} style={style} tabIndex={0} {...handlers}>
      {s.text}
    </span>
  ) : (
    <span className={cls}>{s.text}</span>
  )
}

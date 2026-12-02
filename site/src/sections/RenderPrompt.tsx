import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import Reveal from '../components/Reveal'
import { bbox, centroid, distToEdges, multi, pointInPolygon, type Plan, type Polygon, type Pt } from '../data'
import './render-prompt.css'

/** What v1's Render stage told the image model about a posed figure, for three of the household's figures: the
 *  picture sent from above, wiped across to the person that came back (the dots stay put), the side picture as an
 *  inset, and the few phrases written for that figure; the whole prompt, verbatim and tinted by where its words come
 *  from, behind a button (public/data/render_prompts.json, scripts/export_render_prompts.py). Then the household on
 *  its plan (public/data/household.json, scripts/export_v1_data.py). The dots are drawn here only: the images sent
 *  carry none, and each part's position reaches the model as words. */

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
interface Person {
  phrase: string
  type: string
  x: number
  y: number
  heading: number
  render: string
  half: number
}
interface Household {
  plan: Plan
  people: Person[]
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

const json = <T,>(url: string) => fetch(url).then((r) => r.json() as Promise<T>)
const imagesOf = (key: string) => [`/renders/${key}.ref2.png`, `/renders/${key}.ref1.png`, `/renders/${key}.png`]
const clamp = (x: number) => Math.max(0, Math.min(100, x))

/** The posture in a line: the body's clause and the head's, each to its first comma (the rest stays in the prompt). */
function poseLine(fig: Figure): string {
  const pose = fig.segments.filter((s) => s.kind === 'pose' && s.marks?.length)
  const first = (s?: Segment) => s?.text.split(',')[0].trim()
  return [first(pose.find((s) => s.marks!.includes('l_knee'))), first(pose.find((s) => s.marks!.includes('head')))]
    .filter(Boolean)
    .join(' · ')
}

export default function RenderPrompt() {
  const [figures, setFigures] = useState<Figure[] | null>(null)
  const [brief, setBrief] = useState('')
  const [household, setHousehold] = useState<Household | null>(null)
  const [active, setActive] = useState(0)
  const [hot, setHot] = useState<Hot>(null)
  const [full, setFull] = useState(false)
  // where the returned person begins, in % of the picture's width from the left (100: all mannequin)
  const [cut, setCut] = useState(100)
  const root = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const touched = useRef(false)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    json<{ brief: string; figures: Figure[] }>('/data/render_prompts.json').then((d) => {
      setFigures(d.figures)
      setBrief(d.brief)
    })
    json<Household>('/data/household.json').then(setHousehold)
  }, [])

  // the other figures' images, fetched as the section comes near, so a figure shows at once when picked
  useEffect(() => {
    const el = root.current
    if (!el || !figures) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        for (const f of figures) for (const src of imagesOf(f.key)) new Image().src = src
      },
      { rootMargin: '600px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [figures])

  // the section's one moment: when the picture first comes into view, the mannequin is wiped into the person and back
  // to the middle, then it is the reader's to drag
  useEffect(() => {
    const el = stage.current
    if (!el) return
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
  }, [figures])

  const fig = figures?.[active] ?? null
  const pick = (i: number) => {
    setActive(i)
    setHot(null)
  }
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!figures) return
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

  return (
    <section className="section rp" id="render-prompt" data-label="Render" aria-labelledby="rp-title" ref={root}>
      <div className="wrap">
        <Reveal className="section__head">
          <h2 className="h1" id="rp-title">
            Two pictures and a few words.
            <span className="soft"> Nothing else reaches the image model.</span>
          </h2>
        </Reveal>

        <Reveal className="rp__panel">
          {figures && fig ? (
            <div className="rp-stagegrid">
              <figure className="rp-stagecol">
                <div
                  ref={stage}
                  className="rp-wipe"
                  role="tabpanel"
                  id="rp-stage"
                  aria-labelledby={`rp-tab-${active}`}
                  onPointerDown={onDown}
                  onPointerMove={onMove}
                >
                  <div className="rp-wipe__fade" key={fig.key}>
                    <img
                      className="rp-wipe__sent"
                      src={`/renders/${fig.key}.ref1.png`}
                      width={1024}
                      height={1024}
                      decoding="async"
                      draggable={false}
                      alt="Image 1 as sent: the posed mannequin from straight above, on flat green"
                    />
                    <div className="rp-wipe__back" style={{ clipPath: `inset(0 0 0 ${cut}%)` }}>
                      <img
                        src={`/renders/${fig.key}.png`}
                        width={768}
                        height={768}
                        decoding="async"
                        draggable={false}
                        alt={`The person that came back for ${fig.who.toLowerCase()} ${fig.short}, from straight above`}
                      />
                    </div>
                  </div>
                  <span className="rp-wipe__tag rp-wipe__tag--sent" style={{ opacity: cut > 14 ? 1 : 0 }}>
                    Sent
                  </span>
                  <span className="rp-wipe__tag rp-wipe__tag--back" style={{ opacity: cut < 86 ? 1 : 0 }}>
                    Returned
                  </span>
                  <div className="rp-wipe__bar" style={{ left: `${cut}%` }}>
                    <div
                      className="rp-wipe__knob"
                      role="slider"
                      tabIndex={0}
                      aria-label="Mannequin sent, or person returned"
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
                  <Dots fig={fig} lit={litParts} handlers={(k) => when({ dot: k })} />
                  <div className="rp-wipe__side" key={`side-${fig.key}`}>
                    <img
                      src={`/renders/${fig.key}.ref2.png`}
                      width={768}
                      height={768}
                      decoding="async"
                      draggable={false}
                      alt="Image 2 as sent: the same pose from its right side"
                    />
                    <span>Side</span>
                  </div>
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
                      id={`rp-tab-${i}`}
                      aria-selected={i === active}
                      aria-controls="rp-stage"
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
                  {fig.note && (
                    <div className="rp-word rp-word--note" style={{ '--i': 4 } as CSSProperties}>
                      <dt>Look</dt>
                      <dd>
                        <span className="rp-word__q">{fig.note}</span>
                      </dd>
                    </div>
                  )}
                </dl>

                <p className="rp-rest">
                  <button type="button" className="rp-rest__btn" aria-expanded={full} aria-controls="rp-full" onClick={() => setFull((v) => !v)}>
                    {full ? 'Hide the whole prompt' : 'Read the whole prompt'}
                  </button>
                </p>
              </div>

              {full && (
                <div className="rp-full" id="rp-full">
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
        </Reveal>

        {household && figures && (
          <Reveal className="split rp-plan">
            <div className="split__copy">
              <h3 className="h3">On the plan.</h3>
              <p className="rp-plan__brief">
                <span className="rp__brief-k">Brief</span> “{brief}”
              </p>
              <ul className="rp-people">
                {household.people.map((p) => {
                  const i = figures.findIndex((f) => f.key === p.render)
                  const name = (
                    <span>
                      <span className="rp-person__type">{typeName(p.type)}</span> “{p.phrase}”
                    </span>
                  )
                  return (
                    <li key={p.render}>
                      {i >= 0 ? (
                        <button type="button" className="rp-person" aria-pressed={i === active} onClick={() => pick(i)}>
                          {name}
                          <span className="rp-person__go">{i === active ? 'Shown above' : 'Show above'}</span>
                        </button>
                      ) : (
                        <span className="rp-person rp-person--quiet">{name}</span>
                      )}
                    </li>
                  )
                })}
              </ul>
              <p className="rp-plan__credit label">Apartment from Swiss Dwellings (Archilyse, CC BY 4.0)</p>
            </div>
            <HouseholdPlan data={household} activeKey={fig?.key ?? null} onPick={(key) => pick(figures.findIndex((f) => f.key === key))} keys={figures.map((f) => f.key)} />
          </Reveal>
        )}
      </div>
    </section>
  )
}

const typeName = (t: string) => ({ adult: 'Adult', teenager: 'Teenager', child: 'Child', elderly: 'Elderly' })[t] ?? t

/** The parts placed in image 1, at the positions the prompt states: each a button that lights its chip and words. */
function Dots({ fig, lit, handlers }: { fig: Figure; lit: Set<Part>; handlers: (k: Part) => Handlers }) {
  return (
    <div className="rp-dots">
      {PARTS.map((k) => {
        const m = fig.marks[k]
        if (!m?.seen || m.u == null || m.v == null) return null
        const style = { left: `${m.u}%`, top: `${m.v}%`, '--part': partColor(k) } as CSSProperties
        return (
          <button
            key={k}
            type="button"
            className={`rp-dot${lit.has(k) ? ' is-hot' : ''}${m.v < 16 ? ' rp-dot--top' : ''}`}
            style={style}
            aria-label={`${PART_NAME[k]} at (${m.u}, ${m.v})`}
            {...handlers(k)}
          >
            {lit.has(k) && (
              <span className="rp-dot__tag">
                {PART_NAME[k]} ({m.u}, {m.v})
              </span>
            )}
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

// ---- the household on its plan --------------------------------------------------------------------------------

/** The walls' main direction (rad), from their edges weighted by length, folded to a quarter turn (as AccessPlan). */
function mainAngle(walls: Polygon[]): number {
  let sx = 0
  let sy = 0
  for (const wall of walls)
    for (const ring of wall)
      for (let i = 1; i < ring.length; i++) {
        const dx = ring[i][0] - ring[i - 1][0]
        const dy = ring[i][1] - ring[i - 1][1]
        const len = Math.hypot(dx, dy)
        sx += Math.cos(Math.atan2(dy, dx) * 4) * len
        sy += Math.sin(Math.atan2(dy, dx) * 4) * len
      }
  return Math.atan2(sy, sx) / 4
}

const PAD = 0.35 // m round the walls
const CLOSE = 4.2 // m: the close-up's side
const LABEL_PX = 10 // the rooms' names, in screen px

type Geometry = ReturnType<typeof geometryOf>

/** Where a room's name goes: the point inside it farthest from its edges, on a coarse grid (an L-shaped room's
 *  centroid can fall in the room next door). */
function labelAt(poly: Polygon): Pt {
  const [x0, y0, x1, y1] = bbox(poly)
  let best: Pt = centroid(poly)
  let far = -1
  for (let i = 0; i <= 20; i++)
    for (let j = 0; j <= 20; j++) {
      const x = x0 + ((x1 - x0) * i) / 20
      const y = y0 + ((y1 - y0) * j) / 20
      if (!pointInPolygon(x, y, poly)) continue
      const d = Math.min(...poly.map((ring) => distToEdges(x, y, ring)))
      if (d > far) [far, best] = [d, [x, y]]
    }
  return best
}

/** The flat squared to the page (turned by its walls' main direction), as SVG paths in page metres (y down). */
function geometryOf(plan: Plan) {
  const th = mainAngle(plan.walls)
  const c = Math.cos(th)
  const s = Math.sin(th)
  // plan m (y up) -> page: turned by -th, y down
  const T = ([x, y]: Pt): Pt => [x * c + y * s, x * s - y * c]
  const path = (p: Polygon) =>
    p.map((ring) => ring.map((q, i) => `${i ? 'L' : 'M'}${T(q)[0].toFixed(3)} ${T(q)[1].toFixed(3)}`).join('') + 'Z').join('')
  const pts = plan.walls.flatMap((w) => w[0].map(T))
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const x0 = Math.min(...xs) - PAD
  const y0 = Math.min(...ys) - PAD
  return {
    thDeg: (th * 180) / Math.PI,
    T,
    box: [x0, y0, Math.max(...xs) + PAD - x0, Math.max(...ys) + PAD - y0] as [number, number, number, number],
    walls: plan.walls.map(path).join(''),
    windows: plan.windows.map((w) => path(w.poly)).join(''),
    swings: plan.doors.flatMap((d) => multi(d.swing).map(path)).join(''),
    rooms: plan.spaces.map((sp) => ({ name: sp.name, at: T(labelAt(sp.poly)) })),
  }
}

/** The household on its flat: the whole plan, and a close-up of the figure shown above. Each render lies on its
 *  square (`half`, m) with its centre where the figure stands, its top toward the way it faces (as v1's PeopleLayer). */
function HouseholdPlan({
  data,
  activeKey,
  keys,
  onPick,
}: {
  data: Household
  activeKey: string | null
  keys: string[]
  onPick: (key: string) => void
}) {
  const [hover, setHover] = useState<string | null>(null)
  const g = useMemo(() => geometryOf(data.plan), [data])
  const active = data.people.find((p) => p.render === activeKey) ?? null
  const close = useMemo(() => {
    if (!active) return null
    const [x, y] = g.T([active.x, active.y])
    return [x - CLOSE / 2, y - CLOSE / 2, CLOSE, CLOSE] as [number, number, number, number]
  }, [active, g])
  const shared = { g, people: data.people, keys, hover, setHover, onPick }
  return (
    <div className="rp-plan__box">
      <PlanSvg {...shared} box={g.box} frame={close} label="The household's five renders on the flat's plan" />
      {close && active && (
        <div className="rp-plan__close">
          <PlanSvg {...shared} box={close} frame={null} label={`Close-up: ${active.phrase}, on the plan`} />
          <span className="rp-plan__scale" aria-hidden="true">
            <i /> 1 m
          </span>
        </div>
      )}
    </div>
  )
}

function PlanSvg(props: {
  g: Geometry
  box: [number, number, number, number]
  frame: [number, number, number, number] | null
  label: string
  people: Person[]
  keys: string[]
  hover: string | null
  setHover: (key: string | null) => void
  onPick: (key: string) => void
}) {
  const { g, box, frame, label, people, keys, hover, setHover, onPick } = props
  const svg = useRef<SVGSVGElement>(null)
  const [pxPerM, setPxPerM] = useState(40)
  useEffect(() => {
    const el = svg.current
    if (!el) return
    const ro = new ResizeObserver(() => el.clientWidth && setPxPerM(el.clientWidth / box[2]))
    ro.observe(el)
    return () => ro.disconnect()
  }, [box])
  const font = LABEL_PX / pxPerM
  return (
    <svg ref={svg} className="rp-plan__svg" viewBox={box.join(' ')} role="img" aria-label={label}>
      <path d={g.swings} className="rp-plan__swing" />
      <path d={g.windows} className="rp-plan__window" />
      <path d={g.walls} className="rp-plan__wall" />
      {g.rooms.map((r, i) => {
        // only a name that fits in the view whole (mono: about 0.66 em a letter with its tracking)
        const half = (r.name.length * 0.66 * font) / 2
        if (r.at[0] - half < box[0] || r.at[0] + half > box[0] + box[2] || r.at[1] - font < box[1] || r.at[1] + font > box[1] + box[3])
          return null
        return (
          <text key={i} x={r.at[0]} y={r.at[1]} fontSize={font} className="rp-plan__room">
            {r.name}
          </text>
        )
      })}
      {people.map((p) => {
        const [x, y] = g.T([p.x, p.y])
        const deg = 90 - (p.heading * 180) / Math.PI + g.thDeg
        const linked = keys.includes(p.render)
        return (
          <g
            key={p.render}
            className={`rp-plan__fig${linked ? ' is-linked' : ''}${hover === p.render ? ' is-hot' : ''}`}
            transform={`translate(${x} ${y})`}
            onMouseEnter={linked ? () => setHover(p.render) : undefined}
            onMouseLeave={linked ? () => setHover(null) : undefined}
            onClick={linked ? () => onPick(p.render) : undefined}
          >
            {hover === p.render && <circle r={Math.max(0.5, p.half * 1.05)} className="rp-plan__ring" />}
            <image href={`/renders/${p.render}.png`} x={-p.half} y={-p.half} width={2 * p.half} height={2 * p.half} transform={`rotate(${deg})`} />
          </g>
        )
      })}
      {frame && <rect x={frame[0]} y={frame[1]} width={frame[2]} height={frame[3]} className="rp-plan__frame" />}
    </svg>
  )
}

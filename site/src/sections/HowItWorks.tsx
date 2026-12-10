import { MARK_MIDDLE, MARK_PATH } from '../components/markPath'
import type { CSSProperties, ReactNode } from 'react'
import Reveal from '../components/Reveal'
import { anchorOf, arrowTo } from '../pages/order'
import { HOW_COPY } from './howCopy'
import './how.css'

/** How it works (added 2026-12-05; four steps since 2026-12-09, the whole product's map), after Snaptrude's: a heading
 *  with a button at its right, then four cards, each an icon over its numbered step (until 2026-12-09 a small mono line
 *  under it named the plugins it runs on; taken out, the author's ask). Where it stands is the page's order's (pages/order.ts): after the showcase and just before the
 *  story, which then reads as one worked example of it.
 *  The icons (since 2026-12-09, the author's ask: "iconographs instead of images") are one hand-drawn family of inline
 *  SVG, in the plan's own language: walls, a door swing, bodies seen from above (a head over the shoulders, as the
 *  site's figures are seen), sightlines ending in dots. One 64-unit grid drawn at a fixed size (--how-icon-size), so a
 *  unit is the same on every screen and every line the one weight (--how-icon-stroke), square caps and mitred corners
 *  throughout; ink, one second grey and the paper (--how-icon-*). They are decorative: the step's own words carry it.
 *  1. Read: a plan, its walls and a door swing, measured along the top, a section line drifting down across it;
 *  2. Populate: the same room with four figures standing in it, landing one by one;
 *  3. Perceive: a figure and its sightlines, drawn on, each ending in a dot; one stopped by a wall, what lies past it
 *     an open ring;
 *  4. Present: the same figure on three sheets: outline, hatched in pencil, solid poché.
 *  The button takes the reader back to the opening and puts them in its brief box, the one thing on the page they can
 *  try. A plain light section. */

/** one icon of the family: the 64-unit grid, decorative */
function Icon({ name, children }: { name: string; children: ReactNode }) {
  return (
    <svg className={`how__icon how__icon--${name}`} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
}

/** units of the icons' grid a unit of the mark's takes, for a body of size 1 (its arms 11.5 units across) */
const MARK_SCALE = 0.5

/** The mark's path (components/markPath.ts) as a body from above in an icon: its middle at (x, y), `k` icon units a
 *  mark unit, facing +x before `a` (degrees) turns it, so its arms run across that way. Worked into the numbers, not a
 *  transform, so an outline drawn round it keeps the family's one line weight. */
function markD(x: number, y: number, k: number, a: number): string {
  const [mx, my] = MARK_MIDDLE
  const r = ((a + 90) * Math.PI) / 180
  const [c, s] = [Math.cos(r), Math.sin(r)]
  return MARK_PATH.replace(/(-?\d*\.?\d+) (-?\d*\.?\d+)/g, (_, u: string, v: string) => {
    const [du, dv] = [(+u - mx) * k, (+v - my) * k]
    return `${(x + du * c - dv * s).toFixed(2)} ${(y + du * s + dv * c).toFixed(2)}`
  })
}

/** a body from above, drawn as the site's mark (the author's ask, 2026-12-09: the mark is a figure from above and an
 *  eye, and the icons should show it is both): facing +x before `a` (degrees) turns it. `s` sizes it. */
function Body({ x, y, a, s = 1, className, style }: { x: number; y: number; a: number; s?: number; className?: string; style?: CSSProperties }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className={className} style={style}>
        <path className="how__mark" d={markD(0, 0, MARK_SCALE * s, a)} />
      </g>
    </g>
  )
}

/* ---- 1. Read: a plan read, measured along the top, a section line across it ---- */

function ReadIcon() {
  return (
    <Icon name="read">
      <rect className="how__paper" x={10} y={19} width={44} height={36} />
      {/* the dimension: extension lines clear of the walls, the line run past them, slashed ticks */}
      <path className="how__soft" d="M10 16V9M32 16V9M54 16V9M7 11.5H57" />
      <path className="how__ink" d="M8.4 13.1L11.6 9.9M30.4 13.1L33.6 9.9M52.4 13.1L55.6 9.9" />
      {/* the walls, the partition's door and its swing */}
      <path className="how__ink" d="M10 19H54V55H10ZM32 19V32M32 42V55M32 42H42" />
      <path className="how__soft" d="M42 42A10 10 0 0 0 32 32" />
      {/* a section line drawn across the plan, drifting down to rest */}
      <g className="how__scan">
        <path className="how__ink how__cut" d="M7 47H57" />
        <path className="how__ink" d="M5 44V50M59 44V50" />
      </g>
    </Icon>
  )
}

/* ---- 2. Populate: the same room, figures standing in it ---- */

/** where the figures stand (units) and which way they face (degrees, from +x) */
const PLACED = [
  { x: 21, y: 25, a: 10 },
  { x: 38, y: 23, a: 160 },
  { x: 45, y: 39, a: -110 },
  { x: 30, y: 39, a: -40 },
]

function PopulateIcon() {
  return (
    <Icon name="populate">
      <rect className="how__paper" x={10} y={14} width={44} height={36} />
      {/* the walls, an opening at the foot and its door's swing */}
      <path className="how__ink" d="M24 50H54V14H10V50H14M14 50V40" />
      <path className="how__soft" d="M14 40A10 10 0 0 1 24 50" />
      {PLACED.map((p, i) => (
        <Body key={i} {...p} className="how__land" style={{ '--j': i } as CSSProperties} />
      ))}
    </Icon>
  )
}

/* ---- 3. Perceive: a figure's sightlines, one stopped by a wall ---- */

/** the figure, its eyes (units) and the points it sees */
const WHO = { x: 13, y: 32.6, a: -10, s: 1.25 }
/** the lines leave from the mark's pupil, its head: the figure is the eye */
const EYE = [WHO.x, WHO.y] as const
const SEEN = [
  [44, 10],
  [56, 24],
] as const
/** the wall's face, where the third line stops (on its way from the eyes to PAST), and what lies past it */
const STOP = [40, 43.4] as const
const PAST = [54, 50] as const

function PerceiveIcon() {
  const [ex, ey] = EYE
  const lines = [...SEEN, STOP]
  return (
    <Icon name="perceive">
      <path className="how__ink" d="M40 33V55" />
      {/* past the wall: where the line would go, and what it would reach, out of sight */}
      <path className="how__soft how__past" d={`M${STOP[0]} ${STOP[1]}L${PAST[0]} ${PAST[1]}`} />
      <circle className="how__ring" cx={PAST[0]} cy={PAST[1]} r={1.8} />
      {lines.map(([x, y], i) => (
        <g key={i} className="how__sight" style={{ '--j': i } as CSSProperties}>
          <path className="how__ink" d={`M${ex} ${ey}L${x} ${y}`} pathLength={1} />
          <circle className="how__dot" cx={x} cy={y} r={1.8} />
        </g>
      ))}
      <Body {...WHO} />
    </Icon>
  )
}

/* ---- 4. Present: one figure on three sheets ---- */

/** the sheets' left edges (units), and their size; the figure drawn on each at SIZE */
const SHEETS = [3.25, 23.25, 43.25]
const SHEET = { y: 19, w: 17.5, h: 26 }
const SIZE = 1.2

/** 45° hatching across a sheet's figure (clipped to its head and shoulders) */
function hatch(cx: number, cy: number): string {
  const out: string[] = []
  for (let k = -12; k <= 12; k += 2) out.push(`M${cx + k - 7} ${cy + 7}L${cx + k + 7} ${cy - 7}`)
  return out.join('')
}

function PresentIcon() {
  const cy = SHEET.y + SHEET.h / 2
  const mid = SHEETS[1] + SHEET.w / 2
  return (
    <Icon name="present">
      <defs>
        <clipPath id="how-icon-hatch">
          <path d={markD(mid, cy, MARK_SCALE * SIZE, 90)} />
        </clipPath>
      </defs>
      {SHEETS.map((x, i) => {
        const cx = x + SHEET.w / 2
        return (
          <g key={i} className={`how__sheet how__sheet--${['line', 'pencil', 'poche'][i]}`} style={{ '--j': i } as CSSProperties}>
            <rect className="how__paper how__sheet-edge" x={x} y={SHEET.y} width={SHEET.w} height={SHEET.h} />
            {i === 1 ? <path className="how__soft" d={hatch(cx, cy)} clipPath="url(#how-icon-hatch)" /> : null}
            {/* the figure faces the foot of the sheet */}
            <Body x={cx} y={cy} a={90} s={SIZE} />
          </g>
        )
      })}
    </Icon>
  )
}

const ICONS = [ReadIcon, PopulateIcon, PerceiveIcon, PresentIcon]

/** Back to the opening, into its brief box (Opening.tsx): the box is a real one, so the reader can write a brief there. */
function toBrief(e: React.MouseEvent) {
  if (e.metaKey || e.ctrlKey) return
  e.preventDefault()
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // to the opening's top, wherever the page's order puts it (the page's top, as it stands)
  const head = document.getElementById(anchorOf('opening').id)
  const top = head ? Math.max(0, window.scrollY + head.getBoundingClientRect().top) : 0
  window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' })
  document.querySelector<HTMLTextAreaElement>('.opening .prompt__input')?.focus({ preventScroll: true })
}

export default function HowItWorks() {
  return (
    <section className="section how" {...anchorOf('how')} aria-labelledby="how-title">
      <div className="wrap">
        <Reveal className="how__head">
          <h2 className="h1 how__title" id="how-title">
            {HOW_COPY.title}
          </h2>
          <a className="btn btn--accent how__cta" href={`/#${anchorOf('opening').id}`} onClick={toBrief}>
            {HOW_COPY.cta} <span aria-hidden="true">{arrowTo('how', 'opening')}</span>
          </a>
        </Reveal>
        <Reveal as="ol" className="how__cards" threshold={0.15}>
          {HOW_COPY.steps.map((s, i) => {
            const StepIcon = ICONS[i]
            return (
              <li key={s.n} className={`how__card how__card--${s.n}`} style={{ '--i': i } as CSSProperties}>
                <div className="how__pic" aria-hidden="true">
                  <StepIcon />
                </div>
                <div className="how__text">
                  <h3 className="how__step">
                    <span className="how__n">{s.n}.</span> {s.title}
                  </h3>
                  <p className="how__body">{s.body}</p>
                  {/* no plugins' line under the words since 2026-12-09 (the author's ask); howCopy.ts keeps each step's plugins */}
                </div>
              </li>
            )
          })}
        </Reveal>
      </div>
    </section>
  )
}

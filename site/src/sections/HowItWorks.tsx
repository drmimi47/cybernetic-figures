import { useEffect, useState, type CSSProperties } from 'react'
import Reveal from '../components/Reveal'
import { anchorOf, arrowTo } from '../pages/order'
import { bbox, loadClinic, multi, type Clinic, type Polygon } from '../data'
import { lookSrc, LOOKS, type Look } from './renderStyles'
import { HOW_COPY } from './howCopy'
import './how.css'

/** How it works (added 2026-12-05), after Snaptrude's: a heading with a button at its right, then three cards, each a
 *  picture over its numbered step. Where it stands is the page's order's (pages/order.ts): after the showcase and
 *  just before the story since the evening of 2026-12-07 (that afternoon after Posable, the three steps put together
 *  once the reader had seen each; until then the short answer between the title band and the story).
 *  1. the brief: the opening's own box, drawn still, with the clinic's brief in it;
 *  2. Populate: a piece of the clinic's plan (Central Waiting and Reception) drawn from public/data/clinic.json, the
 *     suitability field under it (field.png, v1's) and the figures Populate placed there (the export's staging of its
 *     body centres, `cast.placed`), seen from above at their size;
 *  3. a style: one of v1's renders (the parent cooking, public/renders/) and two of the styles drawn from it by a fixed
 *     filter (renderStyles.ts, public/renders/styles/).
 *  The button takes the reader back to the opening and puts them in its brief box, the one thing on the page they can
 *  try. A plain light section. */

/** the plan's piece shown in card 2, in plan metres (y up): Central Waiting, Reception and the desk */
const CROP = { x0: -19, x1: -3, y0: 25.4, y1: 38.2 }
/** m kept around the crop when picking what to draw, so walls crossing its edge are kept whole */
const MARGIN = 1.5

/** the render card 3 shows, and the square's part the figure is in (px of the 768 px picture) */
const FIGURE = { key: '0e5eeee01bb481a2996b3956', x: 216, y: 0, w: 320, h: 480, size: 768 }
const STYLES: Look[] = ['render', 'sketch', 'poche']

/** plan polygon -> SVG path, y flipped (SVG y runs down) */
function path(p: Polygon): string {
  return p.map((ring) => ring.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${(-y).toFixed(2)}`).join('') + 'Z').join('')
}

function near(p: Polygon): boolean {
  const [x0, y0, x1, y1] = bbox(p)
  return x1 >= CROP.x0 - MARGIN && x0 <= CROP.x1 + MARGIN && y1 >= CROP.y0 - MARGIN && y0 <= CROP.y1 + MARGIN
}

interface Drawn {
  walls: string
  floor: string
  furniture: string
  swings: string
  windows: string
  figures: { x: number; y: number; h: number; order: number }[]
  field: { x: number; y: number; w: number; h: number }
}

function draw(c: Clinic): Drawn {
  const p = c.plan
  const inCrop = (x: number, y: number) => x >= CROP.x0 && x <= CROP.x1 && y >= CROP.y0 && y <= CROP.y1
  const placed = c.cast.placed.filter((f) => inCrop(f.x, f.y))
  // the likeliest first, as the story's Place chapter lets them fall
  const rank = [...placed].sort((a, b) => b.value - a.value)
  const g = c.field
  return {
    walls: p.walls.filter(near).map(path).join(''),
    floor: p.spaces.map((s) => s.poly).filter(near).map(path).join(''),
    furniture: p.furniture.map((f) => f.poly).filter(near).map(path).join(''),
    swings: p.doors.filter((d) => near(d.poly)).flatMap((d) => multi(d.swing).map(path)).join(''),
    windows: p.windows.map((w) => w.poly).filter(near).map(path).join(''),
    figures: placed.map((f) => ({ x: f.x, y: f.y, h: f.h ?? 0, order: rank.indexOf(f) })),
    field: { x: g.x0, y: -(g.y0 + g.ny * g.res), w: g.nx * g.res, h: g.ny * g.res },
  }
}

/** Card 2's picture: the plan's piece, its field, and Populate's figures from above. */
function PlanPiece() {
  const [d, setD] = useState<Drawn | null>(null)
  useEffect(() => {
    let alive = true
    loadClinic()
      .then((c) => alive && setD(draw(c)))
      .catch(() => {
        // without the data the card keeps its empty ground
      })
    return () => {
      alive = false
    }
  }, [])
  const vb = `${CROP.x0} ${-CROP.y1} ${CROP.x1 - CROP.x0} ${CROP.y1 - CROP.y0}`
  return (
    <svg className="how__plan" viewBox={vb} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {d ? (
        <>
          <defs>
            <clipPath id="how-floor">
              <path d={d.floor} />
            </clipPath>
          </defs>
          <path className="how__floor" d={d.floor} />
          <image
            className="how__field"
            href="/data/field.png"
            x={d.field.x}
            y={d.field.y}
            width={d.field.w}
            height={d.field.h}
            preserveAspectRatio="none"
            clipPath="url(#how-floor)"
          />
          <path className="how__furniture" d={d.furniture} />
          <path className="how__swing" d={d.swings} />
          <path className="how__window" d={d.windows} />
          <path className="how__wall" d={d.walls} />
          {d.figures.map((f, i) => (
            <g key={i} transform={`translate(${f.x.toFixed(2)} ${(-f.y).toFixed(2)}) rotate(${((-f.h * 180) / Math.PI).toFixed(1)})`}>
              {/* a body from above, facing +x: the shoulders across, the head a little ahead of them */}
              <g className="how__fig" style={{ '--i': f.order } as CSSProperties}>
                <ellipse className="how__body" rx={0.15} ry={0.25} />
                <circle className="how__head" cx={0.03} r={0.105} />
              </g>
            </g>
          ))}
        </>
      ) : null}
    </svg>
  )
}

/** Card 1's picture: the opening's brief box, still. */
function BriefBox() {
  return (
    <div className="how__prompt" aria-hidden="true">
      <span className="how__prompt-text">
        {HOW_COPY.brief}
        <span className="how__caret" />
      </span>
      <span className="how__go">{HOW_COPY.go}</span>
    </div>
  )
}

/** Card 3's picture: one figure in three of its styles, the middle one chosen. */
function StyleStrip() {
  const f = FIGURE
  const img: CSSProperties = {
    width: `${(f.size / f.w) * 100}%`,
    height: `${(f.size / f.h) * 100}%`,
    left: `${(-f.x / f.w) * 100}%`,
    top: `${(-f.y / f.h) * 100}%`,
  }
  return (
    <ul className="how__styles" aria-hidden="true">
      {STYLES.map((s, i) => (
        <li key={s} className={`how__style${i === 1 ? ' is-on' : ''}`}>
          <span className="how__tile" style={{ aspectRatio: `${f.w} / ${f.h}` }}>
            <img src={lookSrc(f.key, s)} alt="" style={img} loading="lazy" decoding="async" />
          </span>
          <span className="how__style-name">{LOOKS.find((l) => l.id === s)?.name}</span>
        </li>
      ))}
    </ul>
  )
}

const PICTURES = [BriefBox, PlanPiece, StyleStrip]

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
            <span className="soft how__subtitle">{HOW_COPY.subtitle}</span>
          </h2>
          <a className="btn btn--accent how__cta" href={`/#${anchorOf('opening').id}`} onClick={toBrief}>
            {HOW_COPY.cta} <span aria-hidden="true">{arrowTo('how', 'opening')}</span>
          </a>
        </Reveal>
        <Reveal as="ol" className="how__cards" threshold={0.15}>
          {HOW_COPY.steps.map((s, i) => {
            const Picture = PICTURES[i]
            return (
              <li key={s.n} className={`how__card how__card--${s.n}`} style={{ '--i': i } as CSSProperties}>
                <div className="how__pic" role="img" aria-label={s.label}>
                  <Picture />
                </div>
                <div className="how__text">
                  <h3 className="how__step">
                    <span className="how__n">{s.n}.</span> {s.title}
                  </h3>
                  <p className="how__body">{s.body}</p>
                </div>
              </li>
            )
          })}
        </Reveal>
      </div>
    </section>
  )
}

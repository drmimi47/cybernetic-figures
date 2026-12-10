import { useEffect, useId, useRef, useState } from 'react'
import { FILM_COPY } from './copy'
import { CORNER, chairAt, circlePath, clashAreas, cornerAt, cornerWalls } from './diagrams'
import { overheadOf, type Overhead } from './overhead'
import type { ReelHandle } from './reel'

/** m between the hatch's lines */
const HATCH = 0.045
/** m round the turning circle, and a little over, so drawn whole it closes */
const RING = Math.PI * CORNER.circle.d * 1.002

/** The film's eighth shot, a plan in the site's line (library/diagrams.ts), in the middle of the frame: a corridor's
 *  corner, its walls drawn on in poché; the wheelchair user rolling in to the turn, the site's own mannequin in its chair
 *  seen from straight above at its true size (library/overhead.ts); the 1.50 m turning circle it needs drawn on round
 *  it, and where that circle runs into the walls cut out of them and hatched; then a leader drawn out from there and a
 *  popup at its end, in the Perceive log's language: TO CHECK, and what it found in one line. Until 2026-12-10 (the
 *  author's ask) an icon of a chair with the mark on it, low and left in the frame, and a tag. */
export default function CornerDiagram({ reel }: { reel: ReelHandle }) {
  const outer = useRef<SVGPathElement>(null)
  const inner = useRef<SVGPathElement>(null)
  const chair = useRef<SVGGElement>(null)
  const ring = useRef<SVGPathElement>(null)
  const clash = useRef<SVGGElement>(null)
  const lead = useRef<SVGPathElement>(null)
  const anchor = useRef<SVGCircleElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const hatch = `film-hatch-${useId().replace(/:/g, '')}`
  const [body, setBody] = useState<Overhead | null>(null)

  // the mannequin in its chair from above, drawn once when the page's builds come to it
  useEffect(() => {
    let alive = true
    void overheadOf('wheelchair', svg.current).then((o) => {
      if (alive) setBody(o)
    })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    let last = ''
    const draw = (local: number) => {
      const key = local.toFixed(3)
      if (key === last) return
      last = key
      const s = cornerAt(local)
      for (const p of [outer.current!, inner.current!]) {
        p.style.strokeDashoffset = (1 - s.walls).toFixed(4)
        p.style.visibility = s.walls > 0.001 ? 'visible' : 'hidden'
      }
      const [x, y] = chairAt(s.chair)
      chair.current!.setAttribute('transform', `translate(${x.toFixed(4)} ${y.toFixed(4)}) rotate(${CORNER.chair.a - 90})`)
      chair.current!.style.opacity = s.chair.toFixed(3)
      // in m, not by pathLength: Chrome measured the arcs short of what it drew, and left an eighth of the circle undrawn
      ring.current!.style.strokeDasharray = `${RING} ${RING}`
      ring.current!.style.strokeDashoffset = (RING * (1 - s.circle)).toFixed(4)
      ring.current!.style.visibility = s.circle > 0.001 ? 'visible' : 'hidden'
      clash.current!.style.opacity = s.clash.toFixed(3)
      lead.current!.style.strokeDashoffset = (1 - s.lead).toFixed(4)
      lead.current!.style.visibility = s.lead > 0.001 ? 'visible' : 'hidden'
      anchor.current!.style.opacity = Math.min(1, s.lead * 4).toFixed(3)
      pop.current!.style.opacity = s.tag.o.toFixed(3)
      pop.current!.style.transform = `translateY(-50%) scale(${s.tag.s.toFixed(4)})`
    }
    return reel.on('corner', draw)
  }, [reel])

  const [x0, y0, x1, y1] = CORNER.view
  const W = x1 - x0
  const H = y1 - y0
  const walls = cornerWalls()
  const c = CORNER.callout
  const at = c.at
  return (
    <div className="film-corner">
      <div className="film-corner__box" style={{ aspectRatio: `${W} / ${H}` }}>
        <svg ref={svg} className="film-corner__svg" viewBox={`${x0} ${y0} ${W} ${H}`} aria-hidden="true">
          <defs>
            <pattern id={hatch} width={HATCH} height={HATCH} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width={HATCH} height={HATCH} fill="var(--card)" />
              <line x1={0} y1={0} x2={0} y2={HATCH} stroke="var(--ink)" strokeWidth={0.012} />
            </pattern>
          </defs>
          <path ref={outer} className="film-corner__wall" d={walls.outer} strokeWidth={CORNER.wall} pathLength={1} />
          <path ref={inner} className="film-corner__wall" d={walls.inner} strokeWidth={CORNER.wall} pathLength={1} />
          {/* facing the image's foot as drawn; turned to face the way the chair goes */}
          <g ref={chair} className="film-corner__body">
            {body ? <image href={body.url} x={-body.w / 2} y={-body.h / 2} width={body.w} height={body.h} /> : null}
          </g>
          <g ref={clash} className="film-corner__clash">
            {clashAreas().map((a, i) => (
              <path key={i} className="film-corner__clash-area" d={a} fill={`url(#${hatch})`} />
            ))}
          </g>
          <path ref={ring} className="film-corner__ring" d={circlePath()} />
          <path ref={lead} className="film-corner__lead" d={`M${at[0]} ${at[1]}H${c.to}`} pathLength={1} />
          <circle ref={anchor} className="film-corner__anchor" cx={at[0]} cy={at[1]} r={0.03} />
        </svg>
        <div
          className="film-pop"
          ref={pop}
          style={{ left: `${(((c.card - x0) / W) * 100).toFixed(3)}%`, top: `${(((at[1] - y0) / H) * 100).toFixed(3)}%` }}
        >
          <span className="film-pop__chip">{FILM_COPY.corner.status}</span>
          <p className="film-pop__says">{FILM_COPY.corner.says}</p>
        </div>
      </div>
    </div>
  )
}

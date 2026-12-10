import { useEffect, useRef } from 'react'
import { watchSize } from '../zoom'
import { FILM_COPY } from './copy'
import { INTRO_T, NAME_CUE, RAYS, RAY_DOT, RAY_W, WALL_W, introBox, introShown, markAt, markD, rayEnds, raysAt, wallAt, wallEnds, type IntroBox } from './intro'
import type { ReelHandle } from './reel'
import { paintWords } from './titles'
import Words from './Words'

/** The film's first shot (library/intro.ts): on the night, the mark walks in from the left of the frame, its arms
 *  swinging, and stops in its middle; it turns to the eye, a wall is drawn on across its view and its rays from it, those
 *  that meet the wall stopping there with their dots on it, and the name comes in under it. One SVG over the whole frame, in the frame's px; drawn by the film's clock, so it can be sought to any moment. */
export default function FilmIntro({ reel, markSize }: { reel: ReelHandle; markSize: () => number }) {
  const root = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const mark = useRef<SVGPathElement>(null)
  const wall = useRef<SVGPathElement>(null)
  const lines = useRef<(SVGPathElement | null)[]>([])
  const dots = useRef<(SVGCircleElement | null)[]>([])
  const name = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    const el = root.current!
    let box: IntroBox | null = null
    let last = ''
    let dotR = 0
    const fit = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (!w || !h) return
      box = introBox(w, h, markSize())
      svg.current!.setAttribute('viewBox', `0 0 ${w} ${h}`)
      // the rays from the eye where the mark stops, each to its end
      const [ex, ey] = box.stop
      const ends = rayEnds(box)
      dotR = RAY_DOT * box.size
      ends.forEach(([x, y], i) => {
        const p = lines.current[i]!
        p.setAttribute('d', `M${ex.toFixed(2)} ${ey.toFixed(2)}L${x.toFixed(2)} ${y.toFixed(2)}`)
        p.style.strokeWidth = `${(RAY_W * box!.size).toFixed(2)}px`
        const d = dots.current[i]!
        d.setAttribute('cx', x.toFixed(2))
        d.setAttribute('cy', y.toFixed(2))
      })
      // the wall across its view, a plan wall's weight
      const [[ax, ay], [bx, by]] = wallEnds(box)
      wall.current!.setAttribute('d', `M${ax.toFixed(2)} ${ay.toFixed(2)}L${bx.toFixed(2)} ${by.toFixed(2)}`)
      wall.current!.style.strokeWidth = `${(WALL_W * box.size).toFixed(2)}px`
      // the name under the mark
      name.current!.style.top = `${(ey + box.size * 0.8).toFixed(1)}px`
      last = ''
    }
    const unfit = watchSize(el, fit)
    const draw = (t: number) => {
      const shown = t < INTRO_T.out[1] ? introShown(t) : 0
      const key = `${t.toFixed(3)}|${box?.w}x${box?.h}`
      if (key === last) return
      last = key
      el.style.visibility = shown > 0.001 ? 'visible' : 'hidden'
      el.style.opacity = shown.toFixed(3)
      paintWords(name.current, shown > 0.001 ? t : -1, NAME_CUE)
      if (shown <= 0.001 || !box) return
      const m = markAt(t, box)
      mark.current!.setAttribute('d', markD(m.x, m.y, m.k, m.a, m.swing))
      const k = wallAt(t)
      wall.current!.style.strokeDashoffset = (1 - k).toFixed(4)
      wall.current!.style.visibility = k > 0.001 ? 'visible' : 'hidden'
      const r = raysAt(t)
      r.lines.forEach((k, i) => {
        const p = lines.current[i]!
        p.style.strokeDashoffset = (1 - k).toFixed(4)
        p.style.visibility = k > 0.001 ? 'visible' : 'hidden'
        dots.current[i]!.setAttribute('r', (dotR * r.dots[i]).toFixed(3))
      })
    }
    const off = reel.on('intro', draw)
    return () => {
      off()
      unfit()
    }
  }, [reel, markSize])

  return (
    <div className="film-intro" ref={root} aria-hidden="true">
      <svg className="film-intro__svg" ref={svg}>
        {/* the rays under the mark, so each leaves from the edge of its head */}
        <g className="film-intro__rays">
          <path ref={wall} className="film-intro__ink film-intro__wall" pathLength={1} />
          {RAYS.map((_, i) => (
            <g key={i}>
              <path
                ref={(p) => {
                  lines.current[i] = p
                }}
                className="film-intro__ink film-intro__ray"
                pathLength={1}
              />
              <circle
                ref={(c) => {
                  dots.current[i] = c
                }}
                className="film-intro__dot"
                r={0}
              />
            </g>
          ))}
        </g>
        <path ref={mark} className="film-intro__mark" />
      </svg>
      <p className="film-name" ref={name}>
        <Words text={FILM_COPY.name} />
      </p>
    </div>
  )
}

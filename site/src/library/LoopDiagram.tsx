import { useEffect, useRef } from 'react'
import { LOOP, loopAt } from './diagrams'
import type { ReelHandle } from './reel'

/** The arrowhead at an arc's end: the manifesto's marker (a 10-unit triangle drawn 7 px a stroke width, its tip at the
 *  arc's end), turned along the arc as it lands */
function head(x: number, y: number, fromX: number, fromY: number): string {
  const a = Math.atan2(y - fromY, x - fromX)
  const L = 8.4
  const W = 4.2
  const [c, s] = [Math.cos(a), Math.sin(a)]
  const p = (u: number, v: number) => `${(x + u * c - v * s).toFixed(2)} ${(y + u * s + v * c).toFixed(2)}`
  return `M${p(0, 0)}L${p(-L, W)}L${p(-L, -W)}Z`
}

/** The film's sixth shot: the manifesto's loop (pages/Manifesto.tsx PlateLoop, drawn the same: the designer, the
 *  drawing, the arc that draws and revises and the one the figures report back by), drawing itself on, its nodes fading
 *  up in the order the loop runs (library/diagrams.ts `loopAt`), alone in the middle of the frame. In the site's greys;
 *  the manifesto's line about it has a shot of its own after it, since 2026-12-10 (Library.tsx). */
export default function LoopDiagram({ reel }: { reel: ReelHandle }) {
  const top = useRef<SVGPathElement>(null)
  const bottom = useRef<SVGPathElement>(null)
  const topHead = useRef<SVGPathElement>(null)
  const bottomHead = useRef<SVGPathElement>(null)
  const designer = useRef<SVGTextElement>(null)
  const drawing = useRef<SVGTextElement>(null)
  const topLabel = useRef<SVGTextElement>(null)
  const bottomLabel = useRef<SVGTextElement>(null)

  useEffect(() => {
    let last = ''
    const draw = (local: number) => {
      const key = local.toFixed(3)
      if (key === last) return
      last = key
      const s = loopAt(local)
      top.current!.style.strokeDashoffset = (1 - s.top).toFixed(4)
      bottom.current!.style.strokeDashoffset = (1 - s.bottom).toFixed(4)
      top.current!.style.visibility = s.top > 0.001 ? 'visible' : 'hidden'
      bottom.current!.style.visibility = s.bottom > 0.001 ? 'visible' : 'hidden'
      topHead.current!.style.opacity = s.topHead.toFixed(3)
      bottomHead.current!.style.opacity = s.bottomHead.toFixed(3)
      designer.current!.style.opacity = s.designer.toFixed(3)
      drawing.current!.style.opacity = s.drawing.toFixed(3)
      topLabel.current!.style.opacity = s.topLabel.toFixed(3)
      bottomLabel.current!.style.opacity = s.bottomLabel.toFixed(3)
    }
    return reel.on('loop', draw)
  }, [reel])

  const [w, h] = LOOP.view
  return (
    <div className="film-loop">
      <svg className="film-loop__svg" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <path ref={top} className="film-loop__arc" d={LOOP.top} pathLength={1} />
        <path ref={bottom} className="film-loop__arc film-loop__arc--back" d={LOOP.bottom} pathLength={1} />
        <path ref={topHead} className="film-loop__head" d={head(330, 66, 280, 22)} />
        <path ref={bottomHead} className="film-loop__head film-loop__head--back" d={head(150, 146, 200, 190)} />
        <text ref={designer} className="film-loop__node" x={LOOP.designer.x} y={LOOP.designer.y} textAnchor="middle">
          {LOOP.designer.text}
        </text>
        <text ref={drawing} className="film-loop__node" x={LOOP.drawing.x} y={LOOP.drawing.y} textAnchor="middle">
          {LOOP.drawing.text}
        </text>
        <text ref={topLabel} className="film-loop__label" x={LOOP.topLabel.x} y={LOOP.topLabel.y} textAnchor="middle">
          {LOOP.topLabel.text}
        </text>
        <text ref={bottomLabel} className="film-loop__label film-loop__label--back" x={LOOP.bottomLabel.x} y={LOOP.bottomLabel.y} textAnchor="middle">
          {LOOP.bottomLabel.text}
        </text>
      </svg>
    </div>
  )
}

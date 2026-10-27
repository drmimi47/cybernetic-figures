import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { Geometry } from '../api'
import { area, labelPoint, pathD } from '../geometry'

/** A Parse result highlighted on the plan (ADR 0076, 0093): its shapes tinted, or a padded box round thin ones
 *  (doors, windows), in its tag's colour; `label` (its name, while hovered or selected) is set on a tab above
 *  it. */
export interface Mark {
  key: string
  geometry: Geometry[]
  box: boolean
  colour: string
  label?: string
}

// Parse highlights (ADR 0076): a box's margin round its element and its corner radius, and the label tab's
// height and side inset, px on screen (the label's size is in index.css); a longer name than TAB_CHARS is cut
// short (a warning's sentence)
const MARK_PAD = 6,
  MARK_ROUND = 4,
  TAB_H = 16,
  TAB_X = 6,
  TAB_CHARS = 40

/** A box round polygon `g` aligned with its longest side (a door or window in a plan drawn at an angle stays
 *  boxed along its wall), `pad` larger each way: its angle (degrees, SVG frame) and extent in that turned
 *  frame. */
function orientedBox(g: Geometry, pad: number) {
  const pts = (g.type === 'Polygon' ? g.coordinates[0] : g.coordinates.flatMap((q) => q[0])).map(([x, y]) => [x, -y])
  let best = 0,
    t = 0
  for (let i = 0; i + 1 < pts.length; i++) {
    const dx = pts[i + 1][0] - pts[i][0],
      dy = pts[i + 1][1] - pts[i][1]
    if (Math.hypot(dx, dy) > best) {
      best = Math.hypot(dx, dy)
      t = Math.atan2(dy, dx)
    }
  }
  const c = Math.cos(t),
    s = Math.sin(t)
  const us = pts.map(([x, y]) => x * c + y * s),
    vs = pts.map(([x, y]) => -x * s + y * c)
  const [u0, u1] = [Math.min(...us) - pad, Math.max(...us) + pad]
  const [v0, v1] = [Math.min(...vs) - pad, Math.max(...vs) + pad]
  return {
    deg: (t * 180) / Math.PI,
    u0,
    v0,
    w: u1 - u0,
    h: v1 - v0,
  }
}

/** A name on a tab, upright at screen size, centred on SVG point (x, y), sized to its text (`px`: plan units
 *  per screen pixel): a Parse result's (cut short, in capitals) and, in Sense, a participant's (ADR 0098). The
 *  tab takes its colour from `--mark`. */
export function PlanTab({ x, y, label, px }: { x: number; y: number; label: string; px: number }) {
  const text = useRef<SVGTextElement>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    if (text.current) setW(text.current.getComputedTextLength())
  }, [label])
  const width = w + 2 * TAB_X
  return (
    <g transform={`translate(${x} ${y}) scale(${px})`}>
      <rect className="mark-tab" x={-width / 2} y={-TAB_H / 2} width={width} height={TAB_H} rx={3} />
      <text ref={text} className="mark-label" x={0} y={0}>
        {label}
      </text>
    </g>
  )
}

/** Parse results on the plan (ADR 0076, 0093): each element's shapes tinted in its colour, or a rounded box
 *  along each thin one (doors, windows); a labelled one is stronger, its name on a tab centred on the element,
 *  as a parsed document's elements are tagged. `px` is one screen pixel in plan units. */
export const Marks = memo(function Marks({ marks, px }: { marks: Mark[]; px: number }) {
  return (
    <g className="marks">
      {marks.map((m) => {
        if (!m.geometry.length) return null
        const boxes = m.box ? m.geometry.map((g) => orientedBox(g, MARK_PAD * px)) : []
        // the tab sits at the element's centre: its parts' centroids weighted by their area
        let sa = 0,
          sx = 0,
          sy = 0
        for (const g of m.geometry) {
          const a = area(g),
            [x, y] = labelPoint(g)
          sa += a
          sx += a * x
          sy += a * y
        }
        const centre = sa > 0 ? [sx / sa, -sy / sa] : [labelPoint(m.geometry[0])[0], -labelPoint(m.geometry[0])[1]]
        return (
          <g key={m.key} className={`mark${m.label ? ' strong' : ''}`} style={{ '--mark': m.colour } as CSSProperties}>
            {m.box
              ? boxes.map((b, i) => (
                  <rect
                    key={i}
                    transform={`rotate(${b.deg})`}
                    x={b.u0}
                    y={b.v0}
                    width={b.w}
                    height={b.h}
                    rx={MARK_ROUND * px}
                    vectorEffect="non-scaling-stroke"
                  />
                ))
              : m.geometry.map((g, i) => <path key={i} d={pathD(g)} vectorEffect="non-scaling-stroke" />)}
            {m.label && (
              <PlanTab
                x={centre[0]}
                y={centre[1]}
                label={(m.label.length > TAB_CHARS
                  ? `${m.label.slice(0, TAB_CHARS - 1).trimEnd()}…`
                  : m.label
                ).toUpperCase()}
                px={px}
              />
            )}
          </g>
        )
      })}
    </g>
  )
})

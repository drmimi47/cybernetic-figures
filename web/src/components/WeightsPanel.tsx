import { useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'

const R = 100 // the chart's radius (SVG units); a weight of 1 reaches it
const RINGS = 5 // grid rings, at 0.2 steps
const LABEL_GAP = 16 // from the outer ring to a layer's name

/** Populate's Weights tab (ADR 0111): a spider chart with a vertex per Syntax layer (`axes`), the selected
 *  mannequin's weights (0 to 1) as a polygon in its colour, each vertex dragged along its axis to set that
 *  weight. A plain seed, or nothing selected, shows the chart without a polygon. Not read by anything yet. */
export function WeightsPanel({
  axes,
  name,
  colour,
  weights,
  onWeights,
}: {
  axes: string[]
  /** The seed selected's name (Perceptant 3, or Seed), or null for none. */
  name: string | null
  colour: string | null
  /** Its weight on each axis, or null: no mannequin, no polygon. */
  weights: number[] | null
  onWeights: (w: number[]) => void
}) {
  const svg = useRef<SVGSVGElement>(null)
  const dragging = useRef<number | null>(null)
  const n = axes.length
  // axis k's direction, from the top, clockwise
  const dir = (k: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * k) / n
    return [Math.cos(a), Math.sin(a)]
  }
  const at = (k: number, v: number) => dir(k).map((c) => c * v * R)
  const ring = (v: number) => axes.map((_, k) => at(k, v).join(',')).join(' ')
  // a vertex dragged: the pointer's distance along its axis, as a weight
  const drag = (e: ReactPointerEvent) => {
    const k = dragging.current
    if (k === null || !weights || !svg.current) return
    const m = svg.current.getScreenCTM()
    if (!m) return
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    const [dx, dy] = dir(k)
    const v = Math.min(1, Math.max(0, (p.x * dx + p.y * dy) / R))
    onWeights(weights.map((w, i) => (i === k ? Math.round(v * 100) / 100 : w)))
  }
  return (
    <section className="weights" style={colour ? ({ '--weight': colour } as CSSProperties) : undefined}>
      {name && <p className="weights-who">{name}</p>}
      <svg
        ref={svg}
        className="spider"
        viewBox={`${-R - 90} ${-R - 34} ${2 * R + 180} ${2 * R + 76}`}
        onPointerMove={drag}
        onPointerUp={() => (dragging.current = null)}
        onPointerCancel={() => (dragging.current = null)}
      >
        {Array.from({ length: RINGS }, (_, i) => (
          <polygon key={i} className="spider-ring" points={ring((i + 1) / RINGS)} />
        ))}
        {axes.map((_, k) => {
          const [x, y] = at(k, 1)
          return <line key={k} className="spider-axis" x1={0} y1={0} x2={x} y2={y} />
        })}
        {axes.map((a, k) => {
          const [dx, dy] = dir(k)
          const x = dx * (R + LABEL_GAP),
            y = dy * (R + LABEL_GAP)
          const anchor = Math.abs(dx) < 0.2 ? 'middle' : dx > 0 ? 'start' : 'end'
          const words = a.split(' ')
          // above the top vertex the name sits on its last line; below the chart, from its first
          const y0 = dy < -0.5 ? y - (words.length - 1) * 13 : dy > 0.5 ? y + 9 : y - ((words.length - 1) * 13) / 2 + 4
          return (
            <text key={a} className="spider-label" x={x} y={y0} textAnchor={anchor}>
              {words.map((w, i) => (
                <tspan key={i} x={x} dy={i ? 13 : 0}>
                  {w}
                </tspan>
              ))}
            </text>
          )
        })}
        {weights && (
          <>
            <polygon className="spider-shape" points={weights.map((w, k) => at(k, w).join(',')).join(' ')} />
            {weights.map((w, k) => {
              const [x, y] = at(k, w)
              return (
                <circle
                  key={k}
                  className="spider-vertex"
                  cx={x}
                  cy={y}
                  r={5}
                  onPointerDown={(e) => {
                    e.preventDefault()
                    svg.current?.setPointerCapture(e.pointerId)
                    dragging.current = k
                  }}
                >
                  <title>{`${axes[k]}: ${Math.round(w * 100)}%`}</title>
                </circle>
              )
            })}
          </>
        )}
      </svg>
      {weights && (
        <ul className="weights-list">
          {axes.map((a, k) => (
            <li key={a}>
              <span>{a}</span>
              <span className="mono">{Math.round(weights[k] * 100)}%</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

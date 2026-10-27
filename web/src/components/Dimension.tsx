import type { Snap } from '../measure'
import { feetInches } from '../units'

// Measure (ADR 0075): the dimension line's end ticks and its label's offset from the line, px on screen (the
// label's size is in index.css)
const TICK = 5,
  LABEL_OFF = 10

/** Measure (ADR 0075): the dimension line between the two points, with architectural ticks at its ends and
 *  its length in feet and inches along it, kept upright; and a mark where the pointer snaps (a square on a
 *  wall corner, a diamond on a wall edge). `px` is one screen pixel in plan units. */
export function Dimension({
  ruler,
  aim,
  px,
}: {
  ruler: { a: Snap; b: Snap; live: boolean } | null
  aim: Snap | null
  px: number
}) {
  const mark = (s: Snap, key: string) =>
    s.kind === 'corner' ? (
      <rect key={key} className="measure-snap" x={s.x - 4 * px} y={-s.y - 4 * px} width={8 * px} height={8 * px} />
    ) : s.kind === 'edge' ? (
      <rect
        key={key}
        className="measure-snap"
        x={s.x - 3.5 * px}
        y={-s.y - 3.5 * px}
        width={7 * px}
        height={7 * px}
        transform={`rotate(45 ${s.x} ${-s.y})`}
      />
    ) : null
  let line = null
  if (ruler) {
    const { a, b } = ruler
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    if (len > 1e-4) {
      // on screen (SVG, y down): the line's angle, turned to read left to right
      let deg = (Math.atan2(-(b.y - a.y), b.x - a.x) * 180) / Math.PI
      if (deg > 90) deg -= 180
      if (deg <= -90) deg += 180
      const t = (deg * Math.PI) / 180
      const mx = (a.x + b.x) / 2,
        my = -(a.y + b.y) / 2
      const lx = mx + LABEL_OFF * px * Math.sin(t),
        ly = my - LABEL_OFF * px * Math.cos(t)
      // ticks: short strokes at 45 degrees to the line, through each end
      const ux = (b.x - a.x) / len,
        uy = -(b.y - a.y) / len
      const k = (TICK * px) / Math.SQRT2
      const tick = (x: number, y: number) =>
        `M${x - k * (ux - uy)},${y - k * (uy + ux)}L${x + k * (ux - uy)},${y + k * (uy + ux)}`
      line = (
        <>
          {/* a white halo under the ink, so the line reads over walls and floor alike */}
          {['measure-halo', 'measure-line'].map((c) => (
            <path
              key={c}
              className={c}
              d={`M${a.x},${-a.y}L${b.x},${-b.y}${tick(a.x, -a.y)}${tick(b.x, -b.y)}`}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {/* set in screen pixels in a group scaled to the plan: text under one plan unit renders wrongly */}
          <g transform={`translate(${lx} ${ly}) rotate(${deg}) scale(${px})`}>
            <text className="measure-label">{feetInches(len)}</text>
          </g>
        </>
      )
    }
  }
  return (
    <g className="measure">
      {line}
      {ruler && mark(ruler.a, 'a')}
      {ruler && !ruler.live && mark(ruler.b, 'b')}
      {aim && mark(aim, 'aim')}
    </g>
  )
}

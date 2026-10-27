import type { CSSProperties } from 'react'
import { RINGS } from '../rings'
import type { Tool } from '../tools'
import { MultiSelectIcon, TrashIcon } from './icons'

/** What a move drags (ADR 0083): the selected seeds anywhere (a seed or the gumball's centre), along the
 *  plan's x or y (its arrows), or turned to face another way (its ring). */
export type Grip = 'free' | 'x' | 'y' | 'turn'

// the gumball (ADR 0083), px on screen: its arrows' span from its centre and their heads' length, its ring's
// radius, its centre square's half side
const ARROW_FROM = 10,
  ARROW_TO = 62,
  HEAD = 11
export const RING = 42,
  SQUARE = 5

/** The selected seeds' gumball (ADR 0083), at SVG point (x, y), drawn as the seeds are (in colour, with a
 *  white halo and dark edges) in the mannequin viewer's gumball colours: a centre square to drag them
 *  anywhere, a red arrow along the plan's x and a green one along its y, and (`ring`, for mannequins) a blue
 *  ring about the vertical to turn them. Sized in screen pixels (`px`: plan units per pixel); the handle
 *  `held` stays thick while dragged. */
export function Gumball(p: { x: number; y: number; px: number; ring: boolean; held: Grip | null; many: boolean }) {
  const them = p.many ? 'the selected seeds' : 'the selected seed'
  const grip = (g: Grip) => ({ className: `grip${p.held === g ? ' held' : ''}`, 'data-grip': g })
  const head = `${ARROW_TO},0 ${ARROW_TO - HEAD},${-HEAD / 2.4} ${ARROW_TO - HEAD},${HEAD / 2.4}`
  const arrow = (a: 'x' | 'y', way: string) => (
    <g
      {...grip(a)}
      style={{ '--axis': RINGS[a] } as CSSProperties}
      transform={a === 'y' ? 'rotate(-90)' : undefined} // the plan's y is up the screen
    >
      <line className="grip-hit" x1={ARROW_FROM} x2={ARROW_TO} y1={0} y2={0} />
      <line className="grip-halo" x1={ARROW_FROM} x2={ARROW_TO - HEAD} y1={0} y2={0} />
      <polygon className="grip-halo" points={head} />
      <line className="grip-ink" x1={ARROW_FROM} x2={ARROW_TO - HEAD} y1={0} y2={0} />
      <polygon className="grip-head" points={head} />
      <title>{`Drag to move ${them} ${way} only, up to a wall`}</title>
    </g>
  )
  return (
    <g className="gumball" transform={`translate(${p.x} ${p.y}) scale(${p.px})`}>
      {p.ring && (
        <g {...grip('turn')} style={{ '--axis': RINGS.z } as CSSProperties}>
          <circle className="grip-hit" r={RING} />
          <circle className="grip-halo" r={RING} />
          <circle className="grip-ink" r={RING} />
          <title>{`Drag to turn ${them} to face another way (Shift: in steps of 15°)`}</title>
        </g>
      )}
      {arrow('x', 'left or right (x)')}
      {arrow('y', 'up or down the plan (y)')}
      <g {...grip('free')}>
        <rect className="grip-halo" x={-SQUARE} y={-SQUARE} width={2 * SQUARE} height={2 * SQUARE} />
        <rect className="grip-centre" x={-SQUARE} y={-SQUARE} width={2 * SQUARE} height={2 * SQUARE} />
        <title>{`Drag to move ${them} anywhere their bodies fit (or drag a seed itself)`}</title>
      </g>
    </g>
  )
}

/** The selected seeds' toolbar (ADR 0078), centred under them: icon buttons, named by their tooltips, for
 *  Delete and Multi-select (which switches the tool on, again back to Select; with several selected, their
 *  count beside its icon). Moving them is the gumball's (ADR 0083). */
export function SeedToolbar(p: {
  x: number
  y: number
  tool: Tool
  count: number
  onTool: (t: Tool) => void
  onDelete: () => void
}) {
  const toggle = (t: Tool) => p.onTool(p.tool === t ? 'select' : t)
  return (
    <div
      className="seed-toolbar"
      role="toolbar"
      aria-label="Selected seeds"
      style={{ left: p.x, top: p.y }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        onClick={p.onDelete}
        title={`Delete the ${p.count > 1 ? `${p.count} selected seeds` : 'selected seed'} (Delete)`}
        aria-label="Delete"
      >
        <TrashIcon />
      </button>
      <button
        className={p.tool === 'multi' ? 'on' : ''}
        aria-pressed={p.tool === 'multi'}
        onClick={() => toggle('multi')}
        title="Multi-select: click seeds to add or remove them, or drag a box round several (or hold Shift)"
        aria-label="Multi-select"
      >
        <MultiSelectIcon />
        {p.count > 1 && <span className="seed-count mono">{p.count}</span>}
      </button>
    </div>
  )
}

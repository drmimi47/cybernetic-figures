import { useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import Reveal from '../components/Reveal'
import { anchorOf } from '../pages/order'
import type { Loop } from '../flow/graph'
import { HOSTS_COPY, hostLoops, loopName, type Glyph as GlyphKind, type Host } from './hostsCopy'
import './hosts.css'

/** Where it works: the tools the product runs inside, read from the System diagram (hostsCopy.ts, flow/graph.ts), and
 *  its own app in the browser, after mnml.ai's "Works inside Rhino, Grasshopper, SketchUp, Revit and Archicad"
 *  (looked at 2026-12-06: a two-column heading, then large cards of a screenshot each, a logo, a version line, a
 *  sentence and a download button). Ours keeps the idea, not the size: one tight row of five small cards, each a line
 *  drawing of the host's role (never its logo), its name, the loops it runs as the System's chevrons name them, and
 *  one line of what the product does there. The app in the browser comes last, set apart by a deeper ground and the
 *  product's mark, the diagram's own (the Kinematic adaptation group's, --flow-product-mark).
 *
 *  Pointing at a card lifts it a little and draws its glyph's one motion, and the cards that share none of its loops
 *  go quiet, as the System's quiet the loops not lit: point at Grasshopper and Rhinoceros and TouchDesigner stay, its
 *  LIVE and INTERACTIVE company. Nothing to click, so nothing to tab to; a pointer only (a touch shows them all, still).
 *  SVG and CSS only, no canvas, so it is ready the moment it is near. Asking for less motion, no lift and no glyph
 *  motion; the quieting stays, at once. */

/** The host's role as a small line drawing, 32 units square, in the card's glyph ink. One part of each moves while
 *  the card is pointed at (hosts.css): the curve draws itself, the wires flow, the sheet lifts off its stack, the
 *  sensor's waves go out, the figure steps into the window. */
function Glyph({ kind }: { kind: GlyphKind }) {
  const svg = (children: ReactNode) => (
    <svg className={`glyph glyph--${kind}`} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
  switch (kind) {
    // a working drawing: a cubic curve and its control polygon, the points it is drawn by
    case 'curve':
      return svg(
        <>
          <path className="glyph__faint" d="M4 25 L10 6 L22 27 L28 7" />
          <path className="glyph__draw" pathLength={1} d="M4 25 C10 6 22 27 28 7" />
          {[
            [4, 25],
            [10, 6],
            [22, 27],
            [28, 7],
          ].map(([x, y]) => (
            <rect key={`${x}${y}`} className="glyph__point" x={x - 1.6} y={y - 1.6} width={3.2} height={3.2} />
          ))}
        </>,
      )
    // a canvas of components: two inputs wired into one
    case 'graph':
      return svg(
        <>
          <rect x={3} y={5} width={9} height={7} rx={1.5} />
          <rect x={3} y={20} width={9} height={7} rx={1.5} />
          <rect x={20} y={11.5} width={9} height={9} rx={1.5} />
          <path className="glyph__wire" d="M12 8.5 C16.5 8.5 15.5 14.5 20 14.5" />
          <path className="glyph__wire" d="M12 23.5 C16.5 23.5 15.5 17.5 20 17.5" />
          <circle className="glyph__port" cx={12} cy={8.5} r={1.2} />
          <circle className="glyph__port" cx={12} cy={23.5} r={1.2} />
        </>,
      )
    // a finished set: a sheet with its plan and title block, on the one under it
    case 'sheet':
      return svg(
        <>
          <path className="glyph__faint" d="M9 3 H28 V24" />
          <g className="glyph__lift">
            <rect className="glyph__paper" x={4} y={6} width={21} height={23} rx={1} />
            <path d="M4 24.5 H25 M18 24.5 V29" />
            <path d="M8 10 H21 V20.5 H8 Z M14.5 10 V14 M14.5 16.8 V20.5 M8 15.5 H12" />
          </g>
        </>,
      )
    // a room seen: a depth sensor's bar and lenses, its waves going out
    case 'sensor':
      return svg(
        <>
          <rect x={4} y={4} width={24} height={7} rx={3.5} />
          <circle cx={11} cy={7.5} r={1.6} />
          <circle cx={21} cy={7.5} r={1.6} />
          <path className="glyph__wave" style={{ '--w': 0 } as CSSProperties} d="M11 15 Q16 18.5 21 15" />
          <path className="glyph__wave" style={{ '--w': 1 } as CSSProperties} d="M8 19.5 Q16 25 24 19.5" />
          <path className="glyph__wave" style={{ '--w': 2 } as CSSProperties} d="M5 24 Q16 31.5 27 24" />
        </>,
      )
    // its own window: a browser with a figure in it
    case 'browser':
      return svg(
        <>
          <rect x={3} y={5} width={26} height={23} rx={2.5} />
          <path d="M3 10.5 H29" />
          <circle className="glyph__dot" cx={6.5} cy={7.8} r={0.9} />
          <circle className="glyph__dot" cx={9.3} cy={7.8} r={0.9} />
          <circle className="glyph__dot" cx={12.1} cy={7.8} r={0.9} />
          <g className="glyph__figure">
            <circle cx={16} cy={14.6} r={1.9} />
            <path d="M16 16.8 V21.6 M12.8 18.6 H19.2 M16 21.6 L14 25.4 M16 21.6 L18 25.4" />
          </g>
        </>,
      )
  }
}

interface CardProps {
  host: Host
  /** its place in the row, for the stagger as the row comes in */
  index: number
  quiet: boolean
  onPoint: (loops: Loop[] | null) => void
}

function Card({ host, index, quiet, onPoint }: CardProps) {
  const loops = hostLoops(host)
  const mouse = (e: ReactPointerEvent) => e.pointerType === 'mouse'
  return (
    <li
      className={`host${host.home ? ' host--home' : ''}${quiet ? ' is-quiet' : ''}`}
      style={{ '--i': index } as CSSProperties}
      onPointerEnter={(e) => mouse(e) && onPoint(loops)}
      onPointerLeave={(e) => mouse(e) && onPoint(null)}
    >
      <div className="host__top">
        <span className="host__glyph">
          <Glyph kind={host.glyph} />
        </span>
        <span className="host__loops">
          {loops.map((l) => (
            <span key={l} className={`host__loop host__loop--${l}`}>
              {loopName(l)}
            </span>
          ))}
        </span>
      </div>
      <h3 className="host__name">
        {host.home && <span className="host__mark" aria-hidden="true" />}
        {host.name}
      </h3>
      <p className="host__note">{host.note}</p>
    </li>
  )
}

export default function Hosts() {
  // the loops of the card pointed at; the cards sharing none of them go quiet
  const [active, setActive] = useState<Loop[] | null>(null)
  return (
    <section className="section hosts" {...anchorOf('hosts')} aria-labelledby="hosts-title">
      <div className="wrap">
        <Reveal className="section__head">
          <h2 className="h1" id="hosts-title">
            {HOSTS_COPY.title} <span className="soft">{HOSTS_COPY.soft}</span>
          </h2>
          <p className="lead section__lead">{HOSTS_COPY.lead}</p>
        </Reveal>
        <Reveal as="ul" className="hosts__row" threshold={0.3}>
          {HOSTS_COPY.hosts.map((h, i) => (
            <Card
              key={h.id}
              host={h}
              index={i}
              quiet={!!active && !hostLoops(h).some((l) => active.includes(l))}
              onPoint={setActive}
            />
          ))}
        </Reveal>
      </div>
    </section>
  )
}

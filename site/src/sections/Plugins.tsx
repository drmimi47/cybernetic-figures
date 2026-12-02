import Reveal from '../components/Reveal'
import { link } from '../components/Nav'

/** The five capabilities as doors (docs/v2/review-and-brief.md §0b, Plugins). The names are working names. A door
 *  can open on a section further down (`more`). */
const PLUGINS: {
  name: string
  line: string
  art: React.ReactNode
  more?: { href: string; label: string }
}[] = [
  {
    name: 'Populate',
    line: 'Figures for your project, from a brief in plain words.',
    art: <PopulateArt />,
  },
  {
    name: 'Pose',
    line: 'Posed by what is around them, or by hand.',
    art: <PoseArt />,
  },
  {
    name: 'Perceive',
    line: 'What each figure sees, measured. Ask a question, get a number, try a revision.',
    art: <PerceiveArt />,
  },
  {
    name: 'Animate',
    line: 'A day in the space, played out.',
    art: <AnimateArt />,
  },
  {
    name: 'Render',
    line: 'Each figure drawn as a real person, dressed as you describe.',
    art: <RenderArt />,
    more: { href: '/#render-prompt', label: 'What Render is told' },
  },
]

export default function Plugins() {
  return (
    <section className="section" id="plugins" data-label="Plugins" aria-labelledby="plugins-title">
      <div className="wrap">
        <Reveal className="section__head">
          <h2 className="h1" id="plugins-title">
            One figure. Five plugins.
            <span className="soft"> Take only what you need.</span>
          </h2>
          <p className="lead section__lead">Populate a drawing in seconds, or ask every figure what it sees.</p>
        </Reveal>
        <Reveal as="ol" className="plugins">
          {PLUGINS.map((p, i) => (
            <li className="plugin" key={p.name} style={{ '--i': i } as React.CSSProperties}>
              <div className="plugin__art" aria-hidden="true">
                {p.art}
              </div>
              <div className="plugin__body">
                <h3 className="plugin__name">{p.name}</h3>
                <p className="plugin__line">{p.line}</p>
                {p.more && (
                  <a className="plugin__more" href={p.more.href} onClick={link(p.more.href)}>
                    {p.more.label} <span aria-hidden="true">→</span>
                  </a>
                )}
              </div>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  )
}

// ---- line drawings: one per plugin, in the plan's own language ----------------------------------------------

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

function Figure({ x, y, r = 4.8, a = -90, lit = false }: { x: number; y: number; r?: number; a?: number; lit?: boolean }) {
  const rad = (a * Math.PI) / 180
  const vx = Math.cos(rad)
  const vy = Math.sin(rad)
  return (
    <g>
      <ellipse cx={x} cy={y} rx={r * 1.9} ry={r} transform={`rotate(${a + 90} ${x} ${y})`} fill="var(--paper)" stroke="currentColor" strokeWidth="1.2" />
      <circle cx={x} cy={y} r={r * 0.95} fill="var(--paper)" stroke="currentColor" strokeWidth="1.2" />
      <path
        d={`M${x + vx * r * 0.95 - vy * r * 0.7} ${y + vy * r * 0.95 + vx * r * 0.7} Q ${x + vx * r * 1.35} ${y + vy * r * 1.35} ${x + vx * r * 0.95 + vy * r * 0.7} ${y + vy * r * 0.95 - vx * r * 0.7}`}
        fill="none"
        stroke={lit ? 'var(--accent)' : 'currentColor'}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </g>
  )
}

function PopulateArt() {
  return (
    <svg viewBox="0 0 160 110">
      <path {...S} d="M12 14 H148 V96 H12 Z M70 14 V52 M70 66 V96 M70 52 H104 M118 52 H148" />
      <g className="art-pop">
        <g style={{ '--d': 0 } as React.CSSProperties}>
          <Figure x={36} y={38} a={-60} />
        </g>
        <g style={{ '--d': 1 } as React.CSSProperties}>
          <Figure x={46} y={74} a={10} />
        </g>
        <g style={{ '--d': 2 } as React.CSSProperties}>
          <Figure x={95} y={32} a={160} />
        </g>
        <g style={{ '--d': 3 } as React.CSSProperties}>
          <Figure x={122} y={76} a={-120} lit />
        </g>
        <g style={{ '--d': 4 } as React.CSSProperties}>
          <Figure x={92} y={80} r={3.4} a={-40} />
        </g>
      </g>
    </svg>
  )
}

function PoseArt() {
  return (
    <svg viewBox="0 0 160 110">
      <path {...S} d="M20 92 H140" strokeOpacity="0.35" />
      {/* a desk, and a figure leaning on it */}
      <path {...S} d="M88 60 H136 M92 60 V92 M132 60 V92" />
      <g className="art-pose">
        <circle cx="64" cy="28" r="7" {...S} fill="var(--paper)" />
        <path {...S} d="M58 24.5 Q64 21 70.5 25" stroke="var(--accent)" strokeWidth="2.2" />
        <path {...S} d="M62 36 L66 62 M66 62 L60 92 M66 62 L74 92 M63 42 L82 56 L90 59 M63 42 L76 58 L88 61" />
      </g>
      {/* and one seated on a bench */}
      <path {...S} d="M18 74 H48 M22 74 V92 M44 74 V92" />
      <circle cx="32" cy="44" r="6" {...S} fill="var(--paper)" />
      <path {...S} d="M32 51 L33 72 L48 72 L50 92 M33 56 L42 66" />
    </svg>
  )
}

function PerceiveArt() {
  return (
    <svg viewBox="0 0 160 110">
      <path {...S} d="M12 14 H148 V96 H12 Z M60 14 V44 M60 60 V96 M104 52 H148" />
      <path className="art-cone" d="M40 70 L148 30 L148 52 L104 52 L100 96 L58 96 Z" fill="var(--accent)" fillOpacity="0.16" stroke="var(--accent)" strokeWidth="1" />
      <Figure x={40} y={70} a={-20} lit />
      <circle cx="126" cy="80" r="3" fill="currentColor" opacity="0.35" />
      <circle cx="84" cy="84" r="3" fill="var(--accent)" />
    </svg>
  )
}

function AnimateArt() {
  return (
    <svg viewBox="0 0 160 110">
      <path {...S} d="M14 84 C 46 84, 52 30, 90 30 S 140 64, 146 40" strokeDasharray="3 5" opacity="0.55" />
      <g className="art-walk">
        <Figure x={14} y={84} r={3.6} a={0} />
        <Figure x={90} y={30} r={3.6} a={0} />
        <Figure x={146} y={40} r={3.6} a={-40} lit />
      </g>
      <circle cx="132" cy="86" r="13" {...S} />
      <path {...S} d="M132 78 V86 L138 90" stroke="var(--accent)" />
    </svg>
  )
}

/** The real thing: a posed mannequin's overhead reference, and the person the Render stage drew from it. */
function RenderArt() {
  return (
    <svg viewBox="0 0 160 110">
      <image href="/renders/248d60ed0d3a28af8c8cd1ef.ref.png" x="2" y="14" width="74" height="82" />
      <path {...S} d="M74 55 H86 M81 50 L86 55 L81 60" />
      <image className="art-render" href="/renders/248d60ed0d3a28af8c8cd1ef.png" x="84" y="14" width="74" height="82" />
    </svg>
  )
}

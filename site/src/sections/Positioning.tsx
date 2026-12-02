import Reveal from '../components/Reveal'
import Mark from '../components/Mark'
import { NAME } from '../brand'

/** Where the product stands among the alternatives: two questions, four answers. */
export default function Positioning() {
  return (
    <section className="section" id="compare" data-label="Where it stands" aria-labelledby="compare-title">
      <div className="wrap compare">
        <Reveal className="section__head compare__head">
          <h2 className="h1" id="compare-title">
            Everyone else does half.
          </h2>
        </Reveal>
        <Reveal className="quad" threshold={0.35}>
          <span className="quad__axis quad__axis--y label">Knows the project's people →</span>
          <span className="quad__axis quad__axis--x label">Knows the drawing →</span>
          <div className="quad__cell" style={{ '--i': 0 } as React.CSSProperties}>
            <Glyph kind="paint" />
            <h3>Image generators</h3>
            <p>Painted over a picture. Blind to the plan.</p>
          </div>
          <div className="quad__cell quad__cell--us" style={{ '--i': 3 } as React.CSSProperties}>
            <Mark size={34} />
            <h3>{NAME}</h3>
            <p>The project's people, placed by its drawing. And they see it.</p>
          </div>
          <div className="quad__cell" style={{ '--i': 1 } as React.CSSProperties}>
            <Glyph kind="cutout" />
            <h3>Cut-out libraries</h3>
            <p>The same figures in every project, placed by hand.</p>
          </div>
          <div className="quad__cell" style={{ '--i': 2 } as React.CSSProperties}>
            <Glyph kind="crowd" />
            <h3>Crowd simulation</h3>
            <p>One default body, no view of its own.</p>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

/** Small drawings of what each alternative gives. */
function Glyph({ kind }: { kind: 'paint' | 'cutout' | 'crowd' }) {
  const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' as const }
  return (
    <svg className="quad__glyph" viewBox="0 0 84 40" aria-hidden="true">
      {kind === 'paint' && (
        <>
          <rect x="1" y="1" width="50" height="38" rx="4" {...line} opacity="0.45" />
          <circle cx="26" cy="14" r="5.5" fill="currentColor" opacity="0.75" />
          <path d="M14 39 C14 27 19 22 26 22 C33 22 38 27 38 39 Z" fill="currentColor" opacity="0.75" />
          <path d="M62 10 L64 16 L70 18 L64 20 L62 26 L60 20 L54 18 L60 16 Z" fill="currentColor" opacity="0.55" />
        </>
      )}
      {kind === 'cutout' &&
        [10, 34, 58].map((x) => (
          <g key={x} transform={`translate(${x} 0)`} fill="currentColor" opacity="0.7">
            <circle cx="8" cy="6" r="4.2" />
            <path d="M2 39 L3 22 C3 15 5 12 8 12 C11 12 13 15 13 22 L14 39 L10 39 L8 27 L6 39 Z" />
          </g>
        ))}
      {kind === 'crowd' && (
        <>
          <path d="M2 30 C24 30 30 10 52 10 S 76 20 82 20" {...line} strokeDasharray="2 4" opacity="0.45" />
          {[
            [10, 30],
            [26, 24],
            [40, 13],
            [56, 10],
            [72, 17],
          ].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="3.6" fill="currentColor" opacity="0.7" />
          ))}
        </>
      )}
    </svg>
  )
}

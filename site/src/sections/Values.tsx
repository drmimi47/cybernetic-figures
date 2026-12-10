import Reveal from '../components/Reveal'
import { anchorOf } from '../pages/order'

export const VALUES: [string, string][] = [
  ['Specific', 'generic'],
  ['Perceiving', 'decorating'],
  ['Every body', 'the default body'],
  ['Explained', 'automatic'],
  ['Drawing', 'picture'],
]

/** What each value means, in a sentence: under it here and on the manifesto (pages/Manifesto.tsx), one list for both
 *  since 2026-12-08 (the manifesto's alone until then). Every body's is the author's line of that day (the manifesto's
 *  until then: "Children, older people and people using mobility aids are drawn at their own sizes, from the start."). */
export const VALUE_LINES: Record<string, string> = {
  Specific: 'The figures come from this project: its brief, its people, its rooms.',
  Perceiving: 'A figure is worth drawing when it can tell you something about the space it stands in.',
  'Every body': 'Children, older people and wheelchair users, at their own sizes, from the first sketch.',
  Explained: 'Every number says where it came from, and every placement can be traced to the drawing.',
  Drawing: 'The figures serve plans and sections first. The picture comes after the drawing, not instead of it.',
}

/** The manifesto's values, as a dark interlude (where it stands is the page's order's, pages/order.ts), each with its
 *  meaning in a quiet line under it (2026-12-08). */
export default function Values() {
  return (
    <section className="section values" {...anchorOf('values')} data-theme="dark" aria-labelledby="values-title">
      <div className="wrap">
        <Reveal className="values__head">
          {/* the author's since 2026-12-09 (until then "Entourage is the most generic thing in a specific drawing.",
              which the manifesto keeps) */}
          <blockquote className="values__quote" id="values-title">
            Who you draw is a design decision.
          </blockquote>
        </Reveal>
        <Reveal as="ol" className="values__list" threshold={0.25}>
          {VALUES.map(([a, b], i) => (
            <li key={a} style={{ '--i': i } as React.CSSProperties}>
              <span className="values__a">{a}</span> <span className="values__over">over</span>{' '}
              <span className="values__b">{b}.</span>
              <span className="values__line">{VALUE_LINES[a]}</span>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  )
}

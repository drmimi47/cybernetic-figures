import Reveal from '../components/Reveal'
import { anchorOf } from '../pages/order'
import { link } from '../components/Nav'

export const VALUES: [string, string][] = [
  ['Specific', 'generic'],
  ['Perceiving', 'decorating'],
  ['Every body', 'the default body'],
  ['Explained', 'automatic'],
  ['Drawing', 'picture'],
]

/** The manifesto's values, as a dark interlude (where it stands is the page's order's, pages/order.ts). */
export default function Values() {
  return (
    <section className="section values" {...anchorOf('values')} data-theme="dark" aria-labelledby="values-title">
      <div className="wrap">
        <Reveal className="values__head">
          <blockquote className="values__quote" id="values-title">
            Entourage is the most generic thing in a specific drawing.
          </blockquote>
        </Reveal>
        <Reveal as="ol" className="values__list" threshold={0.25}>
          {VALUES.map(([a, b], i) => (
            <li key={a} style={{ '--i': i } as React.CSSProperties}>
              <span className="values__a">{a}</span> <span className="values__over">over</span>{' '}
              <span className="values__b">{b}.</span>
            </li>
          ))}
        </Reveal>
        <a className="btn btn--accent values__cta" href="/manifesto" onClick={link('/manifesto')}>
          Read the manifesto <span aria-hidden="true">→</span>
        </a>
      </div>
    </section>
  )
}

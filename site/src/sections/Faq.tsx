import { useState, type CSSProperties } from 'react'
import Reveal from '../components/Reveal'
import { anchorOf } from '../pages/order'
import { FAQ_COPY } from './faqCopy'
import './faq.css'

/** Questions, answered (added 2026-12-05), after Snaptrude's FAQ: the heading in a column at the left, the questions
 *  in a list at the right between hairlines, each opened by its +, as many open at once as the reader likes (Motif's
 *  and Snaptrude's both stay open). Where it stands is the page's order's (pages/order.ts): after The system and before
 *  the close, as the page stands since the evening of 2026-12-07 (that morning, after the closing question with The
 *  system, an appendix for the doubts the case leaves; until then between Values and the close).
 *
 *  Each question is a button in a heading (aria-expanded, aria-controls), so Tab reaches it and Enter or Space opens
 *  it; its answer opens to its height (faq.css: a grid row from 0fr to 1fr), at once when less motion is asked for.
 *  Its words are faqCopy.ts's. */
export default function Faq() {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())
  const toggle = (id: string) =>
    setOpen((was) => {
      const next = new Set(was)
      if (!next.delete(id)) next.add(id)
      return next
    })
  return (
    <section className="section faq" {...anchorOf('faq')} aria-labelledby="faq-title">
      <div className="wrap faq__grid">
        <Reveal className="faq__head">
          <p className="label faq__label">{FAQ_COPY.label}</p>
          <h2 className="h1 faq__title" id="faq-title">
            {FAQ_COPY.title}
            <span className="soft"> {FAQ_COPY.soft}</span>
          </h2>
        </Reveal>
        <Reveal as="ul" className="faq__list" threshold={0.1}>
          {FAQ_COPY.items.map((f, i) => {
            const on = open.has(f.id)
            return (
              <li key={f.id} className={`faq__item${on ? ' is-open' : ''}`} style={{ '--i': i } as CSSProperties}>
                <h3 className="faq__q">
                  <button
                    type="button"
                    className="faq__button"
                    id={`faq-q-${f.id}`}
                    aria-expanded={on}
                    aria-controls={`faq-a-${f.id}`}
                    onClick={() => toggle(f.id)}
                  >
                    <span className="faq__q-text">{f.q}</span>
                    <span className="faq__icon" aria-hidden="true" />
                  </button>
                </h3>
                {/* no role="region": ten would crowd a screen reader's landmarks (the APG's advice past about six) */}
                <div className="faq__panel" id={`faq-a-${f.id}`}>
                  <div className="faq__clip">
                    <p className="faq__a">{f.a}</p>
                  </div>
                </div>
              </li>
            )
          })}
        </Reveal>
      </div>
    </section>
  )
}

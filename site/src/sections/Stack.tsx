import type { CSSProperties } from 'react'
import Reveal from '../components/Reveal'
import { anchorOf } from '../pages/order'
import { STACK_COPY } from './stackCopy'
import './stack.css'

/** Under the hood (added 2026-12-07), after Elephant's stack table: a plain list of the pipeline's steps between
 *  hairlines, full width, no card. Each row: a small mono number and the step's name, large and light; one soft line;
 *  and at the right, in small mono capitals, what it runs on. On a phone the three stack, left-aligned. Off the page
 *  since the evening of 2026-12-07 (pages/order.ts `RetiredKey`): the Plugins cards' open views say what it said, but its
 *  Run row, which the author took off the page with the line under the cards' grid. To bring it back, put its line in ORDER and `stack: Stack` in Home.tsx's SECTIONS. Its words are
 *  stackCopy.ts's. */
export default function Stack() {
  return (
    <section className="section stack" {...anchorOf('stack')} aria-labelledby="stack-title">
      <div className="wrap">
        <Reveal className="section__head">
          <h2 className="h1" id="stack-title">
            {STACK_COPY.title}
            <span className="soft"> {STACK_COPY.soft}</span>
          </h2>
        </Reveal>
        <Reveal as="ol" className="stack__list" threshold={0.1}>
          {STACK_COPY.rows.map((r, i) => (
            <li key={r.n} className="stack__row" style={{ '--i': i } as CSSProperties}>
              <h3 className="stack__step">
                <span className="stack__n" aria-hidden="true">
                  {r.n}
                </span>
                <span className="stack__name">{r.name}</span>
              </h3>
              <p className="stack__line">{r.line}</p>
              {/* each part kept whole with the dot after it, so a line breaks only after a middle dot */}
              <p className="stack__tech">
                {r.tech.split(' · ').map((part, j, parts) => (
                  <span key={part}>
                    <span className="stack__part">{j < parts.length - 1 ? `${part} ·` : part}</span>
                    {j < parts.length - 1 && ' '}
                  </span>
                ))}
              </p>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  )
}

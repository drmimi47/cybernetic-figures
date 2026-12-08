import { anchorOf } from '../pages/order'
import { QUESTION, QUESTION_INK_FROM } from '../story/script'
import './question.css'

/** The story's question as a thin band of text, on its own (2026-12-07, the author's ask: "just
 *  text in a thin banner", as motif.io sets "Designing a building shouldn't feel like being crushed by one."). No
 *  picture behind it and nothing moving: the question in display type, set left on the page's measure, its answer on
 *  a line of its own in the inks, as the story's big type set it (story/script.ts `QUESTION`, `QUESTION_INK_FROM`).
 *  Until then it was a chapter of the story, its words arriving one by one over a veiled stage. */

const WORDS = QUESTION.split(' ')
/** the question, and its answer (from `QUESTION_INK_FROM` on) */
const ASK = WORDS.slice(0, QUESTION_INK_FROM).join(' ')
const ANSWER = WORDS.slice(QUESTION_INK_FROM).join(' ')

export default function QuestionBanner() {
  return (
    <section className="section qband" {...anchorOf('question')} aria-labelledby="question-title">
      <div className="wrap">
        <h2 className="qband__line" id="question-title">
          {ASK} <span className="qband__ink">{ANSWER}</span>
        </h2>
      </div>
    </section>
  )
}

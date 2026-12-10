import { anchorOf } from '../pages/order'
import { QUESTION, QUESTION_INK_FROM, QUESTION_PARA, QUESTION_TURN } from '../story/script'
import './question.css'

/** The story's question as a thin band of text, on its own (2026-12-07, the author's ask: "just
 *  text in a thin banner", as motif.io sets "Designing a building shouldn't feel like being crushed by one."). No
 *  picture behind it and nothing moving. Since 2026-12-08 in motif's two columns (sections.css `.band2`): the line in
 *  display type on the left, its last clause in the inks (story/script.ts `QUESTION`, `QUESTION_INK_FROM`), and a small
 *  grey paragraph on the right (`QUESTION_PARA`); until then the line alone, its answer on a line of its own. Until
 *  2026-12-07 it was a chapter of the story, its words arriving one by one over a veiled stage. */

const WORDS = QUESTION.split(' ')
/** the line, and its turn (from `QUESTION_INK_FROM` on) */
const ASK = WORDS.slice(0, QUESTION_INK_FROM).join(' ')
const ANSWER = WORDS.slice(QUESTION_INK_FROM).join(' ')

export default function QuestionBanner() {
  return (
    <section className="section qband" {...anchorOf('question')} aria-labelledby="question-title">
      <div className="wrap band2">
        <h2 className="band2__head qband__line" id="question-title">
          {ASK} <span className="qband__ink">{ANSWER}</span>
        </h2>
        {/* the paragraph, then after a break one sentence in ink (motif's way, 2026-12-09) */}
        <div className="band2__para">
          <p className="qband__para">{QUESTION_PARA}</p>
          <p className="qband__turn">{QUESTION_TURN}</p>
        </div>
      </div>
    </section>
  )
}

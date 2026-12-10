import { forwardRef, useImperativeHandle, useRef } from 'react'
import { flipLetter } from './flip'
import { LINE_DRIFT, LINE_OUT, paintWords, smooth, type Cue } from './titles'
import Words from './Words'

export interface FlipLineHandle {
  /** the line at `t` on the film's clock */
  paint(t: number): void
}

/** The hero's line on the film (story/Opening.tsx: "Figures designed for", then "your" and the word that flips), set
 *  as the film's other lines are and come in word by word with them (titles.ts); its last word flips, letter by letter,
 *  as the drawing round the figure changes (flip.ts: the opening's own flip, played by the film's time). No full stop,
 *  as the hero's line has none. */
const FlipLine = forwardRef<FlipLineHandle, { lead: string; your: string; words: readonly string[]; cue: Cue; at: readonly number[] }>(
  function FlipLine({ lead, your, words, cue, at }, ref) {
    const el = useRef<HTMLParagraphElement>(null)
    const cell = useRef<HTMLSpanElement>(null)
    const was = useRef<string[]>([])

    useImperativeHandle(
      ref,
      () => ({
        paint(t: number) {
          paintWords(el.current, t, cue)
          const box = cell.current
          if (!box) return
          // the words after the first go with the line as its words do (the first is one of its words)
          const g = smooth((t - cue.out) / LINE_OUT)
          box.style.opacity = (1 - g).toFixed(3)
          box.style.transform = g > 0 ? `translate3d(0, ${(-g * LINE_DRIFT).toFixed(3)}em, 0)` : ''
          const ws = box.querySelectorAll<HTMLElement>('.film-flip__word')
          ws.forEach((wEl, w) => {
            const chs = wEl.querySelectorAll<HTMLElement>('.film-flip__ch')
            let any = false
            chs.forEach((c, i) => {
              const { o, rot } = flipLetter(t, at, w, i)
              if (o > 0.001) any = true
              const key = `${o.toFixed(3)}|${rot.toFixed(2)}`
              const id = w * 64 + i
              if (was.current[id] === key) return
              was.current[id] = key
              c.style.opacity = o.toFixed(3)
              c.style.transform = rot ? `rotateX(${rot.toFixed(2)}deg)` : ''
            })
            const v = any ? 'visible' : 'hidden'
            if (wEl.style.visibility !== v) wEl.style.visibility = v
          })
        },
      }),
      [cue, at],
    )

    return (
      <p className="film-title film-flip" ref={el}>
        <span className="film-flip__lead">
          <Words text={lead} />
        </span>
        <span className="film-flip__line2">
          <Words text={your} />{' '}
          <span className="film-flip__cell" ref={cell}>
            {words.map((word, w) => (
              <span key={word} className={`film-flip__word${w === 0 ? ' w' : ''}`}>
                {[...word].map((c, i) => (
                  <span key={i} className="film-flip__ch">
                    {c}
                  </span>
                ))}
              </span>
            ))}
          </span>
        </span>
      </p>
    )
  },
)

export default FlipLine

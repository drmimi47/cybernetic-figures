import { wordsOf } from './titles'

/** A line of the film, split into its words so each can come in on its own (titles.ts `paintWords`): `text` in the
 *  line's full ink, its first `em` words in italic (as the closing title sets "Every body"), then `soft`, its softer
 *  second clause, as the site's two-tone headlines read. Words keep their spaces, so the line wraps and reads as one;
 *  each starts hidden until it is painted. */
export default function Words({ text, soft, em = 0 }: { text: string; soft?: string; em?: number }) {
  const a = wordsOf(text)
  const b = soft ? wordsOf(soft) : []
  return (
    <>
      {a.map((w, i) => (
        <span key={`a${i}`}>
          {i < em ? (
            <em className="w">{w}</em>
          ) : (
            <span className="w">{w}</span>
          )}
          {i < a.length - 1 || b.length ? ' ' : ''}
        </span>
      ))}
      {b.length ? (
        <span className="soft">
          {b.map((w, i) => (
            <span key={`b${i}`}>
              <span className="w">{w}</span>
              {i < b.length - 1 ? ' ' : ''}
            </span>
          ))}
        </span>
      ) : null}
    </>
  )
}

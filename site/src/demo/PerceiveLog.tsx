import type { Report, Stat } from '../perceive/reports'

/** The Perceive agent's log entry as the demo's Perceive panel shows it (the author's ask, 2026-12-09: the Plugins
 *  section's light, boxed mono tree, sections/ReportTree.tsx, "feels out of place now with the upgraded UI"): the same
 *  report (perceive/reports.ts `reportOf`) and the same tree, drawn as part of the dark panel. Its four branches in
 *  their order, READ, CHECK, CODE and SUGGEST, hang from one thin trunk that runs down from the figure's badge over it
 *  (DemoApp.tsx `Who`), each label in small mono caps on its tick and what it says under it in the site's sans. READ is
 *  a row of figures, each value large with its unit and its label small; CHECK and SUGGEST lead with their marks
 *  (filled: out of sight, a change; outlined: in sight, a good spot; a dash: nothing to change); CODE carries its
 *  status in a chip on its label's line. No LENS branch: the lens is the panel head's control (DemoApp.tsx `LensPick`).
 *  The Plugins section's Perceive window keeps ReportTree as it is. */
export default function PerceiveLog({ r }: { r: Report }) {
  return (
    <ol className="ws-log" aria-label="Report">
      <li className="ws-log__row is-read">
        <span className="ws-log__k">
          Read<span className="visually-hidden">: </span>
        </span>
        <div className="ws-log__stats">
          {r.stats.map((s) => (
            <Reading key={s.key} s={s} />
          ))}
        </div>
      </li>
      <li className={`ws-log__row is-check is-${r.flag.tone}`}>
        <span className="ws-log__k">
          Check<span className="visually-hidden">: </span>
        </span>
        <p className="ws-log__v">
          <span className={`ws-log__mark is-${r.flag.tone}`} aria-hidden="true" />
          <span className="visually-hidden">{r.flag.tone === 'check' ? 'Look again: ' : 'Clear: '}</span>
          {keep(r.flag.text)}
        </p>
      </li>
      <li className="ws-log__row is-code">
        <span className="ws-log__k">
          Code<span className="visually-hidden">: </span>
          <span className={`ws-log__chip is-${r.code.status === 'TO CHECK' ? 'tocheck' : r.code.status.toLowerCase()}`}>{r.code.status}</span>
        </span>
        <p className="ws-log__v">{keep(r.code.text)}</p>
      </li>
      <li className={`ws-log__row is-suggest is-${r.suggest.tone}`}>
        <span className="ws-log__k">
          Suggest<span className="visually-hidden">: </span>
        </span>
        <p className="ws-log__v">
          <span className={`ws-log__mark is-${r.suggest.tone}`} aria-hidden="true" />
          <Suggestion text={r.suggest.text} />
        </p>
      </li>
    </ol>
  )
}

/** a reading as a figure: its value large with its unit small, its label under it; in words to a screen reader */
function Reading({ s }: { s: Stat }) {
  const { n, unit } = splitValue(s.value)
  return (
    <div className="ws-log__stat">
      <span className="ws-log__n" aria-hidden="true">
        {n}
        {unit ? <span className="ws-log__u">{unit}</span> : null}
      </span>
      <span className="ws-log__sk" aria-hidden="true">
        {s.label}
      </span>
      <span className="visually-hidden">{s.says}. </span>
    </div>
  )
}

/** a suggestion, its kind's lead in bold where it has one ("A good spot:", "None:"), the rest as the report words it */
function Suggestion({ text }: { text: string }) {
  const m = text.match(LEAD)
  if (!m) return <>{keep(cap(text))}</>
  return (
    <>
      <b className="ws-log__lead">{cap(m[1])}:</b> {keep(text.slice(m[0].length))}
    </>
  )
}

/** the leads a suggestion of a good spot or of nothing to change opens with (perceive/reports.ts `keep`, `none`) */
const LEAD = /^(a good spot|a sheltered spot|none): /

/** a reading's value as its number and its unit: "2.2 m" as 2.2 and m, "75%" as 75 and %, "2" as 2; else as it is */
export function splitValue(v: string): { n: string; unit: string } {
  const m = v.match(/^(-?\d+(?:\.\d+)?)\s?(m|%)?$/)
  return m ? { n: m[1], unit: m[2] ?? '' } : { n: v, unit: '' }
}

const NBSP = String.fromCharCode(0xa0)
/** a number kept on one line with its unit as the line wraps ("11.0 m", "0.80 m") */
const keep = (s: string) => s.replace(/(\d) (m|ft|mm|in)\b/g, `$1${NBSP}$2`)
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

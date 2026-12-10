import type { Report } from '../perceive/reports'

/** The body of a Perceive log entry (perceive/reports.ts, the author's form B3 of 2026-12-09), under its sender bar:
 *  five branches in one mono column, LENS, READ, CHECK, CODE and SUGGEST, the labels in a column of their own, the
 *  branch glyphs muted, each value wrapping under its own column. CHECK and SUGGEST each lead with a small mark: filled
 *  for something to look at again (out of sight; a change), outlined for what holds (in sight; a good spot), a dash for
 *  nothing to change. CODE leads with its status in a small outlined tag. Spans only, so it can sit in a button (the
 *  Perceive window's feed) as well as a plain box (the demo's inspector). `brief`: only the SUGGEST branch (an older
 *  message in the feed). */
export default function ReportTree({ r, brief = false }: { r: Report; brief?: boolean }) {
  const read = r.stats.map((s) => (
    <span key={s.key} className="ptree__stat">
      <span className="ptree__sk" aria-hidden="true">
        {s.label.toLowerCase()}
      </span>{' '}
      <span className="ptree__sv" aria-hidden="true">
        {s.value}
      </span>
      <span className="visually-hidden">{s.says}. </span>
    </span>
  ))
  const rows: { key: string; label: string; body: React.ReactNode }[] = [
    { key: 'lens', label: 'Lens', body: `${r.lens.name}: ${r.lens.says}` },
    { key: 'read', label: 'Read', body: read },
    {
      key: 'check',
      label: 'Check',
      body: (
        <>
          <span className={`ptree__mark is-${r.flag.tone}`} aria-hidden="true" />
          <span className="visually-hidden">{r.flag.tone === 'check' ? 'Look again: ' : 'Clear: '}</span>
          {keep(low(r.flag.text))}
        </>
      ),
    },
    {
      key: 'code',
      label: 'Code',
      body: (
        <>
          <span className={`ptree__status is-${r.code.status === 'TO CHECK' ? 'tocheck' : r.code.status.toLowerCase()}`}>{r.code.status}</span>{' '}
          {keep(r.code.text)}
        </>
      ),
    },
    {
      key: 'suggest',
      label: 'Suggest',
      body: (
        <>
          <span className={`ptree__mark is-${r.suggest.tone}`} aria-hidden="true" />
          {keep(r.suggest.text)}
        </>
      ),
    },
  ]
  const shown = brief ? rows.slice(-1) : rows
  return (
    <span className={`ptree${brief ? ' is-brief' : ''}`}>
      {shown.map((row, i) => (
        <span key={row.key} className={`ptree__row is-${row.key}${row.key === 'suggest' ? ` is-${r.suggest.tone}` : ''}`}>
          {/* the branch, drawn in CSS so the trunk runs unbroken from row to row (the author's ask, 2026-12-09): ├, and
              └ on the last */}
          <span className={`ptree__g${i === shown.length - 1 ? ' is-last' : ''}`} aria-hidden="true" />
          <span className="ptree__k">
            {row.label}
            <span className="visually-hidden">: </span>
          </span>
          <span className="ptree__v">{row.body}</span>
        </span>
      ))}
    </span>
  )
}

const NBSP = String.fromCharCode(0xa0)
/** a number kept on one line with its unit as the value wraps ("11.0 m", "200 ft", "815 mm") */
const keep = (s: string) => s.replace(/(\d) (m|ft|mm|in)\b/g, `$1${NBSP}$2`)

/** a check line as a branch's value: lower case to start, as the tree's other values ("front entrance in sight") */
const low = (s: string) => s[0].toLowerCase() + s.slice(1)

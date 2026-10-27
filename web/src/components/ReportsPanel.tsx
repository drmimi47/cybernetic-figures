import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { formatReading, reportTitle, roomOf, toJson, toMarkdown, type Reports } from '../sense/reports'
import { ResultsBar, type ResultsView } from './ResultsBar'

interface Props {
  planName: string
  reports: Reports
  /** Each participant's colour: its field of view's on the plan. */
  colours: Map<number, string>
  /** Each participant's type, by placement index. */
  typeOf: (id: number) => string
  /** The seeds selected (on the plan, in the Seed list or here). */
  selected: ReadonlySet<number>
  onSelect: (id: number | null) => void
  onCopied: (message: string) => void
}

/** The Sense step's Reports tab (ADR 0087): what each participant sees from where it stands, as cards
 *  (Formatted), Markdown or JSON, as the Parse step's Results are (ResultsPanel). A card is tagged in its
 *  participant's field-of-view colour; a click selects its seed on the plan, and a seed selected on the plan
 *  selects its card. */
export function ReportsPanel({ planName, reports, colours, typeOf, selected, onSelect, onCopied }: Props) {
  const [view, setView] = useState<ResultsView>('formatted')
  const cards = useRef(new Map<number, HTMLElement>())
  const first = [...selected][0]
  // a card selected on the plan scrolls into view
  useEffect(() => {
    if (first !== undefined) cards.current.get(first)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [first])

  const { measures, reports: list } = reports
  const text = () =>
    view === 'json' ? toJson(planName, measures, list, typeOf) : toMarkdown(planName, measures, list, typeOf)

  return (
    <div className={`results reports${reports.stale ? ' stale' : ''}`}>
      <ResultsBar
        what="Reports"
        view={view}
        onView={setView}
        text={text}
        file={`${planName}.reports`}
        onCopied={onCopied}
      />
      <p className="results-meta">
        Sense reports
        <span className="muted">
          {' '}
          {list.length} {list.length === 1 ? 'participant' : 'participants'} · {measures.length} measures
          {reports.stale ? ' · updating' : ''}
        </span>
      </p>
      {view !== 'formatted' ? (
        <pre className="results-code mono">{text()}</pre>
      ) : (
        <div className="result-list">
          {list.map((r) => (
            <article
              key={r.id}
              ref={(el) => {
                if (el) cards.current.set(r.id, el)
                else cards.current.delete(r.id)
              }}
              className={`result${selected.has(r.id) ? ' selected' : ''}`}
              style={{ '--tag': colours.get(r.id) } as CSSProperties}
              onClick={() => onSelect(selected.has(r.id) && selected.size === 1 ? null : r.id)}
            >
              <div className="result-head">
                <span className="tag">{reportTitle(r, typeOf(r.id))}</span>
                <span className="result-id mono">eyes {r.eye_height.toFixed(2)} m</span>
              </div>
              <p className="result-title">{roomOf(r)}</p>
              <ul className="report-phrases">
                {r.phrases.map((p) => (
                  <li key={p.measure}>{p.text}</li>
                ))}
              </ul>
              <dl className="result-rows">
                {r.readings.map((x) => (
                  <div key={x.measure} title={measures.find((m) => m.name === x.measure)?.summary}>
                    <dt>{x.label}</dt>
                    <dd>{formatReading(x)}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

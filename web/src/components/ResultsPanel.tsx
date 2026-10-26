import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { KIND_COLOUR, KIND_LABEL, toJson, toMarkdown, type PlanElement } from '../parsed'
import { CopyIcon, DownloadIcon } from './icons'

type View = 'formatted' | 'markdown' | 'json'
const VIEWS: { view: View; label: string }[] = [
  { view: 'formatted', label: 'Formatted' },
  { view: 'markdown', label: 'Markdown' },
  { view: 'json', label: 'JSON' },
]

interface Props {
  planName: string
  elements: PlanElement[]
  /** Each element's tag colour (its plan feature's, ADR 0076). */
  /** The element selected (on the plan or here) and the one under the pointer here, by key. */
  selected: string | null
  onSelect: (key: string | null) => void
  onHover: (key: string | null) => void
  /** A room renamed in its card (display only: the plan's labels and the inspector). */
  onRename: (spaceId: string, name: string) => void
  onCopied: (message: string) => void
}

/** The Parse step's Results tab (ADR 0076): what the parser found, as cards (Formatted), Markdown or JSON.
 *  A card hovered or selected highlights its element on the plan; a click on the plan selects its card. */
export function ResultsPanel({ planName, elements, selected, onSelect, onHover, onRename, onCopied }: Props) {
  const [view, setView] = useState<View>('formatted')
  const [editing, setEditing] = useState<string | null>(null)
  const cancelled = useRef(false) // Esc: the rename is dropped, whatever blur follows
  const cards = useRef(new Map<string, HTMLElement>())
  // a card selected on the plan scrolls into view
  useEffect(() => {
    if (selected) cards.current.get(selected)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selected])

  const rooms = elements.filter((e) => e.kind === 'room').length
  const text = () => (view === 'json' ? toJson(planName, elements) : toMarkdown(planName, elements))
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text())
      onCopied(`Results copied as ${view === 'json' ? 'JSON' : 'Markdown'}`)
    } catch {
      onCopied('Clipboard unavailable')
    }
  }
  const download = () => {
    const json = view === 'json'
    const url = URL.createObjectURL(new Blob([text()], { type: json ? 'application/json' : 'text/markdown' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${planName}.parsed.${json ? 'json' : 'md'}`
    a.click()
    // revoked once the click has started the download (at once, some browsers cancel it)
    setTimeout(() => URL.revokeObjectURL(url))
  }

  return (
    <div className="results">
      <div className="results-bar">
        <div className="segmented" role="tablist" aria-label="Results format">
          {VIEWS.map((v) => (
            <button
              key={v.view}
              role="tab"
              aria-selected={view === v.view}
              className={view === v.view ? 'on' : ''}
              onClick={() => setView(v.view)}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="results-actions">
          <button
            className="flat-icon"
            onClick={copy}
            aria-label="Copy"
            title={`Copy the results as ${view === 'json' ? 'JSON' : 'Markdown'}`}
          >
            <CopyIcon />
          </button>
          <button
            className="flat-icon"
            onClick={download}
            aria-label="Download"
            title={`Download the results as ${view === 'json' ? 'JSON' : 'Markdown'}`}
          >
            <DownloadIcon />
          </button>
        </div>
      </div>
      <p className="results-meta">
        Parsed plan
        <span className="muted">
          {' '}
          {elements.length} elements · {rooms} {rooms === 1 ? 'room' : 'rooms'}
        </span>
      </p>
      {view !== 'formatted' ? (
        <pre className="results-code mono">{text()}</pre>
      ) : (
        <div className="result-list" onMouseLeave={() => onHover(null)}>
          {elements.map((e) => (
            <article
              key={e.key}
              ref={(el) => {
                if (el) cards.current.set(e.key, el)
                else cards.current.delete(e.key)
              }}
              className={`result${selected === e.key ? ' selected' : ''}${e.geometry.length ? '' : ' unplaced'}`}
              style={{ '--tag': KIND_COLOUR[e.kind] } as CSSProperties}
              onMouseEnter={() => onHover(e.key)}
              onClick={() => onSelect(selected === e.key ? null : e.key)}
            >
              <div className="result-head">
                <span className="tag">{KIND_LABEL[e.kind]}</span>
                {e.kind !== 'issue' && e.kind !== 'source' && <span className="result-id mono">{e.id}</span>}
              </div>
              {editing === e.key ? (
                <input
                  className="result-title-input"
                  defaultValue={e.title}
                  autoFocus
                  aria-label="Room name"
                  onClick={(ev) => ev.stopPropagation()}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter') ev.currentTarget.blur()
                    if (ev.key === 'Escape') {
                      cancelled.current = true
                      ev.currentTarget.blur()
                    }
                  }}
                  onBlur={(ev) => {
                    const name = ev.currentTarget.value.trim()
                    if (!cancelled.current && name && name !== e.title) onRename(e.id, name)
                    cancelled.current = false
                    setEditing(null)
                  }}
                />
              ) : (
                <p
                  className={`result-title${e.kind === 'room' ? ' editable' : ''}`}
                  title={e.kind === 'room' ? 'Double-click to rename' : undefined}
                  onDoubleClick={(ev) => {
                    if (e.kind !== 'room') return
                    ev.stopPropagation()
                    cancelled.current = false
                    setEditing(e.key)
                  }}
                >
                  {e.title}
                </p>
              )}
              {e.rows.length > 0 && (
                <dl className="result-rows">
                  {e.rows.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {e.notes && (
                <ul className="result-notes">
                  {e.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

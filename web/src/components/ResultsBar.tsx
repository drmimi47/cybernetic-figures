import { copyText } from '../clipboard'
import { CopyIcon, DownloadIcon } from './icons'

/** How a results panel reads: as cards (Formatted), Markdown or JSON. */
export type ResultsView = 'formatted' | 'markdown' | 'json'
const VIEWS: { view: ResultsView; label: string }[] = [
  { view: 'formatted', label: 'Formatted' },
  { view: 'markdown', label: 'Markdown' },
  { view: 'json', label: 'JSON' },
]

interface Props {
  /** What the panel holds, capitalised ('Results', 'Reports'): its tabs' label, the buttons' tooltips and the
   *  message once copied. */
  what: string
  view: ResultsView
  onView: (view: ResultsView) => void
  /** The panel as text: JSON in the JSON view, else Markdown. */
  text: () => string
  /** The downloaded file's name, before its extension. */
  file: string
  onCopied: (message: string) => void
}

/** A results panel's bar (the Parse step's Results, the Sense step's Reports, ADR 0076, 0087): its format
 *  tabs, and the panel copied or downloaded as Markdown, or as JSON in the JSON view. */
export function ResultsBar({ what, view, onView, text, file, onCopied }: Props) {
  const json = view === 'json'
  const format = json ? 'JSON' : 'Markdown'
  const copy = () => copyText(text(), `${what} copied as ${format}`, onCopied)
  const download = () => {
    const url = URL.createObjectURL(new Blob([text()], { type: json ? 'application/json' : 'text/markdown' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${file}.${json ? 'json' : 'md'}`
    a.click()
    // revoked once the click has started the download (at once, some browsers cancel it)
    setTimeout(() => URL.revokeObjectURL(url))
  }

  return (
    <div className="results-bar">
      <div className="segmented" role="tablist" aria-label={`${what} format`}>
        {VIEWS.map((v) => (
          <button
            key={v.view}
            role="tab"
            aria-selected={view === v.view}
            className={view === v.view ? 'on' : ''}
            onClick={() => onView(v.view)}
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
          title={`Copy the ${what.toLowerCase()} as ${format}`}
        >
          <CopyIcon />
        </button>
        <button
          className="flat-icon"
          onClick={download}
          aria-label="Download"
          title={`Download the ${what.toLowerCase()} as ${format}`}
        >
          <DownloadIcon />
        </button>
      </div>
    </div>
  )
}

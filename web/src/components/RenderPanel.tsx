import { useState } from 'react'
import type { Renders } from '../render/useRenders'
import { typeLabel, type UserTypeId } from '../userTypes'
import { CheckIcon } from './icons'
import '../render/render.css'

/** What the plan draws for each perceptant in the Render and Umwelt steps: its mannequin or its render. */
export type FigureView = 'mannequin' | 'render'

const PHASE: Record<string, string> = {
  none: '—',
  queued: 'queued',
  rendering: 'rendering…',
  done: 'done',
  failed: 'failed',
}

/** The Render step's panel (ADR 0140): the image model's key (pasted once, held by the local server only; the
 *  panel shows only that one is set), one style line for every figure, Render (every figure without a cached
 *  render, a few at a time), each perceptant's state with a retry and its own note (ADR 0143), and Mannequins /
 *  Renders for the plan. */
export function RenderPanel({
  renders,
  types,
  nameOf,
  style,
  onStyle,
  view,
  onView,
  notes,
  onNote,
}: {
  renders: Renders
  types: (UserTypeId | null)[]
  nameOf: (i: number) => string
  style: string
  onStyle: (s: string) => void
  view: FigureView
  onView: (v: FigureView) => void
  /** Per seed: its own appearance note, in the user's words (ADR 0143). */
  notes: string[]
  onNote: (i: number, text: string) => void
}) {
  const { status, entries } = renders
  const [draft, setDraft] = useState('')
  const [changing, setChanging] = useState(false)
  const [noting, setNoting] = useState<number | null>(null) // the row whose note is open
  const keySet = status?.key_set ?? false
  const askKey = status !== null && status.needs_key && (!keySet || changing)
  const rows = entries.flatMap((e, i) => (e ? [{ i, e }] : []))
  const missing = rows.filter(({ e }) => e.phase === 'none' || e.phase === 'failed').length
  const done = rows.filter(({ e }) => e.phase === 'done').length
  const submitKey = async () => {
    const k = draft.trim()
    setDraft('')
    if (!k) return
    await renders.setKey(k)
    setChanging(false)
  }
  return (
    <section className="render-panel">
      <h3 className="options-title">Render</h3>
      <p className="option-help">Each perceptant as a person seen from above, in its pose.</p>

      <div className="render-field">
        <span className="eyebrow">API key</span>
        {askKey ? (
          <form
            className="render-key"
            onSubmit={(e) => {
              e.preventDefault()
              void submitKey()
            }}
          >
            <input
              type="password"
              className="render-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Gemini API key"
              autoComplete="off"
              spellCheck={false}
              aria-label="Gemini API key"
            />
            <button type="submit" disabled={!draft.trim()}>
              Set
            </button>
          </form>
        ) : (
          <p className="render-key-set">
            {status === null ? (
              <span className="muted mono">…</span>
            ) : status.needs_key ? (
              <>
                <span className="key-ok">
                  <CheckIcon /> Key set{status.key_from && status.key_from !== 'panel' ? ` (${status.key_from})` : ''}
                </span>
                <span className="muted"> · </span>
                <button className="link-btn" onClick={() => setChanging(true)}>
                  change
                </button>
              </>
            ) : (
              <span className="muted mono">{status.provider}: no key needed</span>
            )}
          </p>
        )}
        {askKey && <p className="render-hint mono muted">held by the local server only · or GEMINI_API_KEY in .env</p>}
      </div>

      <label className="render-field">
        <span className="eyebrow">Style</span>
        <input
          type="text"
          className="render-input render-style"
          value={style}
          onChange={(e) => onStyle(e.target.value)}
          placeholder="e.g. casual Sunday clothes"
          maxLength={160}
          spellCheck={false}
        />
      </label>

      <div className="populate-actions">
        <button
          className="primary generate render-go"
          onClick={renders.renderAll}
          disabled={!missing || renders.busy || !keySet}
          title={
            !keySet
              ? 'Set an API key first'
              : missing
                ? `Render the ${missing} figure${missing > 1 ? 's' : ''} without a render`
                : 'Every figure has its render'
          }
        >
          {renders.busy ? 'Rendering…' : 'Render'}
        </button>
      </div>

      <div className="render-field">
        <div className="segmented render-view" role="radiogroup" aria-label="Show on the plan">
          {(['mannequin', 'render'] as const).map((v) => (
            <button
              key={v}
              role="radio"
              aria-checked={view === v}
              className={view === v ? 'on' : ''}
              onClick={() => onView(v)}
            >
              {v === 'mannequin' ? 'Mannequins' : 'Renders'}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="muted hint">Generate perceptants in Populate to render them.</p>
      ) : (
        <>
          {!keySet && done === 0 && status !== null && <p className="muted hint render-note">Renders need a key.</p>}
          <ul className="render-list" aria-label="Figures">
            {rows.map(({ i, e }) => (
              <li key={i} className={`render-row ${e.phase}`} data-render={i}>
                <span className="render-name">
                  {nameOf(i)} <span className="muted mono">{typeLabel(types[i])}</span>
                  <button
                    className="link-btn render-note-btn"
                    onClick={() => setNoting(noting === i ? null : i)}
                    aria-expanded={noting === i}
                    title="This figure's own appearance note"
                  >
                    note
                  </button>
                </span>
                <span className="render-state mono">
                  {e.phase === 'done' ? <CheckIcon /> : PHASE[e.phase]}
                  {e.phase === 'failed' && (
                    <button className="link-btn" onClick={() => void renders.renderOne(i)} disabled={!keySet}>
                      retry
                    </button>
                  )}
                  {e.phase === 'done' && (
                    <button
                      className="link-btn render-again"
                      onClick={() => void renders.renderOne(i, true)}
                      disabled={!keySet || renders.busy}
                      title="Render this figure again (the one shown stays if it fails)"
                      aria-label={`Render ${nameOf(i)} again`}
                    >
                      ↻
                    </button>
                  )}
                </span>
                {noting === i ? (
                  <input
                    type="text"
                    className="render-input render-note"
                    value={notes[i] ?? ''}
                    onChange={(ev) => onNote(i, ev.target.value)}
                    onKeyDown={(ev) => ev.key === 'Enter' && setNoting(null)}
                    placeholder="e.g. red coat, curly hair"
                    maxLength={160}
                    spellCheck={false}
                    autoFocus
                    aria-label={`${nameOf(i)}'s note`}
                  />
                ) : (
                  notes[i]?.trim() && <span className="render-note-text muted">{notes[i]}</span>
                )}
                {e.error && <span className="render-error">{e.error}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

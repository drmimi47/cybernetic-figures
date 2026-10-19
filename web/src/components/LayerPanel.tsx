import { useState } from 'react'
import type { LayerSchema, LayerStats, ParamSchema } from '../api'
import { feetInches, M_PER_FT } from '../units'

/** The layer shown in the viewport. */
export type Display = string

interface Props {
  layers: LayerSchema[]
  params: Record<string, Record<string, number>>
  overrides: Record<string, Record<string, number>>
  stats: Record<string, LayerStats>
  /** Selected layers (averaged in the view and Populate, ADR 0026); empty = floor plan only. */
  shown: Display[]
  /** Select this layer alone. */
  onSelect: (d: Display) => void
  /** Add the layer to the selection, or remove it. */
  onFilter: (d: Display) => void
  onParam: (layer: string, param: string, value: number | null) => void
}

// filter toggle tooltip: [add, remove]
const TOGGLE_TITLE = [
  'Add to the selection: averaged with the other selected layers in the view and Populate',
  'Selected: averaged with the other selected layers (click to remove)',
] as const

export function LayerPanel(p: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  return (
    <div className="layer-list">
      {p.layers.map((l) => {
        const nOver = Object.keys(p.overrides[l.name] ?? {}).length
        const st = p.stats[l.name]
        const on = p.shown.includes(l.name)
        return (
          <div key={l.name} className={`layer-row${on ? ' selected' : ''}`}>
            <div className="layer-head">
              <button className="layer-name" onClick={() => p.onSelect(l.name)} title={`${l.summary} (click to show this layer alone)`}>
                {l.label}
              </button>
              <label
                className={`blend-toggle${on ? ' on' : ''}`}
                title={TOGGLE_TITLE[on ? 1 : 0]}
              >
                <input type="checkbox" checked={on} onChange={() => p.onFilter(l.name)} aria-label={`filter ${l.label}`} />
                <FilterIcon />
              </label>
              <button className="disclosure" onClick={() => setOpen({ ...open, [l.name]: !open[l.name] })} title="Rationale and parameters">
                {open[l.name] ? '▾' : '▸'}{nOver ? <span className="badge">{nOver}</span> : null}
              </button>
            </div>
            {st && (
              <div className="layer-stats" title="Over room floor">
                <span>max {st.max.toFixed(2)}</span><span>mean {st.mean.toFixed(2)}</span><span>&gt;0 {(st.nonzero * 100).toFixed(0)}%</span>
              </div>
            )}
            {open[l.name] && (
              <div className="layer-detail">
                <p className="summary">{l.summary}</p>
                <p className="rationale">{l.rationale}</p>
                <div className="file-hint">field/layers/{l.name}.py · field/layers.yaml → {l.name}</div>
                {l.params.length === 0 && <p className="muted">No tunable parameters.</p>}
                {l.params.map((ps) => (
                  <ParamInput
                    key={ps.name}
                    schema={ps}
                    value={p.params[l.name]?.[ps.name] ?? ps.value}
                    overridden={p.overrides[l.name]?.[ps.name] !== undefined}
                    onChange={(v) => p.onParam(l.name, ps.name, v)}
                  />
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** Funnel glyph; outlined when off, filled when on (index.css .blend-toggle). */
function FilterIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
      <path d="M1.5 2h9L7 6.2V10L5 9V6.2z" strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  )
}

function ParamInput({ schema, value, overridden, onChange }: { schema: ParamSchema; value: number; overridden: boolean; onChange: (v: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  // lengths are stored in metres and edited in feet; areas in m2, edited in square feet
  const factor = schema.unit === 'm' ? M_PER_FT : schema.unit === 'm2' ? M_PER_FT ** 2 : null
  const length = factor !== null
  const unitLabel = schema.unit === 'm' ? 'ft' : schema.unit === 'm2' ? 'ft²' : schema.unit
  const show = (m: number) => (factor ? +(m / factor).toFixed(2) : m)
  const commit = () => {
    if (draft === null) return
    const shown = Number(draft)
    setDraft(null)
    if (!Number.isFinite(shown)) return
    const v = factor ? +(shown * factor).toFixed(4) : schema.type === 'int' ? Math.round(shown) : shown
    onChange(Math.abs(v - schema.value) < 1e-4 ? null : v)
  }
  return (
    <div className={`param ${overridden ? 'changed' : ''}`} title={schema.desc}>
      <div className="param-name">{schema.name}</div>
      <input
        type="number"
        className="num"
        step={schema.step === null ? 'any' : factor ? Math.max(0.01, +(schema.step / factor).toFixed(2)) : schema.step}
        min={schema.min === null ? undefined : show(schema.min)}
        max={schema.max === null ? undefined : show(schema.max)}
        value={draft ?? show(value)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') commit() }}
      />
      <span className="unit">{unitLabel}</span>
      {overridden && <button className="reset" onClick={() => onChange(null)} title={`Reset to ${schema.unit === 'm' ? feetInches(schema.value) : length ? `${show(schema.value)} ${unitLabel}` : schema.value}`}>↺</button>}
      <div className="param-desc">{schema.desc}</div>
    </div>
  )
}

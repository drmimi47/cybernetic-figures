import { useEffect, useRef, useState } from 'react'
import type { LayerSchema, LayerStats, ParamSchema } from '../api'
import { feetInches, fromIn, M_PER_FT, toIn } from '../units'
import { EyeIcon } from './icons'

interface Props {
  layers: LayerSchema[]
  params: Record<string, Record<string, number>>
  overrides: Record<string, Record<string, number>>
  stats: Record<string, LayerStats>
  /** Visible layers; empty = floor plan only. The view only: Populate samples every layer (ADR 0045). */
  shown: string[]
  /** Each layer's influence 0-1: its weight in Populate and its opacity. */
  influence: (layer: string) => number
  /** Show this layer alone. */
  onSelect: (layer: string) => void
  /** Show or hide the layer. */
  onToggle: (layer: string) => void
  onInfluence: (layer: string, w: number) => void
  /** Layers whose lines are drawn over the plan (ADR 0052), and how many (sampled trips). */
  linesOn: Record<string, boolean>
  lineCount: (layer: string) => number
  onLines: (layer: string, on: boolean) => void
  onLineCount: (layer: string, n: number) => void
  onParam: (layer: string, param: string, value: number | null) => void
}

// influence slider step (0-1)
const INFLUENCE_STEP = 0.05
// sampled lines (Path Activity's trips): − / + step and range
const LINES_STEP = 10
const LINES_MAX = 500

export function LayerPanel(p: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  // layers whose Advanced parameters are shown
  const [more, setMore] = useState<Record<string, boolean>>({})
  return (
    <div className="layer-list">
      {p.layers.map((l) => {
        const nOver = Object.keys(p.overrides[l.name] ?? {}).length
        const st = p.stats[l.name]
        const on = p.shown.includes(l.name)
        const w = p.influence(l.name)
        return (
          <div key={l.name} className={`layer-row${on ? '' : ' hidden'}`}>
            <div className="layer-head">
              <button
                className="layer-name"
                onClick={() => p.onSelect(l.name)}
                title={`${l.summary} (click to show this layer alone)`}
              >
                {l.label}
              </button>
              <button
                className={`row-btn${on ? '' : ' off'}`}
                aria-pressed={on}
                aria-label={on ? `Hide ${l.label}` : `Show ${l.label}`}
                title={
                  on
                    ? 'Hide this heatmap (it still guides Generate)'
                    : 'Show this heatmap (it guides Generate either way)'
                }
                onClick={() => p.onToggle(l.name)}
              >
                <EyeIcon off={!on} />
              </button>
              <button
                className="disclosure"
                onClick={() => setOpen({ ...open, [l.name]: !open[l.name] })}
                title="Description and settings"
              >
                {open[l.name] ? '▾' : '▸'}
                {nOver ? <span className="badge">{nOver}</span> : null}
              </button>
            </div>
            <label
              className="slider-row influence"
              title="How strongly this layer guides where Generate places seeds, relative to the other layers; also its opacity on the plan. 0% = no say"
            >
              <span className="eyebrow">influence</span>
              <input
                type="range"
                min={0}
                max={1}
                step={INFLUENCE_STEP}
                value={w}
                onChange={(e) => p.onInfluence(l.name, +e.target.value)}
                aria-label={`${l.label} influence`}
              />
              <span className="mono readout">{Math.round(w * 100)}%</span>
            </label>
            {st && (
              <div className="layer-stats" title="Over room floor">
                <span>mean {st.mean.toFixed(2)}</span>
                <span>&gt;0 {(st.nonzero * 100).toFixed(0)}%</span>
              </div>
            )}
            {open[l.name] && (
              <div className="layer-detail">
                <p className="summary" title={l.rationale}>
                  {l.summary}
                </p>
                {l.lines && (
                  <div
                    className="param lines-row"
                    title={
                      l.lines.count
                        ? 'Draw sampled trips as the layer counts them: each the centre line of its route, from its own walking costs'
                        : 'Draw the layer’s own sight rays from windows, entrances and open edges into the plan'
                    }
                  >
                    <span className="param-name">{l.lines.label}</span>
                    <Switch on={!!p.linesOn[l.name]} label={l.lines.label} onChange={(on) => p.onLines(l.name, on)} />
                    <span />
                  </div>
                )}
                {l.lines && l.lines.count > 0 && (
                  <LineCount
                    value={p.lineCount(l.name)}
                    initial={l.lines.count}
                    onChange={(n) => p.onLineCount(l.name, n)}
                  />
                )}
                {l.params.length === 0 && <p className="muted">No tunable parameters.</p>}
                {(more[l.name] ? l.params : l.params.filter((ps) => !ps.advanced)).map((ps) => (
                  <ParamStepper
                    key={ps.name}
                    schema={ps}
                    value={p.params[l.name]?.[ps.name] ?? ps.value}
                    overridden={p.overrides[l.name]?.[ps.name] !== undefined}
                    onChange={(v) => p.onParam(l.name, ps.name, v)}
                  />
                ))}
                {l.params.some((ps) => ps.advanced) && (
                  <button className="more-toggle" onClick={() => setMore({ ...more, [l.name]: !more[l.name] })}>
                    {more[l.name] ? 'Fewer settings' : 'Advanced settings'}
                  </button>
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** On / off switch (a layer's lines, ADR 0052): a pill the size of the steppers below it, reading ON or OFF. */
function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} className="switch mono" onClick={() => onChange(!on)}>
      {on ? 'ON' : 'OFF'}
    </button>
  )
}

/** How many sampled lines to draw (Path Activity's trips): − value + like a parameter, reset when changed. */
function LineCount({ value, initial, onChange }: { value: number; initial: number; onChange: (n: number) => void }) {
  return (
    <div className={`param${value !== initial ? ' changed' : ''}`} title="How many trips to draw">
      <span className="param-name">Path Count</span>
      <div className="stepper">
        <button
          onClick={() => onChange(Math.max(LINES_STEP, value - LINES_STEP))}
          disabled={value <= LINES_STEP}
          aria-label="fewer paths"
        >
          −
        </button>
        <span className="mono value">{value}</span>
        <button
          onClick={() => onChange(Math.min(LINES_MAX, value + LINES_STEP))}
          disabled={value >= LINES_MAX}
          aria-label="more paths"
        >
          +
        </button>
      </div>
      {value !== initial ? (
        <button className="reset" onClick={() => onChange(initial)} title={`Reset to ${initial}`}>
          ↺
        </button>
      ) : (
        <span />
      )}
    </div>
  )
}

// how a parameter is shown and stepped: SI values (backend) <-> display units
interface Shown {
  toShow: (v: number) => number
  fromShow: (x: number) => number
  step: number
  text: (x: number) => string
}
function displayOf(ps: ParamSchema): Shown {
  const step = ps.step ?? 0.1
  if (ps.unit === 'm') {
    // feet and inches, stepped in whole (or half) inches
    return {
      toShow: toIn,
      fromShow: fromIn,
      step: Math.max(0.5, Math.round(toIn(step))),
      text: (x) => feetInches(fromIn(x)),
    }
  }
  if (ps.unit === 'm2') {
    const ft2 = M_PER_FT ** 2
    return {
      toShow: (v) => v / ft2,
      fromShow: (x) => x * ft2,
      step: Math.max(0.5, Math.round((step / ft2) * 2) / 2),
      text: (x) => `${x.toFixed(1)} ft²`,
    }
  }
  if (ps.unit === 'share')
    return { toShow: (v) => v * 100, fromShow: (x) => x / 100, step: step * 100, text: (x) => `${Math.round(x)}%` }
  const digits = ps.type === 'int' ? 0 : Math.max(0, Math.min(3, -Math.floor(Math.log10(step) + 1e-9)))
  const unit = ps.unit === 'deg' ? '°' : ps.unit ? ` ${ps.unit}` : ''
  return { toShow: (v) => v, fromShow: (x) => x, step, text: (x) => `${x.toFixed(digits)}${unit}` }
}

// ms after the last click before a new value is sent (each one recomputes the layers)
const COMMIT_DELAY = 450

/** One parameter: its plain name, − value + buttons like Populate options' steppers (clamped to the schema's
 *  range, snapped to its step) and a reset when changed. Clicks show at once and are sent together
 *  once they pause. The description is the hover text. */
function ParamStepper({
  schema,
  value,
  overridden,
  onChange,
}: {
  schema: ParamSchema
  value: number
  overridden: boolean
  onChange: (v: number | null) => void
}) {
  const d = displayOf(schema)
  // value clicked to (display units) and the value it was clicked from: shown until the layers come back
  // with the new value (a different `value`), so a recompute does not flash the old one
  const [draft, setDraft] = useState<{ x: number; from: number } | null>(null)
  const timer = useRef<number | null>(null)
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )
  const lo = schema.min === null ? -Infinity : d.toShow(schema.min)
  const hi = schema.max === null ? Infinity : d.toShow(schema.max)
  const pending = draft !== null && draft.from === value
  const x = pending ? draft.x : d.toShow(value)
  const send = (next: number) => {
    const v = schema.type === 'int' ? Math.round(d.fromShow(next)) : +d.fromShow(next).toFixed(6)
    onChange(Math.abs(v - schema.default) < 1e-6 ? null : v)
  }
  const bump = (dir: number) => {
    const next = Math.min(hi, Math.max(lo, +(Math.round((x + dir * d.step) / d.step) * d.step).toFixed(6)))
    setDraft({ x: next, from: value })
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      timer.current = null
      send(next)
    }, COMMIT_DELAY)
  }
  return (
    <div className={`param${overridden || pending ? ' changed' : ''}`} title={schema.desc}>
      <span className="param-name">{schema.label}</span>
      <div className="stepper">
        <button onClick={() => bump(-1)} disabled={x <= lo + 1e-9} aria-label={`less ${schema.label}`}>
          −
        </button>
        <span className="mono value">{d.text(x)}</span>
        <button onClick={() => bump(1)} disabled={x >= hi - 1e-9} aria-label={`more ${schema.label}`}>
          +
        </button>
      </div>
      {overridden ? (
        <button
          className="reset"
          onClick={() => {
            if (timer.current !== null) window.clearTimeout(timer.current)
            setDraft(null)
            onChange(null)
          }}
          title={`Reset to ${d.text(d.toShow(schema.default))}`}
        >
          ↺
        </button>
      ) : (
        <span />
      )}
    </div>
  )
}

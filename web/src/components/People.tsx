import { memo, useState } from 'react'
import type { Population } from '../api'
import { feetInches } from '../units'
import { typeLabel, UNSPECIFIED, USER_TYPES, type UserTypeId } from '../userTypes'

// backend seeds/populate.py TOLERANCE (ADR 0016, 0021)
const TOLERANCE = 1

/** User type picker for the selected people, or (none selected) the whole arrangement and the next
 *  Populate. Unspecified = no type: the size is the shoulder width alone (ADR 0037). */
export function UserType({ value, selected, onChange }: {
  /** The type shown: one type, null (Unspecified), or 'mixed' (the selected people differ). */
  value: UserTypeId | null | 'mixed'
  /** How many people are selected (0: the arrangement / next Populate). */
  selected: number
  onChange: (id: UserTypeId | null) => void
}) {
  return (
    <label className="field-block" title={selected
      ? 'User type of the selected people: a type redraws them at its shoulder width where they stand; Unspecified keeps their width'
      : 'User type of the people placed: a type sets the shoulder width; Unspecified (default) uses the shoulder width below. Select people on the plan or in Layers > Entourage to type them one by one'}>
      <span className="eyebrow">user type</span>
      <select value={value ?? ''} onChange={(e) => onChange((e.target.value || null) as UserTypeId | null)}>
        <option value="">{UNSPECIFIED}</option>
        {USER_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label} ({t.shoulder}")</option>)}
        {value === 'mixed' && <option value="mixed">Mixed</option>}
      </select>
    </label>
  )
}

/** Layers > Entourage: one row per placed person (its user type), with a visibility and a delete
 *  button. Click selects a person, Ctrl / Cmd-click toggles one, Shift-click selects a range; the
 *  selection is the plan's (ADR 0036, 0037, 0040). */
export function EntourageList({ population, types, selected, hidden, onRow, onVisible, onDelete }: {
  population: Population
  types: (UserTypeId | null)[]
  selected: ReadonlySet<number>
  /** People not drawn on the plan. */
  hidden: ReadonlySet<number>
  onRow: (i: number, how: 'one' | 'toggle' | 'range') => void
  onVisible: (i: number) => void
  onDelete: (i: number) => void
}) {
  if (!population.placements.length) return <p className="muted hint mono">nobody placed</p>
  return (
    <div className="entourage-list" role="listbox" aria-multiselectable>
      {population.placements.map((_, i) => {
        const off = hidden.has(i)
        const how = (e: React.MouseEvent | React.KeyboardEvent) => (e.shiftKey ? 'range' : e.ctrlKey || e.metaKey ? 'toggle' : 'one')
        return (
          <div
            key={i} role="option" tabIndex={0} aria-selected={selected.has(i)}
            className={`entourage-row${selected.has(i) ? ' selected' : ''}${off ? ' hidden' : ''}`}
            onClick={(e) => onRow(i, how(e))}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRow(i, how(e)) } }}
            title="Click to select · Ctrl / Cmd-click to add or remove · Shift-click for a range"
          >
            <span className="mono idx">{String(i + 1).padStart(2, '0')}</span>
            <span className="who">{typeLabel(types[i])}</span>
            <button
              className={`row-btn${off ? ' off' : ''}`} aria-pressed={!off} aria-label={off ? 'Show person' : 'Hide person'}
              title={off ? 'Show on the plan' : 'Hide from the plan'}
              onClick={(e) => { e.stopPropagation(); onVisible(i) }}
            >
              <EyeIcon off={off} />
            </button>
            <button
              className="row-btn delete" aria-label="Delete person" title="Delete from the arrangement"
              onClick={(e) => { e.stopPropagation(); onDelete(i) }}
            >
              <TrashIcon />
            </button>
          </div>
        )
      })}
    </div>
  )
}

/** Eye in the line weight of the other icons; struck through when the person is hidden. */
function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M1.2 7C2.6 4.4 4.6 3 7 3s4.4 1.4 5.8 4C11.4 9.6 9.4 11 7 11S2.6 9.6 1.2 7z" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
      <circle cx="7" cy="7" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.1" />
      {off && <path d="M2.5 11.5l9-9" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />}
    </svg>
  )
}

/** Bin in the line weight of the other icons. */
function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M2.5 3.8h9M5.6 3.8V2.5h2.8v1.3M3.7 3.8l.6 7.7h5.4l.6-7.7M5.9 6v3.6M8.1 6v3.6" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// A person is a dot of one size on screen at every zoom (DOT px radius), in the accent blue with a
// white halo (colours in index.css); their body size is in the tooltip and the Population card
// (ADR 0038).
const DOT = 5 // px, dot radius on screen
const SWATCH = 12 // px, legend dot diameter

/** Placed people as dots of one screen size (SVG, y flipped; `pxPerM` converts the size into plan
 *  units at the current zoom), `hidden` people left out. Selected people are ringed, people whose body
 *  (its radius in `radii`) overlaps another's are marked. `data-person` is the placement index, for
 *  picking. */
function PeopleLayerImpl({ population, radii, selected, overlaps, hidden, pxPerM }: {
  population: Population
  radii: number[]
  selected: ReadonlySet<number>
  overlaps: ReadonlySet<number>
  hidden: ReadonlySet<number>
  pxPerM: number
}) {
  const r = DOT / Math.max(pxPerM, 1e-9)
  return (
    <g className="people">
      {population.placements.map((p, i) => {
        if (hidden.has(i)) return null
        const random = p.heading == null
        const cls = `person${selected.has(i) ? ' selected' : ''}${overlaps.has(i) ? ' overlap' : ''}`
        return (
          <g key={i} className={cls} data-person={i}>
            <circle cx={p.x} cy={-p.y} r={r} className="marker-halo" vectorEffect="non-scaling-stroke" />
            <circle cx={p.x} cy={-p.y} r={r} className="marker" vectorEffect="non-scaling-stroke" />
            <title>{`shoulder width ${feetInches(2 * radii[i])}, value ${p.value.toFixed(2)}, ` + (random ? 'facing random (the layer gives no direction here)'
              : `facing ${Math.round((p.heading! * 180) / Math.PI)}° (confidence ${(p.facing_confidence ?? 0).toFixed(2)})`)}</title>
          </g>
        )
      })}
    </g>
  )
}
export const PeopleLayer = memo(PeopleLayerImpl)

interface BarProps {
  busy: boolean
  /** The dice is playing through its arrangements. */
  rolling: boolean
  /** Why Populate is unavailable (shown as its tooltip), or null. */
  disabled: string | null
  onPopulate: (count: number, tolerance: number) => void
  /** Several arrangements in a row, ending on the last (App ROLLS). */
  onRoll: (count: number, tolerance: number) => void
}

/** Dock group: number of people, tolerance, Populate and the dice (samples from the shown layers). */
export function PopulateBar({ busy, rolling, disabled, onPopulate, onRoll }: BarProps) {
  const [count, setCount] = useState('10')
  const [tolerance, setTolerance] = useState(String(TOLERANCE))
  const n = Math.floor(Number(count))
  const f = Number(tolerance)
  const valid = Number.isFinite(n) && n >= 0 && n <= 500 && tolerance !== '' && f >= 0 && f <= 8
  const go = () => { if (valid && !busy && disabled === null) onPopulate(n, f) }
  const roll = () => { if (valid && !busy && disabled === null) onRoll(n, f) }
  return (
    <div className="dock-group populate">
      <Stepper label="people" value={count} onChange={setCount} onEnter={go} step={1} min={0} max={500} />
      <Stepper
        label="tolerance" value={tolerance} onChange={setTolerance} onEnter={go} step={0.5} min={0} max={8}
        title="Chance of a spot = max(layer value, 0.05) ^ tolerance: black counts as 5% grey, so it is rare but never impossible. 1 = default, proportional (a large dim area can outweigh a small bright one), higher = brightest floor only, 0 = every spot a body fits equally"
      />
      <button className="primary" onClick={go} disabled={!valid || busy || disabled !== null} title={disabled ?? 'Place people where the shown layers (averaged) are bright, chance = max(value, 0.05) ^ tolerance (click again for another arrangement)'}>
        {rolling ? 'Rolling…' : busy ? 'Populating…' : 'Populate'}
      </button>
      <button
        className={`icon-btn dice${rolling ? ' rolling' : ''}`} onClick={roll} disabled={!valid || busy || disabled !== null} aria-label="Roll arrangements"
        title={disabled ?? 'Roll: play through 15 arrangements, slowing down to the last one'}
      >
        <DiceIcon />
      </button>
    </div>
  )
}

/** Five-pip die in the line weight of the other icons. */
function DiceIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <rect x="2" y="2" width="12" height="12" rx="3" fill="none" stroke="currentColor" strokeWidth="1.2" />
      {[[5.3, 5.3], [10.7, 5.3], [8, 8], [5.3, 10.7], [10.7, 10.7]].map(([x, y]) => <circle key={`${x},${y}`} cx={x} cy={y} r="1.05" fill="currentColor" />)}
    </svg>
  )
}

/** Population card body (right HUD stack): what the last Populate placed. Rigs come later. */
export function PopulationStats({ population, layerLabel, types, overlaps, hidden }: {
  population: Population
  layerLabel: (id: string) => string
  /** User type per placement (null: Unspecified). */
  types: (UserTypeId | null)[]
  /** People whose body overlaps another's after re-typing. */
  overlaps: number
  /** People hidden from the plan. */
  hidden: number
}) {
  const placed = population.placements.length
  const mix = USER_TYPES.map((t) => [t.label, types.filter((x) => x === t.id).length] as const).filter(([, k]) => k > 0)
  const unspecified = types.filter((x) => x === null).length
  const mean = placed ? population.placements.reduce((a, p) => a + p.value, 0) / placed : NaN
  return (
    <div className="population">
      <div className="population-count">
        <svg className="swatch" width={SWATCH + 4} height={SWATCH + 4} viewBox={`${-(SWATCH + 4) / 2} ${-(SWATCH + 4) / 2} ${SWATCH + 4} ${SWATCH + 4}`}>
          <circle r={SWATCH / 2} className="marker" />
        </svg>
        <span className="mono big">{placed}</span>
        <span className="muted">{placed === 1 ? 'person' : 'people'} placed{placed < population.requested ? ` of ${population.requested}` : ''}{hidden ? ` · ${hidden} hidden` : ''}</span>
      </div>
      <div className="kv" title="Shown layers averaged (ADR 0026)"><span>layers</span><span>{[population.layer, ...(population.blend ?? [])].map(layerLabel).join(', ')}</span></div>
      <div className="kv"><span>mean value</span><span className="mono">{Number.isFinite(mean) ? mean.toFixed(2) : '–'}</span></div>
      <div className="kv"><span>tolerance</span><span className="mono">{population.tolerance}</span></div>
      <div className="kv"><span>user types</span><span>{[...mix.map(([l, k]) => `${l} ${k}`), ...(unspecified ? [`${UNSPECIFIED} ${unspecified}`] : [])].join(' · ') || '–'}</span></div>
      <div className="kv" title="Shoulder width the arrangement was spaced for"><span>placed at</span><span className="mono">{feetInches(2 * population.body_radius)}</span></div>
      <div className="kv"><span>rig</span><span className="muted">–</span></div>
      {overlaps > 0 && <div className="populate-warn">{overlaps} {overlaps === 1 ? 'person overlaps' : 'people overlap'} a neighbour at the assigned size (marked red); Populate again to respace</div>}
      {population.warnings.map((w) => <div key={w} className="populate-warn">{w}</div>)}
    </div>
  )
}

interface StepperProps {
  label: string
  value: string
  onChange: (v: string) => void
  onEnter: () => void
  step: number
  min: number
  max: number
  title?: string
}

/** Caption, − / + buttons and a typeable value; the buttons clamp to [min, max] and snap to `step`. */
function Stepper({ label, value, onChange, onEnter, step, min, max, title }: StepperProps) {
  const v = Number(value)
  const bump = (dir: number) => {
    const base = Number.isFinite(v) ? v : min
    const next = Math.round((base + dir * step) / step) * step
    onChange(String(Math.min(max, Math.max(min, +next.toFixed(3)))))
  }
  return (
    <div className="stepper" title={title}>
      <span className="stepper-label">{label}</span>
      <button onClick={() => bump(-1)} disabled={Number.isFinite(v) && v <= min} aria-label={`fewer ${label}`}>−</button>
      <input
        type="number" min={min} max={max} step={step} value={value} aria-label={label}
        onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onEnter() }}
      />
      <button onClick={() => bump(1)} disabled={Number.isFinite(v) && v >= max} aria-label={`more ${label}`}>+</button>
    </div>
  )
}

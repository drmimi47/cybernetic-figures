import { useEffect, useRef } from 'react'
import type { Population } from '../api'
import { AID_WIDTH, UNSPECIFIED, USER_TYPES, type UserTypeId } from '../userTypes'

// Seeds card (right HUD stack): participant type, mobility aid and what the last Generate placed. The
// body width slider between them is ShoulderWidth.

/** Participant type picker for the selected seeds, or (none selected) the whole arrangement and the next
 *  Generate. No type = a plain seed, sized by the body width alone (ADR 0037, 0049). */
export function UserType({
  value,
  selected,
  onChange,
}: {
  /** The type shown: one type, null (a plain seed), or 'mixed' (the selected seeds differ). */
  value: UserTypeId | null | 'mixed'
  /** How many seeds are selected (0: the arrangement / next Generate). */
  selected: number
  onChange: (id: UserTypeId | null) => void
}) {
  return (
    <label
      className="field-block"
      title={
        selected
          ? 'Participant type of the selected seeds: a type makes them that participant, redrawn at its shoulder width where they stand; Seed (no type) keeps their width'
          : 'Participant type of the seeds generated: a type makes every seed that participant, at its shoulder width; Seed (no type, default) uses the body width below. Select seeds on the plan or in the Seed list to type them one by one'
      }
    >
      <span className="eyebrow">participant type</span>
      <select value={value ?? ''} onChange={(e) => onChange((e.target.value || null) as UserTypeId | null)}>
        <option value="">{UNSPECIFIED} (no type)</option>
        {USER_TYPES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label} ({t.shoulder}")
          </option>
        ))}
        {value === 'mixed' && <option value="mixed">Mixed</option>}
      </select>
    </label>
  )
}

/** Mobility aid checkbox for the selected seeds, or (none selected) the whole arrangement and the next
 *  Generate: checked, a seed takes a wheelchair's 30" clear width (ADA 305.3) instead of its body width
 *  (ADR 0043). */
export function MobilityAid({
  value,
  selected,
  onChange,
}: {
  /** Checked, unchecked, or 'mixed' (the selected seeds differ). */
  value: boolean | 'mixed'
  selected: number
  onChange: (on: boolean) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = value === 'mixed'
  }, [value])
  return (
    <label
      className="check-row"
      title={`Wheelchair or other mobility aid: the ${selected ? 'selected seeds take' : 'seeds generated take'} ADA 2010 305.3 clear floor space, ${AID_WIDTH}" wide (the 48" length is not modelled), so they still pass 32" doors and 36" routes. Unchecking returns their own width`}
    >
      <input ref={ref} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
      <span>Uses a mobility aid</span>
      <span className="mono muted">{AID_WIDTH}″ · ADA 305.3</span>
    </label>
  )
}

const SWATCH = 12 // px, legend dot diameter

/** How many seeds the last Generate placed, and any warnings. */
export function PopulationStats({
  population,
  aids,
  overlaps,
  hidden,
}: {
  population: Population
  /** Per seed: uses a mobility aid. */
  aids: boolean[]
  /** Seeds whose body overlaps another's after re-typing. */
  overlaps: number
  /** Seeds hidden from the plan. */
  hidden: number
}) {
  const placed = population.placements.length
  const nAids = aids.filter(Boolean).length
  const box = SWATCH + 4
  return (
    <div className="population">
      <div className="population-count">
        <svg className="swatch" width={box} height={box} viewBox={`${-box / 2} ${-box / 2} ${box} ${box}`}>
          <circle r={SWATCH / 2} className="marker" />
        </svg>
        <span className="mono big">{placed}</span>
        <span className="muted">
          {placed === 1 ? 'seed' : 'seeds'} placed{placed < population.requested ? ` of ${population.requested}` : ''}
          {hidden ? ` · ${hidden} hidden` : ''}
        </span>
      </div>
      {nAids > 0 && (
        <div className="kv">
          <span>mobility aid</span>
          <span className="mono">{nAids}</span>
        </div>
      )}
      {overlaps > 0 && (
        <div className="populate-warn">
          {overlaps} {overlaps === 1 ? 'seed overlaps' : 'seeds overlap'} a neighbour at the assigned size (marked red);
          Generate again to respace
        </div>
      )}
      {population.warnings.map((w) => (
        <div key={w} className="populate-warn">
          {w}
        </div>
      ))}
    </div>
  )
}

import { useEffect, useRef } from 'react'
import type { Population } from '../api'
import { AID_WIDTH, UNSPECIFIED, USER_TYPES, type UserTypeId } from '../userTypes'

// The Populate panel's Participant type card (ADR 0072, 0076): participant type, mobility aid and what the
// last Generate placed. The body height and width sliders after the aid are BodyHeight and ShoulderWidth;
// the aid and the sliders show for participants only (ADR 0063, 0069).

/** Participant type picker for the selected seeds, or (none selected) the next Generate; the seeds on the
 *  plan change only when selected (ADR 0066). No type = a plain seed, at the default body (ADR 0037, 0049,
 *  0069). */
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
          ? "Participant type of the selected seeds: a type makes them that participant, redrawn at its shoulder width where they stand (one whose wider body no longer fits there moves the least distance to where it does); Seed (no type) gives them the default body's width"
          : "Participant type of the next Generate: a type makes every seed it places that participant, at its shoulder width; Seed (no type, default) places plain seeds at the default body's width. The seeds on the plan keep theirs: select seeds on the plan or in the Seed list to change them"
      }
    >
      <select
        aria-label="Participant type"
        value={value ?? ''}
        onChange={(e) => onChange((e.target.value || null) as UserTypeId | null)}
      >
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

/** Mobility aid checkbox for the selected seeds, or (none selected) the next Generate: checked, a seed takes
 *  a wheelchair's 30" clear width (ADA 305.3) instead of its body width (ADR 0043); a selected seed it no
 *  longer leaves room for moves the least distance to where it fits (ADR 0066). */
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
      title={`Wheelchair or other mobility aid: the ${selected ? 'selected seeds take' : 'seeds the next Generate places take'} ADA 2010 305.3 clear floor space, ${AID_WIDTH}" wide (the 48" length is not modelled), so they still pass 32" doors and 36" routes.${selected ? ' A seed the wider body no longer fits where it stands moves the least distance to where it does; the others stay.' : ''} Unchecking returns their own width`}
    >
      <input ref={ref} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
      <span>Uses a mobility aid</span>
    </label>
  )
}

/** How many seeds use a mobility aid, and any warnings (Generate's, e.g. fewer placed than asked for, and
 *  overlaps after re-typing); nothing when there are none. The seed count is the Seed list's rows. */
export function PopulationStats({
  population,
  aids,
  overlaps,
}: {
  population: Population
  /** Per seed: uses a mobility aid. */
  aids: boolean[]
  /** Seeds whose body overlaps another's after re-typing. */
  overlaps: number
}) {
  const nAids = aids.filter(Boolean).length
  if (!nAids && !overlaps && !population.warnings.length) return null
  return (
    <div className="population">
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

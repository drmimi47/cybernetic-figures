import type { PlanChanges } from '../api'
import { pathD } from '../geometry'
import type { RevisionPhase } from '../revision'

// A revised drawing's change on the plan (ADR 0152), so the audience sees what changes as it does: marked on the
// plan as it was (`mark`: the walls to be taken out and the furniture to go, in the change colour, pulsing), then
// made (`apply`: the drawing is the revision's; the walls taken out fade from black to a dashed outline, the
// furniture gone fades, the new furniture is drawn in, stroke by stroke, and stays in the change colour). The
// furniture's part goes under the people, the walls' over the walls.

// screen px: the new furniture's outline, the walls' dashed outline once gone
const NEW_STROKE = 2.5
const GONE_STROKE = 1.5

interface Props {
  changes: PlanChanges
  phase: RevisionPhase
  part: 'furniture' | 'walls'
  /** Plan units per screen pixel. */
  px: number
}

export function RevisionLayer({ changes, phase, part, px }: Props) {
  if (part === 'walls')
    return changes.walls_removed ? (
      <g className={`revision walls ${phase}`}>
        <path className="rev-wall" d={pathD(changes.walls_removed)} vectorEffect="non-scaling-stroke" />
        {phase === 'apply' && (
          <path
            className="rev-wall-gone"
            d={pathD(changes.walls_removed)}
            strokeWidth={GONE_STROKE * px}
            strokeDasharray={`${6 * px} ${4 * px}`}
          />
        )}
      </g>
    ) : null
  return (
    <g className={`revision furniture ${phase}`}>
      {changes.furniture_removed.map((f) => (
        <path key={f.id} className="rev-furniture-out" d={pathD(f.geometry)} vectorEffect="non-scaling-stroke" />
      ))}
      {phase === 'apply' &&
        changes.furniture_added.map((f) => (
          <path
            key={f.id}
            className="rev-furniture-in"
            d={pathD(f.geometry)}
            pathLength={1}
            strokeWidth={NEW_STROKE * px}
          />
        ))}
    </g>
  )
}

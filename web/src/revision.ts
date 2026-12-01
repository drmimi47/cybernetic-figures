import { useEffect, useState } from 'react'
import { api, type PlanChanges, type PlanResponse } from './api'
import { prefetch } from './prefetch'

// A revised drawing of the plan open (ADR 0152): another plan file of the same building with something changed
// (the live demo's ward with a wall taken out and a desk made an L), shown in place of the plan's drawing, the
// change first marked on the plan as it was (`mark`) and then made (`apply`). Its drawing and what it changes
// are kept like the demo's other answers fetched ahead (prefetch.ts).

export type RevisionPhase = 'mark' | 'apply'

/** The revision `id`'s drawing (/api/plans) and what it changes in `base` (/api/changes), fetched once and kept. */
export const fetchRevision = (base: string, id: string) =>
  Promise.all([
    prefetch('plan', id, () => api.plan(id)),
    prefetch('changes', { base, id }, () => api.changes(base, id)),
  ])

/** The drawing of revision `id` of plan `base` and what it changes (null until in; null `id`: none). */
export function useRevision(
  base: string | null,
  id: string | null,
): { plan: PlanResponse | null; changes: PlanChanges | null } {
  const [got, setGot] = useState<{ key: string; plan: PlanResponse; changes: PlanChanges } | null>(null)
  const key = base && id ? `${base}|${id}` : null
  useEffect(() => {
    if (!base || !id || !key) return
    let live = true
    fetchRevision(base, id).then(
      ([plan, changes]) => live && setGot({ key, plan, changes }),
      () => {}, // no revision: the plan stays as drawn
    )
    return () => {
      live = false
    }
  }, [base, id, key])
  return got && got.key === key ? { plan: got.plan, changes: got.changes } : { plan: null, changes: null }
}

import { useEffect, useState } from 'react'
import { api, type Placement, type WalkRequest, type WalkResult } from '../api'
import { prefetch, prefetched, requestKey } from '../prefetch'

// Who sees a perceptant's ways out (ADR 0151, 0152; backend sense/walk.py): a watcher's field of view on the
// plan, the routes a walker might take from where it stands to destinations the designer names (all drawn
// alike), and a ghost walking one of them. Set up on the plan by the live demo for now.

/** How far the check shows: the watcher's field of view only (`watch`), the walker's routes too (`routes`), and
 *  the ghost walking one (`walk`). */
export type SightStage = 'watch' | 'routes' | 'walk'
const ORDER: SightStage[] = ['watch', 'routes', 'walk']
/** The check shows at least `stage`. */
export const atLeast = (now: SightStage, stage: SightStage) => ORDER.indexOf(now) >= ORDER.indexOf(stage)

/** A sight check on the plan: who walks and who watches (seeds; the watcher is the one perceptant sensed), the
 *  seeds in focus (the others are faded), the designer's goals (what-if destinations, not inferred intent, ADR
 *  0015) and which is walked, and how far it shows. */
export interface SightCheck {
  walker: number
  watcher: number
  focus: number[]
  goals: { name: string; x: number; y: number }[]
  walked: number
  stage: SightStage
}

/** What the demo waits on (DemoApp.state.sight): the routes for the check as it stands are in, the ghost has
 *  walked (its walk `play`, the last asked for), and the watcher's field for where it stands now is in. */
export interface SightStatus {
  ready: boolean
  walked: boolean
  watched: boolean
  play: number
}

const mm = (v: number) => Math.round(v * 1000) / 1000

/** The /api/walk request for `check` on `plan` (grid `res`): the walker where it stands and its body radius, and
 *  the figures in focus standing in the way, those but the walker and the watcher (the one the check moves:
 *  moving it asks for no new routes). Numbers to the millimetre, so the same scene makes the same request (and
 *  finds it fetched ahead). Null while the walker is not placed. */
export function walkRequest(
  plan: string,
  res: number,
  check: SightCheck,
  placements: Placement[],
  radii: number[],
): WalkRequest | null {
  const w = placements[check.walker]
  if (!w) return null
  return {
    plan_id: plan,
    res,
    walker: { x: mm(w.x), y: mm(w.y), r: mm(radii[check.walker]) },
    goals: check.goals.map((g) => ({ name: g.name, x: mm(g.x), y: mm(g.y) })),
    walked: check.walked,
    others: check.focus.flatMap((i) => {
      const q = placements[i]
      return i === check.walker || i === check.watcher || !q ? [] : [{ x: mm(q.x), y: mm(q.y), r: mm(radii[i]) }]
    }),
  }
}

/** /api/walk for `req`, kept like the demo's other answers fetched ahead (prefetch.ts): the same scene asked for
 *  again is answered at once. */
export const fetchWalk = (req: WalkRequest) => prefetch('walk', req, () => api.walk(req))

const WAIT = 300 // ms after the last change (a figure let go) before a walk is asked for

/** The walk for `req` (null: none asked): fetched ahead (`fetchWalk`, at once) or asked for WAIT ms after the
 *  last change; the last answer is kept meanwhile (`current` false until the new one is in). */
export function useWalk(req: WalkRequest | null): { result: WalkResult | null; current: boolean } {
  const key = req ? requestKey('walk', req) : null
  const [got, setGot] = useState<{ key: string; result: WalkResult } | null>(null)
  useEffect(() => {
    if (!req || !key) return
    let live = true
    const ahead = prefetched<WalkResult>('walk', req)
    const take = (p: Promise<WalkResult>) =>
      p.then(
        (result) => live && setGot({ key, result }),
        () => {}, // no walk: the last one stays
      )
    if (ahead) {
      take(ahead)
      return () => {
        live = false
      }
    }
    const t = setTimeout(() => take(api.walk(req)), WAIT) // answered at once if the server has it (kept there)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- `key` stands for `req`
  return { result: got?.result ?? null, current: got !== null && got.key === key }
}

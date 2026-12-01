import { useEffect, useState } from 'react'
import { api, type View, type Viewer } from '../api'

// The viewers' fields of view (ADR 0086, 0089), from each posed head by the API (/api/view; a few ms each).
// Frames are rounded to 1 cm and ~0.5° to be cached, so only viewers moved, turned or re-posed are asked for
// again; a request waits DEBOUNCE ms after the last change (a drag or a pose in progress), and a newer one
// cancels it. A viewer being asked for again keeps its last view meanwhile.

const DEBOUNCE = 50 // ms
const KEPT = 512 // views cached

/** A viewer's frame, rounded: eyes and body to 1 cm, directions to 0.01 (~0.6°). */
export const frameKey = (v: Viewer) =>
  [...v.eye, ...v.forward, ...v.up, ...(v.body ?? [])].map((x) => x.toFixed(2)).join(',')

// the views cast, by plan and frame (other plans' kept too: the demo's views of a revised drawing are fetched
// ahead, ADR 0152); and each viewer's latest, by plan and id
const cache = new Map<string, View>()
const latest = new Map<string, View>()

/** The fields of view of `viewers` in `plan` asked for ahead (the live demo's, ADR 0151, 0152) and kept, so drawing
 *  them later takes them at once; those already kept are not asked for again. */
export function prefetchViews(plan: string, viewers: Viewer[]): Promise<void> {
  const missing = viewers.filter((v) => !cache.has(`${plan}|${frameKey(v)}`))
  if (!missing.length) return Promise.resolve()
  return api.view(plan, missing).then((views) => {
    views.forEach((v, i) => cache.set(`${plan}|${frameKey(missing[i])}`, v))
    while (cache.size > KEPT) cache.delete(cache.keys().next().value!)
  })
}

/** Whether `viewer`'s field of view in `plan`, as it stands now, is in (not an earlier one kept meanwhile). */
export const viewIn = (plan: string, viewer: Viewer) => cache.has(`${plan}|${frameKey(viewer)}`)

/** The field of view of each of `viewers` (by its id) in `plan` (null: none). */
export function useViews(plan: string | null, viewers: Viewer[]): Map<number, View> {
  const [, setCast] = useState(0)
  const keys = viewers.map((v) => `${plan}|${frameKey(v)}`)
  const missing = plan ? viewers.filter((_, i) => !cache.has(keys[i])) : []
  const missingKey = missing.map((v) => `${v.id}:${frameKey(v)}`).join(';')
  useEffect(() => {
    if (!plan || !missing.length) return
    const stop = new AbortController()
    const t = setTimeout(() => {
      api.view(plan, missing, stop.signal).then(
        (views) => {
          for (const k of latest.keys()) if (!k.startsWith(`${plan}|`)) latest.delete(k)
          views.forEach((v, i) => {
            cache.set(`${plan}|${frameKey(missing[i])}`, v)
            latest.set(`${plan}|${v.id}`, v)
          })
          while (cache.size > KEPT) cache.delete(cache.keys().next().value!)
          setCast((n) => n + 1)
        },
        () => {}, // cancelled, or no view where the API cannot give one
      )
    }, DEBOUNCE)
    return () => {
      clearTimeout(t)
      stop.abort()
    }
  }, [plan, missingKey]) // eslint-disable-line react-hooks/exhaustive-deps -- `missingKey` stands for `missing`
  const out = new Map<number, View>()
  if (plan)
    viewers.forEach((v, i) => {
      const got = cache.get(keys[i])
      const view = got ? { ...got, id: v.id } : latest.get(`${plan}|${v.id}`)
      if (view) out.set(v.id, view)
    })
  return out
}

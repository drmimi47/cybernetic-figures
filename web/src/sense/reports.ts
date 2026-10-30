import { useEffect, useState } from 'react'
import { api, type Measure, type Reading, type Report, type Viewer } from '../api'
import { PERCEPTANT } from '../brand'
import type { UserTypeId } from '../userTypes'
import { frameKey } from './views'

// The Sense step's reports (ADR 0087): each participant's readings of what it sees from where it stands
// (/api/reports), asked for while the step is shown. A request waits DEBOUNCE ms after the last change (a
// seed moved or posed) and a newer one cancels it; the last reports stay shown meanwhile, marked stale.

const DEBOUNCE = 150 // ms

export interface Reports {
  measures: Measure[]
  reports: Report[]
  /** The reports are for viewers since moved or posed: new ones are on their way. */
  stale: boolean
}

/** The reports of `viewers` in `plan`, while `on` (null: none yet). */
export function useReports(plan: string | null, viewers: Viewer[], on: boolean): Reports | null {
  const key = `${plan}|${viewers.map((v) => `${v.id}:${frameKey(v)}`).join(';')}`
  const [got, setGot] = useState<{ key: string; plan: string; measures: Measure[]; reports: Report[] } | null>(null)
  const want = on && plan !== null && viewers.length > 0 && got?.key !== key
  useEffect(() => {
    if (!want || !plan) return
    const stop = new AbortController()
    const t = setTimeout(() => {
      api.reports(plan, viewers, stop.signal).then(
        (d) => setGot({ key, plan, ...d }),
        () => {}, // cancelled, or no reports where the API cannot give them
      )
    }, DEBOUNCE)
    return () => {
      clearTimeout(t)
      stop.abort()
    }
  }, [want, key]) // eslint-disable-line react-hooks/exhaustive-deps -- `key` stands for `plan` and `viewers`
  if (!got || got.plan !== plan || !viewers.length) return null
  const ids = new Set(viewers.map((v) => v.id))
  return { measures: got.measures, reports: got.reports.filter((r) => ids.has(r.id)), stale: got.key !== key }
}

/** A reading's value with its unit: metres and square metres to 0.1, shares as whole percentages, each
 *  rounded half up, as the backend's phrases round them (sense/base.py `one`, `percent`). */
export function formatReading(r: Pick<Reading, 'unit' | 'value'>): string {
  if (r.unit === 'share') return r.value > 0 && r.value < 0.005 ? '<1%' : `${Math.round(r.value * 100)}%`
  return `${(Math.round(r.value * 10) / 10).toFixed(1)} ${r.unit === 'm2' ? 'm²' : 'm'}`
}

/** A participant's name, as their tab on the plan, the Seed list and the Weights tab give it (ADR 0098, 0114):
 *  Perceptant and their number among the seeds with a type, in placement order, e.g. Perceptant 3. Plain seeds
 *  don't count; hidden participants do, so showing or hiding one renames no other. */
export const participantName = (types: readonly (UserTypeId | null)[], id: number) =>
  `${PERCEPTANT} ${types.slice(0, id + 1).filter(Boolean).length}`
/** A report's heading: the participant's name and type, e.g. Perceptant 3 (Adult). */
export const reportTitle = (name: string, type: string) => `${name} (${type})`
export const roomOf = (r: Report) => r.room?.name || r.room?.type || 'No room'

/** The reports as Markdown: a section per participant, its phrases, then its readings. */
export function toMarkdown(
  plan: string,
  measures: Measure[],
  reports: Report[],
  nameOf: (id: number) => string,
  typeOf: (id: number) => string,
) {
  const out = [`# ${plan}: Umwelt reports`, '']
  for (const r of reports) {
    out.push(`## ${reportTitle(nameOf(r.id), typeOf(r.id))}, ${roomOf(r)}`, '')
    for (const p of r.phrases) out.push(`- ${p.text}`)
    out.push('', '| Measure | Value |', '| --- | --- |')
    for (const x of r.readings) out.push(`| ${x.label} | ${formatReading(x)} |`)
    out.push(`| Eye height | ${r.eye_height.toFixed(2)} m |`, '')
  }
  out.push('## Measures', '')
  for (const m of measures) out.push(`- **${m.label}**: ${m.summary}`)
  return out.join('\n') + '\n'
}

/** The reports as JSON, each with its participant's name and type. */
export const toJson = (
  plan: string,
  measures: Measure[],
  reports: Report[],
  nameOf: (id: number) => string,
  typeOf: (id: number) => string,
) =>
  JSON.stringify(
    { plan, measures, reports: reports.map((r) => ({ ...r, name: nameOf(r.id), type: typeOf(r.id) })) },
    null,
    2,
  )

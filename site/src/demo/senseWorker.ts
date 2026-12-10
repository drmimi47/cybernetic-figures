/// <reference lib="webworker" />
import type { DemoData, DemoPerson } from './data'
import { decodeField, type FieldJson } from './field'
import { senseOf, type LiveFigure } from './live'
import { prepareSight, sightPlan, type Sight, type SightPlan } from './sight'

/** What a figure sees, worked out off the page's thread (senseQueue.ts asks): v1's Sense step in the browser (live.ts
 *  `senseOf`) on the window's own data, fetched here once a plan (public/data/demo.json and demo_field.json, or a
 *  sample plan's under public/data/demo/, both already in the browser's cache by then). */

export interface SenseAsk {
  id: number
  i: number
  people: Pick<DemoPerson, 'type' | 'v1'>[]
  live: LiveFigure[]
  /** the plan's two files (/data/ only; the Zurich flat's when left out) */
  src?: { demo: string; field: string }
}

const ZURICH = { demo: '/data/demo.json', field: '/data/demo_field.json' }
const plans = new Map<string, Promise<{ data: DemoData; S: Sight; sp: SightPlan }>>()

function planOf(src: { demo: string; field: string }) {
  const key = `${src.demo}|${src.field}`
  let p = plans.get(key)
  if (!p) {
    if (!src.demo.startsWith('/data/') || !src.field.startsWith('/data/')) throw new Error('not a /data/ file')
    p = Promise.all([fetch(src.demo).then((r) => r.json() as Promise<DemoData>), fetch(src.field).then((r) => r.json() as Promise<FieldJson>)]).then(
      ([data, field]) => ({ data, S: prepareSight(decodeField(field).sight, data.rooms.length), sp: sightPlan(data.plan, data.entrances) }),
    )
    plans.set(key, p)
  }
  return p
}

self.onmessage = async (e: MessageEvent<SenseAsk>) => {
  const { id, i, people, live, src } = e.data
  const { data, S, sp } = await planOf(src ?? ZURICH)
  const sense = senseOf(S, sp, data, people as DemoPerson[], live, i)
  ;(self as unknown as DedicatedWorkerGlobalScope).postMessage({ id, i, sense })
}

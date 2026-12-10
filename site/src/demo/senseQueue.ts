import type { DemoData, DemoPerson, DemoSense } from './data'
import type { Field } from './field'
import { senseOf, type LiveFigure } from './live'
import { prepareSight, sightPlan, type Sight, type SightPlan } from './sight'
import type { SenseAsk } from './senseWorker'

/** The figures' readings worked out again as they move (live.ts `senseOf`), a figure at a time, off the page's thread
 *  (senseWorker.ts; on it, a figure each idle moment, where workers are not to be had): the one asked for first, then
 *  the rest, whose sightlines and counts of people in view may have changed with it. Asked again before it is done, it
 *  starts over with what stands now: so a figure dragged reads its view as often as one can be worked out (about 25 ms
 *  each), and never on stale places once it stops. */

export class SenseQueue {
  private worker: Worker | null = null
  private local: { S: Sight; sp: SightPlan } | null = null
  private ask: { id: number; people: Pick<DemoPerson, 'type' | 'v1'>[]; live: LiveFigure[]; todo: number[] } | null = null
  private busy = false
  private id = 0
  /** asks up to this one are of a run no longer shown */
  private dropped = 0
  private timer = 0

  constructor(
    private readonly data: DemoData,
    private readonly field: Field,
    private readonly onSense: (i: number, sense: DemoSense) => void,
    /** the plan's two files, for the worker to fetch (the Zurich flat's when left out) */
    private readonly src?: { demo: string; field: string },
  ) {
    try {
      this.worker = new Worker(new URL('./senseWorker.ts', import.meta.url), { type: 'module' })
      this.worker.onmessage = (e: MessageEvent<{ id: number; i: number; sense: DemoSense }>) => this.done(e.data.id, e.data.i, e.data.sense)
      this.worker.onerror = () => {
        this.worker?.terminate()
        this.worker = null
        this.busy = false
        this.next()
      }
    } catch {
      this.worker = null
    }
  }

  /** Forget what was asked (another run is shown): readings still being worked out are dropped. */
  clear(): void {
    this.dropped = this.id
    this.ask = null
  }

  /** Work out what the figures standing as `live` see: `first`'s first, then every other one (none: only `first`). */
  update(people: Pick<DemoPerson, 'type' | 'v1'>[], live: LiveFigure[], first: number, all = true): void {
    const rest = all ? live.map((_, i) => i).filter((i) => i !== first) : []
    this.ask = { id: ++this.id, people: people.map((p) => ({ type: p.type, v1: p.v1 })), live: live.map((f) => ({ ...f })), todo: first >= 0 ? [first, ...rest] : rest }
    this.next()
  }

  private next(): void {
    if (this.busy || !this.ask || !this.ask.todo.length) return
    const i = this.ask.todo.shift()!
    const { id, people, live } = this.ask
    this.busy = true
    if (this.worker) {
      const msg: SenseAsk = { id, i, people, live, src: this.src }
      this.worker.postMessage(msg)
      return
    }
    // here, a figure a moment
    this.timer = window.setTimeout(() => {
      this.local ??= { S: prepareSight(this.field.sight, this.data.rooms.length), sp: sightPlan(this.data.plan, this.data.entrances) }
      this.done(id, i, senseOf(this.local.S, this.local.sp, this.data, people as DemoPerson[], live, i))
    }, 0)
  }

  private done(id: number, i: number, sense: DemoSense): void {
    this.busy = false
    // a reading of where the figures stood when it was asked (one moment behind a figure still being dragged; the
    // next, of where it stands now, follows it), unless the run has gone since
    if (this.ask && id > this.dropped) this.onSense(i, sense)
    this.next()
  }

  dispose(): void {
    this.worker?.terminate()
    this.worker = null
    clearTimeout(this.timer)
    this.ask = null
  }
}

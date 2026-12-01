import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Posture } from '../mannequin/posture'
import type { UserTypeId } from '../userTypes'
import { pool, RenderFailure, renderApi, specKey, type RenderSpec, type RenderStatus } from './api'

// The Render stage's state (ADR 0140): per perceptant, its render (looked up in the backend's cache whenever the
// stage is shown, so cached ones appear at once) and what is happening to it; Render queues every figure
// without one, a few at a time. Figures with the same type, aid, height, pose and style share one render.

export const CONCURRENCY = 3 // renders at once
export const RENDER_TIMEOUT = 120_000 // ms: a first render
/** ms: a render made again over one already shown (↻, and the demo's live render): past this the shown one
 *  stays (the backend still finishes and caches it). */
export const FRESH_TIMEOUT = 25_000
const STYLE_SETTLE = 450 // ms after the last keystroke before the style line is looked up
/** ms a figure shows "rendering…" in the demo's playback (ADR 0142), a little more for some, so the cached
 *  renders appear as if made. */
export const PLAYBACK_MS = 1100

export type RenderPhase = 'none' | 'queued' | 'rendering' | 'done' | 'failed'
export interface RenderEntry {
  phase: RenderPhase
  url?: string
  half?: number
  /** The last failure's message and kind (also kept while an older render stays shown). */
  error?: string
  kind?: string
}

export interface Renders {
  status: RenderStatus | null
  /** Per seed: its render's state (null: a plain seed or hidden). */
  entries: (RenderEntry | null)[]
  /** Per seed: the image to draw in its mannequin's place, when it has one. */
  images: ({ url: string; half: number } | null)[]
  /** Every shown perceptant's cache looked up for the style line as it stands. */
  looked: boolean
  busy: boolean
  renderAll: () => void
  /** Renders seed `i` (again, with `fresh`): resolves once it is done or has failed. */
  renderOne: (i: number, fresh?: boolean) => Promise<void>
  setKey: (key: string) => Promise<void>
  /** The live demo's playback (ADR 0142), on or off: while on, the panel asks for a key as if none were set, the
   *  key typed is never sent (it only shows as set), and Render plays back the cached renders, hidden as playback
   *  starts; nothing reaches the image model. Off: the cached renders and the server's key status come back. */
  setDemo: (on: boolean) => void
  /** The playback's "rendering…" moments cut short: every figure it is still to show, shown at once (a demo step
   *  left before it is done, ADR 0150). */
  hurryDemo: () => void
}

// the demo's playback (ADR 0142): the cached renders it hid, to show again as Render "makes" them, and its
// moments of "rendering…" under way (each ends early when the playback is hurried or turned off)
export interface Playback {
  stash: Map<string, RenderEntry>
  hurried: boolean
  waits: Set<() => void>
}
/** `ms` of the playback's "rendering…", none once it is hurried. */
export function playbackPause(p: Playback, ms: number) {
  return new Promise<void>((done) => {
    if (p.hurried) return done()
    const end = () => {
      clearTimeout(t)
      p.waits.delete(end)
      done()
    }
    const t = setTimeout(end, ms)
    p.waits.add(end)
  })
}
export function hurryPlayback(p: Playback) {
  p.hurried = true
  for (const end of [...p.waits]) end()
}

export function useRenders({
  types,
  heights,
  poses,
  aids,
  hidden,
  style,
  notes,
  active,
}: {
  types: (UserTypeId | null)[]
  heights: (number | null)[]
  poses: (Posture | null)[]
  aids: boolean[]
  hidden: ReadonlySet<number>
  style: string
  /** Per seed: its own appearance note (ADR 0143); empty: none. */
  notes: string[]
  /** The cache is looked up only while renders can be shown (the Render and Umwelt steps). */
  active: boolean
}): Renders {
  const [status, setStatus] = useState<RenderStatus | null>(null)
  const [byKey, setByKey] = useState<ReadonlyMap<string, RenderEntry>>(() => new Map())
  const [looked, setLooked] = useState<ReadonlySet<string>>(() => new Set())
  // the style line once typing pauses
  const [settled, setSettled] = useState(style)
  useEffect(() => {
    const t = setTimeout(() => setSettled(style), style.trim() === '' ? 0 : STYLE_SETTLE)
    return () => clearTimeout(t)
  }, [style])

  const specs = useMemo(
    () =>
      types.map((t, i): RenderSpec | null => {
        const h = heights[i]
        if (!t || !h || hidden.has(i)) return null
        return {
          type: t,
          aid: aids[i] ?? false,
          height: h,
          pose: (poses[i]?.data as unknown[]) ?? null,
          style: settled.trim(),
          note: (notes[i] ?? '').trim(),
        }
      }),
    [types, heights, poses, aids, hidden, settled, notes],
  )
  const keys = useMemo(() => specs.map((s) => (s ? specKey(s) : null)), [specs])

  // the latest render's values, for the queue's callbacks (set after each render)
  const latest = useRef({ byKey, specs, keys, poses })
  useEffect(() => {
    latest.current = { byKey, specs, keys, poses }
  })
  // the demo's playback (ADR 0142), while on
  const demo = useRef<Playback | null>(null)
  const put = useCallback((k: string, change: (e: RenderEntry | undefined) => RenderEntry) => {
    setByKey((m) => {
      const next = new Map(m)
      next.set(k, change(m.get(k)))
      latest.current.byKey = next
      return next
    })
  }, [])

  // the key's status, once the stage is first shown
  useEffect(() => {
    if (!active || status) return
    renderApi.status().then(
      // in the demo's playback, the panel asks for a key as if none were set (ADR 0142)
      (s) => setStatus(demo.current ? { ...s, key_set: false, key_from: null } : s),
      () => {},
    )
  }, [active, status])

  // the cache looked up for figures not looked up yet
  const wanted = [...new Set(keys.filter((k): k is string => k !== null && !looked.has(k)))]
  const wantedKey = wanted.join('\n')
  useEffect(() => {
    if (!active || !wanted.length) return
    let live = true
    const asked = wanted.map((k) => latest.current.specs[latest.current.keys.indexOf(k)]!)
    renderApi.lookup(asked).then(
      ({ figures }) => {
        if (!live) return
        figures.forEach((f, j) => {
          if (!f.url || !f.half) return
          const e: RenderEntry = { phase: 'done', url: f.url, half: f.half }
          // in the demo's playback, kept back for its Render to show (ADR 0142)
          if (demo.current) demo.current.stash.set(wanted[j], e)
          else put(wanted[j], () => e)
        })
        setLooked((s) => new Set([...s, ...wanted]))
      },
      () => {
        // no server: treated as looked up (nothing cached shows), so nothing waits on it
        if (live) setLooked((s) => new Set([...s, ...wanted]))
      },
    )
    return () => {
      live = false
    }
  }, [active, wantedKey]) // eslint-disable-line react-hooks/exhaustive-deps -- `wantedKey` stands for `wanted`

  const renderKey = useCallback(
    async (k: string, i: number, fresh: boolean) => {
      const spec = latest.current.specs[i]
      if (!spec) return
      const before = latest.current.byKey.get(k)
      const shown = before?.phase === 'done' ? before : undefined
      put(k, (e) => ({ ...e, phase: 'rendering', error: undefined, kind: undefined }))
      const stop = new AbortController()
      const timer = setTimeout(() => stop.abort(), fresh && shown ? FRESH_TIMEOUT : RENDER_TIMEOUT)
      try {
        const refs = await (
          await import('./refs')
        ).referencesOf(spec.type, spec.height, latest.current.poses[i], spec.aid)
        const r = await renderApi.render(
          {
            ...spec,
            summary: refs.summary,
            half: refs.half,
            overhead: refs.overhead,
            side: refs.side,
            target: refs.target,
            fresh,
          },
          stop.signal,
        )
        put(k, () => ({ phase: 'done', url: r.url, half: r.half }))
      } catch (e) {
        const kind = e instanceof RenderFailure ? e.kind : 'error'
        const error = e instanceof Error ? e.message : String(e)
        // a render made again that fails leaves the one shown
        put(k, () => (shown ? { ...shown, error, kind } : { phase: 'failed', error, kind }))
      } finally {
        clearTimeout(timer)
      }
    },
    [put],
  )

  const renderOne = useCallback(
    async (i: number, fresh = false) => {
      const k = latest.current.keys[i]
      if (!k) return
      const e = latest.current.byKey.get(k)
      if (e?.phase === 'rendering' || e?.phase === 'queued' || (e?.phase === 'done' && !fresh)) return
      await renderKey(k, i, fresh)
    },
    [renderKey],
  )

  const renderAll = useCallback(() => {
    const { keys: ks, byKey: m } = latest.current
    const playback = demo.current
    const todo: [string, number][] = []
    ks.forEach((k, i) => {
      if (!k || todo.some(([t]) => t === k)) return
      const phase = m.get(k)?.phase ?? 'none'
      if (phase === 'none' || phase === 'failed') todo.push([k, i])
    })
    for (const [k] of todo) put(k, (e) => ({ ...e, phase: 'queued', error: undefined, kind: undefined }))
    if (playback) {
      // the demo: each cached render shown after a moment's "rendering…"; one not cached stays a mannequin
      void pool(todo, CONCURRENCY, async ([k, i]) => {
        put(k, (e) => ({ ...e, phase: 'rendering' }))
        await playbackPause(playback, PLAYBACK_MS + (i % 3) * 350)
        put(k, () => playback.stash.get(k) ?? { phase: 'none' })
      })
      return
    }
    void pool(todo, CONCURRENCY, ([k, i]) => renderKey(k, i, false))
  }, [put, renderKey])

  const setKey = useCallback(async (key: string) => {
    if (demo.current) {
      // the demo's key: shown as set, never sent
      setStatus((s) => (s ? { ...s, key_set: true, key_from: 'panel' } : s))
      return
    }
    try {
      setStatus(await renderApi.setKey(key))
    } catch {
      /* the panel keeps showing the status it had */
    }
    // failures for want of a key may go now
    setByKey((m) => {
      const next = new Map(m)
      for (const [k, e] of m) if (e.phase === 'failed' && (e.kind === 'no_key' || e.kind === 'bad_key')) next.delete(k)
      return next
    })
  }, [])

  const setDemo = useCallback((on: boolean) => {
    const m = latest.current.byKey
    if (on && !demo.current) {
      const stash = new Map<string, RenderEntry>()
      const next = new Map(m)
      for (const k of latest.current.keys) {
        const e = k ? m.get(k) : undefined
        if (!k || e?.phase !== 'done') continue
        stash.set(k, e)
        next.set(k, { phase: 'none' })
      }
      demo.current = { stash, hurried: false, waits: new Set() }
      latest.current.byKey = next
      setByKey(next)
      setStatus((s) => (s ? { ...s, key_set: false, key_from: null } : s))
    } else if (!on && demo.current) {
      hurryPlayback(demo.current) // what it was still to show, shown now (from its stash, as below)
      const next = new Map(m)
      for (const [k, e] of demo.current.stash) next.set(k, e)
      demo.current = null
      latest.current.byKey = next
      setByKey(next)
      renderApi.status().then(setStatus, () => {})
    }
  }, [])

  const hurryDemo = useCallback(() => {
    if (demo.current) hurryPlayback(demo.current)
  }, [])

  const entries = keys.map((k) => (k ? (byKey.get(k) ?? { phase: 'none' as const }) : null))
  const images = entries.map((e) => (e?.url && e.half ? { url: e.url, half: e.half } : null))
  return {
    status,
    entries,
    images,
    looked: wanted.length === 0 && settled === style,
    busy: entries.some((e) => e?.phase === 'queued' || e?.phase === 'rendering'),
    renderAll,
    renderOne,
    setKey,
    setDemo,
    hurryDemo,
  }
}

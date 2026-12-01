import { useEffect, useState } from 'react'
import { api, type LayerData, type LayersRequest, type Meta, type Polyline } from './api'
import { prefetched } from './prefetch'

/** The server's layers for `request` (plan / grid / body radius / layer params), fetched once `meta` has come,
 *  a moment after the request last changed (a newer request drops the one under way); `busy` while one is
 *  computing. Layers fetched ahead for the request (prefetch.ts, the demo's plan) are taken at once. A failure
 *  goes to `onError`, a success clears it. */
export function useLayerData(
  meta: Meta | null,
  request: LayersRequest | null,
  onError: (message: string | null) => void,
) {
  const [data, setData] = useState<LayerData | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!meta || !request) return
    const ctrl = new AbortController()
    const ahead = prefetched<LayerData>('layers', request)
    const t = setTimeout(
      () => {
        setBusy(true)
        ;(ahead ?? api.layers(request, ctrl.signal))
          .then((d) => {
            if (ctrl.signal.aborted) return
            setData(d)
            onError(null)
          })
          .catch((e) => {
            if (e.name !== 'AbortError' && !ctrl.signal.aborted) onError(e.message)
          })
          .finally(() => {
            if (!ctrl.signal.aborted) setBusy(false)
          })
      },
      ahead ? 0 : 250,
    )
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [request, meta, onError])
  return { data, setData, busy }
}

/** The lines (ADR 0052) of each layer in `linesOn`, `countOf` of them, for `request`: the last fetched for
 *  each, refetched a moment after the request, the layers or a number change (those fetched ahead, prefetch.ts,
 *  taken at once). A failure goes to `onError`. */
export function useLayerLines(
  request: LayersRequest | null,
  linesOn: Record<string, boolean>,
  countOf: (layer: string) => number,
  onError: (message: string) => void,
) {
  const [lines, setLines] = useState<Record<string, Polyline[]>>({})
  useEffect(() => {
    if (!request) return
    const on = Object.keys(linesOn).filter((l) => linesOn[l])
    const ctrl = new AbortController()
    const t = setTimeout(() => {
      for (const layer of on) {
        const req = { ...request, layer, count: countOf(layer), seed: 0 }
        ;(prefetched<Polyline[]>('lines', req) ?? api.lines(req, ctrl.signal))
          .then((ls) => {
            if (!ctrl.signal.aborted) setLines((m) => ({ ...m, [layer]: ls }))
          })
          .catch((e) => {
            if (e.name !== 'AbortError' && !ctrl.signal.aborted) onError(e.message)
          })
      }
    }, 250)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [request, linesOn, countOf, onError])
  return { lines, setLines }
}

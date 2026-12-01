/** Server answers fetched ahead of time (the live demo's plan, ADR 0115), kept by their request so the hooks
 *  that would fetch them (useLayerData, useLayerLines) take them at once instead. Only what `prefetch` was
 *  asked for is kept; a failed fetch is dropped, so the next ask tries again. */

const kept = new Map<string, Promise<unknown>>()

/** A request as a key: the same fields and values give the same key, whatever their order. */
export function requestKey(kind: string, req: unknown): string {
  const norm = (v: unknown): unknown =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v as object)
            .sort()
            .map((k) => [k, norm((v as Record<string, unknown>)[k])]),
        )
      : Array.isArray(v)
        ? v.map(norm)
        : v
  return `${kind}:${JSON.stringify(norm(req))}`
}

/** `get()` for `req`, fetched once and kept (a second ask shares the first). */
export function prefetch<T>(kind: string, req: unknown, get: () => Promise<T>): Promise<T> {
  const key = requestKey(kind, req)
  let p = kept.get(key) as Promise<T> | undefined
  if (!p) {
    p = get()
    kept.set(key, p)
    p.catch(() => kept.delete(key))
  }
  return p
}

/** What `prefetch` fetched (or is fetching) for `req`, if it was asked to. */
export const prefetched = <T>(kind: string, req: unknown) => kept.get(requestKey(kind, req)) as Promise<T> | undefined

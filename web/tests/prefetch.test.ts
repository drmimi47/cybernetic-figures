import { describe, expect, test } from 'vitest'
import { prefetch, prefetched, requestKey } from '../src/prefetch'

describe('requestKey', () => {
  test('the same request in another field order is the same key', () => {
    const a = { plan_id: 'swiss/x', res: 0.0254, body_radius: 0.25, layer_params: { a: { b: 1, c: 2 } } }
    const b = { layer_params: { a: { c: 2, b: 1 } }, body_radius: 0.25, res: 0.0254, plan_id: 'swiss/x' }
    expect(requestKey('layers', a)).toBe(requestKey('layers', b))
  })

  test('another value, kind or list order is another key', () => {
    const a = { plan_id: 'swiss/x', count: 40 }
    expect(requestKey('lines', a)).not.toBe(requestKey('lines', { ...a, count: 41 }))
    expect(requestKey('lines', a)).not.toBe(requestKey('layers', a))
    expect(requestKey('k', { l: [1, 2] })).not.toBe(requestKey('k', { l: [2, 1] }))
  })
})

describe('prefetch', () => {
  test('fetches once and hands the same answer to every ask', async () => {
    let calls = 0
    const get = () => Promise.resolve(++calls)
    const req = { plan_id: 'once' }
    expect(prefetched('t', req)).toBeUndefined()
    const [a, b] = await Promise.all([prefetch('t', req, get), prefetch('t', { plan_id: 'once' }, get)])
    expect([a, b, calls]).toEqual([1, 1, 1])
    expect(await prefetched('t', req)).toBe(1)
  })

  test('a failed fetch is dropped, so the next ask tries again', async () => {
    const req = { plan_id: 'flaky' }
    await expect(prefetch('t', req, () => Promise.reject(new Error('down')))).rejects.toThrow('down')
    await Promise.resolve() // the drop runs on the rejection
    expect(prefetched('t', req)).toBeUndefined()
    expect(await prefetch('t', req, () => Promise.resolve('up'))).toBe('up')
  })
})

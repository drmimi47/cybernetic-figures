import { describe, expect, it } from 'vitest'
import { coverage, relax, traceMask } from '../src/library/trace'

/** The film's cut-out outline (library/trace.ts): a mask's edge traced where its coverage crosses half. */

const points = (d: string) => {
  const n = d.match(/-?\d*\.?\d+/g)!.map(Number)
  const out: [number, number][] = []
  for (let i = 0; i + 1 < n.length; i += 2) out.push([n[i], n[i + 1]])
  return out
}

describe('the outline traced from a mask', () => {
  it('lies on a disc edge, in the units it is asked for', () => {
    const [w, h, r, cx, cy] = [64, 48, 15, 30.5, 22.5]
    const v = new Float32Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < r ? 1 : 0
    const d = traceMask(v, w, h)
    expect(d.match(/M/g)).toHaveLength(1)
    expect(d.trim().endsWith('Z')).toBe(true)
    for (const [x, y] of points(d)) expect(Math.abs(Math.hypot(x - cx, y - cy) - r)).toBeLessThan(0.8)
    // scaled and moved: cell 0.5 px a sample, from (100, 50)
    const e = traceMask(v, w, h, { cell: 0.5, ox: 100, oy: 50 })
    for (const [x, y] of points(e)) expect(Math.abs(Math.hypot(x - (100 + cx * 0.5), y - (50 + cy * 0.5)) - r * 0.5)).toBeLessThan(0.5)
  })

  it('traces each separate part as its own loop, and nothing for an empty mask', () => {
    const [w, h] = [20, 10]
    const v = new Float32Array(w * h)
    for (let y = 2; y < 8; y++) for (const x of [2, 3, 4, 14, 15, 16]) v[y * w + x] = 1
    expect(traceMask(v, w, h).match(/M/g)).toHaveLength(2)
    expect(traceMask(new Float32Array(w * h), w, h)).toBe('')
  })

  it('smooths a loop without moving its middle, and averages coverage from the bottom row up', () => {
    const loop: [number, number][] = [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
    ]
    const s = relax(loop, 2)
    const mid = (p: [number, number][]) => p.reduce((a, q) => [a[0] + q[0] / p.length, a[1] + q[1] / p.length], [0, 0])
    expect(mid(s)[0]).toBeCloseTo(1, 9)
    expect(mid(s)[1]).toBeCloseTo(1, 9)
    // 2 x 2 px, read bottom row first (as WebGL reads them): the top-left px opaque
    const rgba = new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0])
    const c = coverage(rgba, 2, 2, 1)
    expect([c.w, c.h]).toEqual([2, 2])
    expect(Array.from(c.v)).toEqual([1, 0, 0, 0])
    expect(Array.from(coverage(rgba, 2, 2, 2).v)).toEqual([0.25])
  })
})

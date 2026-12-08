import type { Polygon } from '../data'

/** The access plan's drawing helpers (the library reel's access plan, `AccessPlan.tsx`): the floor each body covers,
 *  grown from v1's centre masks, and the plan's shapes. Moved here unchanged from AccessPlan.tsx on 2026-12-04, when
 *  two versions of Every body drew the same floor (the previous one, `AccessPlanPrevious.tsx`, retired 2026-12-07). */

/** The floor each body covers, from v1's centre masks (grey 255 = the wheelchair's centre fits, alpha = the adult's
 *  centre fits): each centre region grown by its body's radius (px). `all` is the adult's floor, `only` the part of
 *  it a wheelchair never covers. */
export function floorMasks(img: HTMLImageElement, rAdult: number, rChair: number) {
  const w = img.naturalWidth
  const h = img.naturalHeight
  const src = document.createElement('canvas')
  src.width = w
  src.height = h
  const c = src.getContext('2d', { willReadFrequently: true })!
  c.drawImage(img, 0, 0)
  const d = c.getImageData(0, 0, w, h).data
  const adult = new Uint8Array(w * h)
  const chair = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) {
    adult[i] = d[i * 4 + 3] > 127 ? 1 : 0
    chair[i] = adult[i] && d[i * 4] > 191 ? 1 : 0
  }
  const adultFloor = grow(adult, w, h, rAdult)
  const chairFloor = grow(chair, w, h, rChair)
  const toCanvas = (on: (i: number) => boolean) => {
    const out = document.createElement('canvas')
    out.width = w
    out.height = h
    const o = out.getContext('2d')!
    const id = o.createImageData(w, h)
    for (let i = 0; i < w * h; i++) {
      id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = 255
      id.data[i * 4 + 3] = on(i) ? 255 : 0
    }
    o.putImageData(id, 0, 0)
    return out
  }
  return { all: toCanvas((i) => adultFloor[i] === 1), only: toCanvas((i) => adultFloor[i] === 1 && chairFloor[i] === 0) }
}

/** Pixels within `r` px of an `on` pixel: an exact Euclidean distance transform (Felzenszwalb and Huttenlocher). */
function grow(on: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const INF = 1e20
  const n = Math.max(w, h)
  const f = new Float64Array(n)
  const out1 = new Float64Array(n)
  const v = new Int32Array(n)
  const z = new Float64Array(n + 1)
  const g = new Float64Array(w * h)
  for (let i = 0; i < w * h; i++) g[i] = on[i] ? 0 : INF
  const pass = (len: number) => {
    let k = 0
    v[0] = 0
    z[0] = -INF
    z[1] = INF
    for (let q = 1; q < len; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
      while (s <= z[k]) {
        k--
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
      }
      k++
      v[k] = q
      z[k] = s
      z[k + 1] = INF
    }
    k = 0
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++
      out1[q] = (q - v[k]) * (q - v[k]) + f[v[k]]
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x]
    pass(h)
    for (let y = 0; y < h; y++) g[y * w + x] = out1[y]
  }
  const res = new Uint8Array(w * h)
  const r2 = r * r
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x]
    pass(w)
    for (let x = 0; x < w; x++) res[y * w + x] = out1[x] <= r2 ? 1 : 0
  }
  return res
}

/** A white mask in a colour (cached per mask and colour). */
export function tinted(mask: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const key = `${color}`
  let byColor = tintCache.get(mask)
  if (!byColor) tintCache.set(mask, (byColor = new Map()))
  const hit = byColor.get(key)
  if (hit) return hit
  const off = document.createElement('canvas')
  off.width = mask.width
  off.height = mask.height
  const o = off.getContext('2d')!
  o.drawImage(mask, 0, 0)
  o.globalCompositeOperation = 'source-in'
  o.fillStyle = color
  o.fillRect(0, 0, off.width, off.height)
  byColor.set(key, off)
  return off
}
const tintCache = new WeakMap<HTMLCanvasElement, Map<string, HTMLCanvasElement>>()

export function shape(ctx: CanvasRenderingContext2D, poly: Polygon, fill: boolean) {
  ctx.beginPath()
  for (const ring of poly) {
    ring.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.closePath()
  }
  if (fill) ctx.fill('nonzero')
  else ctx.stroke()
}

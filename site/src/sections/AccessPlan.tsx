import { useEffect, useRef, useState } from 'react'
import { loadAccess, multi, type Access, type Polygon } from '../data'
import { PALETTE } from '../palette'

type Who = 'adult' | 'wheelchair'

const FLOOR = '#e6e0d4'
const INK = PALETTE.ink

/** One apartment from the Swiss Dwellings set, its floor coloured by who can reach it: a walking adult reaches all
 *  of it; a wheelchair user (the aid's 30" clear width) only part. Measured by v1's fit test (ADR 0035, 0043). */
export default function AccessPlan() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const [who, setWho] = useState<Who>('adult')
  const [data, setData] = useState<Access | null>(null)
  const touched = useRef(false)
  const whoRef = useRef<Who>(who)
  whoRef.current = who

  useEffect(() => {
    loadAccess().then(setData)
  }, [])

  // show the difference by itself the first time it comes into view
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    let timer = 0
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !touched.current) {
          timer = window.setTimeout(() => !touched.current && setWho('wheelchair'), 1100)
          io.disconnect()
        }
      },
      { threshold: 0.6 },
    )
    io.observe(el)
    return () => {
      io.disconnect()
      window.clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    if (!data || !canvas.current) return
    const cv = canvas.current
    const ctx = cv.getContext('2d')!
    const img = new Image()
    let raf = 0
    let k = whoRef.current === 'wheelchair' ? 1 : 0
    let drawnK = -1
    let drawnW = 0
    let floor: { all: HTMLCanvasElement; only: HTMLCanvasElement } | null = null
    img.onload = () => {
      floor = floorMasks(img, data.radius.adult / data.grid.res, data.radius.wheelchair / data.grid.res)
      raf = requestAnimationFrame(draw)
    }
    img.src = '/data/access.png'
    // the floor only a walking adult reaches, in the ink of the section it sits in (Every body: rose, tokens.css)
    const accent = getComputedStyle(cv).getPropertyValue('--hue').trim() || PALETTE.rose
    // turn the plan square to the page: the walls' main direction, folded to a quarter turn
    const theta = mainAngle(data.plan.walls)
    const pts = data.plan.walls.flatMap((w) => w[0])
    const cos = Math.cos(-theta)
    const sin = Math.sin(-theta)
    const rx = pts.map(([x, y]) => x * cos - y * sin)
    const ry = pts.map(([x, y]) => x * sin + y * cos)
    const [minX, maxX, minY, maxY] = [Math.min(...rx), Math.max(...rx), Math.min(...ry), Math.max(...ry)]
    let last = performance.now()
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const real = Math.min(0.5, (now - last) / 1000)
      last = now
      const target = whoRef.current === 'wheelchair' ? 1 : 0
      k += (target - k) * (1 - Math.exp(-real * 6))
      if (Math.abs(k - target) < 0.002) k = target
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = cv.clientWidth
      const h = cv.clientHeight
      if (!w || !h) return
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr)
        cv.height = Math.round(h * dpr)
      }
      if (k === drawnK && w === drawnW) return // nothing moved
      drawnK = k
      drawnW = w
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, cv.width, cv.height)
      const pad = 14
      const s = Math.min((w - 2 * pad) / (maxX - minX), (h - 2 * pad) / (maxY - minY))
      // plan metres -> canvas: centre, scale with y up, turn square
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.translate(w / 2, h / 2)
      ctx.scale(s, -s)
      ctx.translate(-(minX + maxX) / 2, -(minY + maxY) / 2)
      ctx.rotate(-theta)
      const g = data.grid
      if (floor) {
        const place = (m: HTMLCanvasElement, color: string, alpha: number) => {
          if (alpha <= 0.002) return
          ctx.save()
          ctx.translate(g.x0, g.y0 + g.ny * g.res)
          ctx.scale(g.res, -g.res)
          ctx.globalAlpha = alpha
          ctx.imageSmoothingEnabled = true
          ctx.drawImage(tinted(m, color), 0, 0)
          ctx.restore()
        }
        // the floor stays inside the apartment: its walkable floor, then each doorway (clipped apart, so an
        // overlap never cancels out)
        for (const p of [...multi(data.plan.walkable), ...data.plan.doors.map((d) => d.poly)]) {
          ctx.save()
          ctx.beginPath()
          for (const ring of p) {
            ring.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
            ctx.closePath()
          }
          ctx.clip('evenodd')
          place(floor.all, FLOOR, 1)
          place(floor.only, accent, k * 0.9)
          ctx.restore()
        }
      }
      // door swings, windows, walls
      ctx.lineWidth = 1 / s
      ctx.strokeStyle = 'rgba(20,20,22,0.4)'
      for (const d of data.plan.doors) for (const p of multi(d.swing)) shape(ctx, p, false)
      ctx.fillStyle = '#a9bccb'
      for (const win of data.plan.windows) shape(ctx, win.poly, true)
      ctx.fillStyle = INK
      for (const wall of data.plan.walls) shape(ctx, wall, true)
    }
    return () => cancelAnimationFrame(raf)
  }, [data])

  const pct = data ? Math.round((who === 'wheelchair' ? data.reached.wheelchair : 1) * 100) : 100
  const pick = (w: Who) => {
    touched.current = true
    setWho(w)
  }
  return (
    <div className="access" ref={wrap}>
      <div className="access__plan">
        <canvas ref={canvas} aria-label="An apartment plan with the floor each body can reach" role="img" />
      </div>
      <div className="access__side">
        <div className="seg" role="radiogroup" aria-label="Who moves through the apartment">
          {(['adult', 'wheelchair'] as Who[]).map((w) => (
            <button key={w} type="button" role="radio" aria-checked={who === w} className={who === w ? 'is-on' : ''} onClick={() => pick(w)}>
              {w === 'adult' ? 'Walking adult' : 'Wheelchair user'}
            </button>
          ))}
        </div>
        <p className="access__num">
          <span>{pct}</span>%
        </p>
        <p className="access__cap">
          of the floor a walking adult reaches{who === 'wheelchair' ? ' is within reach in a wheelchair.' : '.'}
        </p>
        <p className={`access__key${who === 'wheelchair' ? ' is-on' : ''}`}>
          <i /> Out of reach in a wheelchair
        </p>
        <p className="access__note label">Apartment from Swiss Dwellings (Archilyse, CC BY 4.0)</p>
      </div>
    </div>
  )
}

/** The walls' main direction (rad), from their edges weighted by length, folded to a quarter turn. */
function mainAngle(walls: Polygon[]): number {
  let sx = 0
  let sy = 0
  for (const wall of walls)
    for (const ring of wall)
      for (let i = 1; i < ring.length; i++) {
        const dx = ring[i][0] - ring[i - 1][0]
        const dy = ring[i][1] - ring[i - 1][1]
        const len = Math.hypot(dx, dy)
        const a = Math.atan2(dy, dx) * 4
        sx += Math.cos(a) * len
        sy += Math.sin(a) * len
      }
  return Math.atan2(sy, sx) / 4
}

/** The floor each body covers, from v1's centre masks (grey 255 = the wheelchair's centre fits, alpha = the adult's
 *  centre fits): each centre region grown by its body's radius (px). `all` is the adult's floor, `only` the part of
 *  it a wheelchair never covers. */
function floorMasks(img: HTMLImageElement, rAdult: number, rChair: number) {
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
function tinted(mask: HTMLCanvasElement, color: string): HTMLCanvasElement {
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

function shape(ctx: CanvasRenderingContext2D, poly: Polygon, fill: boolean) {
  ctx.beginPath()
  for (const ring of poly) {
    ring.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.closePath()
  }
  if (fill) ctx.fill('nonzero')
  else ctx.stroke()
}

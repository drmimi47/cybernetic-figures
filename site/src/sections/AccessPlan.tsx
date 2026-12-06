import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../components/useReducedMotion'
import { loadAccess, mainAngle, multi, type Access } from '../data'
import { PALETTE } from '../palette'
import { loopWhileVisible } from '../three/studio'
import { floorMasks, shape, tinted } from './accessFloor'
import { withCommand } from '../zoom'
import './everybody.css'

type Who = 'adult' | 'wheelchair'
const WHO: Who[] = ['adult', 'wheelchair']

const FLOOR = '#e6e0d4'
const INK = PALETTE.ink

/** One apartment from the Swiss Dwellings set, its floor coloured by who can reach it: a walking adult reaches all
 *  of it; a wheelchair user (the aid's 30" clear width) only part. Measured by v1's fit test (ADR 0035, 0043).
 *
 *  The two buttons are a radio group the arrow keys move along; the share counts from one body's to the other's as
 *  the floor out of reach fades in or out, so the number and the plan change together; the caption keeps its two
 *  lines, so nothing under it moves. It shows the difference by itself the first time it comes into view, unless the
 *  reader has picked first. Asking for less motion, the plan and the number change at once. (Until 2026-12-04:
 *  `AccessPlanPrevious.tsx`.) */
export default function AccessPlan() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const num = useRef<HTMLSpanElement>(null)
  const radios = useRef<(HTMLButtonElement | null)[]>([])
  const [who, setWho] = useState<Who>('adult')
  const [data, setData] = useState<Access | null>(null)
  const reduced = useReducedMotion()
  const touched = useRef(false)
  const live = useRef({ who, reduced })
  live.current = { who, reduced }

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
    const share = (k: number) => Math.round((data.reached.adult + (data.reached.wheelchair - data.reached.adult) * k) * 100)
    let k = live.current.who === 'wheelchair' ? 1 : 0
    let drawnK = -1
    let drawnW = 0
    let shownPct = -1
    let floor: { all: HTMLCanvasElement; only: HTMLCanvasElement } | null = null
    // the number is written here alone, frame by frame, so React never puts the end value up ahead of the floor
    const write = () => {
      const pct = share(k)
      if (pct !== shownPct && num.current) num.current.textContent = String(pct)
      shownPct = pct
    }
    write()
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
    let last = -1
    const draw = (now: number) => {
      const real = last < 0 ? 0 : Math.min(0.5, now - last)
      last = now
      const target = live.current.who === 'wheelchair' ? 1 : 0
      k = live.current.reduced ? target : k + (target - k) * (1 - Math.exp(-real * 6))
      if (Math.abs(k - target) < 0.002) k = target
      write()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = cv.clientWidth
      const h = cv.clientHeight
      if (!w || !h || !floor) return
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr)
        cv.height = Math.round(h * dpr)
        drawnW = 0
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
      // the floor stays inside the apartment: its walkable floor, then each doorway (clipped apart, so an overlap never
      // cancels out)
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
      // door swings, windows, walls
      ctx.lineWidth = 1 / s
      ctx.strokeStyle = 'rgba(20,20,22,0.4)'
      for (const d of data.plan.doors) for (const p of multi(d.swing)) shape(ctx, p, false)
      ctx.fillStyle = '#a9bccb'
      for (const win of data.plan.windows) shape(ctx, win.poly, true)
      ctx.fillStyle = INK
      for (const wall of data.plan.walls) shape(ctx, wall, true)
    }
    // drawn only while on screen (the old loop ran on every frame of the page)
    let stop: (() => void) | null = null
    let alive = true
    img.onload = () => {
      if (!alive) return
      floor = floorMasks(img, data.radius.adult / data.grid.res, data.radius.wheelchair / data.grid.res)
      stop = loopWhileVisible(cv, (_dt, now) => draw(now))
    }
    img.src = '/data/access.png'
    return () => {
      alive = false
      stop?.()
    }
  }, [data])

  const pick = (w: Who, focus = false) => {
    touched.current = true
    setWho(w)
    if (focus) radios.current[WHO.indexOf(w)]?.focus()
  }
  // a radio group's keys: the arrows move to the other body (round the ends), Home and End to the first and last
  const onKey = (e: React.KeyboardEvent) => {
    if (withCommand(e)) return // Ctrl/Cmd chords (the page zoom among them) are the browser's
    const at = WHO.indexOf(who)
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    const to = d ? (at + d + WHO.length) % WHO.length : e.key === 'Home' ? 0 : e.key === 'End' ? WHO.length - 1 : -1
    if (to < 0) return
    e.preventDefault()
    pick(WHO[to], true)
  }

  const pct = data ? Math.round((who === 'wheelchair' ? data.reached.wheelchair : data.reached.adult) * 100) : 100
  const cap = `of the floor a walking adult reaches${who === 'wheelchair' ? ' is within reach in a wheelchair.' : '.'}`
  return (
    <div className="access access--next" ref={wrap}>
      <div className="access__plan">
        <canvas ref={canvas} aria-label="An apartment plan with the floor each body can reach" role="img" />
      </div>
      <div className="access__side">
        <div className="seg" role="radiogroup" aria-label="Who moves through the apartment" onKeyDown={onKey}>
          {WHO.map((w, i) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={who === w}
              tabIndex={who === w ? 0 : -1}
              className={who === w ? 'is-on' : ''}
              ref={(b) => {
                radios.current[i] = b
              }}
              onClick={() => pick(w)}
            >
              {w === 'adult' ? 'Walking adult' : 'Wheelchair user'}
            </button>
          ))}
        </div>
        <p className="access__num" aria-hidden="true">
          <span ref={num} />%
        </p>
        <p className="access__cap" aria-hidden="true">
          {cap}
        </p>
        {/* read out once it has changed: the end value, not the count */}
        <p className="visually-hidden" aria-live="polite">
          {pct}% {cap}
        </p>
        <p className={`access__key${who === 'wheelchair' ? ' is-on' : ''}`}>
          <i /> Out of reach in a wheelchair
        </p>
        <p className="access__note label">Apartment from Swiss Dwellings (Archilyse, CC BY 4.0)</p>
      </div>
    </div>
  )
}

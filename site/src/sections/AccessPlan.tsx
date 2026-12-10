import { useEffect, useRef, useState } from 'react'
import { loadAccess, mainAngle, multi, type Access } from '../data'
import { REEL_COPY } from '../library/copy'
import { accessK, accessShare } from '../library/access'
import type { ReelHandle } from '../library/reel'
import { PALETTE } from '../palette'
import { floorMasks, shape, tinted } from './accessFloor'
import './everybody.css'

const FLOOR = '#e6e0d4'
const INK = PALETTE.ink

/** (Out of the film since 2026-12-09, the author's re-cut: kept, unused, with its clock in library/access.ts.)
 *  The reel's access plan (library/reel.ts, sections/Library.tsx): one apartment from the Swiss Dwellings set, its
 *  floor coloured by who can reach it. A walking adult reaches all of it; then the floor a wheelchair user (the aid's
 *  30" clear width) never reaches fades in, and the share counts down with it to the wheelchair's, 46%. Measured by
 *  v1's fit test (ADR 0035, 0043). How far it has gone is the reel's time's (`accessK`), so it can be scrubbed.
 *
 *  Until 2026-12-07 this was Every body's access plan, a section of its own, with two buttons to pick the body. */
export default function AccessPlan({ reel }: { reel: ReelHandle }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const num = useRef<HTMLSpanElement>(null)
  const cap = useRef<HTMLParagraphElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const [data, setData] = useState<Access | null>(null)

  useEffect(() => {
    let alive = true
    loadAccess().then((d) => alive && setData(d))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (!data || !canvas.current) return
    const cv = canvas.current
    const box = root.current!
    const ctx = cv.getContext('2d')!
    const img = new Image()
    let drawnK = -1
    let drawnW = 0
    let shownPct = -1
    let wheel: boolean | null = null
    let floor: { all: HTMLCanvasElement; only: HTMLCanvasElement } | null = null
    // the floor only a walking adult reaches, in the bodies' ink (rose, tokens.css; the page's grey layer greys it)
    const accent = getComputedStyle(cv).getPropertyValue('--hue').trim() || PALETTE.rose
    // turn the plan square to the page: the walls' main direction, folded to a quarter turn
    const theta = mainAngle(data.plan.walls)
    const pts = data.plan.walls.flatMap((w) => w[0])
    const cos = Math.cos(-theta)
    const sin = Math.sin(-theta)
    const rx = pts.map(([x, y]) => x * cos - y * sin)
    const ry = pts.map(([x, y]) => x * sin + y * cos)
    const [minX, maxX, minY, maxY] = [Math.min(...rx), Math.max(...rx), Math.min(...ry), Math.max(...ry)]

    const draw = (local: number) => {
      const k = accessK(local)
      // the share and the words under it, as far as the floor has gone (written here alone, frame by frame)
      const pct = accessShare(k, data.reached.adult, data.reached.wheelchair)
      if (pct !== shownPct && num.current) num.current.textContent = String(pct)
      shownPct = pct
      const w2 = k > 0.5
      if (w2 !== wheel) {
        wheel = w2
        box.classList.toggle('is-wheelchair', w2)
        if (cap.current) cap.current.textContent = w2 ? REEL_COPY.share.wheelchair : REEL_COPY.share.adult
      }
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
      const pad = 6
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
    let off: (() => void) | null = null
    let alive = true
    img.onload = () => {
      if (!alive) return
      floor = floorMasks(img, data.radius.adult / data.grid.res, data.radius.wheelchair / data.grid.res)
      off = reel.on('access', draw)
    }
    img.src = '/data/access.png'
    return () => {
      alive = false
      off?.()
    }
  }, [data, reel])

  return (
    <div className="plan" ref={root}>
      <div className="plan__words">
        {/* the line over it is the film's (sections/Library.tsx), in the frame's one place for words */}
        <div className="plan__room" />
        <div className="plan__share">
          <p className="plan__who label">
            <span className="plan__who-a">{REEL_COPY.who.adult}</span>
            <span className="plan__who-b">{REEL_COPY.who.wheelchair}</span>
          </p>
          <p className="plan__num">
            <span ref={num}>100</span>%
          </p>
          <p className="plan__cap" ref={cap}>
            {REEL_COPY.share.adult}
          </p>
          <p className="plan__key">
            <i /> {REEL_COPY.key}
          </p>
        </div>
      </div>
      <div className="plan__plan">
        <canvas ref={canvas} aria-hidden="true" />
      </div>
    </div>
  )
}

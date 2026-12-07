import { useEffect, useRef, useState } from 'react'
import Reveal from '../components/Reveal'
import { anchorOf } from '../pages/order'
import { useNear } from '../components/useNear'
import { useReducedMotion } from '../components/useReducedMotion'
import { loadClinic } from '../data'
import { loopWhileVisible, mountCanvas } from '../three/studio'
import { leadRemark, loadWalk, type WalkData } from '../walk/data'
import { WalkScene } from '../walk/scene'
import { watchSize } from '../zoom'
import { WALK_COPY } from './walkCopy'
import './walk.css'

/** The walk-through: a feature the plugins share, not a plugin of its own. In the Perceive window's drawing of
 *  Central Waiting, the older person is sent to a stop as a Rhino user moves an object: Rhino's Gumball comes up at its
 *  feet (walk/gumball.ts), a drawn cursor takes its x arrow, then its y arrow (each lights as Rhino lights it), the
 *  gumball and a faint figure going with each drag to the front desk's wall, then turns its Z arc to the way the figure
 *  is to face there, and lets go. Its steps are laid on the floor along the route v1 walks it there (/api/walk, ADR
 *  0151, 0152); it walks them, each foot landing on its print (walk/motion.ts), and turns as the faint figure faced.
 *  The view from its eyes then opens over the drawing, nearly the window's size, with one of v1's remarks
 *  (/api/reports), and the cursor looks round in it, left, right, up and down. It leaves a faint figure of itself as it
 *  is sent on, quicker (by the floor's planar square), to two more stops, each with a tag stating its number. The
 *  drawing holds, then a curtain closes over the jump back to the start (walk/motion.ts has the timeline). The
 *  designer chooses every stop; nothing says why the figure goes (ADR 0015). Asked for less motion, it shows the end
 *  held: three ghosts, every print, three tags. Built as the section comes near, drawn only while on screen. */

/** m over the floor at which a stop's tag stands (above the head) */
const TAG_H = 1.78
/** px: the least a tag keeps from the window's sides */
const EDGE = 8
/** the look round's hints, in the overlay's order */
const HINTS = [
  { k: 'left', glyph: '\u2190' },
  { k: 'right', glyph: '\u2192' },
  { k: 'up', glyph: '\u2191' },
  { k: 'down', glyph: '\u2193' },
] as const

export default function WalkThrough() {
  const root = useRef<HTMLElement>(null)
  const win = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const cursor = useRef<SVGGElement>(null)
  const eye = useRef<HTMLDivElement>(null)
  const caption = useRef<HTMLParagraphElement>(null)
  const hints = useRef<(HTMLSpanElement | null)[]>([])
  const curtain = useRef<HTMLDivElement>(null)
  const tags = useRef<(HTMLDivElement | null)[]>([])
  const [data, setData] = useState<WalkData | null>(null)
  const [ready, setReady] = useState(false)
  const reduced = useReducedMotion()
  const live = useRef({ reduced })
  live.current = { reduced }
  const near = useNear(root)

  useEffect(() => {
    if (!near) return
    let alive = true
    let scene: WalkScene | null = null
    let mount: ReturnType<typeof mountCanvas> | null = null
    let stop: (() => void) | null = null
    let unfit: (() => void) | null = null
    const build = async () => {
      const [clinic, d] = await Promise.all([loadClinic(), loadWalk()])
      if (!alive || !host.current) return
      setData(d)
      mount = mountCanvas(host.current, 'walk__canvas')
      const built = await WalkScene.create(mount.canvas, clinic, d)
      if (!alive || !host.current || !win.current) {
        built.dispose()
        mount.release(built.renderer)
        return
      }
      scene = built
      const box = host.current
      const el = win.current
      // the picture's size, and the view from the eyes' frame laid where its box is when open
      let fresh = true
      // px: each tag's width, measured once a size
      const widths = d.stops.map(() => 0)
      const fit = () => {
        scene!.resize(box.clientWidth, box.clientHeight)
        const e = eye.current
        if (e) {
          const rest = scene!.eyeRest
          e.style.left = `${rest.x}px`
          e.style.top = `${rest.y}px`
          e.style.width = `${rest.w}px`
          e.style.height = `${rest.h}px`
          scene!.setEyeRadius(parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0)
        }
        fresh = true
        widths.fill(0)
      }
      unfit = watchSize(box, fit)
      const at = { x: 0, y: 0 }
      let t = 0
      let first = true
      stop = loopWhileVisible(el, (dt) => {
        const r = el.getBoundingClientRect()
        if (r.bottom <= 0 || r.top >= window.innerHeight) return
        const still = live.current.reduced
        // still, it is drawn once (and again when its size changes)
        if (still && !fresh) return
        fresh = false
        if (!still) t += dt
        // in development only, a moment can be held for a look (window.__walkAt = s into the loop)
        const held = import.meta.env.DEV ? (window as { __walkAt?: number }).__walkAt : undefined
        const o = scene!.frame(held ?? t, still)
        const c = cursor.current
        if (c) {
          scene!.cursorAt(o, at)
          c.setAttribute('transform', `translate(${at.x.toFixed(1)} ${at.y.toFixed(1)}) scale(${(1 - 0.12 * o.cursor.down).toFixed(3)})`)
          c.style.opacity = o.cursor.a.toFixed(3)
        }
        const open = o.eye.open
        d.stops.forEach((s, k) => {
          const tag = tags.current[k]
          if (!tag) return
          scene!.project(s.x, s.y, TAG_H, at)
          // kept inside the window, a narrow one above all
          widths[k] ||= tag.offsetWidth
          const half = widths[k] / 2 + EDGE
          const x = Math.min(Math.max(at.x, half), Math.max(half, box.clientWidth - half))
          tag.style.transform = `translate3d(${x.toFixed(1)}px, ${at.y.toFixed(1)}px, 0) translate(-50%, -100%)`
          // under the view from the eyes while it is open
          tag.style.opacity = (o.tags[k] * (1 - open)).toFixed(3)
        })
        const e = eye.current
        if (e) {
          // the frame over the view, grown with it from the figure
          const b = scene!.eyeBox
          const rest = scene!.eyeRest
          const k = rest.w > 0 ? b.w / rest.w : 0
          e.style.opacity = open > 0.001 ? Math.min(1, open * 2.5).toFixed(3) : '0'
          e.style.transform = `translate3d(${(b.x - rest.x).toFixed(1)}px, ${(b.y - rest.y).toFixed(1)}px, 0) scale(${k.toFixed(4)})`
          if (caption.current) caption.current.style.opacity = o.eye.caption.toFixed(3)
          hints.current.forEach((h, i) => {
            if (h) h.style.opacity = (o.eye.look * (0.28 + 0.72 * o.eye.hint[i])).toFixed(3)
          })
        }
        if (curtain.current) curtain.current.style.opacity = o.curtain.toFixed(3)
        if (first) {
          first = false
          setReady(true)
        }
      })
    }
    void build()
    return () => {
      alive = false
      stop?.()
      unfit?.()
      if (scene && mount) {
        scene.dispose()
        mount.release(scene.renderer)
      }
    }
  }, [near])

  const first = data?.stops[0]
  return (
    <section className="section walk" {...anchorOf('walk')} aria-labelledby="walk-title" ref={root}>
      <div className="wrap">
        <Reveal className="section__head">
          <h2 className="h1" id="walk-title">
            {WALK_COPY.title}
            <span className="soft"> {WALK_COPY.soft}</span>
          </h2>
          <p className="lead section__lead">{WALK_COPY.lead}</p>
          <ul className="walk__uses" aria-label="Drawn from">
            {WALK_COPY.uses.map((u) => (
              <li key={u.plugin}>
                <b>{u.plugin}</b> {u.what}
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal className="walk__panel">
          <div className={`walk__win${ready ? ' is-on' : ''}`} ref={win} role="img" aria-label={WALK_COPY.label}>
            <div className="walk__host" ref={host} />
            <svg className="walk__marks" aria-hidden="true">
              {/* the drawn cursor: a plain arrow, its tip at its origin */}
              <g className="walk__cursor" ref={cursor} style={{ opacity: 0 }}>
                <path d="M 0 0 L 0 17 L 4.4 13 L 7.4 19.6 L 10.2 18.4 L 7.3 11.9 L 13 11.6 Z" />
              </g>
            </svg>
            {data?.stops.map((s, k) => (
              <div
                key={s.id}
                className="walk__tag"
                style={{ opacity: 0 }}
                ref={(el) => {
                  tags.current[k] = el
                }}
              >
                {s.tag}
              </div>
            ))}
            {/* the view from the eyes is drawn into the canvas under this frame (walk/scene.ts); its words and the look
                round's hints lie over it */}
            <div className="walk__eye" ref={eye} style={{ opacity: 0 }}>
              {HINTS.map((h, i) => (
                <span
                  key={h.k}
                  className={`walk__hint walk__hint--${h.k}`}
                  style={{ opacity: 0 }}
                  ref={(el) => {
                    hints.current[i] = el
                  }}
                >
                  {h.glyph}
                </span>
              ))}
              {first && (
                <p className="walk__eye-caption" ref={caption} style={{ opacity: 0 }}>
                  <span className="walk__eye-k">
                    {WALK_COPY.eye} · eyes {first.eye_height.toFixed(2)} m
                  </span>
                  {leadRemark(first)}
                </p>
              )}
            </div>
            <div className="walk__curtain" ref={curtain} />
          </div>
          {data && (
            <ul className="visually-hidden">
              {data.stops.map((s) => (
                <li key={s.id}>{s.tag}</li>
              ))}
            </ul>
          )}
          <ol className="walk__lines">
            {WALK_COPY.lines.map((l, i) => (
              <li key={l}>
                <span className="walk__line-n">{String(i + 1).padStart(2, '0')}</span>
                {l}
              </li>
            ))}
          </ol>
        </Reveal>
      </div>
    </section>
  )
}

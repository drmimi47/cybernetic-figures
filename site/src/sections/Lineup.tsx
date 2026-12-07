import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { useNear } from '../components/useNear'
import { useReducedMotion } from '../components/useReducedMotion'
import { BODIES } from '../three/body'
import { breath, prebuild, queued, warm } from '../three/build'
import { bodiesReady, Crowd } from '../three/crowd'
import { COLOR } from '../three/materials'
import { loopWhileVisible, mountCanvas, shadowFloor, STUDIO_DPR, studioLight } from '../three/studio'
import {
  advance,
  columnAt,
  EYE_KEY,
  eyeOf,
  eyeText,
  hold,
  isScrub,
  keyTo,
  ORDER,
  pick,
  progress,
  spokenOf,
  startLineup,
  wake,
  type LineupCycle,
} from './lineupCycle'
import { pixelRatio, syncPixelRatio, watchSize, withCommand } from '../zoom'
import './everybody.css'

const SPACING = 1.15

/** The five bodies at their real sizes, side by side; the one looking has its visor lit, its eye height drawn
 *  across the others, then its body glazed over the skeleton it is posed by, the visor gone and its head one keypoint
 *  on the line. Orthographic, so heights compare truly. Each figure is its own crowd, so each can show its skeleton
 *  alone.
 *
 *  The row is one control: each column, the figure and its caption under it, picks its body. Pointing at a column
 *  shows its body while the pointer stays; a click or tap keeps it; a drag along the row (a finger too: the page
 *  still scrolls up and down under it) shows each body it crosses. The captions are a radio group: Tab comes to the
 *  one shown, the arrow keys move along the row, Home and End go to its ends. Left alone, it moves on by itself from
 *  the adult, a line filling over the caption shown (lineupCycle.ts); a pick keeps its body, the line full, until the
 *  lineup has left the screen and come back. Asking for less motion, it holds the adult and every change is at once.
 *  (Until 2026-12-04: `LineupPrevious.tsx`.) */
export default function Lineup() {
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const picks = useRef<(HTMLButtonElement | null)[]>([])
  const reduced = useReducedMotion()
  // the cycle runs in a ref, frame by frame; React hears of it when the one shown, or whether it moves on, changes
  const cyc = useRef<LineupCycle>(startLineup(reduced))
  const [shown, setShown] = useState({ at: cyc.current.at, auto: cyc.current.auto })
  /** the column under a mouse pointer: shown while it stays there */
  const [hover, setHover] = useState<number | null>(null)
  /** the figures are drawn: until then the stage stays plain, no column lit over nobody */
  const [ready, setReady] = useState(false)
  const look = hover ?? shown.at
  const live = useRef({ look, reduced })
  live.current = { look, reduced }
  /** the pointer is over the lineup, or the keyboard's focus in it: it waits where it is (a caption a click left
   *  focused does not hold it, or it would never move on again once back on the screen) */
  const resting = useRef({ pointer: false, focus: false })
  /** a press on the row: a tap picks where it lifts (a click), a drag picks as it goes */
  const press = useRef<{ id: number; x: number; y: number; scrub: boolean } | null>(null)

  const set = (c: LineupCycle) => {
    const prev = cyc.current
    cyc.current = c
    if (prev.at !== c.at || prev.auto !== c.auto) setShown({ at: c.at, auto: c.auto })
  }
  const choose = (i: number) => set(pick(cyc.current, i))

  // asking for less motion: it stops on the one shown; asked no longer, it moves on again
  useEffect(() => {
    set(reduced ? hold(cyc.current) : wake(cyc.current, false))
  }, [reduced])

  // off the screen and back: it moves on by itself again, from the one shown
  useEffect(() => {
    const el = root.current
    if (!el) return
    let away = false
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) away = true
      else if (away) {
        away = false
        set(wake(cyc.current, live.current.reduced))
      }
    })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const near = useNear(root)
  useEffect(() => {
    if (!near) return
    let alive = true
    let done: (() => void) | null = null
    const mount = mountCanvas(host.current!, 'bodies__canvas')
    const el = mount.canvas
    // built a step at a time, once the page's builds before it are done (three/build.ts)
    void queued(async () => {
      const { renderer, env } = await prebuild(el, { alpha: true, powerPreference: 'default' })
      // the bodies, built in a worker (crowd.ts bodiesReady)
      await bodiesReady([1])
      await breath()
      renderer.setPixelRatio(pixelRatio(STUDIO_DPR))
      renderer.outputColorSpace = THREE.SRGBColorSpace
      renderer.toneMapping = THREE.NeutralToneMapping
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFShadowMap
      const scene = new THREE.Scene()
      const half = (ORDER.length * SPACING) / 2
      const camera = new THREE.OrthographicCamera(-half, half, 1, -1, 0.1, 50)
      camera.position.set(0, 1.35, 12)
      camera.lookAt(0, 0.95, 0)
      const light = studioLight(scene, renderer, 4, env)
      light.key.position.set(-4, 7, 6)
      scene.add(shadowFloor(30, 0.16))
      const crowds = ORDER.map(() => new Crowd(1))
      for (const c of crowds) scene.add(c.group)
      const xray = ORDER.map(() => 0)
      const figs = ORDER.map((t, i) => {
        const f = crowds[i].add(t)
        f.pos.set((i - (ORDER.length - 1) / 2) * SPACING, 0, 0)
        f.heading = -0.35
        return f
      })
      // the eye line: dashes across the lineup at the looking figure's eye height, in the figures' own plane (the camera
      // looks a little down, so a line set in front would draw low) and over them
      const lineGeom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-half, 0, 0),
        new THREE.Vector3(half, 0, 0),
      ])
      const line = new THREE.Line(
        lineGeom,
        new THREE.LineDashedMaterial({
          color: COLOR.accent,
          dashSize: 0.06,
          gapSize: 0.05,
          transparent: true,
          opacity: 0.9,
          depthTest: false,
        }),
      )
      line.renderOrder = 10
      line.computeLineDistances()
      scene.add(line)
      let eyeY = eyeOf(ORDER[live.current.look])

      const resize = () => {
        const w = el.clientWidth
        const h = el.clientHeight
        if (!w || !h) return
        syncPixelRatio(renderer, STUDIO_DPR)
        renderer.setSize(w, h, false)
        const viewH = (half * 2 * h) / w
        camera.top = viewH * 0.62
        camera.bottom = -viewH * 0.38
        camera.updateProjectionMatrix()
      }
      const unfit = watchSize(el, resize)
      // its shaders, shadows and shapes ready before the first frame, drawn as it will be
      await warm(renderer, scene, camera)
      let t = 0
      let last = -1
      let lineAt = -1
      let drawn = false
      const box = root.current!
      const stop = loopWhileVisible(el, (dt, now) => {
        // fades and the turns follow the wall clock (not the capped frame step), so they keep time on a slow device too;
        // the first frame after the loop has slept off the screen takes the loop's own step, not the time it slept
        const gap = now - last
        const real = last < 0 || gap > 1 ? dt : gap
        last = now
        const { reduced: still } = live.current
        // it moves on only while it is well in view, and waits while the pointer or the focus is on it
        const r = box.getBoundingClientRect()
        const inView = r.top < window.innerHeight * 0.85 && r.bottom > window.innerHeight * 0.15
        const rest = resting.current.pointer || resting.current.focus
        if (inView && !rest && !still) set(advance(cyc.current, real, ORDER.length))
        // the line over the caption shown: filling through its turn, full once kept
        const c = cyc.current
        if (lineAt !== c.at) {
          if (lineAt >= 0) picks.current[lineAt]?.style.setProperty('--p', '0')
          lineAt = c.at
        }
        picks.current[c.at]?.style.setProperty('--p', progress(c).toFixed(3))

        if (!still) t += dt
        const look = live.current.look
        const ease = (rate: number) => (still ? 1 : 1 - Math.exp(-real * rate))
        figs.forEach((f, i) => {
          const g = i === look ? 1 : 0
          let glow = f.glow + (g - f.glow) * ease(8)
          if (Math.abs(glow - g) < 0.004) glow = g
          const heading = -0.35 + (still ? 0 : Math.sin(t * 0.5 + i * 0.9) * 0.18) + (i === look ? 0.3 : 0)
          f.glow = glow
          f.heading += (heading - f.heading) * ease(4)
          f.dirty = true
          // the skeleton comes through a little after the visor lights, and goes with it
          let x = xray[i] + (g - xray[i]) * ease(5)
          if (Math.abs(x - g) < 0.004) x = g
          xray[i] = x
          crowds[i].setXray(x)
        })
        eyeY += (eyeOf(ORDER[look]) - eyeY) * ease(6)
        line.position.y = eyeY
        for (const cr of crowds) {
          cr.tick(dt)
          cr.sync()
        }
        renderer.render(scene, camera)
        if (!drawn) {
          drawn = true
          setReady(true)
        }
      })
      done = () => {
        stop()
        unfit()
        light.dispose()
        for (const cr of crowds) cr.dispose()
        mount.release(renderer)
      }
      if (!alive) done()
    }, el)
    return () => {
      alive = false
      // a build still under way frees itself when it ends
      done?.()
    }
  }, [near])

  /** the column under a pointer event */
  const colOf = (e: React.PointerEvent | React.MouseEvent) => {
    const r = root.current!.getBoundingClientRect()
    return columnAt(e.clientX - r.left, r.width, ORDER.length)
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, scrub: false }
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const i = colOf(e)
    const p = press.current
    if (p && p.id === e.pointerId) {
      if (!p.scrub && isScrub(e.clientX - p.x, e.clientY - p.y)) {
        p.scrub = true
        root.current?.setPointerCapture(e.pointerId)
      }
      if (p.scrub && (cyc.current.auto || cyc.current.at !== i)) choose(i)
    }
    if (e.pointerType === 'mouse') setHover(i)
  }
  const onPointerEnd = (e: React.PointerEvent) => {
    if (press.current?.id === e.pointerId) press.current = null
  }
  // a click or tap on the figures picks the column it lands in; a caption's own click (a key too) picks its body
  const onClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.bodies__pick')) return
    choose(colOf(e))
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (withCommand(e)) return // Ctrl/Cmd chords (the page zoom among them) are the browser's
    const from = Number((e.target as HTMLElement).dataset.i ?? cyc.current.at)
    const to = keyTo(e.key, from, ORDER.length)
    if (to < 0) return
    e.preventDefault()
    choose(to)
    picks.current[to]?.focus()
  }

  return (
    <div
      className={`bodies${shown.auto ? ' is-auto' : ''}${ready ? ' is-ready' : ''}`}
      ref={root}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') resting.current.pointer = true
      }}
      onPointerLeave={() => {
        resting.current.pointer = false
        setHover(null)
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClick={onClick}
      onFocus={(e) => {
        resting.current.focus = e.target.matches(':focus-visible')
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) resting.current.focus = false
      }}
    >
      <div className="bodies__stage">
        {/* the column shown, lit from the caption up behind its figure */}
        <div className="bodies__bands" aria-hidden="true">
          {ORDER.map((t, i) => (
            <span key={t} className={`bodies__band${i === look ? ' is-on' : ''}`} />
          ))}
        </div>
        <div className="bodies__host" ref={host} />
      </div>
      <div className="bodies__row" role="radiogroup" aria-label="Bodies at their real sizes" onKeyDown={onKey}>
        {ORDER.map((t, i) => {
          const b = BODIES[t]
          const on = i === shown.at
          return (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={spokenOf(t)}
              tabIndex={on ? 0 : -1}
              data-i={i}
              className={`bodies__pick${on ? ' is-on' : ''}${i === look ? ' is-look' : ''}`}
              ref={(el) => {
                picks.current[i] = el
              }}
              onClick={() => choose(i)}
            >
              <span className="bodies__bar" aria-hidden="true" />
              <span className="bodies__name">{b.label}</span>
              <span className="bodies__data bodies__eye">
                <span className="bodies__eye-k">{EYE_KEY}</span>{' '}
                <span className="bodies__eye-v">{eyeText(t)}</span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

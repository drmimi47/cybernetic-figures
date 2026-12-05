import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import Reveal from '../components/Reveal'
import { useNear } from '../components/useNear'
import { useReducedMotion } from '../components/useReducedMotion'
import { PRESS, classifyPress } from '../ragdoll/press'
import { PosableScene } from '../ragdoll/scene'
import { loopWhileVisible, mountCanvas } from '../three/studio'
import { POSABLE_COPY } from './posableCopy'
import './posable.css'

/** Chapter 13: one figure in a framed window on the left, waving at the reader, its head following the pointer; clicked,
 *  it reacts (on the face, a flinch; elsewhere a stumble or a wave back, in turn); left alone a while, it goes sad and
 *  kicks a little stone out of the window until the reader comes back (the pointer over it, a click, a drag), when it
 *  perks up (src/ragdoll/idle.ts); taken hold of, it can be flung as a ragdoll that keeps its tone and its joint limits
 *  (src/ragdoll/); once it lies still on the floor, or has been held up in the air too long, it fades away and a fresh
 *  figure fades in, waving (src/ragdoll/fade.ts); and the claim on the right. Built once the section comes near; drawn
 *  only while the window is on screen. Asking for less motion, it stands still mid-wave, its head still, and moves only
 *  when the reader moves it (a reaction then shorter, the fades all but a swap). */

/** the finger's reach past the body's parts, against a mouse's */
const SLACK = { touch: 1.5, mouse: 1.15 }
/** the share of the window on screen for the figure to count as seen (its timer, left alone, counts only then) */
const SEEN = 0.35

/** A colour token (styles/tokens.css) as three.js's: drawn into one pixel, so any colour CSS knows is read. */
function tokenColor(el: HTMLElement, name: string, fallback: string): THREE.Color {
  try {
    const probe = document.createElement('span')
    probe.style.color = `var(${name}, ${fallback})`
    el.appendChild(probe)
    const css = getComputedStyle(probe).color
    probe.remove()
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    if (!ctx) return new THREE.Color(fallback)
    ctx.fillStyle = fallback
    ctx.fillStyle = css
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace)
  } catch {
    return new THREE.Color(fallback)
  }
}

/** The pointer on the canvas: a press on the figure is a click or a drag (ragdoll/press.ts): a click plays a reaction, a
 *  drag (or a press held a moment) takes hold of it (a finger's too, the page held still for it); a press elsewhere
 *  leaves the page to scroll. A mouse over the figure, or a finger on it, tells it the reader is here (its timer starts
 *  again; sad, it perks up). The pointer anywhere on the page is passed on for the figure's head to follow. Held up too
 *  long, the scene lets go for the reader (`onLetGo`) and the drag ends there. Returns the way to stop listening. */
function listen(canvas: HTMLCanvasElement, scene: PosableScene, on: { touch: () => void }): () => void {
  /** the press on the figure: its pointer, where it went down (CSS px and normalised), when, and whether it is a drag */
  let press: { id: number; cx: number; cy: number; x: number; y: number; t: number; touch: boolean; slack: number; drag: boolean } | null = null
  let timer = 0
  const at = { x: 0, y: 0 }
  const place = (cx: number, cy: number) => {
    const r = canvas.getBoundingClientRect()
    at.x = ((cx - r.left) / r.width) * 2 - 1
    at.y = -(((cy - r.top) / r.height) * 2 - 1)
    return at
  }
  /** the press becomes a drag: the figure taken hold of where the pointer is now (it may have moved since), or where it
   *  went down */
  const startDrag = (cx: number, cy: number) => {
    if (!press || press.drag) return
    window.clearTimeout(timer)
    const p = place(cx, cy)
    if (!scene.grab(p.x, p.y, press.slack) && !scene.grab(press.x, press.y, press.slack)) {
      press = null
      return
    }
    press.drag = true
    canvas.classList.add('is-holding')
    on.touch()
    scene.drag(p.x, p.y)
  }
  const down = (e: PointerEvent) => {
    if (press || (e.pointerType === 'mouse' && e.button !== 0)) return
    const touch = e.pointerType === 'touch'
    const slack = touch ? SLACK.touch : SLACK.mouse
    const p = place(e.clientX, e.clientY)
    if (scene.pick(p.x, p.y, slack) < 0) return
    press = { id: e.pointerId, cx: e.clientX, cy: e.clientY, x: p.x, y: p.y, t: performance.now(), touch, slack, drag: false }
    try {
      canvas.setPointerCapture(e.pointerId)
    } catch {
      // a pointer the page no longer knows: the drag still follows it over the canvas
    }
    e.preventDefault()
    // held still a moment, it is taken hold of
    const { clientX, clientY } = e
    timer = window.setTimeout(() => startDrag(clientX, clientY), PRESS.holdMs)
  }
  const move = (e: PointerEvent) => {
    if (press && press.id === e.pointerId) {
      if (press.drag) {
        const p = place(e.clientX, e.clientY)
        scene.drag(p.x, p.y)
      } else if (classifyPress(Math.hypot(e.clientX - press.cx, e.clientY - press.cy), performance.now() - press.t, false, press.touch) === 'drag') {
        startDrag(e.clientX, e.clientY)
      }
    } else if (!press && e.pointerType === 'mouse') {
      const p = place(e.clientX, e.clientY)
      const over = scene.pick(p.x, p.y, SLACK.mouse) >= 0
      canvas.classList.toggle('is-over', over)
      if (over) scene.notice()
    }
  }
  const up = (e: PointerEvent) => {
    if (!press || press.id !== e.pointerId) return
    window.clearTimeout(timer)
    const was = press
    press = null
    if (was.drag) {
      scene.release()
      canvas.classList.remove('is-holding')
    } else if (e.type === 'pointerup' && classifyPress(Math.hypot(e.clientX - was.cx, e.clientY - was.cy), performance.now() - was.t, true, was.touch) === 'click') {
      if (scene.click(was.x, was.y, was.slack)) on.touch()
    }
  }
  // the scene let go of the figure for the reader: the drag ends, and the page may scroll again
  scene.onLetGo = () => {
    if (!press?.drag) return
    const id = press.id
    press = null
    canvas.classList.remove('is-holding')
    try {
      canvas.releasePointerCapture(id)
    } catch {
      // already released
    }
  }
  const leave = () => canvas.classList.remove('is-over')
  // the head follows the pointer anywhere on the page
  const look = (e: PointerEvent) => {
    const p = place(e.clientX, e.clientY)
    scene.look(p.x, p.y)
  }
  window.addEventListener('pointermove', look, { passive: true })
  // a finger on the figure holds the page still (the canvas lets the page scroll up and down otherwise: pan-y)
  const touchStart = (e: TouchEvent) => {
    const t = e.touches[0]
    if (press) e.preventDefault()
    else if (t && e.touches.length === 1) {
      const p = place(t.clientX, t.clientY)
      if (scene.pick(p.x, p.y, SLACK.touch) >= 0) {
        e.preventDefault()
        scene.notice()
      }
    }
  }
  const touchMove = (e: TouchEvent) => {
    if (press) e.preventDefault()
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('lostpointercapture', up)
  canvas.addEventListener('pointerleave', leave)
  canvas.addEventListener('touchstart', touchStart, { passive: false })
  canvas.addEventListener('touchmove', touchMove, { passive: false })
  return () => {
    window.clearTimeout(timer)
    scene.onLetGo = null
    window.removeEventListener('pointermove', look)
    canvas.removeEventListener('pointerdown', down)
    canvas.removeEventListener('pointermove', move)
    canvas.removeEventListener('pointerup', up)
    canvas.removeEventListener('pointercancel', up)
    canvas.removeEventListener('lostpointercapture', up)
    canvas.removeEventListener('pointerleave', leave)
    canvas.removeEventListener('touchstart', touchStart)
    canvas.removeEventListener('touchmove', touchMove)
  }
}

export default function Posable() {
  const win = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const near = useNear(win, '900px 0px')
  const reduced = useReducedMotion()
  const still = useRef(reduced)
  still.current = reduced
  const [ready, setReady] = useState(false)
  /** the reader has clicked or taken hold of the figure: the hint goes */
  const [taken, setTaken] = useState(false)

  useEffect(() => {
    if (!near || !host.current || !win.current) return
    let alive = true
    let built: PosableScene | null = null
    let stop: (() => void) | null = null
    let ro: ResizeObserver | null = null
    let seenIo: IntersectionObserver | null = null
    let unlisten: (() => void) | null = null
    const box = host.current
    const el = win.current
    const mount = mountCanvas(box, 'posable__canvas')
    const canvas = mount.canvas
    // the picture is the section's subject: named for a screen reader (mountCanvas hides a canvas by default)
    canvas.removeAttribute('aria-hidden')
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', POSABLE_COPY.label)
    const colors = { grid: tokenColor(el, '--posable-grid', '#141416'), rock: tokenColor(el, '--posable-rock', '#bebdbb') }
    void PosableScene.create(canvas, colors).then((s) => {
      if (!alive) {
        s.dispose()
        mount.release(s.renderer)
        return
      }
      built = s
      const fit = () => s.resize(box.clientWidth, box.clientHeight)
      ro = new ResizeObserver(fit)
      ro.observe(box)
      fit()
      let first = true
      stop = loopWhileVisible(el, (dt) => {
        s.frame(dt, still.current)
        if (first) {
          first = false
          setReady(true)
          requestAnimationFrame(() => canvas.classList.add('is-ready'))
        }
      })
      unlisten = listen(canvas, s, { touch: () => setTaken(true) })
      // on screen, for the timer that counts while the figure is left alone
      seenIo = new IntersectionObserver(([entry]) => s.setSeen(entry.isIntersecting), { threshold: SEEN })
      seenIo.observe(el)
    })
    return () => {
      alive = false
      stop?.()
      ro?.disconnect()
      seenIo?.disconnect()
      unlisten?.()
      if (built) {
        built.dispose()
        mount.release(built.renderer)
      }
    }
  }, [near])

  return (
    <section className="section posable" id="posable" data-label="Posable" aria-labelledby="posable-title">
      <div className="wrap posable__grid">
        <Reveal className="posable__frame">
          <div className="posable__window" ref={win}>
            <div className="posable__host" ref={host} />
            <p className={`posable__hint${taken || !ready ? ' is-gone' : ''}`} aria-hidden="true">
              {POSABLE_COPY.hint}
            </p>
          </div>
        </Reveal>
        <Reveal className="posable__copy">
          <h2 className="h1 posable__title" id="posable-title">
            {POSABLE_COPY.title}
          </h2>
          <p className="lead posable__lead">{POSABLE_COPY.body}</p>
        </Reveal>
      </div>
    </section>
  )
}

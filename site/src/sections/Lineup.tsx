import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useNear } from '../components/useNear'
import { bodiesAt, type ReelHandle } from '../library/reel'
import { BODIES } from '../three/body'
import { breath, prebuild, queued, warm } from '../three/build'
import { bodiesReady, Crowd } from '../three/crowd'
import { COLOR } from '../three/materials'
import { mountCanvas, shadowFloor, STUDIO_DPR, studioLight } from '../three/studio'
import { EYE_KEY, eyeOf, eyeText, ORDER } from './lineupCycle'
import { pixelRatio, syncPixelRatio, watchSize } from '../zoom'
import './everybody.css'

const SPACING = 1.15
/** m: the least height of the view, round the figures' middle, so the tallest stands whole in a wide, short frame */
const VIEW_H = 2.45

/** The reel's bodies (library/reel.ts, sections/Library.tsx): the five at their real sizes, side by side; the one
 *  looked at has its visor lit, its eye height drawn across the others as a dashed line, then its body glazed over the
 *  skeleton it is posed by. Orthographic, so heights compare truly. Each figure is its own crowd, so each can show its
 *  skeleton alone. Which body is looked at is the reel's time's (`bodiesAt`): the adult first, then each of the others,
 *  the wheelchair user last; so the scene can be scrubbed and drawn the same at any moment.
 *
 *  Until 2026-12-07 this was Every body's lineup, a section of its own, worked by the reader (a row of five columns to
 *  point at, click, drag along and step through with the arrow keys; it moved on by itself every 2.6 s). */
export default function Lineup({ reel }: { reel: ReelHandle }) {
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const names = useRef<(HTMLDivElement | null)[]>([])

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
      const figs = ORDER.map((t, i) => {
        const f = crowds[i].add(t)
        f.pos.set((i - (ORDER.length - 1) / 2) * SPACING, 0, 0)
        f.heading = -0.35
        return f
      })
      // the eye line: dashes across the lineup at the looked-at figure's eye height, in the figures' own plane (the
      // camera looks a little down, so a line set in front would draw low) and over them
      const lineGeom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-half * 1.6, 0, 0), new THREE.Vector3(half * 1.6, 0, 0)])
      const line = new THREE.Line(
        lineGeom,
        new THREE.LineDashedMaterial({ color: COLOR.accent, dashSize: 0.06, gapSize: 0.05, transparent: true, opacity: 0.9, depthTest: false }),
      )
      line.renderOrder = 10
      line.computeLineDistances()
      scene.add(line)

      let size = ''
      const resize = () => {
        const w = el.clientWidth
        const h = el.clientHeight
        if (!w || !h) return
        syncPixelRatio(renderer, STUDIO_DPR)
        renderer.setSize(w, h, false)
        // the row's width across, unless the frame is so wide and short that the tallest would not stand whole: then
        // VIEW_H up and down, and the row in the middle of a wider view
        const wide = (VIEW_H * w) / h
        const across = Math.max(half * 2, wide)
        const viewH = (across * h) / w
        camera.left = -across / 2
        camera.right = across / 2
        camera.top = viewH * 0.56
        camera.bottom = -viewH * 0.44
        camera.updateProjectionMatrix()
        size = `${w}x${h}`
      }
      const unfit = watchSize(el, resize)
      // its shaders, shadows and shapes ready before the first frame, drawn as it will be
      await warm(renderer, scene, camera)
      let shown = ''
      let lit = -1
      // s of sway: the figures' slow turn goes on only while the reel plays
      let sway = 0
      const draw = (local: number, dt: number) => {
        sway += dt
        const b = bodiesAt(local, ORDER.length)
        const key = `${local.toFixed(3)}|${size}|${sway.toFixed(3)}`
        if (key === shown) return
        shown = key
        // the caption looked at, lit
        if (lit !== b.at) {
          names.current.forEach((n, i) => n?.classList.toggle('is-look', i === b.at))
          lit = b.at
        }
        figs.forEach((f, i) => {
          const g = b.look[i]
          f.glow = g
          f.heading = -0.35 + Math.sin(sway * 0.5 + i * 0.9) * 0.18 + g * 0.3
          f.dirty = true
          // the skeleton comes through a little after the visor lights, and goes with it
          crowds[i].setXray(Math.max(0, Math.min(1, (g - 0.35) / 0.65)))
        })
        line.position.y = eyeOf(ORDER[b.from]) + (eyeOf(ORDER[b.at]) - eyeOf(ORDER[b.from])) * b.k
        for (const cr of crowds) {
          cr.tick(dt)
          cr.sync()
        }
        renderer.render(scene, camera)
        root.current?.classList.add('is-ready')
      }
      const off = reel.on('bodies', draw)
      done = () => {
        off()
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
  }, [near, reel])

  return (
    <div className="bodies" ref={root}>
      <div className="bodies__stage">
        <div className="bodies__host" ref={host} />
      </div>
      <div className="bodies__row">
        {ORDER.map((t, i) => (
          <div
            key={t}
            className="bodies__pick"
            ref={(el) => {
              names.current[i] = el
            }}
          >
            <span className="bodies__name">{BODIES[t].label}</span>
            <span className="bodies__data bodies__eye">
              <span className="bodies__eye-k">{EYE_KEY}</span> <span className="bodies__eye-v">{eyeText(t)}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

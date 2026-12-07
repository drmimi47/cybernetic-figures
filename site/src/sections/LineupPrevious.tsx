import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { useNear } from '../components/useNear'
import { BODIES, fmtFtIn, seatedEye, type BodyType } from '../three/body'
import { breath, prebuild, queued, warm } from '../three/build'
import { bodiesReady, Crowd } from '../three/crowd'
import { COLOR } from '../three/materials'
import { loopWhileVisible, mountCanvas, shadowFloor, STUDIO_DPR, studioLight } from '../three/studio'
import { pixelRatio, syncPixelRatio, watchSize } from '../zoom'

const ORDER: BodyType[] = ['child', 'teen', 'adult', 'elderly', 'wheelchair']
const SPACING = 1.15

/** Eye height in the pose shown: standing, or seated in the chair. */
const eyeOf = (t: BodyType) => (t === 'wheelchair' ? seatedEye(BODIES[t], 0.5) : BODIES[t].eye)

/** The lineup as it was until 2026-12-04, kept as it was so it can be put back (`everyBodyVariant.ts`: set
 *  `EVERY_BODY` to `'previous'`, or add `?everybody=previous` to the address); its styles are `.lineup*` in
 *  sections.css. The lineup the page shows by default is `Lineup.tsx`.
 *
 *  The five bodies at their real sizes, side by side; the one looking has its visor lit, its eye height drawn
 *  across the others, then its body glazed over the skeleton it is posed by, the visor gone and its head one keypoint
 *  on the line.
 *  Orthographic, so heights compare truly. Each figure is its own crowd, so each can show its skeleton alone. */
export default function LineupPrevious() {
  const host = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(2)
  const [hover, setHover] = useState<number | null>(null)
  const shown = hover ?? active
  const shownRef = useRef(shown)
  shownRef.current = shown

  // the one looking moves along by itself until the reader points at one
  useEffect(() => {
    if (hover !== null) return
    const id = window.setInterval(() => setActive((a) => (a + 1) % ORDER.length), 2600)
    return () => window.clearInterval(id)
  }, [hover])

  const near = useNear(host)
  useEffect(() => {
    if (!near) return
    let alive = true
    let done: (() => void) | null = null
    const mount = mountCanvas(host.current!, 'lineup__canvas')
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
      let eyeY = eyeOf(ORDER[shownRef.current])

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
      const stop = loopWhileVisible(el, (dt, now) => {
        // fades follow the wall clock (not the capped frame step), so they finish on time on a slow device too
        const real = last < 0 ? dt : Math.min(1, now - last)
        last = now
        t += dt
        const look = shownRef.current
        figs.forEach((f, i) => {
          const g = i === look ? 1 : 0
          let glow = f.glow + (g - f.glow) * (1 - Math.exp(-real * 8))
          if (Math.abs(glow - g) < 0.004) glow = g
          const heading = -0.35 + Math.sin(t * 0.5 + i * 0.9) * 0.18 + (i === look ? 0.3 : 0)
          f.glow = glow
          f.heading += (heading - f.heading) * (1 - Math.exp(-real * 4))
          f.dirty = true
          // the skeleton comes through a little after the visor lights, and goes with it
          let x = xray[i] + (g - xray[i]) * (1 - Math.exp(-real * 5))
          if (Math.abs(x - g) < 0.004) x = g
          xray[i] = x
          crowds[i].setXray(x)
        })
        eyeY += (eyeOf(ORDER[look]) - eyeY) * (1 - Math.exp(-real * 6))
        line.position.y = eyeY
        for (const c of crowds) {
          c.tick(dt)
          c.sync()
        }
        renderer.render(scene, camera)
      })
      done = () => {
        stop()
        unfit()
        light.dispose()
        for (const c of crowds) c.dispose()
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

  return (
    <div className="lineup" onMouseLeave={() => setHover(null)}>
      <div className="lineup__host" ref={host} />
      <ol className="lineup__captions">
        {ORDER.map((t, i) => {
          const b = BODIES[t]
          return (
            <li
              key={t}
              className={i === shown ? 'is-on' : ''}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              tabIndex={0}
            >
              <span className="lineup__name">{b.label}</span>
              <span className="lineup__data">
                {t === 'wheelchair' ? '30" clear width' : fmtFtIn(b.stature)}
              </span>
              <span className="lineup__data">eye {eyeOf(t).toFixed(2)} m</span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import type { BodyType } from '../three/body'
import { breath, prepareEnvironment, queued, warm } from '../three/build'
import { bodiesReady, Crowd, type Figure } from '../three/crowd'
import { loopWhileVisible, makeRenderer, mountCanvas, shadowFloor, STUDIO_DPR, studioLight } from '../three/studio'
import { useNear } from './useNear'
import { syncPixelRatio, watchSize } from '../zoom'

export interface Looker {
  type: BodyType
  /** m along the row */
  x?: number
  /** the body's turn (rad, + to its left) */
  heading?: number
  /** the visor's glow, 0..1, held unless `glowNearest` */
  glow?: number
}

/** Mannequins that look back, on one canvas: each head follows the reader's pointer anywhere on the page, and they
 *  look about by themselves when the pointer rests. With `glowNearest`, the one nearest the pointer lights its visor. */
export default function LookingGroup({
  figures,
  className = '',
  side = 0,
  glowNearest = false,
}: {
  figures: Looker[]
  className?: string
  /** m the camera stands to the right of the row's middle, for a three-quarter view */
  side?: number
  glowNearest?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  // the figures as a key, so a new array with the same figures does not rebuild the scene
  const key = JSON.stringify(figures)
  const near = useNear(host)
  useEffect(() => {
    if (!near) return
    const list = JSON.parse(key) as Looker[]
    let alive = true
    let done: (() => void) | null = null
    const mount = mountCanvas(host.current!, 'looking__canvas')
    const el = mount.canvas
    // built a step at a time, once the page's builds before it are done (three/build.ts)
    void queued(async () => {
      await breath()
      const renderer = makeRenderer(el, { alpha: true })
      await breath()
      const env = await prepareEnvironment(renderer)
      // the bodies, built in a worker (crowd.ts bodiesReady)
      await bodiesReady([1])
      await breath()
      renderer.setClearColor(0x000000, 0)
      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 80)
      const xs = list.map((l) => l.x ?? 0)
      const x0 = Math.min(...xs)
      const x1 = Math.max(...xs)
      const cx = (x0 + x1) / 2
      const light = studioLight(scene, renderer, 2.5 + (x1 - x0) / 2, env)
      light.key.position.set(cx - 3, 8, 6)
      const floor = shadowFloor(12 + (x1 - x0), 0.2)
      floor.position.x = cx
      scene.add(floor)
      const crowd = new Crowd(list.length)
      scene.add(crowd.group)
      const figs: Figure[] = list.map((l) => {
        const f = crowd.add(l.type)
        f.pos.set(l.x ?? 0, 0, 0)
        f.heading = l.heading ?? 0
        f.glow = l.glow ?? 0
        return f
      })
      const tall = Math.max(...figs.map((f) => f.body.stature))
      const eyeMid = figs.reduce((a, f) => a + f.body.eye, 0) / figs.length
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

      const resize = () => {
        const w = el.clientWidth
        const h = el.clientHeight
        if (!w || !h) return
        syncPixelRatio(renderer, STUDIO_DPR)
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        // the whole row and its tallest body in frame, a little from below the eyes so they stand tall
        const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
        const dist = Math.max((tall * 0.62) / tan, ((x1 - x0) / 2 + tall * 0.39) / (tan * camera.aspect))
        camera.position.set(cx + side, eyeMid * 0.78, dist)
        camera.lookAt(cx, tall * 0.5, 0)
        camera.updateProjectionMatrix()
      }
      const unfit = watchSize(el, resize)
      // its shaders, shadows and shapes ready before the first frame, drawn as it will be
      await warm(renderer, scene, camera)

      // the pointer, in the canvas's normalised coordinates, and when it last moved (s)
      const pointer = { x: 0, y: 0, at: -10 }
      const onMove = (e: PointerEvent) => {
        const r = el.getBoundingClientRect()
        pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1
        pointer.y = -(((e.clientY - r.top) / r.height) * 2 - 1)
        pointer.at = performance.now() / 1000
      }
      window.addEventListener('pointermove', onMove, { passive: true })

      const head = new THREE.Vector3()
      const target = new THREE.Vector3()
      const local = new THREE.Vector3()
      const UP = new THREE.Vector3(0, 1, 0)
      const ray = new THREE.Raycaster()
      const plane = new THREE.Plane()
      const ndc = new THREE.Vector2()
      const look = figs.map(() => ({ yaw: 0, pitch: 0, glow: 0 }))
      let last = -1
      const stop = loopWhileVisible(el, (dt, now) => {
        const real = last < 0 ? dt : Math.min(0.5, now - last)
        last = now
        const k = 1 - Math.exp(-real * 6)
        const active = !reduced && now - pointer.at < 2.5
        let hit = false
        if (active) {
          // where the pointer is, on a plane just in front of the row, facing the camera
          ndc.set(pointer.x, pointer.y)
          ray.setFromCamera(ndc, camera)
          plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(head).negate(), head.set(cx, eyeMid, 0.6))
          hit = ray.ray.intersectPlane(plane, target) !== null
        }
        // the one whose head is nearest the pointer across the screen
        let nearest = -1
        if (hit && glowNearest) {
          let best = Infinity
          figs.forEach((f, i) => {
            const d = Math.abs(local.set(f.pos.x, f.body.eye, f.pos.z).project(camera).x - pointer.x)
            if (d < best) [best, nearest] = [d, i]
          })
        }
        figs.forEach((f, i) => {
          const l = look[i]
          let ty = 0
          let tp = 0
          if (hit) {
            // into the figure's own frame (turned by its heading)
            head.set(f.pos.x, f.body.eye, f.pos.z)
            local.copy(target).sub(head).applyAxisAngle(UP, -f.heading)
            ty = Math.atan2(local.x, Math.max(0.05, local.z))
            tp = -Math.atan2(local.y, Math.hypot(local.x, local.z))
          } else if (!reduced) {
            // at rest: a slow look about, each to its own rhythm
            const o = i * 1.7
            ty = Math.sin(now * 0.31 + o) * 0.55 + Math.sin(now * 0.83 + o * 0.6) * 0.12
            tp = Math.sin(now * 0.23 + 1 + o) * 0.12
          }
          ty = THREE.MathUtils.clamp(ty, -1.15, 1.15)
          tp = THREE.MathUtils.clamp(tp, -0.45, 0.55)
          l.yaw += (ty - l.yaw) * k
          l.pitch += (tp - l.pitch) * k
          f.look.yaw = l.yaw
          f.look.pitch = l.pitch
          if (glowNearest) {
            l.glow += ((i === nearest ? 1 : 0) - l.glow) * (1 - Math.exp(-real * 5))
            f.glow = l.glow
          }
          f.dirty = true
        })
        crowd.tick(dt)
        crowd.sync()
        renderer.render(scene, camera)
      })
      done = () => {
        stop()
        unfit()
        window.removeEventListener('pointermove', onMove)
        light.dispose()
        crowd.dispose()
        mount.release(renderer)
      }
      if (!alive) done()
    }, el)
    return () => {
      alive = false
      // a build still under way frees itself when it ends
      done?.()
    }
  }, [near, key, side, glowNearest])
  return <div className={`looking ${className}`} ref={host} aria-hidden="true" />
}

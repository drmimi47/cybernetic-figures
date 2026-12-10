import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { useNear } from '../components/useNear'
import { loadHousehold } from '../render/household'
import { loadLooks } from '../render/looks'
import { planInfill, RenderScene } from '../render/scene'
import { renderAt, STILL } from '../render/wipe'
import { loopWhileVisible, mountCanvas, watchView } from '../three/studio'
import { watchSize } from '../zoom'
import './render.css'

interface Props {
  /** the Render tab is the one shown */
  active: boolean
  /** the reader asks for less motion: nothing moves */
  reduced: boolean
  /** the picture is built and drawn */
  onReady?: () => void
}

/** The Render tab's window: v1's demo flat straight down and the household its brief names, standing where the demo
 *  placed them as porcelain mannequins in v1's poses. It plays by itself and takes no input (decided 2026-12-02), one
 *  15 s pass (render/wipe.ts, decided 2026-12-03): close on each figure in turn, the mannequin goes under grain that
 *  resolves, step by step, into the render v1's Render stage made of it; then over four of them a line sweeps the
 *  renders into the sketch, the outline and the poché drawn from them; out to the whole flat in poché, and the paper
 *  closes over it. Asking for less motion, it holds still over the four, every figure rendered, the renders left of
 *  the line and the poché right of it. Nothing in it is named. */
export default function RenderWindow({ active, reduced, onReady }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLDivElement>(null)
  const veil = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const live = useRef({ active, reduced, onReady })
  live.current = { active, reduced, onReady }
  const near = useNear(root)
  /** s into the loop */
  const t = useRef(0)

  // shown again: it plays from the start
  useEffect(() => {
    if (active) t.current = 0
  }, [active])

  // the picture: built once the section comes near, drawn only while the tab is shown and the window on screen
  useEffect(() => {
    if (!near) return
    let alive = true
    let scene: RenderScene | null = null
    let mount: ReturnType<typeof mountCanvas> | null = null
    let stop: (() => void) | null = null
    let unfit: (() => void) | null = null
    const build = async () => {
      const data = await loadHousehold()
      const loader = new THREE.TextureLoader()
      const [renders, looks, infill] = await Promise.all([
        Promise.all(data.people.map((m) => loader.loadAsync(`/renders/${m.render}.png`))),
        Promise.all(data.people.map((m) => loadLooks(m.render))),
        planInfill(data.plan),
      ])
      if (!alive || !host.current || !root.current) {
        for (const tex of [...renders, ...looks]) tex.dispose()
        return
      }
      mount = mountCanvas(host.current, 'render-win__canvas')
      const built = await RenderScene.create(mount.canvas, data, renders, looks, infill)
      if (!alive || !host.current || !root.current) {
        built.dispose()
        mount.release(built.renderer)
        return
      }
      scene = built
      const box = host.current
      // the window's width, read as it changes, never in the loop (watchView)
      let width = box.clientWidth
      const fit = () => {
        width = box.clientWidth
        scene!.resize(width, box.clientHeight)
      }
      unfit = watchSize(box, fit)
      const el = root.current
      const view = watchView(el)
      let first = true
      const loop = loopWhileVisible(el, (dt) => {
        const L = live.current
        if (!L.active) return
        if (!view.on) return
        // it plays only while it is well in view
        if (view.inView && !L.reduced) t.current += dt
        const s = L.reduced ? STILL : renderAt(t.current)
        scene!.frame(s)
        const ln = line.current
        if (ln) {
          ln.style.transform = `translate3d(${(s.look.wipe * width).toFixed(1)}px, 0, 0)`
          ln.style.opacity = s.line.toFixed(3)
        }
        if (veil.current) veil.current.style.opacity = s.veil.toFixed(3)
        if (first) {
          first = false
          setReady(true)
          L.onReady?.()
        }
      })
      stop = () => {
        loop()
        view.stop()
      }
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

  const on = active && ready
  return (
    <div className={`render-win${on ? ' is-on' : ''}`} ref={root} aria-hidden="true">
      <div className="render-win__host" ref={host} />
      <div className="render-win__line" ref={line} />
      <div className="render-win__veil" ref={veil} />
    </div>
  )
}

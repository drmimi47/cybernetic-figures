import { useEffect, useRef, useState } from 'react'
import { useNear } from '../components/useNear'
import { STILL_T } from '../pose/moves'
import { PoseScene } from '../pose/scene'
import { loopWhileVisible, mountCanvas } from '../three/studio'
import './pose.css'

interface Props {
  /** the Pose tab is the one shown */
  active: boolean
  /** the reader asks for less motion: nothing moves */
  reduced: boolean
  /** the picture is built and drawn, so the window shows it over the story's stage */
  onReady: () => void
}

/** The Pose tab's window: one glazed porcelain mannequin with two plinth blocks, its skeleton and a dot on every joint
 *  drawn through it (pose/joints.ts), posed by v1's spherical gumball (ADR 0079, 0081; pose/gumball.ts). The gumball
 *  goes from joint to joint, the ring it turns lighting each time, and the figure passes from standing through a
 *  T-pose, sitting on the block, leaning forward, a leg raised, and standing again to step up onto the low block, elbow
 *  on knee and hand at chin; then the gumball goes and it steps down, while the camera drifts slowly round it
 *  (pose/moves.ts, one pass a tab's hold). It plays by itself and takes no input, like the Render window; a touch
 *  still makes the row of plugins wait. Asking for less motion, it holds one frame: seated, the gumball on the right
 *  hip, the leg on its way up. */
export default function PoseWindow({ active, reduced, onReady }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const live = useRef({ active, reduced, onReady })
  live.current = { active, reduced, onReady }
  const near = useNear(root, '900px 0px')
  /** s into the loop */
  const t = useRef(0)

  // shown again: it plays from the start
  useEffect(() => {
    if (active) t.current = 0
  }, [active])

  // the picture: built once the section comes near, drawn only while the tab is shown and the window on screen
  useEffect(() => {
    if (!near || !host.current || !root.current) return
    let alive = true
    let scene: PoseScene | null = null
    let stop: (() => void) | null = null
    let ro: ResizeObserver | null = null
    const box = host.current
    const el = root.current
    const mount = mountCanvas(box, 'pose-win__canvas')
    const start = (built: PoseScene) => {
      const fit = () => built.resize(box.clientWidth, box.clientHeight)
      ro = new ResizeObserver(fit)
      ro.observe(box)
      fit()
      let first = true
      stop = loopWhileVisible(el, (dt) => {
        const L = live.current
        if (!L.active) return
        const r = el.getBoundingClientRect()
        if (r.bottom <= 0 || r.top >= window.innerHeight) return
        // it plays only while it is well in view, as the row's timer counts (Plugins.tsx)
        const inView = r.top < window.innerHeight * 0.85 && r.bottom > window.innerHeight * 0.15
        if (inView && !L.reduced) t.current += dt
        built.frame(L.reduced ? STILL_T : t.current)
        if (first) {
          first = false
          setReady(true)
          L.onReady()
        }
      })
    }
    // built a step at a time, once the page's builds before it are done (PoseScene.create)
    void PoseScene.create(mount.canvas).then((built) => {
      if (!alive) {
        built.dispose()
        mount.release(built.renderer)
        return
      }
      scene = built
      start(built)
    })
    return () => {
      alive = false
      stop?.()
      ro?.disconnect()
      if (scene) {
        scene.dispose()
        mount.release(scene.renderer)
      }
    }
  }, [near])

  const on = active && ready
  return (
    <div className={`pose-win${on ? ' is-on' : ''}`} ref={root} aria-hidden="true">
      <div className="pose-win__host" ref={host} />
    </div>
  )
}

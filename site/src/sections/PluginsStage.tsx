import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { useNear } from '../components/useNear'
import { loadClinic } from '../data'
import { hourOf } from '../story/script'
import { LOOPS, type StageLoopId } from '../story/loops'
import { RENDERS, Stage } from '../story/stage'
import { loopWhileVisible, mountCanvas } from '../three/studio'
import { watchSize } from '../zoom'

interface Props {
  /** the story's loop this card plays (story/loops.ts): Populate's or Animate's */
  loop: Exclude<StageLoopId, 'perceive'>
  /** the reader asks for less motion: it rests on the loop's still */
  reduced: boolean
  /** false while its card is turned to its back (Plugins.tsx): nothing is drawn, and the loop waits where it was */
  active?: boolean
  /** the picture is built and drawn, so the card's poster can go */
  onReady?: () => void
}

/** The two stages on screen at once take turns: each draws every other frame (its time carried over), so Populate and
 *  Animate side by side cost one stage a frame, not two (a stage's frame is 4 to 8 ms of the main thread on the
 *  author's laptop, dev server; the README's Performance). Alone on the screen, a stage draws every frame. */
const onScreen = new Set<string>()
let frameAt = -1
let frameNo = 0
/** the page's frame count, moved on by the first stage to run in each frame (`t`: the frame's own time) */
const frameOf = (t: number) => {
  if (t !== frameAt) {
    frameAt = t
    frameNo++
  }
  return frameNo
}
/** whether the stage `id` sits this frame out, the other stage being on screen too */
export const takesTurn = (id: string, frame: number, shown: number) => shown > 1 && (frame + (id === 'animate' ? 1 : 0)) % 2 === 1

/** the clock's twelve hour marks, the quarters longer */
const TICKS = Array.from({ length: 12 }, (_, i) => i)

/** A card's window onto the story's stage (Plugins.tsx), playing one of the story's loops by time: Populate's (the
 *  figures popping up over the plain drawing as the camera pulls up to the whole floor) or Animate's (the clinic's
 *  afternoon in Central Waiting, an analog clock in the corner turning with it). Each card has a stage of its own, built
 *  once the section comes near (useNear, three/build.ts's queue) and drawn only while the card is on screen. Until
 *  2026-12-07 one stage served the whole row of tabs, playing the chosen tab's loop. */
export default function PluginsStage({ loop: id, reduced, active = true, onReady }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const curtain = useRef<HTMLDivElement>(null)
  const clock = useRef<HTMLDivElement>(null)
  const hourHand = useRef<SVGLineElement>(null)
  const minuteHand = useRef<SVGLineElement>(null)
  const [ready, setReady] = useState(false)
  const live = useRef({ reduced, active, onReady })
  live.current = { reduced, active, onReady }
  const near = useNear(root)

  useEffect(() => {
    if (!near) return
    let alive = true
    let stage: Stage | null = null
    let mount: ReturnType<typeof mountCanvas> | null = null
    let stop: (() => void) | null = null
    let unfit: (() => void) | null = null
    const loop = LOOPS[id]
    const build = async () => {
      const clinic = await loadClinic()
      const loader = new THREE.TextureLoader()
      const [fieldTex, pathTex, viewTex, ...renderTex] = await Promise.all([
        loader.loadAsync('/data/field.png'),
        loader.loadAsync('/data/path_activity.png'),
        loader.loadAsync('/data/exterior_visibility.png'),
        ...RENDERS.map((r) => loader.loadAsync(`/renders/${r.file}.png`)),
      ])
      if (!alive || !host.current || !overlay.current || !root.current) {
        for (const t of [fieldTex, pathTex, viewTex, ...renderTex]) t.dispose()
        return
      }
      mount = mountCanvas(host.current, 'plugin-stage__canvas')
      const built = await Stage.create(mount.canvas, overlay.current, clinic, { field: fieldTex, path: pathTex, view: viewTex }, renderTex)
      if (!alive || !host.current || !root.current) {
        built.dispose()
        mount.release(built.renderer)
        return
      }
      stage = built
      stage.panel = true
      const box = host.current
      unfit = watchSize(box, () => stage!.resize(box.clientWidth, box.clientHeight))
      const el = root.current
      /** s into the loop, counted only while the card is well in view */
      let t = 0
      /** s not yet drawn: the frames sat out while the other stage drew */
      let owed = 0
      let first = true
      stop = loopWhileVisible(el, (step, now) => {
        // drawn only while some of it is on the screen (the loop wakes 200 px early)
        const r = el.getBoundingClientRect()
        // its card turned over (or the stage off the screen): nothing drawn, and the other stage draws every frame
        if (!live.current.active || r.bottom <= 0 || r.top >= window.innerHeight) {
          onScreen.delete(id)
          return
        }
        onScreen.add(id)
        if (!first && takesTurn(id, frameOf(now), onScreen.size)) {
          owed += step
          return
        }
        const dt = Math.min(0.1, step + owed)
        owed = 0
        const still = live.current.reduced
        stage!.reducedMotion = still
        const inView = r.top < window.innerHeight * 0.85 && r.bottom > window.innerHeight * 0.15
        if (inView && !still) t += dt
        const at = still ? loop.still : t
        const s = loop.state(at)
        stage!.frame(s, dt, dt)
        const veil = still ? 0 : loop.curtain(at)
        if (curtain.current) curtain.current.style.opacity = veil.toFixed(3)
        // Animate's hour on the clock: the hands turn with the afternoon, and the clock fades with the curtain over the
        // loop's jump from 16:30 back to 13:30
        const ck = clock.current
        if (ck && s.day >= 0) {
          ck.style.opacity = (1 - veil).toFixed(3)
          const h = hourOf(s.day)
          hourHand.current?.setAttribute('transform', `rotate(${((h % 12) * 30).toFixed(2)} 50 50)`)
          minuteHand.current?.setAttribute('transform', `rotate(${((h % 1) * 360).toFixed(2)} 50 50)`)
        }
        if (first) {
          first = false
          setReady(true)
          live.current.onReady?.()
        }
      })
    }
    void build()
    return () => {
      alive = false
      stop?.()
      onScreen.delete(id)
      unfit?.()
      if (stage && mount) {
        stage.dispose()
        mount.release(stage.renderer)
      }
    }
  }, [near, id])

  return (
    <div className={`plugin-stage${ready ? ' is-ready' : ''}`} ref={root} aria-hidden="true">
      <div className="plugin-stage__host" ref={host} />
      <div className="plugin-stage__overlay" ref={overlay} />
      <div className="plugin-stage__curtain" ref={curtain} />
      {id === 'animate' && (
        <div className="plugin-stage__clock" ref={clock}>
          <svg viewBox="0 0 100 100">
            {TICKS.map((i) => (
              <line
                key={i}
                className={`plugin-stage__tick${i % 3 === 0 ? ' is-quarter' : ''}`}
                x1="50"
                y1="9"
                x2="50"
                y2={i % 3 === 0 ? 17 : 14}
                transform={`rotate(${i * 30} 50 50)`}
              />
            ))}
            <line className="plugin-stage__hand plugin-stage__hand--hour" ref={hourHand} x1="50" y1="50" x2="50" y2="30" />
            <line className="plugin-stage__hand plugin-stage__hand--minute" ref={minuteHand} x1="50" y1="57" x2="50" y2="16" />
            <circle className="plugin-stage__pin" cx="50" cy="50" r="3.6" />
          </svg>
        </div>
      )}
    </div>
  )
}

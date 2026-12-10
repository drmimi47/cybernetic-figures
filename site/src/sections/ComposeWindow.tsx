import { useEffect, useRef, useState, type CSSProperties } from 'react'
import * as THREE from 'three'
import { useNear } from '../components/useNear'
import { GROUND, LABEL_AT, LAYERS, MASKS } from '../compose/masks'
import { STILL_T, ghostsAt, outlineAt } from '../compose/motion'
import { HORIZON, PICTURE } from '../compose/picture'
import { ComposeScene } from '../compose/scene'
import { loopWhileVisible, mountCanvas, watchView } from '../three/studio'
import { watchSize } from '../zoom'
import './compose.css'

interface Props {
  /** the Compose tab is the one shown */
  active: boolean
  /** the reader asks for less motion: nothing moves */
  reduced: boolean
  /** the picture is built and drawn */
  onReady?: () => void
}

/** the outlines in the order they are picked out: the ground first, then the far, the middle and the near (masks.ts's
 *  own order) */
const OUTLINES: { id: string; layer: string; poly: [number, number][] }[] = [
  { id: 'ground', layer: 'ground', poly: GROUND },
  ...MASKS.map((m) => ({ id: m.id, layer: m.layer, poly: m.poly })),
]
/** the index of the first outline of each layer: its name comes up as that outline is drawn */
const FIRST = Object.fromEntries(LAYERS.map((l) => [l, OUTLINES.findIndex((o) => o.layer === l)]))
const points = (poly: [number, number][]) => poly.map(([x, y]) => `${x},${y}`).join(' ')
const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`

/** The Compose tab's window, a proposal drawn as one: a photo of the Temple of Apollo at Side read into what stands
 *  near, in the middle and far, and one porcelain mannequin set into it (compose/: the picture and its camera, the
 *  masks traced by hand, the loop, the scene), covering the window edge to edge (compose.css). The photo is shown as soon as the window comes near, so the window is
 *  never empty; the live picture fades in over it once built. One pass (compose/motion.ts): the ground and then each
 *  column, drum and stone is picked out, a thin line drawn round it, its layer named small; the still frames of the
 *  figure along its way come up faint, a chronophotograph; the live figure walks in, passes behind the drums and the
 *  broken column, comes past the pedestal, sits on the rubble in front and rests, gets up and walks out; the frames and the
 *  lines fade, and it plays again. It plays by itself and takes no input. Asking for less motion, it holds the
 *  chronophotograph whole, the picture read, the figure resting on the rubble. */
export default function ComposeWindow({ active, reduced, onReady }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const lines = useRef<(SVGPolygonElement | null)[]>([])
  const labels = useRef<(HTMLSpanElement | null)[]>([])
  const horizon = useRef<SVGLineElement>(null)
  const horizonTag = useRef<HTMLSpanElement>(null)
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
    let scene: ComposeScene | null = null
    let mount: ReturnType<typeof mountCanvas> | null = null
    let stop: (() => void) | null = null
    let unfit: (() => void) | null = null
    /** the last value set, by element and property */
    const shown = new Map<Element, string>()
    /** set a style only when it changes (the outlines are many, and most hold still) */
    const set = (el: SVGElement | HTMLElement | null, prop: 'opacity' | 'strokeDashoffset', v: string) => {
      if (!el) return
      const k = `${prop}:${v}`
      if (shown.get(el) === k) return
      shown.set(el, k)
      el.style[prop] = v
    }
    const build = async () => {
      const photo = await new THREE.TextureLoader().loadAsync(PICTURE.src)
      photo.colorSpace = THREE.SRGBColorSpace
      if (!alive || !host.current || !root.current) {
        photo.dispose()
        return
      }
      mount = mountCanvas(host.current, 'compose-win__canvas')
      const built = await ComposeScene.create(mount.canvas, photo)
      if (!alive || !host.current || !root.current) {
        built.dispose()
        mount.release(built.renderer)
        photo.dispose()
        return
      }
      scene = built
      const box = host.current
      const fit = () => scene!.resize(box.clientWidth, box.clientHeight)
      unfit = watchSize(box, fit)
      let laying: Promise<void> | null = null
      const el = root.current
      const view = watchView(el)
      let first = true
      const loop = loopWhileVisible(el, (dt) => {
        const L = live.current
        if (!L.active) return
        if (!view.on) return
        // the chronophotograph is laid in once for each size, a frame at a time between the page's frames
        laying ??= scene!.layPlate().finally(() => {
          laying = null
        })
        // it plays only while it is well in view, as the row's timer counts (Plugins.tsx)
        if (view.inView && !L.reduced) t.current += dt
        const at = L.reduced ? STILL_T : t.current
        scene!.frame(at, ghostsAt(at))
        // the outlines picked out, and each layer's name as its first outline is drawn
        OUTLINES.forEach((_, i) => {
          const o = outlineAt(i, at)
          const line = lines.current[i]
          set(line, 'strokeDashoffset', (1 - o.drawn).toFixed(3))
          set(line, 'opacity', (o.drawn > 0 ? o.strength : 0).toFixed(3))
        })
        const g = outlineAt(0, at)
        set(horizon.current, 'opacity', (g.drawn * g.strength).toFixed(3))
        set(horizonTag.current, 'opacity', g.drawn.toFixed(3))
        LAYERS.forEach((l, i) => {
          const o = outlineAt(FIRST[l], at)
          set(labels.current[i], 'opacity', o.drawn.toFixed(3))
        })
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
    <div className={`compose-win${active ? ' is-shown' : ''}${on ? ' is-on' : ''}`} ref={root} aria-hidden="true">
      <div className="compose-win__pic">
        {/* the photo itself, under the live picture: shown as soon as the window comes near, so it is never empty */}
        {near && <img className="compose-win__photo" src={PICTURE.src} alt="" decoding="async" />}
        <div className="compose-win__host" ref={host} />
        <svg className="compose-win__lines" viewBox={`0 0 ${PICTURE.w} ${PICTURE.h}`} preserveAspectRatio="none">
          <line ref={horizon} className="compose-win__horizon" x1="0" y1={HORIZON} x2={PICTURE.w} y2={HORIZON} />
          {OUTLINES.map((o, i) => (
            <polygon
              key={o.id}
              ref={(e) => {
                lines.current[i] = e
              }}
              className={`compose-win__outline is-${o.layer}`}
              points={points(o.poly)}
              pathLength={1}
            />
          ))}
        </svg>
        <span ref={horizonTag} className="compose-win__tag compose-win__tag--horizon" style={{ top: pct(HORIZON, PICTURE.h) }}>
          Horizon
        </span>
        {LAYERS.map((l, i) => (
          <span
            key={l}
            ref={(e) => {
              labels.current[i] = e
            }}
            className="compose-win__tag"
            // its left through --compose-tag-x, which compose.css keeps inside the cropped window
            style={{ '--compose-tag-x': pct(LABEL_AT[l][0], PICTURE.w), top: pct(LABEL_AT[l][1], PICTURE.h) } as CSSProperties}
          >
            {l}
          </span>
        ))}
      </div>
    </div>
  )
}

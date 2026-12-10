import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useNear } from '../components/useNear'
import { FadePass } from '../library/fadePass'
import { COUNTER, FILM_LOOKS, LINEUP_T, MIDDLE, ROW_ACROSS, SECTION_BODIES, lineupAt, topFraming } from '../library/lineupFilm'
import { bodiesAt, type ReelHandle } from '../library/reel'
import { PALETTE } from '../palette'
import { BODIES } from '../three/body'
import { breath, prebuild, queued, warm } from '../three/build'
import { bodiesReady, Crowd } from '../three/crowd'
import { DRAW_S, SightSet, sightShared, type Sight } from '../three/sightlines'
import { mountCanvas, shadowFloor, STUDIO_DPR, studioLight } from '../three/studio'
import { EYE_KEY, eyeOf, eyeText, ORDER } from './lineupCycle'
import { pixelRatio, syncPixelRatio, watchSize } from '../zoom'
import './everybody.css'

const SPACING = 1.15
/** the row's own turn (rad), a little toward the viewer's left, and its slow sway */
const ROW_HEADING = -0.35
const SWAY = 0.18
/** rad: side on, facing +x (the counters stand to each one's right) */
const SIDE = Math.PI / 2
/** share of the view's height under the floor (the names stand there) */
const BELOW = 0.3
/** px: the section's sightlines, finer than Perceive's */
const SIGHT_PX = 2

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** The end card's mark on the frame (px: its box's left, top and size), which the camera's last framing registers the
 *  middle body's head and shoulders under (lineupFilm.ts topFraming) */
export type MarkBox = () => { x: number; y: number; size: number } | null

/** The film's bodies (library/lineupFilm.ts, its last shots on one stage; sections/Library.tsx): first a section, the
 *  child, the adult and the wheelchair user side on, each before a counter 1.35 m high at its place in the row, each
 *  one's level sightline drawn from its eyes (the adult's clears the counter; the other two stop at it, what lies past
 *  dashed); then the match cut to the whole row (the section goes, the three turn where they stand, the teen and the
 *  older person come in between them) and the eye line, dashed, going from head to head; then the words go, the four
 *  others slide into the middle body and fade there one after another, and the camera rises to straight overhead and
 *  comes in close on its head and shoulders, where the end card's mark fades in over them as the bodies fade away. The
 *  five at their real sizes, orthographic, so heights compare truly; all of it the film's time's, so it can be sought
 *  and drawn the same at any moment.
 *
 *  Until 2026-12-10 the camera rose over the whole row and the film cut to the plugins' montage; until 2026-12-09 the
 *  film showed the row alone; until 2026-12-07 this was Every body's lineup, a section of its own. */
export default function Lineup({ reel, markBox }: { reel: ReelHandle; markBox?: MarkBox }) {
  const root = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const names = useRef<(HTMLDivElement | null)[]>([])
  const mark = useRef(markBox)
  mark.current = markBox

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
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50)
      const light = studioLight(scene, renderer, 4, env)
      light.key.position.set(-4, 7, 6)
      const FLOOR_SHADOW = 0.16
      const floor = shadowFloor(30, FLOOR_SHADOW)
      scene.add(floor)
      const xs = ORDER.map((_, i) => (i - (ORDER.length - 1) / 2) * SPACING)
      const crowds = ORDER.map(() => new Crowd(1))
      for (const c of crowds) scene.add(c.group)
      const figs = ORDER.map((t, i) => {
        const f = crowds[i].add(t)
        f.pos.set(xs[i], 0, 0)
        f.heading = (SECTION_BODIES as readonly number[]).includes(i) ? SIDE : ROW_HEADING
        return f
      })
      for (const c of crowds) c.sync(true)

      // the section: the slab in poché, a counter before each of the three, their sightlines
      const ink = new THREE.Color(PALETTE.ink)
      const pocheMat = new THREE.MeshBasicMaterial({ color: ink, transparent: true, depthWrite: false })
      const section = new THREE.Group()
      const slab = new THREE.Mesh(new THREE.BoxGeometry(ROW_ACROSS * 1.4, 0.16, 1.4), pocheMat)
      slab.position.set(0, -0.082, 0)
      section.add(slab)
      const shared = sightShared(ink, new THREE.Color(PALETTE.card))
      const sets: SightSet[] = []
      const dashMat = new THREE.LineDashedMaterial({ color: ink, dashSize: 0.05, gapSize: 0.045, transparent: true, depthTest: false })
      const dashes: THREE.Line[] = []
      SECTION_BODIES.forEach((b, k) => {
        const front = xs[b] + COUNTER.ahead[k]
        const counter = new THREE.Mesh(new THREE.BoxGeometry(COUNTER.t, COUNTER.h, 1.0), pocheMat)
        counter.position.set(front + COUNTER.t / 2, COUNTER.h / 2, 0)
        section.add(counter)
        const eye = figs[b].rig.eyeWorld(new THREE.Vector3())
        const clear = eye.y > COUNTER.h
        const toX = clear ? front + COUNTER.t + COUNTER.past : front
        // plan m (x, y, z up), as sightlines.ts takes them: the world's (x, up, toward the viewer)
        const sight: Sight = { from: [eye.x, -eye.z, eye.y], to: [toX, -eye.z, eye.y] }
        const set = new SightSet([sight], shared, { width: SIGHT_PX, dot: clear ? 0 : 9, eye: 7 })
        set.set(0, 0)
        section.add(set.group)
        sets.push(set)
        // past a counter that stops it, the line it would have run on, dashed
        const g = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(front + COUNTER.t, eye.y, eye.z),
          new THREE.Vector3(front + COUNTER.t + COUNTER.hidden, eye.y, eye.z),
        ])
        const dash = new THREE.Line(g, dashMat.clone())
        dash.computeLineDistances()
        dash.renderOrder = 11
        dash.visible = !clear
        if (!clear) section.add(dash)
        dashes.push(dash)
      })
      scene.add(section)

      // the eye line: dashes across the row at the looked-at body's eye height, in the bodies' own plane, over them
      const half = ROW_ACROSS / 2
      const lineGeom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-half * 1.2, 0, 0), new THREE.Vector3(half * 1.2, 0, 0)])
      const line = new THREE.Line(lineGeom, new THREE.LineDashedMaterial({ color: ink, dashSize: 0.06, gapSize: 0.05, transparent: true, opacity: 0, depthTest: false }))
      line.renderOrder = 10
      line.computeLineDistances()
      scene.add(line)

      const fade = new FadePass(renderer)
      /** the two the match cut brings in (the teen, the older person) */
      const others = ORDER.map((_, i) => i).filter((i) => !(SECTION_BODIES as readonly number[]).includes(i))
      /** what is drawn under the bodies: hidden while a body is laid over at its opacity */
      const ground = [floor, section, line]

      let size = ''
      let W = 1
      let H = 1
      let hh = 1
      let hw = 1
      const resize = () => {
        const w = el.clientWidth
        const h = el.clientHeight
        if (!w || !h) return
        W = w
        H = h
        syncPixelRatio(renderer, STUDIO_DPR)
        renderer.setSize(w, h, false)
        shared.uRes.value.set(w, h)
        shared.uDpr.value = renderer.getPixelRatio()
        // the row's width across (the wheelchair's counter at its end in it); the tallest stands whole in a short frame
        const across = Math.max(ROW_ACROSS, (2.9 * w) / h)
        hw = across / 2
        hh = (across * h) / w / 2
        // the names under each body, where the camera puts it
        const r = row.current
        if (r) {
          r.style.top = `${((1 - BELOW) * 100).toFixed(2)}%`
          names.current.forEach((n, i) => {
            if (n) n.style.left = `${(((xs[i] + hw) / (2 * hw)) * 100).toFixed(3)}%`
          })
        }
        size = `${w}x${h}`
      }
      const unfit = watchSize(el, resize)
      const head = new THREE.Vector3()
      /** The camera at its rise (0 level with the row, 1 straight down), about the view's middle, which comes down to
       *  the floor as it rises; and at `close` (0..1) centred on the middle body's head, its view narrowed to the end
       *  card's mark (topFraming), the scale eased in its log so the dolly reads as one even move. */
      const place = (rise: number, close: number) => {
        const phi = 0.033 + (Math.PI / 2 - 0.033) * rise
        const ty = (hh - 2 * hh * BELOW) * (1 - rise)
        let [tx, tz, w] = [0, 0, hw]
        const m = close > 0 ? mark.current?.() : null
        if (m) {
          figs[MIDDLE].rig.j.head.getWorldPosition(head)
          const f = topFraming(W, H, m, { x: head.x, z: head.z })
          tx = f.cx * close
          tz = f.cz * close
          w = hw * Math.pow(f.hw / hw, close)
        }
        camera.left = -w
        camera.right = w
        camera.top = (w * H) / W
        camera.bottom = -(w * H) / W
        camera.updateProjectionMatrix()
        camera.position.set(tx, ty + 12 * Math.sin(phi), tz + 12 * Math.cos(phi))
        camera.up.set(0, Math.cos(phi), -Math.sin(phi))
        camera.lookAt(tx, ty, tz)
        camera.updateMatrixWorld()
      }
      // its shaders, shadows and shapes ready before the first frame, drawn as it will be
      place(0, 0)
      for (const s of sets) s.set(DRAW_S, 1)
      await warm(renderer, scene, camera)
      let shown = ''
      let lit = -1
      const draw = (local: number) => {
        const key = `${local.toFixed(3)}|${size}`
        if (key === shown) return
        shown = key
        const s = lineupAt(local)
        const b = bodiesAt(local - LINEUP_T.looks, ORDER.length, FILM_LOOKS)
        const looking = s.eye > 0.001
        // the name of the one looked at, lit; the names with the row, going with the title
        if (lit !== (looking ? b.at : -1)) {
          lit = looking ? b.at : -1
          names.current.forEach((n, i) => n?.classList.toggle('is-look', i === lit))
        }
        if (row.current) {
          const o = (s.others * s.names).toFixed(3)
          if (row.current.style.opacity !== o) row.current.style.opacity = o
        }
        // the bodies fading away under the end card's mark (the layer's paper stays: the card's ground)
        if (stage.current) {
          const o = (1 - s.gone).toFixed(3)
          if (stage.current.style.opacity !== o) stage.current.style.opacity = o
        }
        figs.forEach((f, i) => {
          const sway = ROW_HEADING + Math.sin(local * 0.5 + i * 0.9) * SWAY
          const side = (SECTION_BODIES as readonly number[]).includes(i)
          const h = side ? SIDE + (sway - SIDE) * s.turn : sway
          // the middle one turned square to the camera (its shoulders across, seen from above); the others sliding in
          f.heading = i === MIDDLE ? lerp(h, 0, s.square) : h
          f.pos.set(xs[i] + (xs[MIDDLE] - xs[i]) * s.merge[i], 0, 0)
          f.glow = 0
          f.dirty = true
        })
        // the section and its lines
        section.visible = s.section > 0.001
        pocheMat.opacity = s.section
        sets.forEach((set, k) => {
          set.set(s.sight.t[k], s.sight.o)
          const d = dashes[k]
          ;(d.material as THREE.LineDashedMaterial).opacity = s.sight.o * 0.8 * clamp01((s.sight.t[k] - DRAW_S) / 0.4)
        })
        line.visible = looking
        ;(line.material as THREE.LineDashedMaterial).opacity = 0.9 * s.eye
        line.position.y = eyeOf(ORDER[b.from]) + (eyeOf(ORDER[b.at]) - eyeOf(ORDER[b.from])) * b.k
        for (const cr of crowds) cr.sync()
        place(s.rise, s.close)
        // the shadows on the floor going as the camera comes in overhead, so the head and shoulders read alone under
        // the mark (from above, the key light's shadows run long across the frame)
        ;(floor.material as THREE.ShadowMaterial).opacity = FLOOR_SHADOW * (1 - s.close)
        // each body at its opacity: the two the match cut brings in, and each one fading into the middle body. Those
        // whole are drawn at once; each of the rest over them, alone, at its own (a lit body cannot simply be made
        // see-through: fadePass.ts)
        const alpha = ORDER.map((_, i) => (others.includes(i) ? s.others : 1) * s.shown[i])
        crowds.forEach((cr, i) => (cr.group.visible = alpha[i] >= 0.999))
        renderer.render(scene, camera)
        const part = alpha.map((a, i) => (a > 0.001 && a < 0.999 ? i : -1)).filter((i) => i >= 0)
        if (part.length) {
          for (const o of ground) o.visible = false
          for (const cr of crowds) cr.group.visible = false
          for (const i of part) {
            crowds[i].group.visible = true
            fade.render(scene, camera, alpha[i])
            crowds[i].group.visible = false
          }
          floor.visible = true
          section.visible = s.section > 0.001
          line.visible = looking
        }
        root.current?.classList.add('is-ready')
      }
      const off = reel.on('bodies', draw)
      done = () => {
        off()
        unfit()
        light.dispose()
        fade.dispose()
        for (const s of sets) s.dispose()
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
      <div className="bodies__stage" ref={stage}>
        <div className="bodies__host" ref={host} />
      </div>
      <div className="bodies__row" ref={row}>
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

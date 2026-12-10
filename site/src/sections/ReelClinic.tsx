import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { loadClinic, type Clinic } from '../data'
import { REEL_COPY } from '../library/copy'
import { clinicFilmAt, sightsOf } from '../library/clinicFilm'
import type { ReelHandle } from '../library/reel'
import { PALETTE } from '../palette'
import { openingAllows } from '../story/progress'
import { RENDERS, Stage } from '../story/stage'
import { SightSet, sightShared, type SightShared } from '../three/sightlines'
import { mountCanvas } from '../three/studio'
import { watchSize } from '../zoom'
import './clinic.css'

interface Props {
  reel: ReelHandle
  /** the stage wanted (in the film until its re-cut of 2026-12-09, once it had played on toward the clinic) */
  want: boolean
  /** the reader asks for less motion: the camera holds still (no drift) */
  reduced: boolean
}

/** s the stage goes on drawing after the film's time last moved while it is paused (sought to, or dragged): its
 *  figures settle where the state puts them; then it rests, drawing nothing */
const SETTLE_S = 1.2

/** px: a frame at most this wide is a phone's (clinic.css's container query): the picture in the middle, the words over
 *  it */
const NARROW = 560

/** the camera's shift (of the frame's width) from which the picture fades out across the words' whole column, and at
 *  which it is gone there: the shots that hold it right of the words (perceive, revise) and their shares; below it only
 *  the corner under the words fades (clinic.css), so the populate and the render shots keep their plan whole */
const MASK_FROM = 0.18
const MASK_FULL = 0.26

/** The film's second act (library/clinicFilm.ts), on one stage, the story's own (story/stage.ts), in one continuous
 *  shot: a brief typed into a box over the empty plan and the plan filling with people, tipped into 3D; the nurse at
 *  the front desk, her sightlines (three/sightlines.ts, the site's one way to draw what a figure sees) and the
 *  patient's routes, 0% of them seen; the wall opened for a counter, her lines across the waiting room, 45%; everyone
 *  back, rendered as people. The words over it are the film's (sections/Library.tsx); here only the brief's box and the
 *  two shares, which are part of the picture.
 *
 *  The stage is built only once the film plays on toward it (`want`), through the page's build queue (Stage.create,
 *  three/build.ts `queued`), and drawn only while its layer shows on the frame on the screen (the film's one loop calls
 *  it), and while paused only as long as its figures take to settle. Until 2026-12-08 it played the story's Perceive
 *  and Revise chapters alone, with v1's view cone and two stills (public/posters/reel/) under it until it was built.
 *  Out of the film since its re-cut of 2026-12-09 (library/reel.ts); kept, with its tests, should the film take it back. */
export default function ReelClinic({ reel, want, reduced }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const boxEl = useRef<HTMLDivElement>(null)
  const typedEl = useRef<HTMLSpanElement>(null)
  const sendEl = useRef<HTMLSpanElement>(null)
  const deskShare = useRef<HTMLDivElement>(null)
  const counterShare = useRef<HTMLDivElement>(null)
  const pctEl = useRef<HTMLSpanElement>(null)
  const stageRef = useRef<{ stage: Stage; desk: SightSet; counter: SightSet; shared: SightShared } | null>(null)
  /** the frame's shape, as last measured: wide or a phone's */
  const wideRef = useRef(true)
  /** the stage resized: drawn again, even paused */
  const resized = useRef(false)
  const live = useRef({ reduced })
  live.current = { reduced }

  // the box and the shares from the start, the stage's picture once it is built: the film's drawing of the clinic layer
  useEffect(() => {
    const was: Record<string, string> = {}
    /** a style written only when it changes */
    const put = (key: string, el: HTMLElement | null, v: number, lift = 0) => {
      const s = `${v.toFixed(3)}|${lift.toFixed(2)}`
      if (!el || was[key] === s) return
      was[key] = s
      el.style.opacity = v.toFixed(3)
      el.style.visibility = v > 0.001 ? 'visible' : 'hidden'
      el.style.transform = lift ? `translate3d(0, ${lift.toFixed(2)}px, 0)` : ''
    }
    let lastLocal = Number.NaN
    let settle = 0
    let drawn = false
    let pct = -1
    let typed = -1
    let pressed = ''
    const brief = REEL_COPY.brief
    const draw = (local: number, dt: number, frame: number) => {
      const c = clinicFilmAt(local, REEL_COPY.sight.pct, REEL_COPY.revise.pct)
      // the brief's box: in from a little below, its words typed, its button pressed, then gone
      put('box', boxEl.current, c.box, (1 - Math.min(1, c.box * 1.2)) * 10)
      const n = Math.round(brief.length * c.typed)
      if (n !== typed && typedEl.current) {
        typed = n
        typedEl.current.textContent = brief.slice(0, n)
      }
      const p = c.press > 0.5 ? 'is-pressed' : c.typed >= 1 ? 'is-ready' : ''
      if (p !== pressed && sendEl.current) {
        pressed = p
        sendEl.current.className = `clinic__send ${p}`
      }
      // the shares
      put('desk', deskShare.current, c.deskShare, (1 - c.deskShare) * 8)
      put('counter', counterShare.current, c.counterShare, (1 - c.counterShare) * 8)
      if (c.pct !== pct && pctEl.current) {
        pct = c.pct
        pctEl.current.textContent = String(c.pct)
      }
      // the picture fades out toward the words' whole column while the camera holds it right of them (the shares stand
      // at the column's foot); otherwise only in the corner the words take (clinic.css)
      const mask = (wideRef.current ? Math.max(0, Math.min(1, (c.s.cam.shift - MASK_FROM) / (MASK_FULL - MASK_FROM))) : 0).toFixed(3)
      if (was.mask !== mask) {
        was.mask = mask
        root.current?.style.setProperty('--clinic-mask', mask)
      }
      const built = stageRef.current
      if (!built) return
      // drawn while the film plays; paused, only while its figures settle after the time last moved
      if (local !== lastLocal || resized.current) {
        lastLocal = local
        resized.current = false
        settle = SETTLE_S
      }
      if (dt <= 0 && settle <= 0 && drawn) return
      const { stage, desk, counter } = built
      stage.reducedMotion = live.current.reduced
      desk.set(c.desk.t, c.desk.o)
      counter.set(c.counter.t, c.counter.o)
      // framed for the frame: no header over it; on a phone, in the middle under the words
      const cam = wideRef.current ? c.s.cam : { ...c.s.cam, shift: 0, dist: c.s.cam.dist * c.narrow.dist, lift: c.narrow.lift }
      // paused, no frame time is handed on: the stage's own pixel-ratio drop (stage.ts `adapt`) resizes the canvas,
      // which clears it, and a paused stage would rest on that empty frame
      const step = dt > 0 ? dt : Math.min(0.25, frame)
      // counted in the stage's own time, so a slow device's few long frames still let the figures settle all the way
      settle -= step
      stage.frame({ ...c.s, cam }, step, dt > 0 ? frame : 0)
      if (!drawn) {
        drawn = true
        requestAnimationFrame(() => root.current?.classList.add('is-ready'))
      }
    }
    return reel.on('clinic', draw)
  }, [reel])

  // the stage, once wanted (and once the page's opening allows), in the page's build queue
  useEffect(() => {
    if (!want) return
    let alive = true
    let stage: Stage | null = null
    let mount: ReturnType<typeof mountCanvas> | null = null
    let unfit: (() => void) | null = null
    let sets: SightSet[] = []
    ;(async () => {
      await openingAllows()
      const clinic = await loadClinic()
      const loader = new THREE.TextureLoader()
      const [fieldTex, pathTex, viewTex, ...renderTex] = await Promise.all([
        loader.loadAsync('/data/field.png'),
        loader.loadAsync('/data/path_activity.png'),
        loader.loadAsync('/data/exterior_visibility.png'),
        ...RENDERS.map((r) => loader.loadAsync(`/renders/${r.file}.png`)),
      ])
      if (!alive || !host.current || !overlay.current) {
        for (const t of [fieldTex, pathTex, viewTex, ...renderTex]) t.dispose()
        return
      }
      mount = mountCanvas(host.current, 'clinic__canvas')
      const built = await Stage.create(mount.canvas, overlay.current, clinic, { field: fieldTex, path: pathTex, view: viewTex }, renderTex)
      if (!alive || !host.current) {
        built.dispose()
        mount.release(built.renderer)
        return
      }
      stage = built
      // a window of its own, not the story's full screen; the paper all day (it never reaches the day)
      stage.panel = true
      stage.nights = false
      const lines = nurseLines(clinic)
      sets = [lines.desk, lines.counter]
      for (const s of sets) stage.scene.add(s.group)
      const box = host.current
      unfit = watchSize(box, () => {
        stage!.resize(box.clientWidth, box.clientHeight)
        lines.shared.uRes.value.set(box.clientWidth, box.clientHeight)
        lines.shared.uDpr.value = stage!.renderer.getPixelRatio()
        const frame = box.closest('.reel__frame')
        wideRef.current = (frame?.clientWidth ?? 0) > NARROW
        stage!.dock = 0
        resized.current = true
      })
      stageRef.current = { stage, desk: lines.desk, counter: lines.counter, shared: lines.shared }
    })().catch((err: unknown) => console.error('clinic', err))
    return () => {
      alive = false
      stageRef.current = null
      unfit?.()
      for (const s of sets) s.dispose()
      if (stage && mount) {
        stage.dispose()
        mount.release(stage.renderer)
      }
      root.current?.classList.remove('is-ready')
    }
  }, [want])

  const { sight, revise, brief } = REEL_COPY
  return (
    <div className="clinic" ref={root}>
      <div className="clinic__stage">
        <div className="clinic__host" ref={host} />
        <div className="clinic__overlay" ref={overlay} />
      </div>
      {/* the brief, typed into a box at the foot of the picture and sent */}
      <div className="clinic__box" ref={boxEl}>
        <span className="clinic__typed">
          <span ref={typedEl} />
          <span className="clinic__caret" />
        </span>
        <span className="clinic__send" ref={sendEl} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18">
            <path d="M12 19V6M6.5 11.5 12 6l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="visually-hidden">{brief}</span>
      </div>
      {/* the share from the desk, then from the counter, under the words */}
      <div className="plan__share clinic__share" ref={deskShare}>
        <p className="plan__who label">{sight.who}</p>
        <p className="plan__num">{sight.pct}%</p>
        <p className="plan__cap">{sight.cap}</p>
      </div>
      <div className="plan__share clinic__share" ref={counterShare}>
        <p className="plan__who label">{revise.who}</p>
        <p className="plan__num">
          <span ref={pctEl}>{sight.pct}</span>%
        </p>
        <p className="plan__cap">{revise.cap}</p>
      </div>
    </div>
  )
}

/** The nurse's two sets of sightlines (library/clinicFilm.ts `sightsOf`), from the desk and from the counter, in the
 *  site's one sightline look (three/sightlines.ts: thick lines from her eyes, a marker where each lands), in the ink */
function nurseLines(clinic: Clinic) {
  const shared = sightShared(new THREE.Color(PALETTE.signalDeep), new THREE.Color(PALETTE.paper))
  return {
    shared,
    desk: new SightSet(sightsOf(clinic, 'desk'), shared),
    counter: new SightSet(sightsOf(clinic, 'counter'), shared),
  }
}

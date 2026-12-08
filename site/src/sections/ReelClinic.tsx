import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { loadClinic } from '../data'
import { REEL_COPY } from '../library/copy'
import { clinicAt, REEL, type ReelHandle } from '../library/reel'
import { openingAllows } from '../story/progress'
import { stateAt } from '../story/script'
import { RENDERS, Stage } from '../story/stage'
import { mountCanvas } from '../three/studio'
import { watchSize } from '../zoom'
import './clinic.css'

interface Props {
  reel: ReelHandle
  /** the reel has come far enough on toward the clinic (library/reel.ts CLINIC_WARM_T): the stage is built */
  want: boolean
  /** the reader asks for less motion: the camera holds still (no drift) */
  reduced: boolean
}

/** s the stage goes on drawing after the reel's time last moved while it is paused (sought to, or dragged): its
 *  figures settle where the state puts them; then it rests, drawing nothing */
const SETTLE_S = 1.2

/** px: a frame at most this wide is a phone's (clinic.css's container query): the stage between the line and the share */
const NARROW = 560
/** The camera on the story's shots (script.ts S.perceive, S.revise), for the frame: on a wide frame the picture moved
 *  right of the words' column (a share of the frame's width, as the story's `shift` moves it right of its copy) and
 *  stood back a little so the routes' far ends stay in; on a phone, in the middle of its strip, a little closer (the
 *  stage already stands back to fit a strip that is wider than it is tall). */
const SHOT = { wide: { shift: 0.27, dist: 1.12 }, narrow: { shift: 0, dist: 0.95 } }

/** the clinic layer's seconds at Revise's start (from Sight's), where its poster and words change */
const REVISE_AT = REEL.find((s) => s.id === 'revise')!.from - REEL.find((s) => s.id === 'sight')!.from

/** The reel's last two scenes (library/reel.ts), on one stage: the story's own (story/stage.ts), drawing the states
 *  its script (story/script.ts) keys to the Perceive and Revise chapters, played by the reel's clock (`clinicAt`)
 *  rather than the scroll. Sight: the nurse at the clinic's front desk, her view and the patient's routes, solid where
 *  she sees them, and the share she sees, 0%. Revise: the wall between reception and the waiting room taken out, a
 *  counter in the opening, the routes seen again, 45%. The words come from the chapters' own (Story.tsx), as captions
 *  in the reel's style, the share as the access plan sets its own.
 *
 *  The stage is built only once the reel plays on toward it (`want`, after the bodies' scene is well under way; so
 *  never during the page's opening) through the page's build queue (Stage.create, three/build.ts `queued`), and drawn
 *  only while its layer shows on the frame on the screen (the reel's one loop calls it), and while paused only as long
 *  as its figures take to settle. Until it is drawn, each scene shows its still (public/posters/reel/, taken from the
 *  page itself by scripts/export_reel_posters.mjs) under the same words. */
export default function ReelClinic({ reel, want, reduced }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const sightLine = useRef<HTMLParagraphElement>(null)
  const sightShare = useRef<HTMLDivElement>(null)
  const reviseLine = useRef<HTMLParagraphElement>(null)
  const reviseShare = useRef<HTMLDivElement>(null)
  const pctEl = useRef<HTMLSpanElement>(null)
  const keyEl = useRef<HTMLParagraphElement>(null)
  const stageRef = useRef<Stage | null>(null)
  /** the frame's shape, as last measured: wide or a phone's */
  const wideRef = useRef(true)
  /** the stage resized: drawn again, even paused */
  const resized = useRef(false)
  const live = useRef({ reduced })
  live.current = { reduced }

  // the words from the start, the stage's picture once it is built: the reel's drawing of the clinic layer
  useEffect(() => {
    const was: Record<string, string> = {}
    /** a style written only when it changes */
    const put = (key: string, el: HTMLElement | null, v: number) => {
      const s = v.toFixed(3)
      if (!el || was[key] === s) return
      was[key] = s
      el.style.opacity = s
      el.style.visibility = v > 0.001 ? 'visible' : 'hidden'
    }
    let lastLocal = Number.NaN
    let settle = 0
    let drawn = false
    let revise: boolean | null = null
    let pct = -1
    const draw = (local: number, dt: number, frame: number) => {
      const c = clinicAt(local, REEL_COPY.sight.pct, REEL_COPY.revise.pct)
      put('sightLine', sightLine.current, c.sight)
      put('sightShare', sightShare.current, c.sight * c.seen)
      put('reviseLine', reviseLine.current, c.revise)
      put('reviseShare', reviseShare.current, c.revise)
      put('key', keyEl.current, c.key)
      if (c.pct !== pct && pctEl.current) {
        pct = c.pct
        pctEl.current.textContent = String(c.pct)
      }
      const r = local >= REVISE_AT
      if (r !== revise) {
        revise = r
        root.current?.classList.toggle('is-revise', r)
      }
      const st = stageRef.current
      if (!st) return
      // drawn while the reel plays; paused, only while its figures settle after the time last moved
      if (local !== lastLocal || resized.current) {
        lastLocal = local
        resized.current = false
        settle = SETTLE_S
      }
      if (dt <= 0 && settle <= 0 && drawn) return
      settle -= frame
      st.reducedMotion = live.current.reduced
      const s = stateAt(c.p)
      // framed for the frame: no header over it, the words' column beside it on a wide one
      const shot = wideRef.current ? SHOT.wide : SHOT.narrow
      // paused, no frame time is handed on: the stage's own pixel-ratio drop (stage.ts `adapt`) resizes the canvas, which
      // clears it, and a paused stage would rest on that empty frame
      const step = dt > 0 ? dt : Math.min(0.05, frame)
      st.frame({ ...s, cam: { ...s.cam, shift: shot.shift, lift: 0, dist: s.cam.dist * shot.dist } }, step, dt > 0 ? frame : 0)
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
      const box = host.current
      unfit = watchSize(box, () => {
        stage!.resize(box.clientWidth, box.clientHeight)
        // wide: the stage is the whole frame, the reel's controls along its foot kept clear (`dock`)
        const frame = box.closest('.reel__frame')
        const controls = frame?.querySelector<HTMLElement>('.reel__controls')
        wideRef.current = (frame?.clientWidth ?? 0) > NARROW
        stage!.dock = wideRef.current && controls ? Math.max(0, box.clientHeight - controls.offsetTop) : 0
        resized.current = true
      })
      stageRef.current = stage
    })().catch((err: unknown) => console.error('clinic', err))
    return () => {
      alive = false
      stageRef.current = null
      unfit?.()
      if (stage && mount) {
        stage.dispose()
        mount.release(stage.renderer)
      }
      root.current?.classList.remove('is-ready')
    }
  }, [want])

  const { sight, revise, routes } = REEL_COPY
  return (
    <div className="clinic" ref={root}>
      <div className="clinic__stage">
        <ClinicPoster id="sight" />
        <ClinicPoster id="revise" />
        <div className="clinic__host" ref={host} />
        <div className="clinic__overlay" ref={overlay} />
      </div>
      {/* each scene's line, one over the other, and its share, one over the other */}
      <p className="reel__caption clinic__line" ref={sightLine}>
        {sight.line[0]} <span className="soft">{sight.line[1]}</span>
      </p>
      <p className="reel__caption clinic__line" ref={reviseLine}>
        {revise.line[0]} <span className="soft">{revise.line[1]}</span>
      </p>
      <div className="plan__share clinic__share" ref={sightShare}>
        <p className="plan__who label">{sight.who}</p>
        <p className="plan__num">{sight.pct}%</p>
        <p className="plan__cap">{sight.cap}</p>
      </div>
      <div className="plan__share clinic__share" ref={reviseShare}>
        <p className="plan__who label">{revise.who}</p>
        <p className="plan__num">
          <span ref={pctEl}>{sight.pct}</span>%
        </p>
        <p className="plan__cap">{revise.cap}</p>
      </div>
      <p className="clinic__key" ref={keyEl}>
        <span>
          <i className="clinic__seen" /> {routes.seen}
        </span>
        <span>
          <i className="clinic__unseen" /> {routes.unseen}
        </span>
      </p>
    </div>
  )
}

/** A scene's still, under the stage until it is drawn: the wide frame's, or the phone's (the frame 4:5 under 640 px) */
function ClinicPoster({ id }: { id: 'sight' | 'revise' }) {
  return (
    <picture className={`clinic__poster clinic__poster--${id}`}>
      <source media="(max-width: 640px)" srcSet={`/posters/reel/${id}-phone.webp`} />
      <img src={`/posters/reel/${id}.webp`} alt="" loading="lazy" decoding="async" />
    </picture>
  )
}

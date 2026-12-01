import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Aborted, makeCtx, release, turnAfter, untilHurried, type DemoApp } from './engine'
import { Intro } from './Intro'
import { DEMO_PLAN, STEPS } from './script'

// each step's last full run (ms), by step id, kept in this browser so the progress bar learns the real pace
// (a convenience: without storage the script's guesses are used)
const TIMES = 'ke.demo.ms'
function readTimes(): Record<string, number> {
  try {
    const t: unknown = JSON.parse(localStorage.getItem(TIMES) ?? '{}')
    return t && typeof t === 'object' ? (t as Record<string, number>) : {}
  } catch {
    return {}
  }
}
function writeTimes(t: Record<string, number>) {
  try {
    localStorage.setItem(TIMES, JSON.stringify(t))
  } catch {
    // not kept: the next load guesses again
  }
  return t
}

// each run on the browser's performance timeline (DevTools > Performance > Timings): `demo <step>` from its
// start to its end, `(hurried)` when it was left before it was done
function measure(id: string, start: number, hurried: boolean) {
  try {
    performance.measure(`demo ${id}${hurried ? ' (hurried)' : ''}`, { start, end: performance.now() })
  } catch {
    // no User Timing: nothing to show
  }
}

/** The live demo (ADR 0115): a card over the canvas with the step's title and text, Back / Replay / Next, and
 *  the fake cursor that plays the step on the workbench as it opens. Keys, for a presenter's clicker too:
 *  → / PageDown next, ← / PageUp back, Esc closes. The card drags out of the way, from anywhere but its
 *  buttons, while a step plays too. */
export function Demo({ app, onClose }: { app: () => DemoApp; onClose: () => void }) {
  const [at, setAt] = useState(0)
  // the opening title sheet (Intro, ADR 0122) shown first; the walkthrough starts once it is begun
  const [began, setBegan] = useState(false)
  // behind the title sheet, the workbench brought to the demo's start and its plan opened, so the plan is
  // loaded and fitted by the time Begin is clicked (ADR 0123); `planReady` once it is
  const [planReady, setPlanReady] = useState(false)
  useEffect(() => {
    const a = app()
    a.reset()
    a.openPlan(DEMO_PLAN)
    const poll = setInterval(() => {
      const s = app().state
      // opened right after the page loads, the workbench's random start plan (App, once the plan list arrives)
      // can replace the demo's: ask for it again
      if (s.planId !== DEMO_PLAN) return app().openPlan(DEMO_PLAN)
      if (!s.ready) return
      setPlanReady(true)
      clearInterval(poll)
    }, 150)
    return () => clearInterval(poll)
  }, [app])
  // a run is one opening of a step (Next, Back or Replay; each its own, so a step come back to is not taken
  // for done by its last run); it has finished, or failed, once `done` / `failed` say so
  const [opens, setOpens] = useState(0)
  const run = `${at}:${opens}`
  const [done, setDone] = useState<string | null>(null)
  const [failed, setFailed] = useState<{ run: string; message: string } | null>(null)
  const [offsets, setOffsets] = useState({ corner: { dx: 0, dy: 0 }, center: { dx: 0, dy: 0 } })
  const cursor = useRef<HTMLDivElement>(null)
  const caption = useRef<HTMLDivElement>(null)
  const ring = useRef<HTMLDivElement>(null)
  const step = STEPS[at]
  const last = at === STEPS.length - 1
  // how long each step's last full run took here (ms), for the progress bar; the script's guess until then
  const [timed, setTimed] = useState(readTimes)
  const expected = timed[step.id] ?? step.ms
  const state = failed?.run === run ? 'failed' : done === run ? 'done' : 'playing'

  // each run plays its step, from the view the demo was written for (the plan glided back to its fit, however
  // it was zoomed or panned meanwhile). A new one (Next, Back, Replay) before the last is done makes the last
  // finish at once (ADR 0121: no glides or pauses, only the workbench's own work waited on), and plays once it
  // has, so the workbench is where the step opened expects it and the demo never trails behind the clicks.
  // Close stops every run where it is.
  // A run left before it has even started (several clicks while one step finishes) is skipped, not queued:
  // every run brings the workbench to its own start (script.ts), so only the run under way is finished
  // (ADR 0150) and the step opened last plays right after it.
  const chain = useRef<Promise<void>>(Promise.resolve())
  const live = useRef(new Set<AbortController>())
  useEffect(() => {
    if (!began) return
    const ctl = new AbortController()
    const hurry = new AbortController()
    live.current.add(ctl)
    const dom = { cursor: cursor.current!, caption: caption.current!, ring: ring.current! }
    const ctx = makeCtx(dom, ctl.signal, app, hurry.signal)
    const before = chain.current
    const id = STEPS[at].id
    // what the workbench plays for the step (the renders' playback) ends with the hurry, as the cursor's glides do
    hurry.signal.addEventListener('abort', () => app().hurry(), { once: true })
    let start = 0
    // a run the tab was hidden during is not the step's pace either (its frames and timers held back)
    let unseen = document.visibilityState === 'hidden'
    const seen = () => {
      if (document.visibilityState === 'hidden') unseen = true
    }
    document.addEventListener('visibilitychange', seen)
    const play = async () => {
      await turnAfter(before, ctl.signal, hurry.signal) // the step left before it was done, finishing
      start = performance.now()
      // the plan glided back to its fit (unless the step goes on from the one before's view); a step left
      // meanwhile does not wait for the glide
      if (!STEPS[at].keepView) await untilHurried(app().restoreView(), hurry.signal)
      if (ctl.signal.aborted) throw new Aborted()
      await STEPS[at].run(ctx)
    }
    const played = play()
    chain.current = played.then(
      () => {},
      () => {},
    )
    played
      .then(
        () => {
          measure(id, start, hurry.signal.aborted)
          if (hurry.signal.aborted) return // finished early: not a step's real pace, nor its card's any more
          setDone(run)
          if (!unseen) setTimed((t) => writeTimes({ ...t, [id]: Math.round(performance.now() - start) }))
        },
        (e: unknown) => {
          if (start) measure(id, start, hurry.signal.aborted)
          if (e instanceof Aborted) return
          // a step left early that stopped on an error: its card is gone, so the console says so
          if (hurry.signal.aborted) return console.info(`demo: "${id}", left early, stopped:`, e)
          setFailed({ run, message: e instanceof Error ? e.message : String(e) })
          setDone(run)
        },
      )
      .finally(() => {
        live.current.delete(ctl)
        document.removeEventListener('visibilitychange', seen)
      })
    return () => hurry.abort()
  }, [at, run, app, began])
  useEffect(() => {
    const runs = live.current
    return () => {
      for (const c of runs) c.abort()
      release()
    }
  }, [])

  const open = (i: number) => {
    setAt(i)
    setOpens((n) => n + 1)
  }
  const next = () => (last ? onClose() : open(at + 1))
  const back = () => at > 0 && open(at - 1)
  const keys = useRef({ next, back, onClose })
  useEffect(() => {
    keys.current = { next, back, onClose }
  })
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'Escape') return keys.current.onClose()
      const t = e.target
      if (t instanceof Element && t.closest('input, select, textarea, [contenteditable="true"]')) return
      const go =
        e.key === 'ArrowRight' || e.key === 'PageDown'
          ? keys.current.next
          : e.key === 'ArrowLeft' || e.key === 'PageUp'
            ? keys.current.back
            : null
      if (!go) return
      e.preventDefault()
      go()
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])

  // the card dragged out of the way, from anywhere but its buttons, kept inside the canvas; the corner and the
  // centre placements each keep where they were put. Only the real pointer drags it: the fake cursor's events
  // (untrusted, sent to the page as it plays) neither move it nor end the drag, so the step plays on
  const place = step.place ?? 'corner'
  const offset = offsets[place]
  const card = useRef<HTMLDivElement>(null)
  const grab = (e: ReactPointerEvent) => {
    if (!e.isTrusted || e.button !== 0 || (e.target as Element).closest('button')) return
    const el = card.current
    const frame = el?.offsetParent?.getBoundingClientRect()
    if (!el || !frame) return
    e.preventDefault() // no text selected while dragging
    const r = el.getBoundingClientRect()
    // the card's box with no offset, and how far it may move each way
    const base = { l: r.left - offset.dx, t: r.top - offset.dy }
    const M = 8 // px kept clear of the canvas's edges
    const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))
    const from = { x: e.clientX - offset.dx, y: e.clientY - offset.dy }
    const move = (m: PointerEvent) => {
      if (!m.isTrusted) return
      const dx = clamp(m.clientX - from.x, frame.left + M - base.l, frame.right - M - r.width - base.l)
      const dy = clamp(m.clientY - from.y, frame.top + M - base.t, frame.bottom - M - r.height - base.t)
      setOffsets((o) => ({ ...o, [place]: { dx, dy } }))
    }
    const up = (u: PointerEvent) => {
      if (!u.isTrusted) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      el.classList.remove('dragging')
    }
    el.classList.add('dragging')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  if (!began) return <Intro ready={planReady} onBegin={() => setBegan(true)} onClose={onClose} />
  return (
    <>
      <div
        ref={card}
        className={`demo-card${place === 'center' ? ' center' : ''}`}
        style={{ translate: `${offset.dx}px ${offset.dy}px` }}
        role="dialog"
        aria-label={`Demo: ${step.title}`}
        onPointerDown={grab}
      >
        {/* the step's progress: fills over its expected time while the cursor plays, full and solid once it is
            done (the workbench is free to use, or Next), red if the step stopped on an error */}
        <div
          key={run}
          className={`demo-progress ${state}`}
          role="progressbar"
          aria-label="Step progress"
          aria-valuetext={state}
        >
          <i style={{ animationDuration: `${expected}ms` }} />
        </div>
        <div className="demo-head">
          <span className="demo-count mono">
            {at + 1} / {STEPS.length}
          </span>
          <span className={`demo-state ${state}`}>
            {state === 'playing' ? 'playing…' : state === 'done' ? '✓ ready' : 'stopped'}
          </span>
          <button className="demo-x" onClick={onClose} aria-label="Close the demo" title="Close (Esc)">
            ×
          </button>
        </div>
        <h2 className="demo-title">{step.title}</h2>
        <p className="demo-text">{step.text}</p>
        {step.cite && (
          <div className="demo-cite">
            {step.cite.map((ref) => (
              <cite key={ref}>{ref.split('*').map((piece, i) => (i % 2 ? <i key={i}>{piece}</i> : piece))}</cite>
            ))}
          </div>
        )}
        {failed?.run === run && <p className="demo-error">{failed.message}</p>}
        <div className="demo-actions">
          <button className="demo-back" onClick={back} disabled={at === 0} title="Back (←)">
            Back
          </button>
          <button
            className="demo-replay"
            onClick={() => open(at)}
            title="Play this step again"
            aria-label="Replay this step"
          >
            ↻
          </button>
          <span className="demo-dots" aria-hidden>
            {STEPS.map((s, i) => (
              <i key={s.id} className={i === at ? 'on' : i < at ? 'seen' : ''} />
            ))}
          </span>
          <button
            className={`primary demo-next${state === 'done' ? ' ready' : ''}`}
            onClick={next}
            title={last ? 'Finish (→)' : 'Next (→)'}
          >
            {last ? 'Finish' : 'Next'}
          </button>
        </div>
      </div>
      {createPortal(
        <div className="demo-layer" aria-hidden>
          <div className="demo-ring" ref={ring} />
          <div className="demo-cursor" ref={cursor}>
            <svg width="22" height="22" viewBox="0 0 22 22">
              <path
                d="M3 2.5l14.5 8.2-6.3 1.4 3.6 6.6-2.6 1.4-3.6-6.6L4 18z"
                fill="#111"
                stroke="#fff"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div className="demo-caption mono" ref={caption} />
        </div>,
        document.body,
      )}
    </>
  )
}

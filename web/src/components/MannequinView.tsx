import { useEffect, useRef, useState } from 'react'
import type { Grabbed, PoseOptions } from '../mannequin/poser'
import { postureKey, type Posture } from '../mannequin/posture'
import type { Stage } from '../mannequin/stage'
import { sharedStage } from '../mannequin/viewer'
import type { UserTypeId } from '../userTypes'
import { RedoIcon, UndoIcon } from './icons'

/** The turns offered before a part is grabbed: the body's. */
const BODY_AXES: Grabbed['axes'] = { z: 'bend', x: 'tilt', y: 'turn' }
const AXES = ['y', 'z', 'x'] as const // turn, bend, tilt (ADR 0070)

/** Seeds card window (ADR 0053, 0054): the mannequin (mannequin.js) of a selected seed with a participant
 *  type, with its height and shoulder width; of several selected, one picked at random (App).
 *  Its parts are always in material-ID colours; debug view colours only the plan figures (ADR 0057, 0068).
 *  Drag a part to pose it (mannequin.js's posture editor: the axis to turn about, inverse kinematics and
 *  biological constraints; its posture, figure and move controls are left out for now); drag beside the
 *  figure to turn the view; pinch / wheel zoom and two-finger scroll pan as on the plan; double-click
 *  resets the view. The posture shown is `pose`; posing reports the new one to `onPose` (ADR 0055: every
 *  selected seed takes it, and their plan figures follow it), as does Reset pose (null). Undo and redo
 *  (buttons, or Ctrl / Cmd + Z, Ctrl / Cmd + Shift + Z and Ctrl + Y) step through the poses set (App keeps
 *  the history, ADR 0061). Loaded on demand (three.js). */
export default function MannequinView({
  type,
  height,
  pose,
  onPose,
  history,
}: {
  type: UserTypeId
  /** Its standing height (m, ADR 0070). */
  height: number
  /** The posture shown (null: the default one). */
  pose: Posture | null
  /** `done`: the drag (or reset) that set `pose` has ended, so the next posing starts a new step. */
  onPose: (pose: Posture | null, done: boolean) => void
  /** The posing history (ADR 0061): undo and redo, each null when there is nothing to step to. */
  history: { undo: (() => void) | null; redo: (() => void) | null }
}) {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  // the posture last reported, so it is not put back on the figure when it returns as `pose`; and the
  // current onPose, for the stage made once
  const said = useRef({ key: postureKey(pose), onPose })
  useEffect(() => {
    said.current.onPose = onPose
  }, [onPose])
  const tell = (p: Posture | null, done: boolean) => {
    said.current.key = postureKey(p)
    said.current.onPose(p, done)
  }
  // undo / redo keys while the viewer is shown, unless typing in a field
  const steps = useRef(history)
  useEffect(() => {
    steps.current = history
  }, [history])
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const t = e.target
      if (t instanceof Element && t.closest('input, select, textarea, [contenteditable="true"]')) return
      const k = e.key.toLowerCase()
      const step =
        k === 'z' ? (e.shiftKey ? steps.current.redo : steps.current.undo) : k === 'y' ? steps.current.redo : undefined
      if (step === undefined) return
      e.preventDefault()
      step?.()
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])
  const key = postureKey(pose)
  const [held, setHeld] = useState<(Grabbed & { type: UserTypeId }) | null>(null)
  const [opts, setOpts] = useState<PoseOptions>({ ik: false, constraints: true, mode: 'y' })
  useEffect(() => {
    const { stage: s, root, on } = sharedStage()
    on.grab = (g, type) => setHeld({ ...g, type })
    on.pose = (p, final) => tell(p, final)
    host.current!.appendChild(root)
    s.attach()
    stage.current = s
    return () => {
      stage.current = null
      s.detach()
      root.remove()
    }
  }, [])
  useEffect(() => {
    said.current.key = postureKey(pose)
    stage.current?.show(type, height, pose)
  }, [type, height]) // eslint-disable-line react-hooks/exhaustive-deps -- a new pose alone is the effect below
  useEffect(() => {
    if (key === said.current.key) return // the posture posing just gave
    said.current.key = key
    stage.current?.setPose(pose)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- `key` stands for `pose`
  useEffect(() => stage.current?.pose(opts), [opts])
  const grabbed = held?.type === type ? held : null // a part of the figure shown
  const axes = grabbed?.axes ?? BODY_AXES
  return (
    <div className="mannequin">
      <div
        ref={host}
        className="mannequin-canvas"
        title="Drag a part of the mannequin to pose it; drag beside it to turn the view; pinch or wheel zooms at the cursor, a two-finger scroll or right drag pans; double-click resets the view"
      />
      <div className="pose">
        {/* the part grabbed, and reset pose once posed (ADR 0072: no prompt while neither) */}
        {(grabbed || pose) && (
          <div className="pose-head">
            <span className="mono muted">{grabbed?.label}</span>
            <span className="pose-steps">
              {pose && (
                <button
                  className="more-toggle reset-pose"
                  onClick={() => {
                    tell(null, true)
                    stage.current?.setPose(null)
                    stage.current?.resetView()
                  }}
                  title="Return the selected seeds to the default standing posture, and the view to the start"
                >
                  reset pose
                </button>
              )}
            </span>
          </div>
        )}
        <div className="chips">
          {AXES.map((a) => (
            <label
              key={a}
              className={`chip${opts.mode === a ? ' on' : ''}${axes[a] ? '' : ' na'}`}
              title={
                axes[a]
                  ? 'The axis a drag turns the part about; with none chosen, the mouse button chooses (left, right, middle)'
                  : `${grabbed?.label ?? 'This part'} does not turn this way`
              }
            >
              <input
                type="checkbox"
                checked={opts.mode === a}
                onChange={() => setOpts({ ...opts, mode: opts.mode === a ? null : a })}
              />
              {axes[a] || 'n/a'}
            </label>
          ))}
          <button
            className="chip step"
            disabled={!history.undo}
            onClick={() => history.undo?.()}
            title="Undo the last pose change (Ctrl / Cmd + Z)"
            aria-label="Undo pose"
          >
            <UndoIcon />
          </button>
          <button
            className="chip step"
            disabled={!history.redo}
            onClick={() => history.redo?.()}
            title="Redo the pose change undone (Ctrl / Cmd + Shift + Z, or Ctrl + Y)"
            aria-label="Redo pose"
          >
            <RedoIcon />
          </button>
        </div>
        <label className="check-row" title="Keep every part within the turns a body can make">
          <input
            type="checkbox"
            checked={opts.constraints}
            onChange={(e) => setOpts({ ...opts, constraints: e.target.checked })}
          />
          <span>Biological constraints</span>
        </label>
        <label className="check-row" title="Turn the parts above the one dragged too, up to the torso or pelvis">
          <input type="checkbox" checked={opts.ik} onChange={(e) => setOpts({ ...opts, ik: e.target.checked })} />
          <span>Inverse kinematics</span>
        </label>
      </div>
    </div>
  )
}

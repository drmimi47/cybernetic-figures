import { useEffect, useRef, useState } from 'react'
import type { VisionField } from '../api'
import type { Axis, Handle, PoseOptions, Selected } from '../mannequin/poser'
import { postureKey, type Posture } from '../mannequin/posture'
import type { ViewerStage } from '../mannequin/stage'
import { sharedStage } from '../mannequin/viewer'
import { RINGS } from '../rings'
import type { UserTypeId } from '../userTypes'
import { RedoIcon, UndoIcon } from './icons'

const KEY: Axis[] = ['y', 'z', 'x'] // the gumball key's order: turn, bend, tilt (ADR 0070)
// which way each axis turns a part, telling apart two turns of one name (the head's tilts, ADR 0081)
const WAY: Record<Axis, string> = { x: 'to the side', y: 'about its length', z: 'forward and back' }

/** The Participant type card's viewer (ADR 0053, 0054, 0072): the mannequin (mannequin.js) of a selected seed
 *  with a participant type, at its height; of several selected, one picked at random (App).
 *  It is white with its ball joints black (ADR 0081). Above
 *  it stands the camera that draws its plan figure, drawn as Blender draws one, shown only (ADR 0084); from
 *  its eyes spreads its field of view, as the plan's is cast, following the head as it is posed (ADR 0086).
 *  Click a part to pose it with a gumball (ADR 0079, 0081; mannequin.js's posture editor, with its inverse
 *  kinematics and biological constraints): drag a ring to turn the part about that axis, or the outer ring
 *  to spin it in the view; a key under the viewer names each ring's turn for the part. Any other drag orbits
 *  the view, and the wheel, the trackpad and keys move it as in Blender (stage.ts, navigation.ts, ADR 0085);
 *  a click beside the figure selects nothing and a double-click there returns to the starting view. The
 *  posture shown is `pose`; posing reports the new one to `onPose` (ADR 0055: every selected seed takes it,
 *  and their plan figures follow it), as does Reset pose (null). Undo and redo (buttons, or Ctrl / Cmd + Z,
 *  Ctrl / Cmd + Shift + Z and Ctrl + Y) step through the poses set (App keeps the history, ADR 0061). Loaded
 *  on demand (three.js). */
export default function MannequinView({
  type,
  height,
  pose,
  onPose,
  history,
  vision,
  viewColour,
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
  /** The visual field the field of view is drawn with (null: not known yet). */
  vision: VisionField | null
  /** The participant's field-of-view colour on the plan (CSS hsl), so its view here reads as the same one. */
  viewColour: string | null
}) {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<ViewerStage | null>(null)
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
  const [selected, setSelected] = useState<(Selected & { type: UserTypeId }) | null>(null)
  const [handle, setHandle] = useState<Handle | null>(null) // under the cursor or held
  const [opts, setOpts] = useState<PoseOptions>({ ik: false, constraints: true })
  useEffect(() => {
    const { stage: s, root, on } = sharedStage()
    on.select = (p, type) => setSelected(p && { ...p, type })
    on.handle = setHandle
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
  // the plan camera above the figure, shown or not; kept by the stage for the page, so it holds from one seed
  // to the next (ADR 0085)
  const [camera, setCamera] = useState(() => sharedStage().stage.cameraShown())
  useEffect(() => stage.current?.showCamera(camera), [camera])
  // the field of view from the eyes, likewise
  const [view, setView] = useState(() => sharedStage().stage.viewShown())
  useEffect(() => stage.current?.showView(view), [view])
  // the body's cylinders that hide part of it, likewise
  const [blockers, setBlockers] = useState(() => sharedStage().stage.blockersShown())
  useEffect(() => stage.current?.showBlockers(blockers), [blockers])
  useEffect(() => {
    if (vision) stage.current?.vision(vision)
  }, [vision])
  useEffect(() => stage.current?.viewColour(viewColour), [viewColour])
  const part = selected?.type === type ? selected : null // a part of the figure shown
  return (
    <div className="mannequin">
      <div
        ref={host}
        className="mannequin-canvas"
        title="The camera above the mannequin draws its figure on the plan, seen from straight above. Click a part to pose it: drag a coloured ring to turn it about that axis, or the outer ring to spin it in the view. Drag anywhere else to orbit; Shift + drag, a right drag or a two-finger scroll pans; the wheel or a pinch zooms toward the point under the cursor; Ctrl + drag zooms too. Keys: Home frames the figure, F the selected part; 1 front, 3 side, 7 above (again for the opposite), 0 through the plan camera; 2 4 6 8 orbit, + and − zoom. Double-click beside the figure for the starting view"
      />
      <div className="pose">
        {/* the part selected (or how to select one), reset pose once posed, and the posing history */}
        <div className="pose-head">
          <span className={`mono${part ? '' : ' muted'}`}>{part ? part.label : 'Click a part to pose it'}</span>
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
          </span>
        </div>
        {/* the gumball's key: each ring's colour and the turn it makes on this part, lit under the cursor, faint
            where biological constraints hold the part still */}
        {part && (
          <ul className="gumball-key">
            {KEY.map((a) => {
              const locked = opts.constraints && part.locked[a]
              return (
                <li
                  key={a}
                  className={`${handle === a ? 'on' : ''}${locked ? ' locked' : ''}`}
                  title={
                    locked
                      ? `Biological constraints keep the ${part.label.toLowerCase()} from turning ${WAY[a]}; untick them to turn it this way`
                      : `Drag this ring to ${part.axes[a]} the part ${WAY[a]}`
                  }
                >
                  <i style={{ borderColor: RINGS[a] }} />
                  {part.axes[a]}
                </li>
              )
            })}
            <li className={handle === 'spin' ? 'on' : ''} title="Drag the outer ring to turn the part in the view">
              <i style={{ borderColor: RINGS.spin }} />
              spin
            </li>
          </ul>
        )}
        <label
          className="check-row"
          title="Keep every part within the turns a body can make; off, every ring turns its part any way"
        >
          <input
            type="checkbox"
            checked={opts.constraints}
            onChange={(e) => setOpts({ ...opts, constraints: e.target.checked })}
          />
          <span>Biological constraints</span>
        </label>
        <label
          className="check-row"
          title="A ring dragged turns the parts above the selected one too, up to the torso or pelvis, so the point held follows the cursor; off, only the selected part turns"
        >
          <input type="checkbox" checked={opts.ik} onChange={(e) => setOpts({ ...opts, ik: e.target.checked })} />
          <span>Inverse kinematics</span>
        </label>
        <label
          className="check-row"
          title="Show the camera above the mannequin, the one that draws its figure on the plan from straight above"
        >
          <input type="checkbox" checked={camera} onChange={(e) => setCamera(e.target.checked)} />
          <span>Show camera</span>
        </label>
        <label
          className="check-row"
          title="Show the mannequin's field of view from its eyes, in its colour on the plan: faint where one eye sees, stronger where both do, stopped by its own body and the floor. It turns, nods and tilts with the head, as the field on the plan does"
        >
          <input type="checkbox" checked={view} onChange={(e) => setView(e.target.checked)} />
          <span>Show view</span>
        </label>
        <label
          className="check-row"
          title="Show what blocks the mannequin's view: the two cylinders its field of view is cut by, a torso up to the shoulders and a neck up to the eyes, the same on the plan. They stand upright on the body's axis and are seen through the figure; a raised arm or a bent back is not in them"
        >
          <input type="checkbox" checked={blockers} onChange={(e) => setBlockers(e.target.checked)} />
          <span>Show what blocks the view</span>
        </label>
      </div>
    </div>
  )
}

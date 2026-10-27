import { useState } from 'react'
import { feetInches, fromIn, toIn } from '../units'

// slider range and step, inches of standing height (ADR 0070): a small child to a tall adult
const MIN = 36,
  MAX = 84,
  STEP = 0.5

/** A participant's standing height (ADR 0070), which their mannequin is fitted to (in the viewer and on
 *  the plan; its eyes, for its field of view). Dragging moves the readout; the new height is set when the
 *  slider is let go, so the figures are redrawn once. */
export function BodyHeight({ height, onHeight }: { height: number; onHeight: (m: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null) // inches, while dragging

  const value = draft ?? toIn(height)
  const commit = () => {
    if (draft === null) return
    setDraft(null)
    onHeight(fromIn(draft))
  }
  return (
    <label
      className="slider-row shoulder body-height"
      title="Standing height of the participants (each type's mean by default): their mannequins are fitted to it, and with FOV on their eyes see from its eye height. The selected ones change when you let go, or the next Generate places them at this height"
    >
      <span className="eyebrow">body height</span>
      <input
        type="range"
        min={MIN}
        max={MAX}
        step={STEP}
        value={value}
        onChange={(e) => setDraft(+e.target.value)}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span className="mono readout">{feetInches(fromIn(value))}</span>
    </label>
  )
}

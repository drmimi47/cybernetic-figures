import { useState } from 'react'
import { feetInches, fromIn, toIn } from '../units'

// slider range and step, inches of shoulder width (ADR 0019): a child (ADR 0035) to a large adult
const MIN = 10,
  MAX = 24,
  STEP = 0.5

/** Body size set as shoulder width (2 x the body radius the server takes). Dragging moves the
 *  readout and previews the size (`onPreview`, e.g. the placed people resize); the new size is sent
 *  (and the layers recomputed) when the slider is let go. */
export function ShoulderWidth({
  radius,
  onRadius,
  onPreview,
  locked,
}: {
  radius: number
  onRadius: (m: number) => void
  /** Body radius (m) while dragging. */
  onPreview?: (m: number) => void
  /** The width is set elsewhere, e.g. a mobility aid (ADR 0043): the readout is the clear width and the slider
   *  is disabled. */
  locked?: string
}) {
  const [draft, setDraft] = useState<number | null>(null) // inches, while dragging

  const width = draft ?? toIn(2 * radius)
  const commit = () => {
    if (draft === null) return
    setDraft(null)
    onRadius(fromIn(draft) / 2)
  }
  return (
    <label
      className="slider-row shoulder"
      title="Body width of the participants (their shoulder width; their type stays): the selected ones resize as you drag and move the least distance when they no longer fit, or the next Generate places them at this width"
    >
      <span className="eyebrow">{locked ? 'clear width' : 'body width'}</span>
      <input
        disabled={!!locked}
        type="range"
        min={MIN}
        max={MAX}
        step={STEP}
        value={width}
        onChange={(e) => {
          setDraft(+e.target.value)
          onPreview?.(fromIn(+e.target.value) / 2)
        }}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span className="mono readout">{feetInches(fromIn(width))}</span>
    </label>
  )
}

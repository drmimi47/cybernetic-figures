import { useEffect, useRef, useState } from 'react'
import { feetInches, fromIn, toIn } from '../units'

// slider range and step, inches of shoulder width (ADR 0019): a child (ADR 0035) to a large adult
const MIN = 10, MAX = 24, STEP = 0.5
// adult shoulder-width ranges marked under the track, inches
const BANDS = [
  { id: 'female', label: 'F', from: 17, to: 19, title: 'Adult female shoulder width 17"-19"' },
  { id: 'male', label: 'M', from: 18, to: 20, title: 'Adult male shoulder width 18"-20"' },
]
const TICKS = [17, 18, 19, 20]
// thumb diameter in px (index.css input[type='range']): the thumb centre travels inset by half of it
const THUMB = 11

/** Body size set as shoulder width (2 x the body radius the server takes), with the adult
 *  female and male ranges marked on the track. Dragging moves the readout and previews the size
 *  (`onPreview`, e.g. the placed people resize); the new size is sent (and the layers recomputed)
 *  when the slider is let go. */
export function ShoulderWidth({ radius, onRadius, onPreview }: {
  radius: number
  onRadius: (m: number) => void
  /** Body radius (m) while dragging. */
  onPreview?: (m: number) => void
}) {
  const [draft, setDraft] = useState<number | null>(null) // inches, while dragging
  const ref = useRef<HTMLInputElement>(null)
  const [track, setTrack] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    setTrack(el.getBoundingClientRect().width)
    const ro = new ResizeObserver(([e]) => setTrack(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const width = draft ?? toIn(2 * radius)
  const commit = () => {
    if (draft === null) return
    setDraft(null)
    onRadius(fromIn(draft) / 2)
  }
  // whole-pixel x of a width on the track, where the native thumb centre sits (so 1px ticks stay crisp)
  const at = (inch: number) => Math.round(THUMB / 2 + (track - THUMB) * ((inch - MIN) / (MAX - MIN)))
  return (
    <label className="field-block shoulder" title="Shoulder width of the body placed on the plan; placed people resize as you drag, the layers and placements update when you let go">
      <span className="eyebrow">shoulder width <span className="mono readout">{feetInches(fromIn(width))}</span></span>
      <input
        ref={ref} type="range" min={MIN} max={MAX} step={STEP} value={width}
        onChange={(e) => { setDraft(+e.target.value); onPreview?.(fromIn(+e.target.value) / 2) }}
        onPointerUp={commit} onKeyUp={commit} onBlur={commit}
      />
      {track > 0 && (
        <div className="bands" aria-hidden>
          {BANDS.map((b) => (
            <div key={b.id} className={`band ${b.id}`} style={{ left: at(b.from), width: at(b.to) - at(b.from) }} title={b.title}>
              <span className="mono">{b.label}</span>
            </div>
          ))}
          {TICKS.map((t) => <i key={t} className="tick" style={{ left: at(t) }} />)}
        </div>
      )}
    </label>
  )
}

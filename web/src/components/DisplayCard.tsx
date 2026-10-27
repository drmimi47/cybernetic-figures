import { Hud } from './Hud'
import type { OverlayOptions } from './PlanOverlay'

interface Props {
  overlay: OverlayOptions
  onOverlay: (change: (o: OverlayOptions) => OverlayOptions) => void
}

/** How Sense draws its participants (ADR 0105), at the foot of the Reports list: the participant hovered or
 *  selected seen as its field of view or as its vision z-buffer (one or the other), and every seed's body
 *  circle, a checkbox card (ADR 0095). Populate no longer has a Display card. */
export function DisplayCard({ overlay, onOverlay }: Props) {
  const views = [
    {
      zbuffer: false,
      label: 'Field of view',
      title:
        'The floor the participant sees from its eyes, as its head is posed: faint where either eye sees (100° each side, 60° up, 75° down), stronger where both do, with its edge and the line of sight; walls stop it, and it sees over those lower than its eyes and through windows and open doors',
    },
    {
      zbuffer: true,
      label: 'Vision z-buffer',
      title:
        'The floor the participant sees, strongest nearest its eyes and fading to nothing at the farthest floor it sees, linearly in the straight distance from its eyes: it ranks only nearness, within what the field of view sees',
    },
  ]
  return (
    <Hud title="Display" className="display">
      <div className="display-view">
        <div className="segmented" role="radiogroup" aria-label="Show the participant's">
          {views.map((v) => (
            <button
              key={v.label}
              role="radio"
              aria-checked={overlay.zbuffer === v.zbuffer}
              className={overlay.zbuffer === v.zbuffer ? 'on' : ''}
              title={v.title}
              onClick={() => onOverlay((o) => ({ ...o, zbuffer: v.zbuffer }))}
            >
              {v.label}
            </button>
          ))}
        </div>
        <p className="option-help">For the participant hovered or selected.</p>
      </div>
      {/* every seed's body circle at rest (ADR 0063, 0065); hover, selection and overlaps show it either way */}
      <label
        className={`option-card${overlay.circles ? ' on' : ''}`}
        title="Each seed's body circle at true size, dashed: the clearance Generate and Move keep from walls and other seeds. Off, it shows only on hover, selection and overlaps"
      >
        <input
          type="checkbox"
          checked={overlay.circles}
          onChange={(e) => onOverlay((o) => ({ ...o, circles: e.target.checked }))}
        />
        <span className="option-body">
          <span className="option-name">Body circles</span>
          <span className="option-text">Each seed's clearance at true size, dashed.</span>
        </span>
      </label>
    </Hud>
  )
}

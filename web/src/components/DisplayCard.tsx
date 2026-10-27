import { dealHue } from '../materialIds'
import { Hud } from './Hud'
import type { OverlayOptions } from './PlanOverlay'

// Display chips and their tooltips; all but labels are dealt a new colour each time they are switched on
const CHIPS = ['labels', 'windows', 'doors', 'entrance', 'walkable'] as const
const CHIP_FEATURE = { windows: 'window', doors: 'door', entrance: 'entrance', walkable: 'walkable' } as const
const CHIP_TITLE: Record<(typeof CHIPS)[number], string | undefined> = {
  labels: undefined,
  windows: 'Show windows',
  doors: 'Show doors',
  entrance: 'Show the entrance arrow',
  walkable:
    'Fill the walkable floor the layers are computed on: rooms and the gaps of the doors that touch them, minus walls. Gaps, islands or missing rooms show where a plan is incomplete',
}

interface Props {
  overlay: OverlayOptions
  onOverlay: (change: (o: OverlayOptions) => OverlayOptions) => void
  /** A shown seed has a participant type: the mannequin options are offered (ADR 0066). */
  anyMannequin: boolean
}

/** The Populate panel's Display card: each mannequin's field of view and vision z-buffer, and the Display
 *  chips (Parse shows its findings in Results instead, ADR 0076). */
export function DisplayCard({ overlay, onOverlay, anyMannequin }: Props) {
  const toggleChip = (k: (typeof CHIPS)[number], on: boolean) =>
    onOverlay((o) => ({
      ...o,
      [k]: on,
      hues: k !== 'labels' && on ? { ...o.hues, [CHIP_FEATURE[k]]: dealHue(CHIP_FEATURE[k], o.hues) } : o.hues,
    }))
  return (
    <Hud title="Display" className="display">
      {/* each mannequin's field of view (ADR 0076: a Populate option, not a Parse chip) */}
      <OptionCard
        on={overlay.fov}
        enabled={anyMannequin}
        name="Field of view"
        text="What each mannequin sees from its eyes, as its head is posed."
        title="Each mannequin's field of view from its eyes as its head is posed (turned, nodded, tilted), drawn as the floor it sees, each in its own colour (new colours each time): walls stop it (it sees over those lower than its eyes, and through windows and open doors at its eye height); looking up it sees floor only far ahead, if at all, looking down only near its feet, and its body and what it sees over hide the floor behind them; faint where either eye sees (a measured human field: 100° each side, 60° up, 75° down), stronger where both do (about 60° all round), with its edge and the line of sight"
        onChange={(on) =>
          onOverlay((o) => ({
            ...o,
            fov: on,
            hues: on ? { ...o.hues, fov: dealHue('fov', o.hues) } : o.hues,
          }))
        }
      />
      {/* each mannequin's vision z-buffer: what its field of view sees, ranked by nearness (ADR 0091) */}
      <OptionCard
        on={overlay.zbuffer}
        enabled={anyMannequin}
        name="Vision z-buffer"
        text="What each mannequin sees, stronger the nearer its eyes."
        title="Each mannequin's vision z-buffer: the floor its field of view sees, strongest nearest its eyes and fading to nothing at the farthest floor it sees, linearly in the straight distance from its eyes, in its field-of-view colour. It ranks only nearness, within what the field sees; it goes with Field of view, on or off"
        onChange={(on) =>
          onOverlay((o) => ({
            ...o,
            zbuffer: on,
            hues: on && !o.fov ? { ...o.hues, fov: dealHue('fov', o.hues) } : o.hues,
          }))
        }
      />
      <div className="chips">
        {CHIPS.map((k) => (
          <label
            key={k}
            className={`chip${overlay[k] ? ' on' : ''}`}
            title={CHIP_TITLE[k] && `${CHIP_TITLE[k]} (a new colour each time)`}
          >
            <input type="checkbox" checked={overlay[k]} onChange={(e) => toggleChip(k, e.target.checked)} />
            {k}
          </label>
        ))}
        <label
          className={`chip${overlay.circles ? ' on' : ''}`}
          title="Each seed's body circle at true size, dashed: the clearance Generate and Move keep from walls and other seeds. Off, it shows only on hover, selection and overlaps"
        >
          <input
            type="checkbox"
            checked={overlay.circles}
            onChange={(e) => {
              const on = e.target.checked
              onOverlay((o) => ({ ...o, circles: on }))
            }}
          />
          circles
        </label>
      </div>
    </Hud>
  )
}

/** A mannequin option's card: its checkbox, name and what it shows (`text`), or, with no mannequin on the
 *  plan (`enabled` false), unchecked and disabled with how to get one. */
function OptionCard(p: {
  on: boolean
  enabled: boolean
  name: string
  text: string
  title: string
  onChange: (on: boolean) => void
}) {
  return (
    <label className={`option-card${p.on && p.enabled ? ' on' : ''}${p.enabled ? '' : ' disabled'}`} title={p.title}>
      <input
        type="checkbox"
        checked={p.on && p.enabled}
        disabled={!p.enabled}
        onChange={(e) => p.onChange(e.target.checked)}
      />
      <span className="option-body">
        <span className="option-name">{p.name}</span>
        <span className="option-text">
          {p.enabled ? p.text : 'Needs a mannequin on the plan: generate seeds with a participant type.'}
        </span>
      </span>
    </label>
  )
}

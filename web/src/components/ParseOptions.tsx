/** How much effort Parse spends on a drawing (ADR 0076). Not wired yet: both read a plan the same way. */
export type ParseProfile = 'balanced' | 'best'

const PROFILES: { id: ParseProfile; name: string; badge: string; text: string }[] = [
  {
    id: 'balanced',
    name: 'Balanced',
    badge: 'Default',
    text: 'Recommended for most drawings. Reads walls, rooms, doors and windows quickly on typical floor plans of one dwelling.',
  },
  {
    id: 'best',
    name: 'Best',
    badge: 'Highest quality',
    text: 'For large or complex drawings: whole floors, dense plans and, later, sections and elevations. Reads more carefully and may take longer.',
  },
]

interface Props {
  profile: ParseProfile
  onProfile: (p: ParseProfile) => void
}

/** The Parse step's Configuration tab (ADR 0076): the parse profile. What was parsed is shown in Results. */
export function ParseOptions({ profile, onProfile }: Props) {
  return (
    <div className="parse-options">
      <h3 className="options-title">Parse options</h3>
      <fieldset className="option-group">
        <legend className="option-label">Profile</legend>
        <p className="option-help">Choose how much effort Parse spends on this drawing.</p>
        {PROFILES.map((p) => (
          <label key={p.id} className={`option-card${profile === p.id ? ' on' : ''}`}>
            <input
              type="radio"
              name="parse-profile"
              value={p.id}
              checked={profile === p.id}
              onChange={() => onProfile(p.id)}
            />
            <span className="option-body">
              <span className="option-name">
                {p.name}
                <span className="option-badge">{p.badge}</span>
              </span>
              <span className="option-text">{p.text}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </div>
  )
}

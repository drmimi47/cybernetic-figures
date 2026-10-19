import { memo, useState } from 'react'
import type { Population } from '../api'
import { feetInches } from '../units'

// backend seeds/populate.py TOLERANCE (ADR 0016, 0021)
const TOLERANCE = 1

// A person is a chevron (arrowhead) in map units: its back corners span the shoulder width
// (2 x body radius), the tip points the way they face, and a notch cut into the back makes the
// direction read at a glance. A thin dark stroke and a white halo keep it readable on black and
// white heatmap alike (colours in index.css).
const DEPTH = 1.5 // tip to back corners, in body radii (corners 0.5 behind the centre, tip 1 ahead)
const NOTCH = 0.5 // how far the back notch cuts in, in body radii (reaches the body centre)
const SWATCH = 12 // px, legend chevron width

/** Chevron path for a body at (x, y) facing `heading` (radians CCW from +x), y flipped like the plan. */
function chevronPath(x: number, y: number, r: number, heading: number): string {
  const [fx, fy] = [Math.cos(heading), -Math.sin(heading)] // forward, in SVG coordinates
  const [sx, sy] = [-fy, fx] // sideways
  const back = (DEPTH - 1) * r
  const [bx, by] = [x - fx * back, y - fy * back]
  const [nx, ny] = [bx + fx * NOTCH * r, by + fy * NOTCH * r]
  return `M${x + fx * r} ${y + fy * r}L${bx + sx * r} ${by + sy * r}L${nx} ${ny}L${bx - sx * r} ${by - sy * r}Z`
}

/** Heading for a placement the layer gives no direction to: random but fixed per spot (hash of its
 *  position), so a chevron does not spin on re-render or zoom. */
function randomHeading(x: number, y: number): number {
  let h = Math.imul(Math.round(x * 1e4) | 0, 0x9e3779b1) ^ Math.imul(Math.round(y * 1e4) | 0, 0x85ebca77)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h ^= h >>> 12
  return ((h >>> 0) / 2 ** 32) * 2 * Math.PI
}

/** Placed bodies as shoulder-wide chevrons pointing where they face (SVG, y flipped), drawn at
 *  `radius` if given (the shoulder width being dragged), else the radius they were placed with. Facing comes
 *  from the layer where it has one (View out); elsewhere it is random. */
function PeopleLayerImpl({ population, radius }: { population: Population; radius?: number }) {
  const r = radius ?? population.body_radius
  return (
    <g className="people">
      {population.placements.map((p, i) => {
        const random = p.heading == null
        const d = chevronPath(p.x, -p.y, r, random ? randomHeading(p.x, p.y) : p.heading!)
        return (
          <g key={i} className={`person${random ? ' random' : ''}`}>
            <path d={d} className="marker-halo" vectorEffect="non-scaling-stroke" />
            <path d={d} className="marker" vectorEffect="non-scaling-stroke" />
            <title>{`value ${p.value.toFixed(2)}, ` + (random ? 'facing random (the layer gives no direction here)'
              : `facing ${Math.round((p.heading! * 180) / Math.PI)}° (confidence ${(p.facing_confidence ?? 0).toFixed(2)})`)}</title>
          </g>
        )
      })}
    </g>
  )
}
export const PeopleLayer = memo(PeopleLayerImpl)

interface BarProps {
  busy: boolean
  /** The dice is playing through its arrangements. */
  rolling: boolean
  /** Why Populate is unavailable (shown as its tooltip), or null. */
  disabled: string | null
  onPopulate: (count: number, tolerance: number) => void
  /** Several arrangements in a row, ending on the last (App ROLLS). */
  onRoll: (count: number, tolerance: number) => void
}

/** Dock group: number of people, tolerance, Populate and the dice (samples from the shown layers). */
export function PopulateBar({ busy, rolling, disabled, onPopulate, onRoll }: BarProps) {
  const [count, setCount] = useState('10')
  const [tolerance, setTolerance] = useState(String(TOLERANCE))
  const n = Math.floor(Number(count))
  const f = Number(tolerance)
  const valid = Number.isFinite(n) && n >= 0 && n <= 500 && tolerance !== '' && f >= 0 && f <= 8
  const go = () => { if (valid && !busy && disabled === null) onPopulate(n, f) }
  const roll = () => { if (valid && !busy && disabled === null) onRoll(n, f) }
  return (
    <div className="dock-group populate">
      <Stepper label="people" value={count} onChange={setCount} onEnter={go} step={1} min={0} max={500} />
      <Stepper
        label="tolerance" value={tolerance} onChange={setTolerance} onEnter={go} step={0.5} min={0} max={8}
        title="Chance of a spot = max(layer value, 0.05) ^ tolerance: black counts as 5% grey, so it is rare but never impossible. 1 = default, proportional (a large dim area can outweigh a small bright one), higher = brightest floor only, 0 = every spot a body fits equally"
      />
      <button className="primary" onClick={go} disabled={!valid || busy || disabled !== null} title={disabled ?? 'Place people where the shown layers (averaged) are bright, chance = max(value, 0.05) ^ tolerance (click again for another arrangement)'}>
        {rolling ? 'Rolling…' : busy ? 'Populating…' : 'Populate'}
      </button>
      <button
        className={`icon-btn dice${rolling ? ' rolling' : ''}`} onClick={roll} disabled={!valid || busy || disabled !== null} aria-label="Roll arrangements"
        title={disabled ?? 'Roll: play through 15 arrangements, slowing down to the last one'}
      >
        <DiceIcon />
      </button>
    </div>
  )
}

/** Five-pip die in the line weight of the other icons. */
function DiceIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <rect x="2" y="2" width="12" height="12" rx="3" fill="none" stroke="currentColor" strokeWidth="1.2" />
      {[[5.3, 5.3], [10.7, 5.3], [8, 8], [5.3, 10.7], [10.7, 10.7]].map(([x, y]) => <circle key={`${x},${y}`} cx={x} cy={y} r="1.05" fill="currentColor" />)}
    </svg>
  )
}

/** Population card body (right HUD stack): what the last Populate placed. Rigs come later. */
export function PopulationStats({ population, layerLabel }: { population: Population; layerLabel: (id: string) => string }) {
  const placed = population.placements.length
  const mean = placed ? population.placements.reduce((a, p) => a + p.value, 0) / placed : NaN
  return (
    <div className="population">
      <div className="population-count">
        <svg className="swatch" width={SWATCH + 4} height={SWATCH + 4} viewBox={`${-(SWATCH + 4) / 2} ${-(SWATCH + 4) / 2} ${SWATCH + 4} ${SWATCH + 4}`}>
          <path d={chevronPath(0, SWATCH / 8, SWATCH / 2, Math.PI / 2)} className="marker" />
        </svg>
        <span className="mono big">{placed}</span>
        <span className="muted">{placed === 1 ? 'person' : 'people'} placed{placed < population.requested ? ` of ${population.requested}` : ''}</span>
      </div>
      <div className="kv" title="Shown layers averaged (ADR 0026)"><span>layers</span><span>{[population.layer, ...(population.blend ?? [])].map(layerLabel).join(', ')}</span></div>
      <div className="kv"><span>mean value</span><span className="mono">{Number.isFinite(mean) ? mean.toFixed(2) : '–'}</span></div>
      <div className="kv"><span>tolerance</span><span className="mono">{population.tolerance}</span></div>
      <div className="kv"><span>shoulder width</span><span className="mono">{feetInches(2 * population.body_radius)}</span></div>
      <div className="kv"><span>rig</span><span className="muted">–</span></div>
      {population.warnings.map((w) => <div key={w} className="populate-warn">{w}</div>)}
    </div>
  )
}

interface StepperProps {
  label: string
  value: string
  onChange: (v: string) => void
  onEnter: () => void
  step: number
  min: number
  max: number
  title?: string
}

/** Caption, − / + buttons and a typeable value; the buttons clamp to [min, max] and snap to `step`. */
function Stepper({ label, value, onChange, onEnter, step, min, max, title }: StepperProps) {
  const v = Number(value)
  const bump = (dir: number) => {
    const base = Number.isFinite(v) ? v : min
    const next = Math.round((base + dir * step) / step) * step
    onChange(String(Math.min(max, Math.max(min, +next.toFixed(3)))))
  }
  return (
    <div className="stepper" title={title}>
      <span className="stepper-label">{label}</span>
      <button onClick={() => bump(-1)} disabled={Number.isFinite(v) && v <= min} aria-label={`fewer ${label}`}>−</button>
      <input
        type="number" min={min} max={max} step={step} value={value} aria-label={label}
        onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onEnter() }}
      />
      <button onClick={() => bump(1)} disabled={Number.isFinite(v) && v >= max} aria-label={`more ${label}`}>+</button>
    </div>
  )
}

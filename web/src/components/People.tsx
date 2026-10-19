import { memo, useState } from 'react'
import type { Population } from '../api'

// backend seeds/populate.py FOCUS (ADR 0016)
const FOCUS = 2

// Point symbology after QGIS's "simple marker": a fixed screen size (millimetre units, not map
// units), a thin dark stroke and a white halo so markers read on black and white heatmap alike
// (colours in index.css).
const MARKER = 10 // px, marker diameter on screen at every zoom
// above this many marker radii on screen, the body's true footprint (map units) is drawn too
const FOOTPRINT_MIN = 1.6
// heading tick: from the marker edge outward, this many marker radii long at full facing confidence
// (at least a quarter of that, so a weak heading still reads)
const TICK = 1.6

/** Placed bodies as fixed-size point markers; `scale` = screen px per metre (SVG, y flipped). */
function PeopleLayerImpl({ population, scale }: { population: Population; scale: number }) {
  if (!scale) return null
  const r = MARKER / 2 / scale
  const footprint = population.body_radius * scale > (MARKER / 2) * FOOTPRINT_MIN
  return (
    <g className="people">
      {population.placements.map((p, i) => (
        <g key={i} className="person">
          {footprint && <circle cx={p.x} cy={-p.y} r={population.body_radius} className="footprint" vectorEffect="non-scaling-stroke" />}
          <circle cx={p.x} cy={-p.y} r={r} className="marker-halo" vectorEffect="non-scaling-stroke" />
          <circle cx={p.x} cy={-p.y} r={r} className="marker" vectorEffect="non-scaling-stroke" />
          {p.heading != null && <Tick x={p.x} y={-p.y} r={r} heading={p.heading} confidence={p.facing_confidence ?? 1} />}
          <title>{`value ${p.value.toFixed(2)}` + (p.heading != null ? `, facing ${Math.round((p.heading * 180) / Math.PI)}° (confidence ${(p.facing_confidence ?? 0).toFixed(2)})` : '')}</title>
        </g>
      ))}
    </g>
  )
}
export const PeopleLayer = memo(PeopleLayerImpl)

/** Facing tick (y flipped like the plan); longer where the layer points more clearly one way. */
function Tick({ x, y, r, heading, confidence }: { x: number; y: number; r: number; heading: number; confidence: number }) {
  const len = r * TICK * Math.max(0.25, Math.min(1, confidence))
  const [dx, dy] = [Math.cos(heading), -Math.sin(heading)]
  const d = `M${x + dx * r} ${y + dy * r}L${x + dx * (r + len)} ${y + dy * (r + len)}`
  return (
    <>
      <path d={d} className="tick-halo" vectorEffect="non-scaling-stroke" />
      <path d={d} className="tick" vectorEffect="non-scaling-stroke" />
    </>
  )
}

interface BarProps {
  population: Population | null
  layerLabel: (id: string) => string
  busy: boolean
  disabled: boolean
  onPopulate: (count: number, focus: number) => void
}

/** Bottom-centre control: number of people + Populate (samples from the displayed layer). */
export function PopulateBar({ population, layerLabel, busy, disabled, onPopulate }: BarProps) {
  const [count, setCount] = useState('10')
  const [focus, setFocus] = useState(String(FOCUS))
  const n = Math.floor(Number(count))
  const f = Number(focus)
  const valid = Number.isFinite(n) && n >= 0 && n <= 500 && focus !== '' && f >= 0 && f <= 8
  const go = () => { if (valid && !busy && !disabled) onPopulate(n, f) }
  return (
    <div className="populate">
      <div className="populate-row">
        <input
          type="number" min={0} max={500} step={1} value={count} aria-label="number of people"
          onChange={(e) => setCount(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go() }}
        />
        <span className="muted">people</span>
        <label className="muted" title="Chance of a spot = max(layer value, 0.05) ^ focus: black counts as 5% grey, so it is rare but never impossible. 1 = proportional (a large dim area can outweigh a small bright one), 2 = default, higher = brightest floor only, 0 = every spot a body fits equally">
          focus
          <input
            type="number" min={0} max={8} step={0.5} value={focus} aria-label="focus"
            onChange={(e) => setFocus(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go() }}
          />
        </label>
        <button onClick={go} disabled={!valid || busy || disabled} title="Place people where the displayed layer is bright, chance = max(value, 0.05) ^ focus (click again for another arrangement)">
          {busy ? 'Populating…' : 'Populate'}
        </button>
      </div>
      {population && (
        <div className="populate-legend">
          <span>
            <svg className="swatch" width={MARKER + 4} height={MARKER + 4} viewBox={`${-(MARKER + 4) / 2} ${-(MARKER + 4) / 2} ${MARKER + 4} ${MARKER + 4}`}>
              <circle r={MARKER / 2} className="marker" />
            </svg>
            {population.placements.length}{population.placements.length < population.requested ? ` of ${population.requested}` : ''} placed on {layerLabel(population.layer)}
          </span>
        </div>
      )}
      {population?.warnings.map((w) => <div key={w} className="populate-warn">{w}</div>)}
    </div>
  )
}

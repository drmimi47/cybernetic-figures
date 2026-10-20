import { memo } from 'react'
import type { Population } from '../api'
import { feetInches } from '../units'

// A person is a dot of one size on screen at every zoom, in the people's colour with a white halo
// (colours in index.css); their body size is in the tooltip and the Seeds card (ADR 0038).
const DOT = 5 // px, dot radius on screen

/** Placed people as dots of one screen size (SVG, y flipped; `pxPerM` converts the size into plan
 *  units at the current zoom), `hidden` people left out. Selected people are ringed, people whose body
 *  (its radius in `radii`) overlaps another's are marked. `data-person` is the placement index, for
 *  picking. */
function PeopleLayerImpl({
  population,
  radii,
  aids,
  selected,
  overlaps,
  hidden,
  pxPerM,
}: {
  population: Population
  radii: number[]
  /** Per person: uses a mobility aid (their radius is then the aid's clear width). */
  aids: boolean[]
  selected: ReadonlySet<number>
  overlaps: ReadonlySet<number>
  hidden: ReadonlySet<number>
  pxPerM: number
}) {
  const r = DOT / Math.max(pxPerM, 1e-9)
  return (
    <g className="people">
      {population.placements.map((p, i) => {
        if (hidden.has(i)) return null
        const cls = `person${selected.has(i) ? ' selected' : ''}${overlaps.has(i) ? ' overlap' : ''}`
        const facing =
          p.heading == null
            ? 'facing random (the layer gives no direction here)'
            : `facing ${Math.round((p.heading * 180) / Math.PI)}° (confidence ${(p.facing_confidence ?? 0).toFixed(2)})`
        return (
          <g key={i} className={cls} data-person={i}>
            <circle cx={p.x} cy={-p.y} r={r} className="marker-halo" vectorEffect="non-scaling-stroke" />
            <circle cx={p.x} cy={-p.y} r={r} className="marker" vectorEffect="non-scaling-stroke" />
            <title>{`${aids[i] ? 'mobility aid, clear width' : 'body width'} ${feetInches(2 * radii[i])}, value ${p.value.toFixed(2)}, ${facing}`}</title>
          </g>
        )
      })}
    </g>
  )
}
export const PeopleLayer = memo(PeopleLayerImpl)

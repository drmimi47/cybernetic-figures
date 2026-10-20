import { memo, useMemo } from 'react'
import type { Entrance, LayerData, Level } from '../api'
import { labelPoint, pathD, perimeterVertices } from '../geometry'
import { hueColour, type DebugPalette, type FeatureHues } from '../materialIds'
import { feetInches } from '../units'

export interface OverlayOptions {
  /** Room names (drawn by `SpaceLabels`). */
  labels: boolean
  doors: boolean
  windows: boolean
  /** The entrance arrow (triangle outside each entrance door, pointing in). */
  entrance: boolean
  /** Debug: draws every plan feature (doors, windows and entrances regardless of their toggles) in its own
   *  material-ID colour from `palette`. */
  debug: boolean
  palette?: DebugPalette
  /** Door, window and entrance colours dealt by their Display chips, used outside debug view. */
  hues?: FeatureHues
}

/** CSS variables for the overlay's colours: the debug palette, or the chips' door / window / entrance hues. */
function overlayColours(o: OverlayOptions): Record<string, string> | undefined {
  if (o.debug)
    return o.palette ? Object.fromEntries(Object.entries(o.palette).map(([k, v]) => [`--${k}`, v])) : undefined
  const vars: Record<string, string> = {}
  for (const f of ['door', 'window', 'entrance'] as const) {
    const h = o.hues?.[f]
    if (h !== undefined) vars[`--${f}`] = hueColour(h)
  }
  return vars
}

interface Props {
  level: Level
  options: OverlayOptions
  entrances: Entrance[]
  doorStatus: LayerData['doorStatus']
}

// entrance arrow outside the door, pointing in (metres from the door centre along `outward`)
const ARROW_TIP = 0.3,
  ARROW_BASE = 0.8,
  ARROW_HALF = 0.25

function PlanOverlayImpl({ level, options, entrances, doorStatus }: Props) {
  // one zero-length round-capped segment per wall vertex on the outside of the joined walls (corners
  // inside another wall or on a seam between two are left out) = a dot of constant screen size
  const joints = useMemo(() => {
    if (!options.debug) return null
    const pts = perimeterVertices(level.walls.map((w) => w.geometry))
    return { d: pts.map(([x, y]) => `M${x},${-y}h0`).join(''), n: pts.length }
  }, [level, options.debug])
  const entry = useMemo(() => {
    const byId = new Map(entrances.map((e) => [e.door, e]))
    const arrows = entrances.flatMap((e) => {
      const o = level.openings.find((d) => d.id === e.door)
      if (!o) return []
      const [cx, cy] = labelPoint(o.geometry)
      const [nx, ny] = e.outward
      const pt = (along: number, side: number) => `${cx + nx * along - ny * side},${-(cy + ny * along + nx * side)}`
      return [
        {
          id: e.door,
          d: `M${pt(ARROW_TIP, 0)}L${pt(ARROW_BASE, ARROW_HALF)}L${pt(ARROW_BASE, -ARROW_HALF)}Z`,
          inferred: e.inferred,
        },
      ]
    })
    return { byId, arrows }
  }, [level, entrances])
  const doors = options.doors || options.debug
  const windows = options.windows || options.debug
  const arrows = options.entrance || options.debug
  return (
    <g className={options.debug ? 'plan-overlay debug' : 'plan-overlay'} style={overlayColours(options)}>
      {level.spaces.map((s) => (
        <path key={s.id} d={pathD(s.geometry)} className="space" vectorEffect="non-scaling-stroke" />
      ))}
      {/* walls = 0 on the heatmap: outline pass first, then the fill pass covers the inner half of
          every stroke, so only the outer boundary of the joined walls shows (no seams) */}
      {level.walls.map((w) => (
        <path key={`wo${w.id}`} d={pathD(w.geometry)} className="wall-outline" vectorEffect="non-scaling-stroke" />
      ))}
      {level.walls.map((w) => (
        <path key={w.id} d={pathD(w.geometry)} className="wall" />
      ))}
      {doors &&
        level.openings
          .filter((o) => o.kind === 'door' && o.swing)
          .map((o) => (
            <path key={`sw${o.id}`} d={pathD(o.swing!)} className="door-swing" vectorEffect="non-scaling-stroke">
              <title>{`door swing (${o.operation})`}</title>
            </path>
          ))}
      {doors &&
        level.openings
          .filter((o) => o.kind === 'door')
          .map((o) => {
            // debug: doors no walking route can use are dashed, with the reason in the tooltip
            const unused = options.debug ? doorStatus[o.id] : undefined
            const cls = `door${entry.byId.has(o.id) ? ' entrance' : ''}${unused ? ' unused' : ''}`
            return (
              <path key={o.id} d={pathD(o.geometry)} className={cls} vectorEffect="non-scaling-stroke">
                <title>{`${entry.byId.has(o.id) ? 'entrance ' : ''}door, ${feetInches(o.width)}${o.operation ? `, ${o.operation.toLowerCase().replace(/_/g, ' ')}` : ', swing not recorded'}${unused ? ` (not used by circulation: ${unused})` : ''}`}</title>
              </path>
            )
          })}
      {/* entrances are their own feature: shown whether or not doors are */}
      {arrows &&
        entry.arrows.map((a) => (
          <path key={`ea${a.id}`} d={a.d} className="entrance-arrow">
            <title>{a.inferred ? 'entrance (inferred: no door clearly opens onto undrawn ground)' : 'entrance'}</title>
          </path>
        ))}
      {windows &&
        level.openings
          .filter((o) => o.kind === 'window')
          .map((o) => (
            <path key={o.id} d={pathD(o.geometry)} className="window">
              <title>{`${o.exterior ? 'exterior ' : ''}window, ${feetInches(o.width)}`}</title>
            </path>
          ))}
      {joints && (
        <path d={joints.d} className="wall-vertex" vectorEffect="non-scaling-stroke">
          <title>{`${joints.n} wall vertices on the wall perimeter`}</title>
        </path>
      )}
    </g>
  )
}

export const PlanOverlay = memo(PlanOverlayImpl)

/** Room names at a fixed screen size; `scale` = screen px per metre. Text is laid out at its real
 *  pixel size and scaled into the plan, since glyphs laid out at a sub-pixel font size (metres)
 *  and magnified get uneven spacing. */
function SpaceLabelsImpl({ level, scale }: { level: Level; scale: number }) {
  const anchors = useMemo(
    () => level.spaces.map((s) => ({ id: s.id, name: s.name, at: labelPoint(s.geometry) })),
    [level],
  )
  if (!scale) return null
  const k = 1 / scale
  return (
    <g className="space-labels">
      {anchors.map(({ id, name, at: [x, y] }) => (
        <text key={id} transform={`translate(${x} ${-y}) scale(${k})`} className="space-label">
          {name}
        </text>
      ))}
    </g>
  )
}
export const SpaceLabels = memo(SpaceLabelsImpl)

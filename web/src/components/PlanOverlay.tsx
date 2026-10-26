import { memo, useMemo } from 'react'
import type { Entrance, Furniture, Geometry, LayerData, Level } from '../api'
import { labelPoint, pathD, perimeterVertices, polygons } from '../geometry'
import { hueColour, type DebugPalette, type FeatureHues } from '../materialIds'
import { feetInches } from '../units'

// font size the drawing's text is set at before it is scaled to its height (PlanTexts)
const TEXT_EM = 100

export interface OverlayOptions {
  /** Room names (drawn by `SpaceLabels`). */
  labels: boolean
  doors: boolean
  windows: boolean
  /** The entrance arrow (triangle outside each entrance door, pointing in). */
  entrance: boolean
  /** The walkable floor the layers are computed on, filled in a material-ID colour. */
  walkable: boolean
  /** Debug: draws every plan feature (doors and windows regardless of their toggles; the entrance arrow
   *  and the walkable floor only with their chips) in its own material-ID colour from `palette`. */
  debug: boolean
  /** Each posed figure's field of view from its eyes, stopped by walls (drawn by `PeopleLayer`, ADR 0060). */
  fov: boolean
  /** Every seed's body circle at rest (ADR 0063, 0065); hover, selection and overlaps show it either way. */
  circles: boolean
  palette?: DebugPalette
  /** Door, window, entrance and walkable colours dealt by their Display chips, used outside debug view. */
  hues?: FeatureHues
}

/** CSS variables for the overlay's colours: the debug palette, or the chips' dealt hues. */
function overlayColours(o: OverlayOptions): Record<string, string> | undefined {
  if (o.debug)
    return o.palette ? Object.fromEntries(Object.entries(o.palette).map(([k, v]) => [`--${k}`, v])) : undefined
  const vars: Record<string, string> = {}
  for (const f of ['door', 'window', 'entrance', 'walkable'] as const) {
    const h = o.hues?.[f]
    if (h !== undefined) vars[`--${f}`] = hueColour(h)
  }
  return vars
}

interface Props {
  /** Which part to draw: the floor's (rooms, walkable floor, doors, swings, entrance arrows), drawn under
   *  the people, or the walls (walls, windows, ignored doors, wall vertices), drawn over them so a figure
   *  reaching past a wall stays on the floor, under it. */
  layer: 'floor' | 'walls'
  level: Level
  options: OverlayOptions
  entrances: Entrance[]
  doorStatus: LayerData['doorStatus']
  /** The plan's walkable floor (`PlanResponse.walkable`), drawn when `options.walkable` is on. */
  walkable?: Geometry
}

// entrance arrow outside the door, pointing in (metres from the door centre along `outward`)
const ARROW_TIP = 0.3,
  ARROW_BASE = 0.8,
  ARROW_HALF = 0.25
// grey hatch of ignored doors: stripe spacing and width, metres (it scales with the plan, like a drawn hatch)
const HATCH = 0.08,
  HATCH_LINE = 0.025

/** Number of separate pieces of a polygonal geometry. */
const parts = (g: Geometry) => polygons(g).length

function PlanOverlayImpl({ layer, level, options, entrances, doorStatus, walkable }: Props) {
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
  // doors touching no room: not walkable floor, no route uses them; always hatched so they don't read as
  // part of the plan (or as wall, where the heatmap is black)
  const ignored = level.openings.filter((o) => o.kind === 'door' && doorStatus[o.id] === 'no room')
  const doors = options.doors || options.debug
  const windows = options.windows || options.debug
  const arrows = options.entrance // its own chip only, in debug view too
  const cls = `plan-overlay ${layer}${options.debug ? ' debug' : ''}`
  if (layer === 'walls')
    return (
      <g className={cls} style={overlayColours(options)}>
        <defs>
          <pattern
            id="ignored-hatch"
            patternUnits="userSpaceOnUse"
            width={HATCH}
            height={HATCH}
            patternTransform="rotate(45)"
          >
            <rect width={HATCH} height={HATCH} className="hatch-ground" />
            <line x1={HATCH / 2} y1={0} x2={HATCH / 2} y2={HATCH} strokeWidth={HATCH_LINE} className="hatch-line" />
          </pattern>
        </defs>
        {/* walls = 0 on the heatmap: outline pass first, then the fill pass covers the inner half of
            every stroke, so only the outer boundary of the joined walls shows (no seams) */}
        {level.walls.map((w) => (
          <path key={`wo${w.id}`} d={pathD(w.geometry)} className="wall-outline" vectorEffect="non-scaling-stroke" />
        ))}
        {level.walls.map((w) => (
          <path key={w.id} d={pathD(w.geometry)} className="wall" />
        ))}
        {ignored.map((o) => (
          <path key={`ig${o.id}`} d={pathD(o.geometry)} className="door-ignored" vectorEffect="non-scaling-stroke">
            <title>{`door ${o.id} ignored: it touches no room, so it is not walkable floor and no route uses it`}</title>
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
  return (
    <g className={cls} style={overlayColours(options)}>
      {level.spaces.map((s) => (
        <path key={s.id} d={pathD(s.geometry)} className="space" vectorEffect="non-scaling-stroke" />
      ))}
      {options.walkable && walkable && (
        <path d={pathD(walkable)} className="walkable" vectorEffect="non-scaling-stroke">
          <title>{`walkable floor: rooms and the gaps of the doors that touch them, minus walls (the floor the layers are computed on)${parts(walkable) > 1 ? `; ${parts(walkable)} separate parts` : ''}`}</title>
        </path>
      )}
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
                <title>{`${entry.byId.has(o.id) ? 'entrance ' : ''}door, ${feetInches(o.width)}${o.operation ? `, ${o.operation.toLowerCase().replace(/_/g, ' ')}` : ', swing not recorded'}${unused ? ` (not used by Path Activity: ${unused})` : ''}`}</title>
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

/** The drawing's own text (ADR 0077) along its baseline, fitted to its box: the box's first corner starts the
 *  baseline, its second ends it. Set at TEXT_EM units and scaled down, since browsers misdraw fonts a
 *  fraction of a unit high. */
function PlanTextsImpl({ level }: { level: Level }) {
  if (!level.texts?.length) return null
  return (
    <g className="plan-texts">
      {level.texts.map((t) => {
        const ring = t.geometry.type === 'Polygon' ? t.geometry.coordinates[0] : t.geometry.coordinates[0][0]
        const [[x0, y0], [x1, y1], , [x3, y3]] = ring
        const deg = (Math.atan2(-(y1 - y0), x1 - x0) * 180) / Math.PI
        const k = (t.height ?? Math.hypot(x3 - x0, y3 - y0)) / TEXT_EM
        return (
          <text
            key={t.id}
            transform={`translate(${x0} ${-y0}) rotate(${deg}) scale(${k})`}
            fontSize={TEXT_EM}
            textLength={Math.hypot(x1 - x0, y1 - y0) / k}
            lengthAdjust="spacingAndGlyphs"
            className="plan-text"
          >
            {t.text}
          </text>
        )
      })}
    </g>
  )
}
export const PlanTexts = memo(PlanTextsImpl)

/** The drawing's furniture as thin outlines, as drawn (ADR 0077): display only, the layers leave it out. */
function FurnitureOutlinesImpl({ furniture }: { furniture: Furniture[] }) {
  return (
    <g className="furniture-outlines">
      {furniture.map((f) => (
        <path key={f.id} d={pathD(f.geometry)} vectorEffect="non-scaling-stroke" />
      ))}
    </g>
  )
}
export const FurnitureOutlines = memo(FurnitureOutlinesImpl)

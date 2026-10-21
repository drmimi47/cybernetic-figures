import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Population, Sight } from '../api'
import { BINOCULAR, castField, fieldColours, fieldPoints, MONOCULAR, sightFor, sightKey, type Field } from '../fov'
import type { PlanFigure } from '../mannequin/planFigure'
import { facingOf } from '../move'
import { postureKey, type Posture } from '../mannequin/posture'
import { feetInches } from '../units'
import type { UserTypeId } from '../userTypes'

// A seed is a dot of one size on screen at every zoom, in the seeds' colour with a white halo (colours in
// index.css); its body size is also in the tooltip and the Seeds card (ADR 0038). A seed with a participant
// type is drawn as its mannequin seen from above, in its posture, at true size and turned to its facing,
// outlined in screen pixels (ADR 0053, 0055). Every seed shows its body circle at true size, dashed: the
// clearance Generate keeps from walls and other seeds (its radius, or a mobility aid's clear width), and
// the ring for hover, selection and overlaps, solid (ADR 0063, 0067). With Display > FOV on, each figure's field of view spreads from its eyes under the figures
// (fov.ts, ADR 0060), each in its own material-ID colour: the whole visual field faintly, the part both
// eyes see stronger, and the line of sight. Only a seed drawn as its mannequin has one: a plain seed (a
// dot) has no eyes or gaze.
const DOT = 5 // px, dot radius on screen
const EDGE = 1.25 // px, a plan figure's outline on screen

type Drawn = PlanFigure & { type: UserTypeId; debug: boolean }
type Wanted = Map<string, { type: UserTypeId; height: number; pose: Posture | null; debug: boolean }>
const figureKey = (type: UserTypeId, height: number, pose: Posture | null, debug: boolean) =>
  `${type}|${height}|${debug ? 'ids' : 'white'}|${postureKey(pose)}`

/** The plan figures of the `wanted` types, postures and colourings, drawn one at a time in the order they are
 *  wanted (three.js, loaded on demand while any seed has a type). A figure no longer wanted is kept until every
 *  wanted one is drawn, so a seed being posed shows its last figure meanwhile, then freed. */
function usePlanFigures(wanted: Wanted): Map<string, Drawn> {
  const [figs, setFigs] = useState<Map<string, Drawn>>(() => new Map())
  const now = useRef({ wanted, figs, busy: false, live: true })
  const key = [...wanted.keys()].join(';') // in order: a new order (debug toggled) reprioritises the draws
  useEffect(() => {
    const at = now.current
    at.wanted = wanted
    at.live = true
    const pump = async () => {
      if (at.busy) return // the running pump picks up what is wanted now
      at.busy = true
      try {
        const m = await import('../mannequin/planFigure')
        for (;;) {
          const missing = [...at.wanted].find(([k]) => !at.figs.has(k))
          if (!missing) break
          const [k, { type, height, pose, debug }] = missing
          const f = await m.drawPlanFigure(type, height, pose, debug)
          if (!at.live) return m.freePlanFigure(f)
          at.figs = new Map(at.figs).set(k, { ...f, type, debug })
          setFigs(at.figs)
        }
        const kept = new Map([...at.figs].filter(([k]) => at.wanted.has(k)))
        if (kept.size < at.figs.size) {
          for (const [k, f] of at.figs) if (!kept.has(k)) m.freePlanFigure(f)
          at.figs = kept
          setFigs(kept)
        }
      } catch {
        // no WebGL: typed seeds stay dots
      } finally {
        at.busy = false
      }
    }
    void pump()
    return () => {
      at.live = false
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- `key` stands for `wanted`
  return figs
}

/** The sight masks of `plan` for these eye heights (m), fetched as they are asked for. */
function useSights(plan: string | null, heights: number[]): Map<string, Sight> {
  const [sights, setSights] = useState<Map<string, Sight>>(() => new Map())
  const keys = plan ? [...new Set(heights.map((h) => sightKey(plan, h)))].sort() : []
  const key = keys.join(';')
  useEffect(() => {
    if (!plan) return
    let live = true
    for (const h of heights)
      sightFor(plan, h).then(
        (s) => live && setSights((m) => (m.has(sightKey(plan, h)) ? m : new Map(m).set(sightKey(plan, h), s))),
        () => {}, // no field of view where the API cannot give one
      )
    return () => {
      live = false
    }
  }, [plan, key]) // eslint-disable-line react-hooks/exhaustive-deps -- `key` stands for `heights`
  return sights
}

/** Placed seeds as dots of one screen size (SVG, y flipped; `pxPerM` converts the size into plan units
 *  at the current zoom), or as their participant type's plan figure; `hidden` seeds left out. Selected
 *  seeds are ringed, seeds whose body (its radius in `radii`) overlaps another's are marked.
 *  `data-person` is the placement index, for picking. */
function PeopleLayerImpl({
  population,
  radii,
  types,
  heights,
  poses,
  aids,
  selected,
  overlaps,
  hidden,
  debug,
  fov,
  fovHue,
  circles,
  pxPerM,
}: {
  population: Population
  radii: number[]
  /** Per seed: its participant type (null: a plain seed, drawn as a dot). */
  types: (UserTypeId | null)[]
  /** Per seed: its mannequin's standing height (m; null: a plain seed), ADR 0070. */
  heights: (number | null)[]
  /** Per seed: its mannequin's posture (null: the default one). */
  poses: (Posture | null)[]
  /** Per seed: uses a mobility aid (their radius is then the aid's clear width). */
  aids: boolean[]
  selected: ReadonlySet<number>
  overlaps: ReadonlySet<number>
  hidden: ReadonlySet<number>
  /** Debug view: the figures in material-ID colours (ADR 0057). */
  debug: boolean
  /** Display > FOV: the plan whose walls stop the figures' fields of view, or null for none (ADR 0060). */
  fov: string | null
  /** The first field's hue (degrees); the others' spread from it (`fieldColours`). */
  fovHue: number
  /** Display > circles: every seed's body circle shown at rest (else only on hover, selection, overlap). */
  circles: boolean
  pxPerM: number
}) {
  // the figures in the colouring shown, then in the other one, drawn ahead so toggling debug view swaps them
  // at once, with the plan's colours (each draw takes ~150 ms)
  const wanted: Wanted = new Map()
  for (const d of [debug, !debug])
    population.placements.forEach((_, i) => {
      const t = types[i]
      const h = heights[i]
      if (t && h && !hidden.has(i))
        wanted.set(figureKey(t, h, poses[i], d), { type: t, height: h, pose: poses[i], debug: d })
    })
  const figures = usePlanFigures(wanted)
  // a figure not drawn yet: the last one drawn of its type, in the colouring shown if there is one (a seed
  // being posed or given a new height keeps its previous figure)
  const figureOf = (t: UserTypeId, h: number, pose: Posture | null) => {
    const drawn = [...figures.values()].reverse().filter((f) => f.type === t)
    return figures.get(figureKey(t, h, pose, debug)) ?? drawn.find((f) => f.debug === debug) ?? drawn[0]
  }
  // the fields of view: for each typed seed shown with its figure, from its eyes along its gaze
  const shown = population.placements.map((_, i) => {
    const t = types[i]
    const h = heights[i]
    return t && h && !hidden.has(i) ? figureOf(t, h, poses[i]) : undefined
  })
  const sights = useSights(
    fov,
    shown.flatMap((f) => (f ? [f.eyes.height] : [])),
  )
  const drawnKey = shown.map((f) => f?.href ?? '').join(';') // the figures shown, and so their eyes
  const fields = useMemo(() => {
    const out = new Map<number, Field>()
    if (!fov) return out
    population.placements.forEach((p, i) => {
      const f = shown[i]
      const sight = f && sights.get(sightKey(fov, f.eyes.height))
      if (!f || !sight) return
      const a = facingOf(p)
      const { forward, left, turn } = f.eyes
      const x = p.x + forward * Math.cos(a) - left * Math.sin(a),
        y = p.y + forward * Math.sin(a) + left * Math.cos(a)
      out.set(i, castField(sight, x, y, a + turn, MONOCULAR))
    })
    return out
  }, [fov, population, sights, drawnKey]) // eslint-disable-line react-hooks/exhaustive-deps -- `drawnKey` stands for `shown`
  const px = 1 / Math.max(pxPerM, 1e-9) // plan units per screen pixel
  const r = DOT * px
  return (
    <g className={`people${circles ? '' : ' no-circles'}`}>
      {fields.size > 0 && (
        <g className="fov">
          {[...fields].map(([i, f], k, all) => {
            const mid = f.ends[(f.ends.length - 1) / 2]
            const colour = fieldColours(all.length, fovHue)[k]
            return (
              <g key={i} style={{ '--fov': colour } as CSSProperties}>
                <polygon className="fov-field" points={fieldPoints(f, MONOCULAR)} />
                <polygon className="fov-binocular" points={fieldPoints(f, BINOCULAR)} />
                <line
                  className="fov-gaze"
                  x1={f.eye[0]}
                  y1={-f.eye[1]}
                  x2={mid[0]}
                  y2={-mid[1]}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            )
          })}
        </g>
      )}
      {population.placements.map((p, i) => {
        if (hidden.has(i)) return null
        const cls = `person${selected.has(i) ? ' selected' : ''}${overlaps.has(i) ? ' overlap' : ''}`
        const facing =
          p.heading == null
            ? 'facing random (the layer gives no direction here)'
            : `facing ${Math.round((p.heading * 180) / Math.PI)}°${p.facing_confidence == null ? '' : ` (confidence ${p.facing_confidence.toFixed(2)})`}`
        const title = (
          <title>{`${aids[i] ? 'mobility aid, clear width' : 'body width'} ${feetInches(2 * radii[i])}, value ${p.value.toFixed(2)}, ${facing}`}</title>
        )
        const fig = shown[i] // its figure, when it has a type
        if (fig) {
          // the image faces up (plan +y, 90°): turned clockwise on screen by 90° - facing
          const deg = 90 - (facingOf(p) * 180) / Math.PI
          const h = fig.half,
            o = h + EDGE * px
          return (
            <g
              key={i}
              className={`${cls} figure${aids[i] ? ' aid' : ''}`}
              data-person={i}
              transform={`translate(${p.x} ${-p.y}) rotate(${deg})`}
            >
              <image href={fig.silhouette} x={-o} y={-o} width={2 * o} height={2 * o} />
              <image href={fig.href} x={-h} y={-h} width={2 * h} height={2 * h} />
              <circle r={radii[i]} className="figure-ring" vectorEffect="non-scaling-stroke" />
              {title}
            </g>
          )
        }
        return (
          <g key={i} className={`${cls}${aids[i] ? ' aid' : ''}`} data-person={i}>
            <circle cx={p.x} cy={-p.y} r={radii[i]} className="figure-ring" vectorEffect="non-scaling-stroke" />
            <circle cx={p.x} cy={-p.y} r={r} className="marker-halo" vectorEffect="non-scaling-stroke" />
            <circle cx={p.x} cy={-p.y} r={r} className="marker" vectorEffect="non-scaling-stroke" />
            {title}
          </g>
        )
      })}
    </g>
  )
}
export const PeopleLayer = memo(PeopleLayerImpl)

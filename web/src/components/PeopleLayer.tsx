import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Population, View } from '../api'
import { planPath, zbufferStops } from '../fov'
import type { FigureEyes, PlanFigure } from '../mannequin/planFigure'
import { facingOf } from '../move'
import { postureKey, type Posture } from '../mannequin/posture'
import { viewersOf } from '../sense/gaze'
import { useViews } from '../sense/views'
import { feetInches } from '../units'
import type { UserTypeId } from '../userTypes'

// A seed is a dot of one size on screen at every zoom, in the seeds' colour with a white halo (colours in
// index.css); its body size is also in the tooltip and the Participant type card (ADR 0038). A seed with a
// participant type is drawn as its mannequin seen from above, in its posture, at true size and turned to its
// facing, outlined in screen pixels (ADR 0053, 0055). Every seed shows its body circle at true size, dashed:
// the clearance Generate keeps from walls and other seeds (its radius, or a mobility aid's clear width), and
// the ring for hover, selection and overlaps, solid (ADR 0063, 0067). In the Sense step (ADR 0087), the field
// of view of the participant hovered and of those selected (ADR 0101, 0103), from its posed head (fov.ts,
// ADR 0060, 0086, 0089), lies under the figures in its own material-ID colour: the floor its whole visual
// field sees faintly with its edge drawn, the part both eyes see stronger, and the line of sight to where it
// ends. With Sense's Display set to Vision z-buffer instead, the floor it sees is filled stronger the nearer
// its eyes, fading to nothing at the farthest floor seen (ADR 0091, 0105). Only a seed with a participant type has one: a plain seed (a dot) has no eyes or
// gaze.
const DOT = 5 // px, dot radius on screen
const EDGE = 1.25 // px, a plan figure's outline on screen
const ZBUFFER = 0.75 // the vision z-buffer's opacity within arm's reach (ADR 0110)

type Drawn = PlanFigure & { type: UserTypeId }
type Wanted = Map<string, { type: UserTypeId; height: number; pose: Posture | null; px?: number }>
const figureKey = (type: UserTypeId, height: number, pose: Posture | null, px?: number) =>
  `${type}|${height}|${postureKey(pose)}|${px ?? ''}`

/** The plan figures of the `wanted` types, heights and postures, drawn one at a time in the order they are
 *  wanted (three.js, loaded on demand while any seed has a type). A figure no longer wanted is kept until every
 *  wanted one is drawn, so a seed being posed shows its last figure meanwhile, then freed. */
function usePlanFigures(wanted: Wanted): Map<string, Drawn> {
  const [figs, setFigs] = useState<Map<string, Drawn>>(() => new Map())
  const now = useRef({ wanted, figs, busy: false, live: true })
  const key = [...wanted.keys()].join(';') // in order: a new order reprioritises the draws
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
          const [k, { type, height, pose, px }] = missing
          const f = await m.drawPlanFigure(type, height, pose, px)
          if (!at.live) return m.freePlanFigure(f)
          at.figs = new Map(at.figs).set(k, { ...f, type })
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
  renders,
  eyes,
  selected,
  overlaps,
  hidden,
  fovPlan,
  fields,
  zbuffer,
  colours,
  circles,
  pxPerM,
  figurePx,
  focus,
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
  /** Per seed: its render (Render, ADR 0140), drawn instead of its mannequin: a full-colour cutout seen from
   *  above, facing up the image, filling `half` m each side of the body centre, with no outline or shadow. */
  renders?: ({ url: string; half: number } | null)[]
  /** Per seed: its posed figure's eyes (null: none), for its field of view. */
  eyes: (FigureEyes | null)[]
  selected: ReadonlySet<number>
  overlaps: ReadonlySet<number>
  hidden: ReadonlySet<number>
  /** In the Sense step: the plan the figures' fields of view are cast in, or null for none (ADR 0060, 0086,
   *  0087, 0105). */
  fovPlan: string | null
  /** The seeds whose fields of view are drawn (in Sense, the participant hovered and those selected, ADR 0101,
   *  0103). */
  fields: ReadonlySet<number>
  /** Draw the fields shown as vision z-buffers instead (Sense's Display, ADR 0105). */
  zbuffer: boolean
  /** Each field of view's colour, by seed (App's `fieldColours`). */
  colours: ReadonlyMap<number, string>
  /** Sense's Display > Body circles: every seed's body circle shown at rest (else only on hover, selection, overlap). */
  circles: boolean
  pxPerM: number
  /** The plan figures' image side (px; undefined: the usual), smaller on a large plan (ADR 0143). */
  figurePx?: number
  /** The seeds in focus (a sight check, ADR 0151): the others are drawn faded. Undefined: none faded. */
  focus?: ReadonlySet<number>
}) {
  // each typed seed's figure (each draw takes ~150 ms)
  const wanted: Wanted = new Map()
  population.placements.forEach((_, i) => {
    const t = types[i]
    const h = heights[i]
    if (t && h && !hidden.has(i))
      wanted.set(figureKey(t, h, poses[i], figurePx), { type: t, height: h, pose: poses[i], px: figurePx })
  })
  const figures = usePlanFigures(wanted)
  // a figure not drawn yet: the last one drawn of its type (a seed being posed or given a new height keeps its
  // previous figure)
  const figureOf = (t: UserTypeId, h: number, pose: Posture | null) =>
    figures.get(figureKey(t, h, pose, figurePx)) ?? [...figures.values()].reverse().find((f) => f.type === t)
  const shown = population.placements.map((_, i) => {
    const t = types[i]
    const h = heights[i]
    return t && h && !hidden.has(i) ? figureOf(t, h, poses[i]) : undefined
  })
  // the fields of view: for each typed seed shown, from its eyes where it stands now (a seed being moved too)
  const viewers = useMemo(() => (fovPlan ? viewersOf(population, eyes) : []), [fovPlan, population, eyes])
  const views = useViews(fovPlan, viewers)
  const px = 1 / Math.max(pxPerM, 1e-9) // plan units per screen pixel
  const r = DOT * px
  return (
    <g className={`people${circles ? '' : ' no-circles'}`}>
      {views.size > 0 && (
        <g className="fov">
          {viewers.map((v) => {
            const f = views.get(v.id)
            if (!f) return null
            return (
              <g key={v.id} style={{ '--fov': colours.get(v.id) } as CSSProperties}>
                {fields.has(v.id) && zbuffer && f.depth[1] > 0 && <ZBuffer id={v.id} eye={v.eye} outline={f.outline} />}
                {fields.has(v.id) && !zbuffer && (
                  <>
                    <path className="fov-field" d={planPath(f.outline)} vectorEffect="non-scaling-stroke" />
                    <path className="fov-binocular" d={planPath(f.binocular)} />
                    <line
                      className="fov-gaze"
                      x1={v.eye[0]}
                      y1={-v.eye[1]}
                      x2={f.gaze[0]}
                      y2={-f.gaze[1]}
                      vectorEffect="non-scaling-stroke"
                    />
                  </>
                )}
              </g>
            )
          })}
        </g>
      )}
      {population.placements.map((p, i) => {
        if (hidden.has(i)) return null
        const cls = `person${selected.has(i) ? ' selected' : ''}${overlaps.has(i) ? ' overlap' : ''}${focus && !focus.has(i) ? ' faded' : ''}`
        const facing =
          p.heading == null
            ? 'facing random (the layer gives no direction here)'
            : `facing ${Math.round((p.heading * 180) / Math.PI)}°${p.facing_confidence == null ? '' : ` (confidence ${p.facing_confidence.toFixed(2)})`}`
        const title = (
          <title>{`${aids[i] ? 'mobility aid, clear width' : 'body width'} ${feetInches(2 * radii[i])}, value ${p.value.toFixed(2)}, ${facing}`}</title>
        )
        const fig = shown[i] // its figure, when it has a type
        const rendered = types[i] ? renders?.[i] : null
        if (rendered) {
          const deg = 90 - (facingOf(p) * 180) / Math.PI // the image faces up, as the plan figure's
          const h = rendered.half
          return (
            <g
              key={i}
              className={`${cls} figure rendered${aids[i] ? ' aid' : ''}`}
              data-person={i}
              transform={`translate(${p.x} ${-p.y}) rotate(${deg})`}
            >
              <image href={rendered.url} x={-h} y={-h} width={2 * h} height={2 * h} />
              <circle r={radii[i]} className="figure-ring" vectorEffect="non-scaling-stroke" />
              {title}
            </g>
          )
        }
        if (fig) {
          // another figure of its type stands in until its own is drawn (marked, for the demo's timing, ADR 0131)
          const standIn = fig !== figures.get(figureKey(types[i]!, heights[i]!, poses[i], figurePx))
          // the image faces up (plan +y, 90°): turned clockwise on screen by 90° - facing
          const deg = 90 - (facingOf(p) * 180) / Math.PI
          const h = fig.half,
            o = h + EDGE * px
          return (
            <g
              key={i}
              className={`${cls} figure${aids[i] ? ' aid' : ''}`}
              data-person={i}
              data-stand-in={standIn || undefined}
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

/** One figure's vision z-buffer: the floor it sees (`outline`), filled by a radial gradient about its eyes'
 *  plan point, in its field-of-view colour, strongest within arm's reach and clear a few steps out (fov.ts
 *  `zbufferStops`, ADR 0110). */
function ZBuffer({ id, eye, outline }: { id: number; eye: [number, number, number]; outline: View['outline'] }) {
  const { radius, stops } = zbufferStops()
  const gid = `zbuffer-${id}`
  return (
    <>
      <defs>
        <radialGradient id={gid} gradientUnits="userSpaceOnUse" cx={eye[0]} cy={-eye[1]} r={radius}>
          {stops.map((s) => (
            <stop
              key={s.offset}
              offset={s.offset}
              style={{ stopColor: 'var(--fov)', stopOpacity: ZBUFFER * s.priority }}
            />
          ))}
        </radialGradient>
      </defs>
      <path className="fov-zbuffer" d={planPath(outline)} fill={`url(#${gid})`} />
    </>
  )
}

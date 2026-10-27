import { useEffect, useMemo, useState } from 'react'
import type { Placement, Population, Vec3, Viewer } from '../api'
import type { FigureEyes } from '../mannequin/planFigure'
import { postureKey, type Posture } from '../mannequin/posture'
import { facingOf } from '../move'
import type { UserTypeId } from '../userTypes'

// Each posed figure's eyes on the plan (ADR 0086): the posed head's eyes, line of sight and top
// (mannequin/head.ts, read without drawing by planFigure.ts's `figureEyes`), turned to the seed's facing and
// set on its centre. The one place a figure's frame becomes the plan's: the field of view (Display > FOV)
// and the Sense step's reports are cast from these.

const EYES = 256 // postures' eyes kept

/** `v` in a figure's frame (+z the way it faces, +x its left, +y up) in the plan's (z up), the figure facing
 *  `a` (radians, counter-clockwise from +x). */
const toPlan = (v: Vec3, a: number): Vec3 => [
  v[2] * Math.cos(a) - v[0] * Math.sin(a),
  v[2] * Math.sin(a) + v[0] * Math.cos(a),
  v[1],
]

/** The viewer of seed `id` at `p` with a figure's `eyes`: its eyes, line of sight and head's top in plan
 *  metres, and where its body stands (the seed's centre, the figure's origin). */
function eyeFrame(id: number, p: Placement, eyes: FigureEyes): Viewer {
  const a = facingOf(p)
  const at = toPlan(eyes.at, a)
  return {
    id,
    eye: [p.x + at[0], p.y + at[1], at[2]],
    forward: toPlan(eyes.gaze, a),
    up: toPlan(eyes.up, a),
    body: [p.x, p.y],
  }
}

/** The viewers of `population`'s seeds that have eyes (`eyes`, per seed), as they stand. */
export const viewersOf = (population: Population, eyes: (FigureEyes | null)[]): Viewer[] =>
  population.placements.flatMap((p, i) => {
    const e = eyes[i]
    return e ? [eyeFrame(i, p, e)] : []
  })

// the eyes worked out, by type, height and posture
const known = new Map<string, FigureEyes>()

/** Per seed: its figure's eyes (null: a plain seed, a hidden one, or three.js not loaded yet). The mannequin
 *  code is loaded while any seed has a type. */
export function useEyes(
  types: (UserTypeId | null)[],
  heights: (number | null)[],
  poses: (Posture | null)[],
  hidden: ReadonlySet<number>,
): (FigureEyes | null)[] {
  const [figures, setFigures] = useState<typeof import('../mannequin/planFigure') | null>(null)
  const any = types.some((t) => t !== null)
  useEffect(() => {
    if (!any || figures) return
    let live = true
    import('../mannequin/planFigure').then(
      (m) => live && setFigures(m),
      () => {}, // no mannequins: no eyes
    )
    return () => {
      live = false
    }
  }, [any, figures])
  return useMemo(
    () =>
      types.map((t, i) => {
        const h = heights[i]
        if (!figures || !t || !h || hidden.has(i)) return null
        const key = `${t}|${h}|${postureKey(poses[i])}`
        let e = known.get(key)
        if (!e) {
          e = figures.figureEyes(t, h, poses[i])
          known.set(key, e)
          if (known.size > EYES) known.delete(known.keys().next().value!)
        }
        return e
      }),
    [figures, types, heights, poses, hidden],
  )
}

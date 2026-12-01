import { useEffect, useRef, useState } from 'react'
import type { Viewer, WalkResult } from '../api'
import { viewIn } from '../sense/views'
import { atLeast, type SightStage, type SightStatus } from '../sense/walk'

// The ways a perceptant might walk, on the plan (ADR 0151, 0152): the routes to the designer's goals, all drawn
// alike as grey dotted lines, and a ghost of the walker walking one. Who sees them is the watcher's field of
// view, drawn by the people layer as every field is; nothing here is measured.

/** ms the ghost takes to walk the route (sped up: a 23 m walk at a slow pace is half a minute). */
export const GHOST_MS = 5200

interface Props {
  /** The plan the watcher's field is cast in (a revised drawing's, ADR 0152). */
  plan: string
  result: WalkResult | null
  stage: SightStage
  /** The walker's body radius (m). */
  radius: number
  /** The watcher's eyes where it stands now (a drag included); null: none. */
  watcher: Viewer | null
  /** Bumped to walk the ghost along the route again; bumped `hurry` finishes the walk at once. */
  play: number
  hurry: number
  /** The answer is for the scene as it stands (not a former one kept while the new one is computed). */
  current: boolean
  /** Told how far the answers shown are in, on every render (what the demo waits on). */
  onStatus: (s: SightStatus) => void
}

export function WalkLayer(p: Props) {
  const walk = p.result?.walk ?? null
  // the ghost's way along the route (0-1) for the walk played last (and the hurry count it started under);
  // none played: walked already
  const [ghost, setGhost] = useState({ play: p.play, hurry: p.hurry, t: 1 })
  const { play, hurry } = p
  // the walk played last when the layer was drawn (Umwelt shown again): walked already, not played again
  const shownPlay = useRef(play)
  useEffect(() => {
    if (!play || play === shownPlay.current) return
    shownPlay.current = play
    const start = performance.now()
    let frame = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / GHOST_MS)
      setGhost({ play, hurry, t })
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    // a hidden tab gets no frames: the walk finishes by the clock
    const late = setTimeout(() => setGhost({ play, hurry, t: 1 }), GHOST_MS + 400)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(late)
    }
  }, [play]) // eslint-disable-line react-hooks/exhaustive-deps -- a hurry finishes the walk, not restarts it
  // a walk not started yet is at its start; one hurried since it started, at its end
  const t = ghost.play !== play ? 0 : ghost.hurry !== hurry ? 1 : ghost.t
  const at = walk ? Math.round(t * (walk.samples.length - 1)) : 0

  const ready = p.current && walk !== null
  const walked = ready && t >= 1
  const watched = p.watcher !== null && viewIn(p.plan, p.watcher)
  const { onStatus } = p
  // after every render: the demo resets what it waits on when it changes the check, and reads it afresh
  useEffect(() => {
    onStatus({ ready, walked, watched, play: ghost.play })
  })

  if (!p.result || !atLeast(p.stage, 'routes')) return null
  const [x, y, heading] = walk?.samples[at] ?? [0, 0, 0]
  return (
    <g className="walk-check">
      {/* the routes, dotted, all alike */}
      {p.result.routes.map((r, i) =>
        r.line ? (
          <polyline
            key={i}
            className="walk-route"
            points={r.line.map(([x, y]) => `${x},${-y}`).join(' ')}
            vectorEffect="non-scaling-stroke"
          />
        ) : null,
      )}
      {/* the ghost walking */}
      {walk && atLeast(p.stage, 'walk') && t < 1 && (
        <g className="walk-ghost">
          <circle className="walk-body" cx={x} cy={-y} r={p.radius} vectorEffect="non-scaling-stroke" />
          <line
            className="walk-heading"
            x1={x}
            y1={-y}
            x2={x + Math.cos(heading) * p.radius * 1.8}
            y2={-(y + Math.sin(heading) * p.radius * 1.8)}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      )}
    </g>
  )
}

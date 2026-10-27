import type { UserTypeId } from '../userTypes'
import type { Posture } from '../vendor/mannequin/index.js'
import type { Handle, Selected } from './poser'
import { createStage, type ViewerStage } from './stage'

// One mannequin viewer for the page (ADR 0074): made on first use and kept, its canvas (in `root`) moved
// into each viewer shown and out again, so selecting a seed neither makes a GPU context nor compiles
// shaders; `on` routes its callbacks to the viewer shown.

interface Shared {
  stage: ViewerStage
  root: HTMLDivElement
  on: {
    select: (s: Selected | null, type: UserTypeId) => void
    handle: (h: Handle | null) => void
    pose: (p: Posture, final: boolean) => void
  }
}
let shared: Shared | null = null

export function sharedStage(): Shared {
  if (!shared) {
    const root = document.createElement('div')
    root.className = 'mannequin-root'
    const on: Shared['on'] = { select: () => {}, handle: () => {}, pose: () => {} }
    const stage = createStage(
      root,
      (s, type) => on.select(s, type),
      (h) => on.handle(h),
      (p, final) => on.pose(p, final),
    )
    stage.detach()
    shared = { stage, root, on }
  }
  return shared
}

/** Builds these participants' mannequins (type, height in m) for the viewer ahead, one per idle moment,
 *  so the first selection of each shows it at once. */
export function prepareMannequins(wanted: [UserTypeId, number][]) {
  const idle = (f: () => void) =>
    'requestIdleCallback' in window ? window.requestIdleCallback(f, { timeout: 2000 }) : setTimeout(f, 200)
  const next = (k: number) => {
    if (k >= wanted.length) return
    idle(() => {
      sharedStage().stage.prepare(...wanted[k])
      next(k + 1)
    })
  }
  next(0)
}

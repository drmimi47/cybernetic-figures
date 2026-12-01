import type { Axis } from './poser'

// Where the mannequin viewer's parts and posing rings are on screen, for the live demo's cursor (ADR 0115,
// 0118): the viewer (stage.ts) sets it while it shows a figure. No three.js here, so the demo can read it
// without loading the viewer.

export interface Point {
  x: number
  y: number
}

export interface ViewerProbe {
  /** The figure shown's participant type. */
  type: string
  /** The part selected (poser.ts PARTS), null if none. */
  selected: () => string | null
  /** Where on screen to click to select `part` (client px): the middle of its mesh, or `f` of the way from
   *  its joint to the joint `toward`; null if it is not in view. */
  part: (part: string, toward?: string, f?: number) => Point | null
  /** The selected part's ring about `axis` on screen: a point to take it by (on its near half, clear of the
   *  other rings) and where that point goes when the part turns `deg` degrees (positive: a positive turn
   *  about the axis). Null with no part selected. */
  ring: (axis: Axis) => { at: Point; turned: (deg: number) => Point } | null
}

let current: ViewerProbe | null = null

export const viewerProbe = () => current
export const setViewerProbe = (p: ViewerProbe | null) => {
  current = p
}
